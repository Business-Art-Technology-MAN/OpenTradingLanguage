// Open Trading Language — market execution model (host / C++ documentation)
// SPDX-License-Identifier: BSD-3-Clause
//
// OTL reuses the OSL shader entry point and group linkage: `strategy` and
// `market` are lexical aliases for `shader` in the compiler, so node graphs,
// `.oso` linking, and parameter sockets stay compatible with existing tooling.
//
// Multivector-typed layer outputs connect like any other output parameter; the
// host links child layers into parent groups. When layers are merged into one
// optimized shader group, LLVM can inline callees and fuse 8-wide math across
// the portfolio (same mechanism as multi-layer OSL groups).
//
// Execution context: the host fills `ShaderGlobals` (and batched varying
// blocks) before `ShadingSystem::execute`. Market-oriented builtins:
//   `index`  — tick/bar index (aliases `shade_index` in IR)
//   `dt`     — time delta (aliases `dtime`)
//   `spread` — bid/ask or friction scalar (`ShaderGlobals::spread`)
//
// Chart mapping: reuse `u` / `v` as price / volume when sampling OSL signal
// nodes; optional `#define`s are provided in `stdosl.h` for shaders.

#pragma once

#include <OSL/oslconfig.h>

// Host ↔ shader I/O contracts (tick feeds, per-tick outputs) for external orchestration:
//   #include <OTL/otl_host_io.h>

namespace OTL {

/// Opaque documentation typedef for a strategy instance in a host graph.
using StrategyLayerRef = void*;

/// Multivector outputs use the same `Dual8` / `multivector` representation as
/// the GA core; connect them as typed outputs to parent inputs so the
/// compiler does not scalar-promote.

}  // namespace OTL
