// SPDX-License-Identifier: BSD-3-Clause

#pragma once

#include "otl_bridge/ManifestLoader.hpp"
#include "otl_market_data.hpp"

#include <cstddef>
#include <memory>

namespace otl {

/// Owns ShadingSystem, CSV series, and per-tick execution. Call `init`, then loop
/// `execute_tick(0 .. row_count()-1)` from `main.cpp` (or use `run_manifest_shading`).
class MarketShadingRun {
public:
    MarketShadingRun();
    ~MarketShadingRun();

    MarketShadingRun(const MarketShadingRun&)            = delete;
    MarketShadingRun& operator=(const MarketShadingRun&) = delete;

    /// 0 = ok, 1 = error, 2 = no OSL node in manifest (nothing to run).
    int init(const char* manifest_path, const ExecutionManifestView& view);
    size_t row_count() const;
    int execute_tick(size_t tick_index);

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
    void shutdown_impl();
};

/// Convenience: `init` + full row loop (same as explicit loop in main).
int run_manifest_shading(const char* manifest_path, const ExecutionManifestView& view);

}  // namespace otl
