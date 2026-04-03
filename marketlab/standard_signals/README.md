# Standard OTL signal shaders

Small **surface** shaders with a **`vector out`** output for OTL pipelines that use `--output-signals` (CSV columns `out_0`, `out_1`, `out_2`).

## Compile

From the repository root, this project’s `oslc` resolves `stdosl.h` without a manual `-I` (see note below if you use `-I`).

```bash
build/bin/oslc marketlab/standard_signals/otls_ma_cross.osl -o marketlab/standard_signals/otls_ma_cross.oso
build/bin/oslc marketlab/standard_signals/otls_bollinger.osl -o marketlab/standard_signals/otls_bollinger.oso
build/bin/oslc marketlab/standard_signals/otls_rsi.osl -o marketlab/standard_signals/otls_rsi.oso
```

**Include path quirk:** If you pass `-I`, relative paths are resolved from the **shader file’s directory**, not the repo root. From the repo root you can use:

```bash
build/bin/oslc -I../../src/shaders marketlab/standard_signals/otls_ma_cross.osl -o marketlab/standard_signals/otls_ma_cross.oso
```

or an absolute `-I` to `src/shaders`.

## Feeds and attributes

| Shader | Needs `otl_price_tick` | Needs `otl_price_ma10` | Needs `otl_prev_mv` |
|--------|------------------------|--------------------------|---------------------|
| `otls_ma_cross` | yes | yes | yes |
| `otls_bollinger` | yes | yes | no |
| `otls_rsi` | yes | no | yes |

Ensure your CSV / host feed exposes **`otl_price_ma10`** where the shader uses it.

## Output semantics

- **`otls_ma_cross`:** `out.x` = crossover impulse (−1 / 0 / +1), `out.y` = price, `out.z` = MA10.
- **`otls_bollinger`:** `out.x` = %B-style proxy in [0, 1], `out.y` = mid (MA10), `out.z` = price. Bands are a **proxy** (see shader comments), not full rolling stddev in OSL alone.
- **`otls_rsi`:** `out.x` = RSI / 100, `out.y` = price, `out.z` = one-bar change. **Single-bar** proxy; classic N-period RSI needs host history or offline post-processing.

## Manifest `params` vs OSL tuning

In OTL_Core, manifest **`nodes[].params`** are used for **stream bindings** (e.g. `bind_stream`), not as generic OSL **uniform** parameters. Tuning numeric constants (e.g. Bollinger width, RSI period) is done in the shader source (`#define` / literals) unless the host is extended to pass uniforms.
