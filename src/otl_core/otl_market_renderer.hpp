// SPDX-License-Identifier: BSD-3-Clause
// OTL_Core — RendererServices extension: bind manifest stream_id → vector3 per CSV row.

#pragma once

#include <string>
#include <unordered_map>

#include <OpenImageIO/typedesc.h>

#include <OSL/oslconfig.h>

#include "otl_market_data.hpp"
#include "simplerend.h"

/// Extends testshade `OSL::SimpleRenderer` so `getattribute("upstream__socket", vector)`
/// resolves to the current feed row (Market Lab stream_id). OSL routes attribute lookups
/// with empty object name through `get_userdata`; we also override `get_array_attribute`
/// so the same stream ids resolve consistently.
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

    void clear_streams() { streams_.clear(); }

private:
    /// Return true if `name` matches a bound stream and `type` is a float vec3 OSL expects.
    bool fill_stream_vector3(bool derivatives, OSL::ustringhash name, OIIO::TypeDesc type,
                             void* val);

    otl::MarketDataRow current_row_ {};
    std::unordered_map<std::string, OSL::Vec3> streams_;
};

