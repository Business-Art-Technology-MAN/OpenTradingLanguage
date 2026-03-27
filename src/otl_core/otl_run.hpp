// SPDX-License-Identifier: BSD-3-Clause

#pragma once

#include "otl_bridge/ManifestLoader.hpp"
#include "otl_market_data.hpp"

#include <OTL/otl_host_io.h>
#include <OTL/otl_market_context.h>

#include <cstddef>
#include <memory>

namespace otl {

/// Owns ShadingSystem, tick series (via IMarketSeriesSource), and per-tick execution.
/// Call `init`, then loop `execute_tick(0 .. row_count()-1)` or use `run_manifest_shading`.
class MarketShadingRun {
public:
    MarketShadingRun();
    ~MarketShadingRun();

    MarketShadingRun(const MarketShadingRun&)            = delete;
    MarketShadingRun& operator=(const MarketShadingRun&) = delete;

    /// 0 = ok, 1 = error, 2 = no OSL node in manifest (nothing to run).
    int init(const char* manifest_path, const ExecutionManifestView& view);

    /// `opts.series_source` null → load CSV from manifest `data_sources` (legacy).
    /// Non-null source must outlive this run. `output_sink` optional per-tick callback.
    int init(const char* manifest_path, const ExecutionManifestView& view,
             const MarketShadingInitOptions& opts);

    /// Same as `init(path, *ctx.view, ctx.io)` then `IRunRecorder::on_init_complete` if set.
    /// `ctx.view` must be non-null and outlive the run.
    int init(const char* manifest_path, const MarketRunContext& ctx);

    size_t row_count() const;
    int execute_tick(size_t tick_index);

    /// Valid after successful `init` (primary surface layer).
    const char* output_layer_id() const;
    const char* output_param_name() const;
    int output_float_components() const;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
    void shutdown_impl();
};

int run_manifest_shading(const char* manifest_path, const ExecutionManifestView& view);

int run_manifest_shading(const char* manifest_path, const ExecutionManifestView& view,
                         const MarketShadingInitOptions& opts);

int run_manifest_shading(const char* manifest_path, const MarketRunContext& ctx);

}  // namespace otl
