# OTL I/O contracts (host ↔ shaders)

Stable reference for `TickSample`, shader outputs, and the signals CSV written by `otl::CsvTickShaderSink`. Bump **manifest / IO schema** when changing column layouts.

**Requirements and design rationale** (positional vs labeled data, execution vs analysis, robustness): **[OTL_IO_REQUIREMENTS.md](./OTL_IO_REQUIREMENTS.md)**.

---

## `otl::TickSample` (feed plane → execution)

| Field | Type | Meaning |
|-------|------|--------|
| `dt` | float | Bar / step length (seconds or model units); maps to `ShaderGlobals::dtime` |
| `spread` | float | Bid/ask or friction; maps to `ShaderGlobals::spread` |
| `unix_ts` | float | If **nonzero**, stream `vector3` layout is `(unix_ts, close, volume)` for Market Lab |
| `price_tick` | float | Close / last price |
| `volume` | float | Volume |
| `open_interest` | float | Open interest (futures); zero if N/A |
| `price_ma10` | float | Optional moving average; defaults often equal `price_tick` |

---

## `otl::ShaderTickOutput` (execution → persistence)

| Field | Meaning |
|-------|--------|
| `tick_index` | Loop index within the current feed×strategy segment |
| `segment_index` | Which segment (0-based) for multi-feed / multi-strategy manifests |
| `feed_id` | `data_sources` key for the CSV driving this segment |
| `layer_id` | Shader node id from manifest |
| `output_param_name` | Primary OSL output parameter |
| `closure_type` | Optional tag from manifest `nodes[].params.closure_type` (e.g. `alpha_signal`, `hedge_signal`) for post-pass analytics |
| `num_float_components` | Width of `values` (e.g. 8 for multivector) |
| `values` | Valid **only** during `ITickShaderSink::on_tick` |
| `feed_*` | Snapshot of `TickSample` at this tick (`feed_unix_ts`, `feed_price`, …) |

---

## `getattribute_bindings` fallbacks

Bindings may include **`fallback_vector`** (`[x,y,z]`) and/or **`fallback_multivector`** (eight floats, Dual8 layout). **`OTLMarketRenderer`** uses them as geometric priors when live tick data are absent or non-finite, so `getattribute` does not yield NaNs. Parsed in **`src/otl_bridge/ManifestLoader.cpp`**.

---

## Signals CSV (`CsvTickShaderSink`)

**Header (one line):**

`tick_index,segment_index,feed_id,layer_id,output_param_name,closure_type,feed_unix_ts,feed_price,feed_volume,feed_open_interest,feed_dt,feed_spread,feed_price_ma10,out_0,out_1,...`

Multi-segment manifests use `execution_order` like `feed_a, strat_a, feed_b, strat_b` (each **feed** starts a new segment; the **last** shader node with `osl_file` in that block is the strategy for that feed). Downstream tools concatenate or aggregate by `segment_index` / `feed_id` for portfolio-style workflows.

**CLI:** `OTL_Core --manifest <path.json> --output-signals <path.csv>`

Position / P&L are **not** included; they are **post-processed** in Python or another host.

---

## `otl::MarketRunContext`

Groups `execution manifest view` + `MarketShadingInitOptions` + optional `IRunRecorder`. Use `MarketShadingRun::init(manifest_path, ctx)` so embedders avoid threading many parameters.

---

## `AlignmentEngine` (MVP)

`alignment_inner_join_index(primary, secondary, out, require_equal_length)` — validates two `IMarketSeriesSource` and fills `AlignedFrame.primary_ticks` with `min(N_a, N_b)` rows from **primary**. Wall-clock union and forward-fill are **future** work.

---

## Upstream

Open Shading Language is developed at [AcademySoftwareFoundation/OpenShadingLanguage](https://github.com/AcademySoftwareFoundation/OpenShadingLanguage). OTL extends it with GA and this host stack.
