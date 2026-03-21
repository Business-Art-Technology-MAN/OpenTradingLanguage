// SPDX-License-Identifier: BSD-3-Clause
// Open Trading Language — GA “market sensor” helpers for OSL strategies.
//
// In the teststrategy / testshade backtest harness, `otl_rotor`, `otl_energy`,
// and `otl_friction` are populated from C++ (`OTL::get_market_rotor`, etc. in
// `include/OTL/otl_ga.h`) so results match the host lift. The wrappers below read
// those attributes when present; arguments are kept for API parity with the C++
// header.

#ifndef OTL_GA_OSL_INCLUDED
#    define OTL_GA_OSL_INCLUDED

#    include "stdosl.h"

multivector
get_market_rotor(multivector a, multivector b)
{
    multivector R;
    getattribute("otl_rotor", R);
    return R;
}

float
get_market_friction(multivector a, multivector b)
{
    float f = 0.0;
    getattribute("otl_friction", f);
    return f;
}

float
get_manifold_volume(multivector state)
{
    float e = 0.0;
    getattribute("otl_energy", e);
    return e;
}

#endif
