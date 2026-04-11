// SPDX-License-Identifier: BSD-3-Clause
// OTL — register market-specific closure types for the signal-flow renderer.
//
// Call otl_register_market_closures() after register_closures() (testshade/simplerend)
// so OSL shaders can compose symbolic trade / portfolio intent with closure color Ci.

#pragma once

#include <OSL/oslexec.h>

namespace otl {

/// Register OTL market closures on `shadingsys` (idempotent if called once per instance).
/// IDs are chosen in a high range to avoid colliding with testshade’s built-in closure enum.
void otl_register_market_closures(OSL::ShadingSystem* shadingsys);

/// Optional hook: called at the end of otl_register_market_closures for host-registered types.
using OtlExtraClosureRegistrar = void (*)(OSL::ShadingSystem* shadingsys);

/// Install a global hook (e.g. from main() before MarketShadingRun::init). Pass nullptr to clear.
void otl_set_extra_closure_registrar(OtlExtraClosureRegistrar fn);

OtlExtraClosureRegistrar otl_get_extra_closure_registrar();

}  // namespace otl
