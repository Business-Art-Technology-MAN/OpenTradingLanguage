// SPDX-License-Identifier: BSD-3-Clause

#include "otl_market_renderer.hpp"

#include <cmath>
#include <cstring>

#include <OpenImageIO/typedesc.h>

#include <OSL/oslconfig.h>
#include <OSL/oslexec.h>

#include "render_state.h"

using namespace OSL;

// Same string hashes as testshade simplerend.cpp (OSL interned names from .oso).
namespace RS {
namespace {
namespace Hashes {
#define RS_STRDECL(str, var_name) constexpr OSL::ustringhash var_name(OSL::strhash(str));
#include "../testshade/rs_strdecls.h"
#undef RS_STRDECL
}  // namespace Hashes
}  // namespace
}  // namespace RS

namespace {


bool
otl_is_float_vec3(OIIO::TypeDesc t)
{
    if (t == TypeVector || t == TypePoint || t == TypeNormal)
        return true;
    return t.basetype == OIIO::TypeDesc::FLOAT && t.aggregate == OIIO::TypeDesc::VEC3;
}

bool
otl_is_multivector8(OIIO::TypeDesc t)
{
    // Match OSL multivector / Dual8 userdata (see simplerend otl_rotor / otl_prev_mv).
    if (t == OIIO::TypeDesc(OIIO::TypeDesc::FLOAT, 8))
        return true;
    return t.basetype == OIIO::TypeDesc::FLOAT && t.basevalues() == 8
           && t.aggregate == OIIO::TypeDesc::SCALAR;
}

}  // namespace

void
OTLMarketRenderer::set_stream_vector3(const std::string& stream_id, float x, float y,
                                     float z)
{
    streams_[stream_id] = Vec3(x, y, z);
}

void
OTLMarketRenderer::set_stream_multivector(const std::string& stream_id, const float* mv8)
{
    if (!mv8)
        return;
    std::array<float, 8> a {};
    memcpy(a.data(), mv8, 8 * sizeof(float));
    stream_multivectors_[stream_id] = a;
}

void
OTLMarketRenderer::set_fallback_vector3(const std::string& stream_id, float x, float y,
                                       float z)
{
    fallback_vec3_[stream_id] = Vec3(x, y, z);
}

void
OTLMarketRenderer::set_fallback_multivector(const std::string& stream_id, const float* mv8)
{
    if (!mv8)
        return;
    std::array<float, 8> a {};
    memcpy(a.data(), mv8, 8 * sizeof(float));
    fallback_mv_[stream_id] = a;
}

void
OTLMarketRenderer::clear_fallbacks()
{
    fallback_vec3_.clear();
    fallback_mv_.clear();
}

void
OTLMarketRenderer::clear_streams()
{
    streams_.clear();
    stream_multivectors_.clear();
}

void
OTLMarketRenderer::clear_stream_tick_history()
{
    tick_stream_history_.clear();
}

void
OTLMarketRenderer::record_current_tick_stream(float x, float y, float z)
{
    tick_stream_history_.push_back(Vec3(x, y, z));
}

bool
OTLMarketRenderer::fill_stream_vector3(bool derivatives, ustringhash name, TypeDesc type,
                                       void* val)
{
    if (!otl_is_float_vec3(type))
        return false;
    if (derivatives)
        return false;

    ustring un = ustring_from(name);
    std::string key(un.string());
    auto it = streams_.find(key);
    auto use_vec3 = [&](const Vec3& v) {
        float* f = static_cast<float*>(val);
        f[0]     = v.x;
        f[1]     = v.y;
        f[2]     = v.z;
        return true;
    };
    if (it != streams_.end()) {
        Vec3 v = it->second;
        const bool live_ok = std::isfinite(v.x) && std::isfinite(v.y) && std::isfinite(v.z);
        if (live_ok)
            return use_vec3(v);
        auto fb = fallback_vec3_.find(key);
        if (fb != fallback_vec3_.end())
            return use_vec3(fb->second);
        return use_vec3(v);
    }
    auto fb = fallback_vec3_.find(key);
    if (fb != fallback_vec3_.end())
        return use_vec3(fb->second);
    return false;
}

bool
OTLMarketRenderer::fill_stream_multivector(bool derivatives, ustringhash name, TypeDesc type,
                                           void* val)
{
    if (!otl_is_multivector8(type))
        return false;
    if (derivatives)
        return false;

    ustring un = ustring_from(name);
    std::string key(un.string());
    auto all_finite = [](const std::array<float, 8>& a) {
        for (float x : a) {
            if (!std::isfinite(x))
                return false;
        }
        return true;
    };
    auto write = [&](const std::array<float, 8>& a) {
        memcpy(val, a.data(), 8 * sizeof(float));
        return true;
    };

    auto it = stream_multivectors_.find(key);
    auto fb = fallback_mv_.find(key);
    if (it != stream_multivectors_.end() && all_finite(it->second))
        return write(it->second);
    if (it != stream_multivectors_.end() && fb != fallback_mv_.end())
        return write(fb->second);
    if (it != stream_multivectors_.end())
        return write(it->second);
    if (fb != fallback_mv_.end())
        return write(fb->second);
    return false;
}

bool
OTLMarketRenderer::get_array_attribute(ShaderGlobals* sg, bool derivatives,
                                       ustringhash object, TypeDesc type,
                                       ustringhash name, int index, void* val)
{
    // getattribute("otl:offset", k, vector): k<0 looks k ticks into the past (same vec3 layout
    // as feed streams: unix_ts, close, volume or legacy row layout). History is recorded after
    // each tick completes; during tick T only ticks 0..T-1 are visible.
    // Note: index is often -1 for "previous tick" — do not require index != -1 here.
    if (!derivatives && object.empty() && name == RS::Hashes::otl_offset
        && otl_is_float_vec3(type)) {
        // Use OTL tick index from RenderState — OSL repurposes sg.shade_index for
        // output buffer layout (see ShadingContext::execute_init).
        int tick_row = sg->shade_index;
        if (sg->renderstate) {
            auto* rs = static_cast<RenderState*>(sg->renderstate);
            tick_row = rs->otl_tick_index;
        }
        const long long target = static_cast<long long>(tick_row)
                                 + static_cast<long long>(index);
        if (target < 0)
            return false;
        const auto ti = static_cast<size_t>(target);
        if (ti >= tick_stream_history_.size())
            return false;
        const Vec3& v = tick_stream_history_[ti];
        float* f = static_cast<float*>(val);
        f[0]     = v.x;
        f[1]     = v.y;
        f[2]     = v.z;
        return true;
    }

    if (object.empty() && index == -1) {
        if (fill_stream_vector3(derivatives, name, type, val))
            return true;
        if (fill_stream_multivector(derivatives, name, type, val))
            return true;
    }
    return OSL::SimpleRenderer::get_array_attribute(sg, derivatives, object, type, name,
                                                    index, val);
}

bool
OTLMarketRenderer::get_userdata(bool derivatives, ustringhash name, TypeDesc type,
                                ShaderGlobals* sg, void* val)
{
    if (fill_stream_vector3(derivatives, name, type, val))
        return true;
    if (fill_stream_multivector(derivatives, name, type, val))
        return true;
    return OSL::SimpleRenderer::get_userdata(derivatives, name, type, sg, val);
}
