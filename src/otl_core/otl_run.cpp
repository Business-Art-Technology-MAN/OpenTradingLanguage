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
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include <algorithm>
#include <cmath>

using namespace OSL;

namespace {

void
host_lift_dual8(const otl::TickSample& s, OSL::Dual8& m)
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

/// Union of search paths from each layer’s `osl_file` (deduplicated).
static std::string
merge_shader_searchpaths(const std::filesystem::path& manifest_dir,
                         const std::vector<const otl::ManifestNode*>& layers, const std::string& cwd)
{
    std::unordered_set<std::string> seen;
    std::string merged;
    for (const auto* nd : layers) {
        std::string sp = build_shader_searchpath(manifest_dir, nd->osl_file, cwd);
        std::vector<std::string> dirs;
        OIIO::Filesystem::searchpath_split(sp, dirs);
        for (const auto& d : dirs) {
            if (d.empty())
                continue;
            if (seen.insert(d).second) {
                if (!merged.empty())
                    merged += ':';
                merged += d;
            }
        }
    }
    return merged;
}

}  // namespace

namespace otl {

static void
otl_register_render_fallbacks(OTLMarketRenderer& rend, const ExecutionManifestView& view)
{
    rend.clear_fallbacks();
    for (const auto& b : view.getattribute_bindings) {
        if (b.has_fallback_vector)
            rend.set_fallback_vector3(b.stream_id, b.fallback_vector[0], b.fallback_vector[1],
                                      b.fallback_vector[2]);
        if (b.has_fallback_multivector)
            rend.set_fallback_multivector(b.stream_id, b.fallback_multivector.data());
    }
}

static const ManifestNode*
find_first_shader_with_osl(const std::vector<ManifestNode>& nodes)
{
    for (const auto& n : nodes) {
        if (n.osl_file.size())
            return &n;
    }
    return nullptr;
}

struct SegmentPlan {
    std::string feed_id;
    /// Ordered OSL layers for this feed (`ShaderGroup` + `ConnectShaders` when |layers|>1).
    std::vector<const ManifestNode*> shader_layers;
};

/// Resolve `ConnectShaders` socket names for layers[li] → layers[li+1].
/// ``connection_offset`` indexes into ``view.shader_layer_connections`` for positional mode.
static bool
resolve_layer_sockets(const ExecutionManifestView& view, size_t connection_offset,
                      const std::vector<const ManifestNode*>& layers, size_t li,
                      std::string& out_from_sock, std::string& out_to_sock, std::string& err)
{
    out_from_sock = "out";
    out_to_sock   = "cin";
    if (view.shader_layer_connections.empty())
        return true;

    const ManifestNode* a = layers[li];
    const ManifestNode* b = layers[li + 1];

    bool positional = true;
    for (const auto& c : view.shader_layer_connections) {
        if (!c.from_layer_id.empty() || !c.to_layer_id.empty()) {
            positional = false;
            break;
        }
    }

    if (positional) {
        const size_t idx = connection_offset + li;
        if (idx >= view.shader_layer_connections.size()) {
            err = "shader_layer_connections positional index out of range";
            return false;
        }
        const auto& c = view.shader_layer_connections[idx];
        if (c.from_socket.empty() || c.to_socket.empty()) {
            err = "shader_layer_connections[" + std::to_string(idx) + "] missing from_socket or "
                  "to_socket";
            return false;
        }
        out_from_sock = c.from_socket;
        out_to_sock   = c.to_socket;
        return true;
    }

    for (const auto& c : view.shader_layer_connections) {
        if (c.from_layer_id == a->id && c.to_layer_id == b->id) {
            if (c.from_socket.empty() || c.to_socket.empty()) {
                err = "shader_layer_connections entry for \"" + a->id + "\" -> \"" + b->id
                      + "\" missing from_socket or to_socket";
                return false;
            }
            out_from_sock = c.from_socket;
            out_to_sock   = c.to_socket;
            return true;
        }
    }

    err = "shader_layer_connections has no entry for layer \"" + a->id + "\" -> \"" + b->id
          + "\"";
    return false;
}

/// Split execution_order into [feed, shader…] segments (next feed starts a new segment).
/// If none found, fall back to one segment: legacy corn_data_feeder (or first data_sources)
/// + first nodes[] entry with osl_file.
static bool
compute_manifest_segments(const ExecutionManifestView& view,
                          std::vector<SegmentPlan>& out,
                          std::string& err)
{
    out.clear();
    std::unordered_map<std::string, const ManifestNode*> by_id;
    for (const auto& n : view.nodes)
        by_id[n.id] = &n;

    size_t i = 0;
    while (i < view.execution_order.size()) {
        const std::string& step = view.execution_order[i];
        auto dsIt = view.data_sources.find(step);
        if (dsIt == view.data_sources.end()) {
            ++i;
            continue;
        }
        SegmentPlan seg;
        seg.feed_id = step;
        ++i;
        std::vector<const ManifestNode*> shaders;
        while (i < view.execution_order.size()) {
            const std::string& sid = view.execution_order[i];
            if (view.data_sources.count(sid))
                break;
            auto it = by_id.find(sid);
            if (it != by_id.end() && !it->second->osl_file.empty())
                shaders.push_back(it->second);
            ++i;
        }
        if (shaders.empty()) {
            err = "feed \"" + seg.feed_id
                  + "\" has no shader with osl_file after it in execution_order"
                  + " (each feed must be followed by at least one OTL shader before the"
                  + " next feed; host nodes portfolio/output_sink do not count; put the"
                  + " second feed before shaders that belong to it, e.g. ... feed, sh_2, pf)";
            return false;
        }
        seg.shader_layers = std::move(shaders);
        out.push_back(std::move(seg));
    }

    if (!out.empty())
        return true;

    const ManifestNode* sh = find_first_shader_with_osl(view.nodes);
    if (!sh) {
        err = "no manifest node with osl_file";
        return false;
    }
    if (view.data_sources.empty()) {
        err = "data_sources empty";
        return false;
    }
    std::string feed_key = "corn_data_feeder";
    if (!view.data_sources.count(feed_key))
        feed_key = view.data_sources.begin()->first;
    out.push_back({ std::move(feed_key), { sh } });
    return true;
}

struct MarketShadingRun::Impl {
    const ExecutionManifestView* view = nullptr;
    size_t connection_offset = 0;
    /// All OSL layers in this segment (ConnectShaders order); includes upstream layers.
    std::vector<const ManifestNode*> shader_stack;
    const ManifestNode* shader_node = nullptr;
    std::unique_ptr<InMemoryMarketSeriesSource> csv_owned;
    const IMarketSeriesSource* series_source = nullptr;
    ITickShaderSink* output_sink = nullptr;
    size_t segment_index = 0;
    std::string feed_id_for_sink;
    std::string closure_type_str;
    std::string out_param_name;
    TypeDesc out_type {};
    int out_n_floats = 0;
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
    return init(manifest_path, view, MarketShadingInitOptions {});
}

int
MarketShadingRun::init(const char* manifest_path, const MarketRunContext& ctx)
{
    if (!ctx.view) {
        std::cerr << "OTL_Core: MarketRunContext.view is null.\n";
        return 1;
    }
    int rc = init(manifest_path, *ctx.view, ctx.io);
    if (ctx.recorder)
        ctx.recorder->on_init_complete(rc, manifest_path);
    return rc;
}

int
MarketShadingRun::init(const char* manifest_path, const ExecutionManifestView& view,
                       const MarketShadingInitOptions& opts)
{
    impl_ = std::make_unique<Impl>();
    impl_->view               = &view;
    impl_->output_sink        = opts.output_sink;
    impl_->connection_offset  = opts.segment_shader_connection_offset;

    const bool segment_mode
        = opts.segment_feed_id && opts.segment_feed_id[0]
          && ((opts.segment_shader_layer_count > 0 && opts.segment_shader_layers)
              || opts.segment_shader_node != nullptr);

    std::vector<const ManifestNode*> layers;

    if (segment_mode) {
        impl_->segment_index    = opts.segment_index;
        impl_->feed_id_for_sink = opts.segment_feed_id;
        if (opts.segment_shader_layer_count > 0 && opts.segment_shader_layers) {
            layers.assign(opts.segment_shader_layers,
                          opts.segment_shader_layers + opts.segment_shader_layer_count);
        } else if (opts.segment_shader_node) {
            layers.push_back(static_cast<const ManifestNode*>(opts.segment_shader_node));
        } else {
            std::cerr << "OTL_Core: segment run missing shader stack.\n";
            impl_.reset();
            return 1;
        }
    } else {
        impl_->segment_index = 0;
        const ManifestNode* sh = find_first_shader_with_osl(view.nodes);
        if (!sh) {
            std::cerr << "OTL_Core: no node with osl_file in manifest — skipping OSL run.\n";
            impl_.reset();
            return 2;
        }
        layers.push_back(sh);
        std::string feed_key = "corn_data_feeder";
        if (!view.data_sources.count(feed_key)) {
            if (view.data_sources.empty()) {
                std::cerr << "OTL_Core: data_sources empty — need CSV path or series_source.\n";
                impl_.reset();
                return 1;
            }
            feed_key = view.data_sources.begin()->first;
            std::cout << "OTL_Core: using data_sources[\"" << feed_key
                      << "\"] (corn_data_feeder not found)\n";
        }
        impl_->feed_id_for_sink = std::move(feed_key);
    }

    if (layers.empty()) {
        std::cerr << "OTL_Core: no OSL layers to run.\n";
        impl_.reset();
        return 2;
    }
    impl_->shader_stack = layers;
    impl_->shader_node  = impl_->shader_stack.back();
    impl_->closure_type_str.clear();
    {
        auto ct = impl_->shader_node->params.find("closure_type");
        if (ct != impl_->shader_node->params.end())
            impl_->closure_type_str = ct->second;
    }

    std::filesystem::path manifest_dir = std::filesystem::path(manifest_path).parent_path();

    if (opts.series_source) {
        impl_->series_source = opts.series_source;
    } else {
        const std::string& feed_key = impl_->feed_id_for_sink;
        if (!view.data_sources.count(feed_key)) {
            std::cerr << "OTL_Core: data_sources missing key \"" << feed_key << "\"\n";
            impl_.reset();
            return 1;
        }

        std::string csv_rel = view.data_sources.at(feed_key);
        std::filesystem::path csv_path = resolve_manifest_relative_path(manifest_dir, csv_rel);
        std::error_code ec;
        std::filesystem::path csv_canon = std::filesystem::weakly_canonical(csv_path, ec);
        if (!ec)
            csv_path = csv_canon;
        std::string csv_str = csv_path.string();

        impl_->csv_owned = std::make_unique<InMemoryMarketSeriesSource>();
        std::string csv_err;
        if (!impl_->csv_owned->load_from_backtest_csv(csv_str, &csv_err)) {
            std::cerr << "OTL_Core: could not load CSV: " << csv_str;
            if (!csv_err.empty())
                std::cerr << " (" << csv_err << ")";
            std::cerr << '\n';
            impl_.reset();
            return 1;
        }
        impl_->series_source = impl_->csv_owned.get();

        std::cout << "OTL_Core: CSV " << csv_str << " — " << impl_->series_source->tick_count()
                  << " row(s)\n";
    }

    if (!impl_->series_source || impl_->series_source->tick_count() == 0) {
        std::cerr << "OTL_Core: tick series is empty.\n";
        impl_.reset();
        return 1;
    }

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
    impl_->rend.clear_stream_tick_history();
    register_closures(impl_->shadingsys);
    if (opts.register_extra_closures)
        opts.register_extra_closures(impl_->shadingsys);
    otl_register_render_fallbacks(impl_->rend, view);

    std::string cwd = std::filesystem::current_path().string();
    std::string shader_searchpath = merge_shader_searchpaths(manifest_dir, layers, cwd);
    impl_->shadingsys->attribute("searchpath:shader", shader_searchpath);
    std::cout << "OTL_Core: searchpath:shader=" << shader_searchpath << '\n';

    // Verify each layer’s .oso exists on the merged search path.
    for (const auto* nd : layers) {
        const std::string master_str = shader_basename(nd->osl_file);
        std::vector<std::string> oso_dirs;
        OIIO::Filesystem::searchpath_split(shader_searchpath, oso_dirs);
        const bool oso_testcwd = oso_dirs.empty();
        const std::string oso_found = OIIO::Filesystem::searchpath_find(
            master_str + ".oso", oso_dirs, oso_testcwd);
        if (oso_found.empty()) {
            const std::filesystem::path osl_resolved
                = resolve_manifest_relative_path(manifest_dir, nd->osl_file);
            std::cerr << "OTL_Core: no .oso file for shader master \"" << master_str << "\" "
                      << "(layer id \"" << nd->id << "\").\n"
                      << "  osl_file (manifest): " << nd->osl_file << "\n"
                      << "  Resolved .osl: " << osl_resolved.string() << "\n"
                      << "  searchpath:shader=" << shader_searchpath << "\n"
                      << "  Compile next to the .osl (or any directory on the search path), e.g.\n"
                      << "    oslc -I<folder-containing-stdosl.h> \"" << osl_resolved.string()
                      << "\" -o \"" << osl_resolved.parent_path().string() << "/"
                      << master_str << ".oso\"\n";
            shutdown_impl();
            return 1;
        }
        std::cout << "OTL_Core: compiled shader: " << oso_found << '\n';
    }

    impl_->group = impl_->shadingsys->ShaderGroupBegin(ustring("otl_market_group"));
    if (layers.size() == 1) {
        const ManifestNode* nd = layers[0];
        ustring layer_name(nd->id.c_str());
        const std::string master_str = shader_basename(nd->osl_file);
        ustring shader_master(master_str.c_str());
        impl_->shadingsys->Shader(*impl_->group, "surface", shader_master, layer_name);
    } else {
        std::cout << "OTL_Core: shader group — " << layers.size()
                  << " OSL layers (ConnectShaders: out → cin between consecutive layers).\n";
        for (const auto* nd : layers) {
            ustring layer_name(nd->id.c_str());
            const std::string master_str = shader_basename(nd->osl_file);
            ustring shader_master(master_str.c_str());
            impl_->shadingsys->Shader(*impl_->group, "surface", shader_master, layer_name);
        }
        for (size_t li = 0; li + 1 < layers.size(); ++li) {
            ustring src_l(layers[li]->id.c_str());
            ustring dst_l(layers[li + 1]->id.c_str());
            std::string fs, ts, cerr;
            if (!resolve_layer_sockets(*impl_->view, impl_->connection_offset, layers, li, fs, ts,
                                       cerr)) {
                std::cerr << "OTL_Core: " << cerr << '\n';
                shutdown_impl();
                return 1;
            }
            if (!impl_->shadingsys->ConnectShaders(*impl_->group, src_l, fs, dst_l, ts)) {
                std::cerr << "OTL_Core: ConnectShaders failed: " << layers[li]->id << "." << fs
                          << " → " << layers[li + 1]->id << "." << ts
                          << " (check OSL parameter names and shader_layer_connections)\n";
                shutdown_impl();
                return 1;
            }
        }
    }
    impl_->shadingsys->ShaderGroupEnd(*impl_->group);

    impl_->thread_info = impl_->shadingsys->create_thread_info();
    impl_->ctx         = impl_->shadingsys->get_context(impl_->thread_info);

    // Surface shaders list `output closure color Ci` first. Use the first non-closure
    // output on the **last** group layer (signals sink).
    int num_group_layers = 0;
    impl_->shadingsys->getattribute(impl_->group.get(), "num_layers", num_group_layers);
    const int q_layer = std::max(0, num_group_layers - 1);
    OSLQuery q = impl_->shadingsys->oslquery(*impl_->group, q_layer);
    for (size_t i = 0; i < q.nparams(); ++i) {
        const OSLQuery::Parameter* p = q.getparam(i);
        if (p && p->isoutput && !p->isclosure) {
            impl_->out_param_name = p->name.string();
            impl_->out_type       = p->type;
            break;
        }
    }
    if (impl_->out_param_name.empty()) {
        const std::string last_master = shader_basename(layers.back()->osl_file);
        std::cerr << "OTL_Core: could not find output parameter on shader layer.\n"
                  << "  Last layer id: \"" << layers.back()->id << "\" master \"" << last_master
                  << "\"\n"
                  << "  searchpath:shader=" << shader_searchpath << '\n'
                  << "  Hint: oslc -o <dir>/" << last_master << ".oso "
                  << layers.back()->osl_file << "\n";
        shutdown_impl();
        return 1;
    }

    impl_->out_n_floats = (int)impl_->out_type.basevalues();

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

const char*
MarketShadingRun::output_layer_id() const
{
    return (impl_ && impl_->shader_node) ? impl_->shader_node->id.c_str() : "";
}

const char*
MarketShadingRun::output_param_name() const
{
    return impl_ ? impl_->out_param_name.c_str() : "";
}

int
MarketShadingRun::output_float_components() const
{
    return impl_ ? impl_->out_n_floats : 0;
}

size_t
MarketShadingRun::row_count() const
{
    return impl_ && impl_->series_source ? impl_->series_source->tick_count() : 0;
}

int
MarketShadingRun::execute_tick(size_t tick_index)
{
    if (!impl_ || !impl_->series_source
        || tick_index >= impl_->series_source->tick_count())
        return 1;

    Impl& im = *impl_;
    TickSample sample;
    im.series_source->tick_at(tick_index, sample);

    im.rend.clear_streams();

    float dt = sample.dt;
    float sp = sample.spread;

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

    std::unordered_set<std::string> stream_keys_seen;
    auto bind_stream = [&](const std::string& key) {
        if (!stream_id_shape(key))
            return;
        if (!std::isfinite(px) || !std::isfinite(py) || !std::isfinite(pz))
            return;
        if (!stream_keys_seen.insert(key).second)
            return;
        im.rend.set_stream_vector3(key, px, py, pz);
    };

    auto shader_id_in_stack = [&](const std::string& id) -> bool {
        for (const auto* nd : im.shader_stack) {
            if (nd->id == id)
                return true;
        }
        return false;
    };

    for (const auto& b : im.view->getattribute_bindings) {
        if (!shader_id_in_stack(b.shader_node_id))
            continue;
        if (b.kind != "vector3" && b.kind != "vector")
            continue;
        bind_stream(b.stream_id);
    }
    for (const auto& b : im.view->getattribute_bindings) {
        if (!shader_id_in_stack(b.shader_node_id))
            continue;
        if (b.kind != "multivector")
            continue;
        if (!stream_id_shape(b.stream_id))
            continue;
        bool live_ok = true;
        for (int i = 0; i < 8; ++i) {
            if (!std::isfinite(cur.v[i])) {
                live_ok = false;
                break;
            }
        }
        if (live_ok)
            im.rend.set_stream_multivector(b.stream_id, cur.v);
    }
    for (const auto* nd : im.shader_stack) {
        for (const auto& kv : nd->params)
            bind_stream(kv.second);
    }

    im.sg.dtime = dt;
    im.sg.spread = sp;
    im.renderState.otl_tick_index = static_cast<int>(tick_index);

    const int thread_index = 0;
    // Keep shade_index 0: OSL offsets output pointers by shade_index×stride; OTL always
    // reads obuf at (0,0). CSV row for otl:offset is renderState.otl_tick_index.
    const int sample_shade_index = 0;
    void* userdata_base_ptr = nullptr;

    if (!im.shadingsys->execute(*im.ctx, *im.group, thread_index, sample_shade_index,
                               im.sg, userdata_base_ptr, im.output_base_ptr)) {
        int nlayers = 0;
        im.shadingsys->getattribute(im.group.get(), "num_layers", nlayers);
        std::cerr << "OTL_Core: ShadingSystem::execute failed at tick " << tick_index
                  << " (num_layers=" << nlayers << ")\n";
        return 1;
    }

    im.rend.record_current_tick_stream(px, py, pz);

    memcpy(im.prev_mv.v, cur.v, sizeof(im.prev_mv.v));

    float* mv = static_cast<float*>(im.obuf->pixeladdr(0, 0));

    if (im.output_sink) {
        ShaderTickOutput out {};
        out.tick_index             = tick_index;
        out.segment_index          = im.segment_index;
        out.feed_id                = im.feed_id_for_sink.c_str();
        out.layer_id               = im.shader_node->id.c_str();
        out.output_param_name      = im.out_param_name.c_str();
        out.closure_type           = im.closure_type_str.empty() ? nullptr
                                                                 : im.closure_type_str.c_str();
        out.num_float_components   = im.out_n_floats;
        out.values                 = mv;
        out.feed_unix_ts           = sample.unix_ts;
        out.feed_price             = sample.price_tick;
        out.feed_volume            = sample.volume;
        out.feed_open_interest     = sample.open_interest;
        out.feed_dt                = sample.dt;
        out.feed_spread            = sample.spread;
        out.feed_price_ma10        = sample.price_ma10;
        im.output_sink->on_tick(out);
    }

    for (const auto& pt : im.view->probe_targets) {
        if (!pt.log)
            continue;
        if (!shader_id_in_stack(pt.upstream_node_id))
            continue;
        if (pt.source_socket != im.out_param_name)
            continue;
        std::cout << "[PROBE: " << im.shader_node->id << "] out(";
        for (int c = 0; c < im.out_n_floats; ++c) {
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
    return run_manifest_shading(manifest_path, view, MarketShadingInitOptions {});
}

int
run_manifest_shading(const char* manifest_path, const ExecutionManifestView& view,
                     const MarketShadingInitOptions& opts)
{
    if (find_first_shader_with_osl(view.nodes) == nullptr)
        return 2;

    std::vector<SegmentPlan> segments;
    std::string err;
    if (!compute_manifest_segments(view, segments, err)) {
        std::cerr << "OTL_Core: " << err << '\n';
        return 1;
    }

    if (segments.size() > 1 && opts.series_source != nullptr) {
        std::cerr << "OTL_Core: custom series_source is not supported with multi-segment "
                     "manifests (multiple feeds / strategies).\n";
        return 1;
    }

    if (segments.size() > 1) {
        std::cout << "OTL_Core: " << segments.size()
                  << " segment(s) — each feed uses its strategy shader; signals CSV "
                     "includes segment_index and feed_id.\n";
    }

    size_t total_stack_edges = 0;
    for (const auto& seg : segments) {
        if (seg.shader_layers.size() > 1)
            total_stack_edges += seg.shader_layers.size() - 1;
    }
    if (!view.shader_layer_connections.empty()) {
        bool all_positional = true;
        for (const auto& c : view.shader_layer_connections) {
            if (!c.from_layer_id.empty() || !c.to_layer_id.empty()) {
                all_positional = false;
                break;
            }
        }
        if (all_positional && view.shader_layer_connections.size() != total_stack_edges) {
            std::cerr << "OTL_Core: shader_layer_connections (positional, no from/to ids) must "
                         "have exactly "
                      << total_stack_edges << " entr"
                      << (total_stack_edges == 1 ? "y" : "ies") << " for this manifest ("
                      << view.shader_layer_connections.size() << " given)\n";
            return 1;
        }
    }

    size_t conn_off = 0;
    for (size_t si = 0; si < segments.size(); ++si) {
        const auto& seg = segments[si];
        if (seg.shader_layers.empty()) {
            std::cerr << "OTL_Core: internal error — empty shader_layers for segment.\n";
            return 1;
        }
        std::cout << "── Segment " << (si + 1) << "/" << segments.size() << " — feed \""
                  << seg.feed_id << "\" → ";
        if (seg.shader_layers.size() == 1) {
            std::cout << "shader \"" << seg.shader_layers[0]->id << "\" ──\n";
        } else {
            std::cout << "shader stack";
            for (const auto* nd : seg.shader_layers)
                std::cout << " \"" << nd->id << "\"";
            std::cout << " ──\n";
        }

        MarketShadingRun run;
        MarketShadingInitOptions opt2 = opts;
        opt2.segment_feed_id            = seg.feed_id.c_str();
        opt2.segment_shader_layers      = seg.shader_layers.data();
        opt2.segment_shader_layer_count = seg.shader_layers.size();
        opt2.segment_shader_node        = static_cast<const void*>(seg.shader_layers.back());
        opt2.segment_shader_connection_offset = conn_off;
        opt2.segment_index              = si;
        int rc = run.init(manifest_path, view, opt2);
        if (rc != 0)
            return rc;
        for (size_t row = 0; row < run.row_count(); ++row) {
            rc = run.execute_tick(row);
            if (rc != 0)
                return rc;
        }
        if (seg.shader_layers.size() > 1)
            conn_off += seg.shader_layers.size() - 1;
    }
    return 0;
}

int
run_manifest_shading(const char* manifest_path, const MarketRunContext& ctx)
{
    MarketShadingRun run;
    int rc = run.init(manifest_path, ctx);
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
