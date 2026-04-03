// SPDX-License-Identifier: BSD-3-Clause
// OTL_Core — execution manifest runner for MarketLab (Run Backtest → OTL_Core).

#include "otl_run.hpp"

#include <OTL/otl_csv_sink.h>

#include <otl_bridge/ManifestLoader.hpp>

#include <filesystem>
#include <fstream>
#include <iostream>
#include <memory>
#include <sstream>
#include <string>
#include <string_view>

static std::string
readFile(const char* path)
{
    std::ifstream f(path, std::ios::in | std::ios::binary);
    if (!f)
        return {};
    std::ostringstream ss;
    ss << f.rdbuf();
    return ss.str();
}

static void
usage(std::ostream& o)
{
    o << "OTL_Core — Open Trading Language execution manifest runner\n"
      << "Usage: OTL_Core --manifest <path.json> [options]\n"
      << "Options:\n"
      << "  --output-signals <path.csv>   Write per-tick shader outputs + feed columns (UTF-8 CSV)\n"
      << "  --output-csv <path.csv>       Alias for --output-signals\n"
      << "  Parses ExecutionManifest JSON, prints summary, then runs CSV→OSL\n"
      << "  when the manifest includes nodes[].osl_file and data_sources.\n";
}

int
main(int argc, char** argv)
{
    const char* manifest_path     = nullptr;
    const char* output_signals_path = nullptr;
    for (int i = 1; i < argc; ++i) {
        std::string_view a(argv[i]);
        if (a == "--manifest" && i + 1 < argc) {
            manifest_path = argv[++i];
            continue;
        }
        if (a.rfind("--manifest=", 0) == 0) {
            manifest_path = argv[i] + 11;
            continue;
        }
        if ((a == "--output-signals" || a == "--output-csv") && i + 1 < argc) {
            output_signals_path = argv[++i];
            continue;
        }
        if (a.rfind("--output-signals=", 0) == 0) {
            output_signals_path = argv[i] + 17;
            continue;
        }
        if (a.rfind("--output-csv=", 0) == 0) {
            output_signals_path = argv[i] + 13;
            continue;
        }
        if (a == "-h" || a == "--help") {
            usage(std::cout);
            return 0;
        }
    }

    if (!manifest_path || !manifest_path[0]) {
        usage(std::cerr);
        return 1;
    }

    if (!std::filesystem::exists(manifest_path)) {
        std::cerr << "OTL_Core: manifest not found (check path; relative paths are from OTL_Core's "
                     "current working directory, not the manifest folder): "
                  << manifest_path << '\n';
        return 1;
    }
    if (std::filesystem::is_directory(manifest_path)) {
        std::cerr << "OTL_Core: manifest path is a directory, not a file: " << manifest_path
                  << '\n';
        return 1;
    }

    std::string json = readFile(manifest_path);
    if (json.empty()) {
        std::cerr << "OTL_Core: could not read manifest (empty file or permission denied): "
                  << manifest_path << '\n';
        return 1;
    }

    otl::ManifestLoader loader;
    if (!loader.parseJson(json)) {
        std::cerr << "OTL_Core: failed to parse JSON manifest\n";
        return 1;
    }

    const auto& v = loader.view();
    std::cout << "OTL_Core: strategy=\"" << v.strategy_name << "\" version=" << v.version
              << '\n';
    std::cout << "  execution_order: " << v.execution_order.size() << " node(s)\n";
    for (const auto& id : v.execution_order)
        std::cout << "    - " << id << '\n';

    if (!v.data_sources.empty()) {
        std::cout << "  data_sources:\n";
        for (const auto& [nid, path] : v.data_sources)
            std::cout << "    " << nid << " -> " << path << '\n';
    }

    if (!v.getattribute_bindings.empty()) {
        std::cout << "  getattribute_bindings: " << v.getattribute_bindings.size()
                  << '\n';
        for (const auto& b : v.getattribute_bindings) {
            std::cout << "    " << b.shader_node_id << "." << b.sink_socket << " <- "
                      << b.stream_id << " (" << b.kind << ")\n";
        }
    }

    if (v.probe_targets.empty()) {
        std::cout << "  probe_targets: (none)\n";
    } else {
        std::cout << "  probe_targets: " << v.probe_targets.size() << '\n';
        for (const auto& p : v.probe_targets) {
            if (!p.log)
                continue;
            const std::string stream_id = p.upstream_node_id + "__" + p.source_socket;
            std::cout << "[PROBE] probe=" << p.probe_node_id << " <- "
                      << p.upstream_node_id << "." << p.source_socket
                      << " -> " << p.sink_socket << "\n";
            std::cout << "        stream_id=\"" << stream_id << "\"\n";
        }
    }

    std::cout << "\n── OTL row loop (CSV → OSL) ──\n";

    std::unique_ptr<otl::CsvTickShaderSink> csv_sink;
    otl::MarketShadingInitOptions init_opts;
    if (output_signals_path && output_signals_path[0]) {
        std::string err;
        csv_sink = std::make_unique<otl::CsvTickShaderSink>(output_signals_path, &err);
        if (!csv_sink->ok()) {
            std::cerr << "OTL_Core: " << err << ": " << output_signals_path << '\n';
            return 1;
        }
        init_opts.output_sink = csv_sink.get();
        std::cout << "OTL_Core: writing signals CSV → " << output_signals_path << '\n';
    }

    int rc = otl::run_manifest_shading(manifest_path, v, init_opts);
    if (rc == 2) {
        std::cout << "(no osl_file in manifest nodes — manifest summary only)\n";
        return 0;
    }
    return rc;
}
