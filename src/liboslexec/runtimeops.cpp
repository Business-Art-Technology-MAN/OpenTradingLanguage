// Copyright Contributors to the Open Shading Language / Open Trading Language.
// SPDX-License-Identifier: BSD-3-Clause

/////////////////////////////////////////////////////////////////////////
/// \file
///
/// Host shadeops not tied to matrices/closures (OTL geometric algebra, etc.).
///
/////////////////////////////////////////////////////////////////////////

#include "oslexec_pvt.h"

#include <OSL/oslconfig.h>
#include <OTL/otl_ga.h>

OSL_NAMESPACE_BEGIN
namespace pvt {

OSL_SHADEOP OSL_HOSTDEVICE void
osl_wedge_m8m8(void* out_, void* a_, void* b_)
{
    OSL::Dual8& out = *reinterpret_cast<OSL::Dual8*>(out_);
    const OSL::Dual8& a = *reinterpret_cast<const OSL::Dual8*>(a_);
    const OSL::Dual8& b = *reinterpret_cast<const OSL::Dual8*>(b_);
    OTL::wedge_multivector8(out, a, b);
}

OSL_SHADEOP OSL_HOSTDEVICE void
osl_mul_m8m8(void* out_, void* a_, void* b_)
{
    OSL::Dual8& out       = *reinterpret_cast<OSL::Dual8*>(out_);
    const OSL::Dual8& a = *reinterpret_cast<const OSL::Dual8*>(a_);
    const OSL::Dual8& b = *reinterpret_cast<const OSL::Dual8*>(b_);
    OTL::geometric_product_m8m8(out, a, b);
}

OSL_SHADEOP OSL_HOSTDEVICE void
osl_mul_m8m8_ddd(void* out_, void* a_, void* b_)
{
    osl_mul_m8m8(out_, a_, b_);
}

OSL_SHADEOP OSL_HOSTDEVICE void
osl_rotor_ddf(void* out_, void* b_, float angle)
{
    OSL::Dual8& out       = *reinterpret_cast<OSL::Dual8*>(out_);
    const OSL::Dual8& b = *reinterpret_cast<const OSL::Dual8*>(b_);
    OTL::rotor_multivector8(out, b, angle);
}

OSL_SHADEOP OSL_HOSTDEVICE float
osl_dot_fdd(void* a_, void* b_)
{
    const OSL::Dual8& a = *reinterpret_cast<const OSL::Dual8*>(a_);
    const OSL::Dual8& b = *reinterpret_cast<const OSL::Dual8*>(b_);
    return OTL::dot_multivector8(a, b);
}

OSL_SHADEOP OSL_HOSTDEVICE void
osl_meet_m8m8(void* out_, void* a_, void* b_)
{
    OSL::Dual8& out       = *reinterpret_cast<OSL::Dual8*>(out_);
    const OSL::Dual8& a = *reinterpret_cast<const OSL::Dual8*>(a_);
    const OSL::Dual8& b = *reinterpret_cast<const OSL::Dual8*>(b_);
    OTL::meet_m8m8(out, a, b);
}

OSL_SHADEOP OSL_HOSTDEVICE void
osl_join_m8m8(void* out_, void* a_, void* b_)
{
    OSL::Dual8& out       = *reinterpret_cast<OSL::Dual8*>(out_);
    const OSL::Dual8& a = *reinterpret_cast<const OSL::Dual8*>(a_);
    const OSL::Dual8& b = *reinterpret_cast<const OSL::Dual8*>(b_);
    OTL::join_m8m8(out, a, b);
}

}  // namespace pvt
OSL_NAMESPACE_END
