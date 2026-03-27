# OTL I/O contracts (host ↔ shaders)

Stable reference for `TickSample`, shader outputs, and the signals CSV written by `otl::CsvTickShaderSink`. Bump **manifest / IO schema** when changing column layouts.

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
| `tick_index` | Loop index (bar index for OHLCV feeds) |
| `layer_id` | Shader node id from manifest |
| `output_param_name` | Primary OSL output parameter |
| `num_float_components` | Width of `values` (e.g. 8 for multivector) |
| `values` | Valid **only** during `ITickShaderSink::on_tick` |
| `feed_*` | Snapshot of `TickSample` at this tick (`feed_unix_ts`, `feed_price`, …) |

---

## Signals CSV (`CsvTickShaderSink`)

**Header (one line):**

`tick_index,layer_id,output_param_name,feed_unix_ts,feed_price,feed_volume,feed_open_interest,feed_dt,feed_spread,feed_price_ma10,out_0,out_1,...`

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
