// SPDX-License-Identifier: BSD-3-Clause
// OTL_Core — CSV row loop + ShadingSystem execute (Market Lab backtest).

#include "otl_run.hpp"

#include <OTL/otl_ga.h>

#include <OpenImageIO/filesystem.h>
#include <OpenImageIO/imagebuf.h>
#include <OpenImageIO/strutil.h>
#include <OpenImageIO/texture.h>

#include <OSL/oslconfig.h>
#include <OSL/oslexec.h>
#include <OSL/oslquery.h>

#include <otl_bridge/ManifestLoader.hpp>

#include "otl_market_renderer.hpp"
#include "render_state.h"
#include "simplerend.h"

#include <cmath>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <memory>
#include <sstream>
#include <string_view>
#include <unordered_set>
#include <vector>

using namespace OSL;

namespace {

struct BacktestSample {
    float dt            = 1.f;
    float spread        = 0.f;
    float unix_ts       = 0.f;  ///< nonzero → Market Lab 3-col row; drives vector3 layout
    float price_tick    = 0.f;
    float volume        = 0.f;
    float open_interest = 0.f;
    float price_ma10    = 0.f;
};

void
split_csv_tokens(const std::string& line, std::vector<std::string>& tokens)
{
    tokens.clear();
    size_t start = 0;
    while (start <= line.size()) {
        size_t comma = line.find(',', start);
        std::string tok = (comma == std::string::npos)
                              ? line.substr(start)
                              : line.substr(start, comma - start);
        tok = OIIO::Strutil::strip(tok);
        if (tok.size() >= 2 && tok.front() == '"' && tok.back() == '"')
            tok = tok.substr(1, tok.size() - 2);
        tokens.push_back(tok);
        if (comma == std::string::npos)
            break;
        start = comma + 1;
    }
}

bool
parse_backtest_csv(const std::string& path, std::vector<BacktestSample>& out_series)
{
    std::string contents;
    if (!OIIO::Filesystem::read_text_file(path, contents))
        return false;
    std::vector<string_view> lines = OIIO::Strutil::splitsv(contents, "\n");
    std::vector<std::string> tokens;
    for (const auto& line_sv : lines) {
        std::string line = OIIO::Strutil::strip(line_sv);
        if (line.empty() || line[0] == '#')
            continue;
        split_csv_tokens(line, tokens);
        if (tokens.empty())
            continue;
        if (tokens.size() == 1 && tokens[0].empty())
            continue;

        if (OIIO::Strutil::iequals(tokens[0], "index")) {
            continue;
        }

        if (tokens.size() == 2) {
            BacktestSample s;
            s.dt     = OIIO::Strutil::from_string<float>(tokens[0]);
            s.spread = OIIO::Strutil::from_string<float>(tokens[1]);
            out_series.push_back(s);
            continue;
        }

        // Market Lab: unix timestamp, price, volume (no header; 3 columns).
        if (tokens.size() == 3) {
            BacktestSample s;
            s.unix_ts    = OIIO::Strutil::from_string<float>(tokens[0]);
            s.price_tick = OIIO::Strutil::from_string<float>(tokens[1]);
            s.volume     = OIIO::Strutil::from_string<float>(tokens[2]);
            s.dt         = 1.f;
            s.spread     = 0.f;
            s.open_interest = 0.f;
            s.price_ma10    = s.price_tick;
            out_series.push_back(s);
            continue;
        }

        if (tokens.size() >= 6) {
            BacktestSample s;
            s.dt            = OIIO::Strutil::from_string<float>(tokens[1]);
            s.price_tick    = OIIO::Strutil::from_string<float>(tokens[2]);
            s.volume        = OIIO::Strutil::from_string<float>(tokens[3]);
            s.open_interest = OIIO::Strutil::from_string<float>(tokens[4]);
            s.spread        = OIIO::Strutil::from_string<float>(tokens[5]);
            s.price_ma10    = (tokens.size() >= 7)
                                  ? OIIO::Strutil::from_string<float>(tokens[6])
                                  : s.price_tick;
            out_series.push_back(s);
            continue;
        }
    }
    return true;
}

void
host_lift_dual8(const BacktestSample& s, OSL::Dual8& m)
{
    m           = OSL::Dual8 {};
    m.v[0]      = 0.f;
    m.v[1]      = s.price_tick;
    m.v[2]      = 0.f;
    m.v[3]      = 0.f;
    m.v[4]      = std::log(1.f + fmaxf(0.f, s.volume));
    m.v[5]      = 0.f;
    m.v[6]      = std::log(1.f + fmaxf(0.f, s.open_interest));
    m.v[7]      = 0.f;
}

// Minimal ShaderGlobals setup (1×1, same defaults as testshade defaults).
static Matrix44 Mshad, Mobj;

static void
otl_setup_shaderglobals(ShaderGlobals& sg, ShadingSystem* shadingsys,
                          RenderState& renderState, StackClosurePool* closure_pool,
                          int tick_index)
{
    memset((char*)&sg, 0, sizeof(ShaderGlobals));

    static RenderContext the_ctx {};
    the_ctx.xres           = 1;
    the_ctx.yres           = 1;
    the_ctx.journal_buffer = nullptr;

    renderState.context      = &the_ctx;
    renderState.closure_pool = closure_pool;
    sg.renderstate           = &renderState;
    if (closure_pool)
        closure_pool->reset();

    sg.shader2common = TransformationPtr(&Mshad);
    sg.object2common = TransformationPtr(&Mobj);

    int raytype_bit = shadingsys->raytype_bit(ustring("camera"));
    sg.raytype      = raytype_bit;

    const int xres = 1, yres = 1;
    const float uscale = 1.f, vscale = 1.f, uoffset = 0.f, voffset = 0.f;
    sg.u               = uscale * ((xres == 1) ? 0.5f : 0.f) + uoffset;
    sg.v               = vscale * ((yres == 1) ? 0.5f : 0.f) + voffset;
    sg.dudx              = uscale / std::max(1, xres - 1);
    sg.dudy              = 0.f;
    sg.dvdx              = 0.f;
    sg.dvdy              = vscale / std::max(1, yres - 1);
    sg.P                 = Vec3(sg.u, sg.v, 1.0f);
    sg.dPdx              = Vec3(uscale / std::max(1, xres - 1), 0.0f, 0.0f);
    sg.dPdy              = Vec3(0.0f, vscale / std::max(1, yres - 1), 0.0f);
    sg.dPdz              = Vec3(0.0f, 0.0f, 0.0f);
    sg.dPdu              = Vec3(1.0f, 0.0f, 0.0f);
    sg.dPdv              = Vec3(0.0f, 1.0f, 0.0f);
    sg.N                 = Vec3(0, 0, 1);
    sg.Ng                = Vec3(0, 0, 1);
    sg.surfacearea       = 1;
    sg.shade_index       = tick_index;
}

const otl::ManifestNode*
find_otl_shader_node(const std::vector<otl::ManifestNode>& nodes)
{
    for (const auto& n : nodes) {
        if (n.osl_file.size())
            return &n;
    }
    return nullptr;
}

std::string
shader_basename(const std::string& osl_file)
{
    std::filesystem::path p(osl_file);
    std::string stem = p.stem().string();
    return stem;
}

/// Expand a leading ~/ so JSON paths like "~/futuresdata/foo.csv" work (the shell
/// expands ~; std::filesystem does not, and manifest_dir / "~/foo" is wrong).
std::string
expand_tilde_path(const std::string& in)
{
    if (in.empty() || in[0] != '~')
        return in;
    if (in.size() == 1) {
        const char* home = std::getenv("HOME");
        return home ? std::string(home) : in;
    }
    if (in[1] == '/') {
        const char* home = std::getenv("HOME");
        if (!home)
            return in;
        return std::string(home) + in.substr(1);
    }
    return in;
}

/// Resolve manifest-relative paths (CSV, `nodes[].osl_file`); expands `~/`.
/// Market Lab stream ids use `node__socket`; OSL getattribute() must match this string.
static bool
stream_id_shape(std::string_view s)
{
    return s.size() > 0 && s.find("__") != std::string_view::npos;
}

std::filesystem::path
resolve_manifest_relative_path(const std::filesystem::path& manifest_dir,
                               const std::string& rel)
{
    std::string expanded = expand_tilde_path(rel);
    std::filesystem::path p(expanded);
    if (p.is_absolute())
        return p;
    return manifest_dir / p;
}

/// Directories where OSL looks for `<master>.oso` (colon-separated on Unix).
std::string
build_shader_searchpath(const std::filesystem::path& manifest_dir,
                        const std::string& osl_file_rel, const std::string& cwd)
{
    std::vector<std::string> dirs;
    auto push_unique = [&](const std::filesystem::path& p) {
        if (p.empty())
            return;
        std::error_code ec;
        std::filesystem::path canon = std::filesystem::weakly_canonical(p, ec);
        std::string s = ec ? p.string() : canon.string();
        for (const auto& d : dirs)
            if (d == s)
                return;
        dirs.push_back(std::move(s));
    };

    std::filesystem::path osl_resolved = resolve_manifest_relative_path(manifest_dir,
                                                                        osl_file_rel);
    push_unique(osl_resolved.parent_path());
    push_unique(manifest_dir);
    push_unique(manifest_dir / "shaders_library");
    push_unique(std::filesystem::path(cwd));
    push_unique(std::filesystem::path(cwd) / "shaders_library");

    std::string joined;
    for (size_t i = 0; i < dirs.size(); ++i) {
        if (i)
            joined += ':';
        joined += dirs[i];
    }
    return joined;
}

}  // namespace

