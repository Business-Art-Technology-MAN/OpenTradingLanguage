# OTL market closures (signal-flow renderer)

OTL_Core registers **market-specific `closure color` types** after the usual testshade BSDF closures so strategy shaders can treat **Ci** as a **symbolic composition** of signals and portfolio intent (see the “market as a scene” narrative).

## Built-in OTL closures

| Name | Parameters | Role |
|------|------------|------|
| `market_signal` | `vector direction`, `float conviction` | Legacy naming: feature / alpha intent + conviction. |
| `market_portfolio` | `vector weights`, `float risk_budget` | Synthesized weights + risk budget hint. |
| `signal` | `float weight`, `vector direction` | HRP / tree leaf: weight × direction. |
| `hrp_node` | `closure color left`, `closure color right`, `float parity_ratio` | Binary hierarchical combine (nested closure tree). |
| `portfolio_intent` | `closure color final_tree` | Root wrapper over the full symbolic tree. |

Nested closures use the same mechanism as MaterialX **`layer(top, base)`**: parameters are **`ClosureColor*`** in the host registration (`src/otl_core/otl_market_closures.cpp`).

OSL declarations are in **`src/shaders/stdosl.h`** (this fork), next to the other `BUILTIN` closures — the compiler only accepts new `BUILTIN` closures from the standard library file. **`otl_market_closures.oslh`** is a thin include that pulls in `stdosl.h` for discoverability.

## Registering your own closures

1. **Global hook** (before `MarketShadingRun::init`):  
   `otl::otl_set_extra_closure_registrar([](OSL::ShadingSystem* ss){ ... ss->register_closure(...); });`  
   Declared in **`src/include/OTL/otl_market_closures.h`**.

2. **Per-run hook**: set `MarketShadingInitOptions::register_extra_closures` to a function that receives `void*`; cast to `OSL::ShadingSystem*` and call `register_closure` with a **unique integer id** (use a high range, e.g. ≥ **11000**, to avoid colliding with OTL’s ids **10001–10005** and testshade’s low ids).

3. **Layout**: use `ClosureParam` macros from **`OSL/genclosure.h`** and a packed POD struct; mirror the same parameter list in **`stdosl.h`**. For closure-typed parameters use **`CLOSURE_CLOSURE_PARAM`** and struct fields of type **`OSL::ClosureColor*`**.

## OTL_Core outputs

The batch runner still prefers the **first non-closure output** on the **last** shader layer for **signals CSV**. Use **vector/float outputs** for time series; use **Ci** for tooling that walks closure trees or future host exporters.

## IDs

Reserved OTL closure ids: **10001**–**10005** (`market_signal`, `market_portfolio`, `signal`, `hrp_node`, `portfolio_intent`). Do not reuse these ids in custom registrations.
