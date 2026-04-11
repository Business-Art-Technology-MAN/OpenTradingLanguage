// SPDX-License-Identifier: BSD-3-Clause
// OTL_Core — RendererServices extension: bind manifest stream_id → vector3 per CSV row.

#pragma once

#include <array>
#include <string>
#include <unordered_map>
#include <vector>

#include <OpenImageIO/typedesc.h>

#include <OSL/oslconfig.h>

#include "otl_market_data.hpp"
#include "simplerend.h"

/// Extends testshade `OSL::SimpleRenderer` so `getattribute("upstream__socket", vector)`
/// resolves to the current feed row (Market Lab stream_id). OSL routes attribute lookups
/// with empty object name through `get_userdata`; we also override `get_array_attribute`
/// so the same stream ids resolve consistently.
///
/// Optional manifest `fallback_vector` / `fallback_multivector` provide geometric priors when
/// live stream data are absent or invalid (NaN/Inf).
class OTLMarketRenderer final : public OSL::SimpleRenderer {
public:
    OTLMarketRenderer() = default;

    bool get_array_attribute(OSL::ShaderGlobals* sg, bool derivatives,
                             OSL::ustringhash object, OIIO::TypeDesc type,
                             OSL::ustringhash name, int index, void* val) override;

    bool get_userdata(bool derivatives, OSL::ustringhash name, OIIO::TypeDesc type,
                      OSL::ShaderGlobals* sg, void* val) override;

    /// Latest CSV row (for debugging / optional host queries).
    void set_current_row(const otl::MarketDataRow& row) { current_row_ = row; }
    const otl::MarketDataRow& current_row() const { return current_row_; }

    /// Set the vector3 bound to `stream_id` (e.g. `corn_data_feeder__output`).
    void set_stream_vector3(const std::string& stream_id, float x, float y, float z);

    /// Live multivector (8 floats) for `getattribute(stream_id, multivector)`.
    void set_stream_multivector(const std::string& stream_id, const float* mv8);

    void clear_streams();

    void set_fallback_vector3(const std::string& stream_id, float x, float y, float z);
    void set_fallback_multivector(const std::string& stream_id, const float* mv8);
    void clear_fallbacks();

    /// Per-tick primary feed vec3 (unix_ts/close/volume or legacy layout) for ``getattribute("otl:offset", k, vec)``.
    void clear_stream_tick_history();
    void record_current_tick_stream(float x, float y, float z);

private:
    bool fill_stream_vector3(bool derivatives, OSL::ustringhash name, OIIO::TypeDesc type,
                             void* val);
    bool fill_stream_multivector(bool derivatives, OSL::ustringhash name, OIIO::TypeDesc type,
                                 void* val);

    otl::MarketDataRow current_row_ {};
    std::unordered_map<std::string, OSL::Vec3> streams_;
    std::unordered_map<std::string, std::array<float, 8>> stream_multivectors_;
    std::unordered_map<std::string, OSL::Vec3> fallback_vec3_;
    std::unordered_map<std::string, std::array<float, 8>> fallback_mv_;
    /// After tick ``t`` completes, contains vec3 for ticks ``0..t`` (size ``t+1``). Used during tick ``t+1`` for negative offsets.
    std::vector<OSL::Vec3> tick_stream_history_;
};