namespace otl {

struct MarketShadingRun::Impl {
    const ExecutionManifestView* view = nullptr;
    const ManifestNode* shader_node = nullptr;
    std::vector<BacktestSample> series;
    std::string out_param_name;
    TypeDesc out_type {};
    OIIO::TextureSystem* texturesys = nullptr;
    ShadingSystem* shadingsys = nullptr;
    OTLMarketRenderer rend;
    ShaderGroupRef group;
    PerThreadInfo* thread_info = nullptr;
    ShadingContext* ctx = nullptr;
    ShaderGlobals sg {};
    RenderState renderState {};
    StackClosurePool closure_pool {};
    OSL::Dual8 prev_mv {};
    char* output_base_ptr = nullptr;
    OIIO::ImageBuf* obuf = nullptr;
};

MarketShadingRun::MarketShadingRun() = default;

MarketShadingRun::~MarketShadingRun()
{
    shutdown_impl();
}

void
MarketShadingRun::shutdown_impl()
{
    if (!impl_)
        return;
    Impl& im = *impl_;
    if (im.ctx && im.shadingsys) {
        im.shadingsys->release_context(im.ctx);
        im.ctx = nullptr;
    }
    if (im.thread_info && im.shadingsys) {
        im.shadingsys->destroy_thread_info(im.thread_info);
        im.thread_info = nullptr;
    }
    if (im.shadingsys) {
        delete im.shadingsys;
        im.shadingsys = nullptr;
    }
    if (im.texturesys) {
        OIIO::TextureSystem::destroy(im.texturesys);
        im.texturesys = nullptr;
    }
    impl_.reset();
}

int
MarketShadingRun::init(const char* manifest_path, const ExecutionManifestView& view)
{
    impl_ = std::make_unique<Impl>();
    impl_->view = &view;

    impl_->shader_node = find_otl_shader_node(view.nodes);
    if (!impl_->shader_node) {
        std::cerr << "OTL_Core: no node with osl_file in manifest — skipping OSL run.\n";
        impl_.reset();
        return 2;
    }

    std::string feed_key = "corn_data_feeder";
    if (!view.data_sources.count(feed_key)) {
        if (view.data_sources.empty()) {
            std::cerr << "OTL_Core: data_sources empty — need CSV path.\n";
            impl_.reset();
            return 1;
        }
        feed_key = view.data_sources.begin()->first;
        std::cout << "OTL_Core: using data_sources[\"" << feed_key << "\"] (corn_data_feeder not "
                     "found)\n";
    }

    std::string csv_rel = view.data_sources.at(feed_key);
    std::filesystem::path manifest_dir = std::filesystem::path(manifest_path).parent_path();
    std::filesystem::path csv_path = resolve_manifest_relative_path(manifest_dir, csv_rel);
    std::error_code ec;
    std::filesystem::path csv_canon = std::filesystem::weakly_canonical(csv_path, ec);
    if (!ec)
        csv_path = csv_canon;
    std::string csv_str = csv_path.string();

    if (!parse_backtest_csv(csv_str, impl_->series) || impl_->series.empty()) {
        std::cerr << "OTL_Core: could not parse CSV or no rows: " << csv_str << '\n';
        impl_.reset();
        return 1;
    }

    std::cout << "OTL_Core: CSV " << csv_str << " — " << impl_->series.size() << " row(s)\n";

    Mshad.makeIdentity();
    Mshad.translate(Vec3(1.0f, 0.0f, 0.0f));
    Mshad.rotate(Vec3(0.0f, 0.0f, float(M_PI / 4.0)));
    Mobj.makeIdentity();
    Mobj.translate(Vec3(0.0f, 1.0f, 0.0f));
    Mobj.rotate(Vec3(0.0f, 0.0f, float(M_PI / 2.0)));

    OIIO::ErrorHandler errhandler;
    impl_->texturesys = OIIO::TextureSystem::create();
    impl_->shadingsys = new ShadingSystem(&impl_->rend, impl_->texturesys, &errhandler);
    impl_->rend.init_shadingsys(impl_->shadingsys);
    register_closures(impl_->shadingsys);

    std::string shader_path = manifest_dir.string();
    std::string cwd = std::filesystem::current_path().string();
    std::string shader_searchpath
        = build_shader_searchpath(manifest_dir, impl_->shader_node->osl_file, cwd);
    impl_->shadingsys->attribute("searchpath:shader", shader_searchpath);
    std::cout << "OTL_Core: searchpath:shader=" << shader_searchpath << '\n';

    ustring layer_name(impl_->shader_node->id.c_str());
    const std::string master_str = shader_basename(impl_->shader_node->osl_file);
    ustring shader_master(master_str.c_str());

    impl_->group = impl_->shadingsys->ShaderGroupBegin(ustring("otl_market_group"));
    impl_->shadingsys->Shader(*impl_->group, "surface", shader_master, layer_name);
    impl_->shadingsys->ShaderGroupEnd(*impl_->group);

    impl_->thread_info = impl_->shadingsys->create_thread_info();
    impl_->ctx         = impl_->shadingsys->get_context(impl_->thread_info);

    // Match testshade: add_symlocs (output placement) *before* optimize_group / JIT.
    // Optimizing first would JIT without output bindings and execute() can fail at tick 0.
    OSLQuery q = impl_->shadingsys->oslquery(*impl_->group, 0);
    for (size_t i = 0; i < q.nparams(); ++i) {
        const OSLQuery::Parameter* p = q.getparam(i);
        if (p && p->isoutput) {
            impl_->out_param_name = p->name.string();
            impl_->out_type       = p->type;
            break;
        }
    }
    if (impl_->out_param_name.empty()) {
        std::cerr << "OTL_Core: could not find output parameter on shader layer.\n"
                  << "  Shader master name: \"" << master_str << "\" (expects "
                  << master_str << ".oso on searchpath)\n"
                  << "  searchpath:shader=" << shader_searchpath << '\n'
                  << "  Hint: oslc -o <dir>/" << master_str << ".oso "
                  << impl_->shader_node->osl_file << "\n";
        shutdown_impl();
        return 1;
    }

    std::string out_full
        = std::string(impl_->shader_node->id) + "." + impl_->out_param_name;
    ustring out_var(out_full.c_str());
    TypeDesc tbase((TypeDesc::BASETYPE)impl_->out_type.basetype);
    int nchans = impl_->out_type.basevalues();
    impl_->rend.add_output(out_full, "null", tbase, nchans);

    impl_->obuf = impl_->rend.outputbuf(0);
    impl_->output_base_ptr
        = impl_->obuf ? static_cast<char*>(impl_->obuf->pixeladdr(0, 0)) : nullptr;
    if (!impl_->output_base_ptr) {
        std::cerr << "OTL_Core: output buffer allocation failed\n";
        shutdown_impl();
        return 1;
    }

    std::vector<SymLocationDesc> symlocs;
    ptrdiff_t offset = 0;
    symlocs.emplace_back(out_var, impl_->out_type, /*derivs*/ false, SymArena::Outputs,
                         offset, (int64_t)impl_->out_type.size());

    impl_->shadingsys->add_symlocs(impl_->group.get(), symlocs);

    impl_->shadingsys->optimize_group(impl_->group.get(), impl_->ctx);

    impl_->renderState.otl_prev_mv = &impl_->prev_mv;
    return 0;
}

size_t
MarketShadingRun::row_count() const
{
    return impl_ ? impl_->series.size() : 0;
}

int
MarketShadingRun::execute_tick(size_t tick_index)
{
    if (!impl_ || tick_index >= impl_->series.size())
        return 1;

    Impl& im                   = *impl_;
    const BacktestSample& sample = im.series[tick_index];
    float dt                     = sample.dt;
    float sp                     = sample.spread;

    otl_setup_shaderglobals(im.sg, im.shadingsys, im.renderState, &im.closure_pool,
                            static_cast<int>(tick_index));

    im.renderState.otl_price_tick    = sample.price_tick;
    im.renderState.otl_volume        = sample.volume;
    im.renderState.otl_open_interest = sample.open_interest;
    im.renderState.otl_price_ma10    = sample.price_ma10;

    OSL::Dual8 cur {};
    host_lift_dual8(sample, cur);
    OTL::get_market_rotor(im.renderState.otl_rotor_mv, im.prev_mv, cur);
    im.renderState.otl_energy   = OTL::get_manifold_volume(cur);
    im.renderState.otl_friction = OTL::get_market_friction(im.prev_mv, cur);

    im.sg.dtime  = dt;
    im.sg.spread = sp;

    MarketDataRow row;
    row.unix_ts       = sample.unix_ts;
    row.close         = sample.price_tick;
    row.volume        = sample.volume;
    row.open_interest = sample.open_interest;
    im.rend.set_current_row(row);

    float px, py, pz;
    if (row.unix_ts != 0.f) {
        px = row.unix_ts;
        py = row.close;
        pz = row.volume;
    } else {
        px = row.close;
        py = row.volume;
        pz = row.open_interest;
    }

    // Register every stream key the shader may pass to getattribute(). Bindings use
    // graph stream_id (e.g. Corn_data_Feed__output); node params may still name a
    // template default (e.g. btc_feed__output) — register both so OSL finds the row.
    std::unordered_set<std::string> stream_keys_seen;
    auto bind_stream = [&](const std::string& key) {
        if (!stream_id_shape(key))
            return;
        if (!stream_keys_seen.insert(key).second)
            return;
        im.rend.set_stream_vector3(key, px, py, pz);
    };

    for (const auto& b : im.view->getattribute_bindings) {
        if (b.shader_node_id != im.shader_node->id)
            continue;
        if (b.kind != "vector3" && b.kind != "vector")
            continue;
        bind_stream(b.stream_id);
    }
    for (const auto& kv : im.shader_node->params)
        bind_stream(kv.second);

    im.sg.shade_index = static_cast<int>(tick_index);
    im.sg.dtime       = dt;
    im.sg.spread      = sp;

    const int thread_index = 0;
    const int sample_index = 0;
    void* userdata_base_ptr = nullptr;

    if (!im.shadingsys->execute(*im.ctx, *im.group, thread_index, sample_index, im.sg,
                               userdata_base_ptr, im.output_base_ptr)) {
        int nlayers = 0;
        im.shadingsys->getattribute(im.group.get(), "num_layers", nlayers);
        std::cerr << "OTL_Core: ShadingSystem::execute failed at tick " << tick_index
                  << " (num_layers=" << nlayers << ")\n";
        return 1;
    }

    memcpy(im.prev_mv.v, cur.v, sizeof(im.prev_mv.v));

    float* mv = static_cast<float*>(im.obuf->pixeladdr(0, 0));
    for (const auto& pt : im.view->probe_targets) {
        if (!pt.log)
            continue;
        if (pt.upstream_node_id != im.shader_node->id)
            continue;
        if (pt.source_socket != im.out_param_name)
            continue;
        std::cout << "[PROBE: " << im.shader_node->id << "] MV(";
        for (int c = 0; c < 8; ++c) {
            if (c)
                std::cout << ", ";
            std::cout << mv[c];
        }
        std::cout << ")\n";
    }

    return 0;
}

int
run_manifest_shading(const char* manifest_path, const ExecutionManifestView& view)
{
    MarketShadingRun run;
    int rc = run.init(manifest_path, view);
    if (rc != 0)
        return rc;
    for (size_t i = 0; i < run.row_count(); ++i) {
        rc = run.execute_tick(i);
        if (rc != 0)
            return rc;
    }
    return 0;
}

}  // namespace otl
