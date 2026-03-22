// SPDX-License-Identifier: BSD-3-Clause

#include "otl_market_renderer.hpp"

#include <cstring>

#include <OpenImageIO/typedesc.h>

#include <OSL/oslconfig.h>

using namespace OSL;

namespace {

bool
otl_is_float_vec3(OIIO::TypeDesc t)
{
    if (t == TypeVector || t == TypePoint || t == TypeNormal)
        return true;
    return t.basetype == OIIO::TypeDesc::FLOAT && t.aggregate == OIIO::TypeDesc::VEC3;
}

}  // namespace

void
OTLMarketRenderer::set_stream_vector3(const std::string& stream_id, float x, float y,
                                     float z)
{
    streams_[stream_id] = Vec3(x, y, z);
}

bool
OTLMarketRenderer::fill_stream_vector3(bool derivatives, ustringhash name, TypeDesc type,
                                       void* val)
{
    if (!otl_is_float_vec3(type))
        return false;

    ustring un = ustring_from(name);
    std::string key(un.string());
    auto it = streams_.find(key);
    if (it == streams_.end())
        return false;

    if (derivatives) {
        // Per-tick market streams are constants; let the base renderer handle derivs.
        return false;
    }

    Vec3 v   = it->second;
    float* f = static_cast<float*>(val);
    f[0]     = v.x;
    f[1]     = v.y;
    f[2]     = v.z;
    return true;
}

bool
OTLMarketRenderer::get_array_attribute(ShaderGlobals* sg, bool derivatives,
                                         ustringhash object, TypeDesc type,
                                         ustringhash name, int index, void* val)
{
    if (object.empty() && index == -1
        && fill_stream_vector3(derivatives, name, type, val))
        return true;
    return OSL::SimpleRenderer::get_array_attribute(sg, derivatives, object, type, name,
                                                    index, val);
}

bool
OTLMarketRenderer::get_userdata(bool derivatives, ustringhash name, TypeDesc type,
                                ShaderGlobals* sg, void* val)
{
    if (fill_stream_vector3(derivatives, name, type, val))
        return true;
    return OSL::SimpleRenderer::get_userdata(derivatives, name, type, sg, val);
}
