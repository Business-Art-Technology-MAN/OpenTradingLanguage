// SPDX-License-Identifier: BSD-3-Clause
// Open Trading Language — host I/O contracts for external orchestration (no trading policy).
//
// External services (portfolio UI, databases, schedulers) implement these interfaces to
// feed ticks into OSL and consume per-tick shader outputs. OTL_Core remains responsible
// only for manifest resolution, ShadingSystem execution, and stream binding.

#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace otl {

struct ManifestNode;  // otl_bridge/ManifestLoader.hpp — forward decl for shader stack options

/// One tick of scalar inputs used to populate RenderState, ShaderGlobals, and stream
/// vector3 bindings. Layout is stable for host ↔ OSL bridge code.
struct TickSample {
    float dt            = 1.f;
    float spread        = 0.f;
    float unix_ts       = 0.f;  ///< nonzero → Market Lab 3-col row; drives stream layout
    float price_tick    = 0.f;
    float volume        = 0.f;
    float open_interest = 0.f;
    float price_ma10    = 0.f;
};

/// Primary shader layer output for one tick (flattened floats; layout matches OSL output).
/// `values` is valid only for the duration of ITickShaderSink::on_tick.
/// Feed fields mirror the current `TickSample` so exporters can write one CSV without a
/// second join (position/P&L remain outside OTL).
struct ShaderTickOutput {
    size_t tick_index = 0;
    /// Multi-segment manifests: which feed×strategy segment (0-based).
    size_t segment_index = 0;
    /// `data_sources` key for this segment’s CSV (null for legacy single-segment runs).
    const char* feed_id = nullptr;
    const char* layer_id            = nullptr;
    const char* output_param_name   = nullptr;
    /// Optional manifest `nodes[].params.closure_type` (e.g. alpha_signal, hedge_signal) for post-pass analytics.
    const char* closure_type        = nullptr;
    int num_float_components        = 0;
    const float* values             = nullptr;
    float feed_unix_ts       = 0.f;
    float feed_price         = 0.f;
    float feed_volume        = 0.f;
    float feed_open_interest = 0.f;
    float feed_dt            = 0.f;
    float feed_spread        = 0.f;
    float feed_price_ma10    = 0.f;
};

/// Abstract time series: external code may wrap databases, simulators, or merged feeds.
class IMarketSeriesSource {
public:
    virtual ~IMarketSeriesSource() = default;
    virtual size_t tick_count() const               = 0;
    virtual void tick_at(size_t index, TickSample& out) const = 0;
};

/// Receives each tick’s primary output after ShadingSystem::execute (signals, probes, etc.).
/// Portfolio accounting and persistence stay outside OTL.
class ITickShaderSink {
public:
    virtual ~ITickShaderSink() = default;
    virtual void on_tick(const ShaderTickOutput& out) = 0;
};

/// Optional row store owned by OTL_Core; also used for manifest-relative CSV loading.
class InMemoryMarketSeriesSource final : public IMarketSeriesSource {
public:
    InMemoryMarketSeriesSource() = default;
    explicit InMemoryMarketSeriesSource(std::vector<TickSample> rows)
        : rows_(std::move(rows))
    {
    }

    std::vector<TickSample>& rows() { return rows_; }
    const std::vector<TickSample>& rows() const { return rows_; }

    /// Parses the same CSV shapes as OTL_Core’s CLI path (2-, 3-, 6+ column rows).
    bool load_from_backtest_csv(const std::string& path,
                                std::string* err_msg = nullptr);

    size_t tick_count() const override { return rows_.size(); }

    void tick_at(size_t index, TickSample& out) const override;

private:
    std::vector<TickSample> rows_;
};

/// Pass to MarketShadingRun::init. If `series_source` is null, OTL loads CSV from the
/// manifest `data_sources` entry (legacy CLI behavior). `series_source` must outlive the run.
struct MarketShadingInitOptions {
    const IMarketSeriesSource* series_source = nullptr;
    ITickShaderSink* output_sink             = nullptr;
    /// Multi-segment: manifest `data_sources` key and shader stack (set together).
    const char* segment_feed_id = nullptr;
    /// Legacy single-layer: last OSL node for this segment (used when `segment_shader_layer_count==0`).
    const void* segment_shader_node = nullptr;
    /// Phase 3.5: ordered OSL layers (`ShaderGroup` + `ConnectShaders`); when >0, overrides single
    /// `segment_shader_node` for init (last layer is still exposed via `segment_shader_node` for sinks).
    const ManifestNode* const* segment_shader_layers = nullptr;
    size_t segment_shader_layer_count                = 0;
    /// Index into manifest ``shader_layer_connections`` for positional (no from/to) mode on multi-segment runs.
    size_t segment_shader_connection_offset = 0;
    size_t segment_index = 0;

    /// After builtin + OTL market closures are registered, cast `shadingsys_opaque` to
    /// `OSL::ShadingSystem*` and call `register_closure` for host-specific kernels.
    void (*register_extra_closures)(void* shadingsys_opaque) = nullptr;
};

}  // namespace otl
