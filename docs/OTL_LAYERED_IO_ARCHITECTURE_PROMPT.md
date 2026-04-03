# Agent prompt: Layered market I/O for Open Trading Language (OTL)

Use this document as the **single specification** for designing and implementing market data ingress, strategy execution, and persistence around the existing OTL / OSL stack. **Do not** move exchange connectors or databases into OSL `RendererServices`; keep those in **host-side** layers.

**Product-level I/O requirements** (positional vs labeled data, execution vs analysis): **[OTL_IO_REQUIREMENTS.md](./OTL_IO_REQUIREMENTS.md)**.

---

## 1. Context

- **OTL** extends **Open Shading Language** with Geometric Algebra (`OTL/otl_ga`, multivector execution) and a tick-based host (`OTL_Core`, `MarketShadingRun`).
- **Strategy shaders** are `.osl` → `.oso`; the graph is described by an **ExecutionManifest** JSON (`otl_bridge/ManifestLoader.hpp`, Python `graph_engine.manifest`).
- **Today:** `IMarketSeriesSource`, `ITickShaderSink`, `InMemoryMarketSeriesSource`, `CsvTickShaderSink`, and CLI `--output-signals` exist as a thin I/O spine (`src/include/OTL/otl_host_io.h`, `otl_csv_sink.*`, `otl_run.*`).

**Goal:** A **clear, testable layered architecture** for **any** feed type (CSV, Parquet, SQL, REST/WebSocket exchange APIs) and **any** persistence (CSV, Parquet, JSONL, DB, message bus) without entangling adapters with LLVM JIT or `RendererServices`.

---

## 2. Design principles

1. **Separation of concerns**
   - **Feed plane:** I/O, authentication, rate limits, parsing → produces **canonical ticks** or **aligned frames**.
   - **Execution plane:** `ShadingSystem::execute`, stream binding, GA host state → **no network I/O** on the hot path unless explicitly scoped and measured.
   - **Persistence plane:** append-only or batch **sinks** for signals, logs, run metadata.

2. **OSL `RendererServices` stays narrow**  
   Subclass `SimpleRenderer` / `OTLMarketRenderer` for **`getattribute`**, optional **texture**-like lookups from **host-prepared** buffers. **Do not** embed DB connection pools or exchange HTTP clients inside `RendererServices`.

3. **Single canonical tick type**  
   Reuse and extend **`otl::TickSample`** (or a renamed `MarketTick`) as the **only** scalar input passed into the run loop. Multi-instrument → struct-of-arrays or a **facade** source (see §4).

4. **Versioned contracts**  
   Manifest JSON, tick layout, and signals CSV columns must be **documented** and **bumpable** (schema version field in manifest or run metadata).

5. **Trading policy stays out of OTL**  
   Position sizing, P&L, risk limits belong in **host** or **post-process** on exported signals—not inside `ShaderGlobals` unless you expose a deliberate, documented hook.

---

## 3. Target layers (logical)

```
┌─────────────────────────────────────────────────────────────┐
│ Persistence: ITickShaderSink, IRunRecorder, exporters       │
│  (CSV, Parquet, JSONL, DB, Kafka — pluggable)              │
└────────────────────────────▲────────────────────────────────┘
                             │ ShaderTickOutput + metadata
┌────────────────────────────┴────────────────────────────────┐
│ Execution: OTLMarketRenderer + MarketShadingRun             │
│  (tick loop, bind streams, ShadingSystem::execute)        │
└────────────────────────────▲────────────────────────────────┘
                             │ TickSample / AlignedFrame
┌────────────────────────────┴────────────────────────────────┐
│ Alignment (optional): multi-instrument, calendar, gaps     │
└────────────────────────────▲────────────────────────────────┘
                             │ normalized rows
┌────────────────────────────┴────────────────────────────────┐
│ Feed plane: IMarketFeed / adapters                         │
│  CsvFeed, ParquetFeed, SqlFeed, ExchangeRestFeed, etc.     │
└─────────────────────────────────────────────────────────────┘
```

---

## 4. Interfaces to define or extend

### 4.1 Feed plane

- **`IMarketSeriesSource`** (existing): `tick_count()`, `tick_at(i, TickSample&)`.  
  **Extend** with:
  - **`IMultiInstrumentSeriesSource`** (or `AlignedFrameSource`): one `step_index` → `N` instruments × `TickSample` (or columns), **aligned** on a master clock.
  - **`MarketDataSession`**: lifecycle — `open()`, `rewind()`, `seek` (if replay), `close()`; optional **instrument list** and **timezone/session** metadata.

- **Adapters** (separate compilation units or libraries):
  - `CsvMarketFeed` — wraps `InMemoryMarketSeriesSource::load_from_backtest_csv` or streaming.
  - `ParquetFeed`, `SqlTimeSeriesFeed`, `ExchangeRestFeed`, `ExchangeWsFeed` — each maps **external** data to **`TickSample`** (or multi-column frame).

### 4.2 Alignment (host-only)

- **`AlignmentPolicy`**: enum or strategy — union timestamps, forward-fill, left join on master clock.
- **`AlignmentEngine`**: inputs = multiple `IMarketSeriesSource` or raw tables; output = **`AlignedFrame`** (timestamp + per-instrument `TickSample`).

### 4.3 Execution context

- **`MarketRunContext`** (new struct, host C++):
  - `ExecutionManifestView` or path to manifest.
  - Primary `IMarketSeriesSource*` **or** `IMultiInstrumentSeriesSource*` + **binding map** (instrument id → `stream_id` prefix for `getattribute`).
  - `std::vector<ITickShaderSink*>` or single sink.
  - Optional: `IRunRecorder*` (manifest hash, data fingerprint, git SHA).

- **`MarketShadingRun::init`** should accept **`MarketRunContext`** (or evolve current `MarketShadingInitOptions` toward this) so **callers** don’t thread 10 parameters.

### 4.4 Persistence plane

- **`ITickShaderSink`** (existing): keep; ensure **`ShaderTickOutput`** includes **feed snapshot** fields (already added: `feed_*`).
- **`IRunRecorder`**: start/end run, paths written, exit code, errors.
- Optional: **`IBarSink`** / **`IEventSink`** if you split **bar** vs **tick** events later.

---

## 5. Manifest and Python (Market Lab)

- **`data_sources`** (node id → path) remains the **default** for CSV-backed runs.
- **Extend** manifest (optional, versioned) with e.g.:
  - `data_bindings`: `feed_id` → `{ "type": "csv|parquet|sql|...", "uri": "...", "options": {} }`
  - `io_schema_version`: integer

- **Python** (`graph_engine`): emit new fields only when UI selects non-CSV feeds; **C++** `ManifestLoader` must parse optional blocks **without breaking** old manifests.

---

## 6. Standard market feeds (yfinance and similar)

Retail and research workflows often pull **daily or intraday OHLCV** from free or low-cost APIs. **yfinance** ([`yfinance`](https://github.com/ranaroussi/yfinance)) is the de facto Python choice for Yahoo Finance–style history; treat it as a **reference pattern** for any “standard market feed” adapter—not something to embed in C++ OTL.

### 6.1 Placement in the layered architecture

| Layer | Responsibility |
|--------|------------------|
| **Python feed adapter** | Call `yfinance.download()` (or `Ticker.history`), handle errors/rate limits, normalize to a **DataFrame** or in-memory table. |
| **Normalizer** | Map columns → **`TickSample`** fields **or** OTL’s **CSV ingest shapes** (see §6.3). Write a **file** or stream rows to a **thin C++ driver** only if needed. |
| **OTL execution** | Unchanged: reads **`IMarketSeriesSource`** or manifest-relative CSV; **never** imports `yfinance`. |

**Expectation:** the first supported “non-file” path in Market Lab is often **Python downloads → temp CSV / Parquet** next to the manifest, then `OTL_Core --manifest …` as today. A native **C++ HTTP** adapter is optional and not required for yfinance parity.

### 6.2 Behavioral expectations (document in adapter README)

1. **Symbol semantics**  
   - Strings like `AAPL`, `BTC-USD`, `^GSPC` are **vendor-specific**. The adapter must store **resolved symbol + provider** in run metadata (`IRunRecorder`), not silently change meaning.

2. **Intervals and bars**  
   - yfinance: `interval` (`1d`, `1h`, `15m`, …) maps to **one row per bar** in OTL’s tick loop (each “tick” = one bar). Document that OTL’s **`shade_index`** is **bar index**, not necessarily exchange tick time.

3. **Timestamps**  
   - Use **UTC** for `feed_unix_ts` when serializing (epoch seconds or ms—**pick one** and document). pandas timezone-aware indices must be **converted explicitly**; never rely on ambiguous local machine TZ.

4. **Price column for strategies**  
   - Default mapping: **Adjusted close** vs **raw close** must be **explicit** (`auto_adjust`, `back_adjust`, or raw OHLC). GA / P&L tests should pin one policy per run and record it in metadata.

5. **Volume and corporate actions**  
   - Split/dividend handling differs by `auto_adjust`. If `feed_volume` is pre-split or not, **document** it. Do not mix adjusted prices with unadjusted volume without labeling.

6. **Survivorship and lookahead**  
   - Point-in-time universes are **not** provided by naive yfinance pulls. If backtests require PIT constituents, that is a **data product** above this prompt—call out as limitation.

7. **Rate limits and ToS**  
   - Yahoo/yfinance are **unofficial**; throttle requests, cache responses, and warn users that **live trading** may need licensed vendor feeds.

### 6.3 Column mapping to OTL `TickSample` / CSV

OTL’s loader and `TickSample` support at least:

- **3-column Market Lab row:** `unix_ts`, `price` (→ `price_tick`), `volume`  
- **6+ column extended row:** index + `dt`, `price`, `volume`, `open_interest`, `spread`, optional `price_ma10`

**Suggested mapping from a typical yfinance OHLCV frame:**

| Source | Target (`TickSample` / CSV) |
|--------|-----------------------------|
| Index (Datetime) | `feed_unix_ts` (epoch float) |
| `Close` (or chosen adjusted close) | `price_tick` |
| `Volume` | `volume` |
| `Open`, `High`, `Low` | Optional: extra CSV columns **only if** manifest/shader expects them—otherwise extend `TickSample` in a **versioned** way or pack into `params` / secondary streams. |
| N/A | `open_interest` → `0` if not applicable (equities) |
| Bar length in seconds (derived) | `dt` (e.g. 86400 for daily) |
| Spread model | `spread` → `0` or an estimated half-spread from **policy** (not from yfinance by default) |

Export a **normalized CSV** that `InMemoryMarketSeriesSource::load_from_backtest_csv` already accepts, **or** add a dedicated **`YfinanceCsvEmitter`** that writes the 3- or 6-column shape explicitly.

### 6.4 Similar “standard feeds” (same adapter contract)

Implementations should follow the **same normalization + metadata** rules:

- **pandas-datareader** (Stooq, FRED, etc.)  
- **CSV exports** from broker portals (explicit column mapping tables)  
- **Parquet** datasets (Kaggle, vendor files) with a **schema manifest** sidecar

### 6.5 Success criteria (feeds)

- [ ] One **documented** Python path: `symbol + interval + date range` → normalized CSV/Parquet → successful `OTL_Core` run.  
- [ ] Run metadata records **provider, symbol, interval, adjustment policy, timezone**.  
- [ ] Golden test: small **fixed** yfinance snapshot (checked-in Parquet/CSV **fixture**, not live network in CI) → byte-stable or row-count-stable pipeline.

---

## 7. Implementation order (suggested)

1. **Document** current `TickSample`, `ShaderTickOutput`, CSV header (one page in `docs/`).
2. Introduce **`MarketRunContext`** (C++) as a thin wrapper over existing `init` options.
3. Add **`AlignmentEngine`** + unit tests (golden CSV fixtures).
4. Add **one** non-CSV adapter (e.g. **Parquet** or **SQLite**) behind the same `IMarketSeriesSource` to prove the seam.
5. **Optional:** `IMultiInstrumentSeriesSource` + manifest binding map for multi-stream shaders.
6. **Persistence:** add **`ParquetTickShaderSink`** or a **JSONL** sink; keep **CSV** as default.
7. **Feeds:** add **`YfinanceNormalizer`** (or equivalent) in the **Python** host that writes OTL-compatible CSV + run metadata; optional checked-in **fixtures** for CI (no live Yahoo in default CI).

---

## 8. Success criteria

- [ ] No exchange or SQL **includes** in `otl_market_renderer.cpp` / `SimpleRenderer` subclasses.
- [ ] New feed type = **new adapter** + tests, **no change** to `llvm_gen` / GA core.
- [ ] Same `OTL_Core` binary can run **CSV manifest path** and **injected** `IMarketSeriesSource` in embedded tests.
- [ ] One **integration test**: manifest + two CSVs + alignment → **signals CSV** with stable column order.
- [ ] Market Lab can point to a **URI** in manifest (future) without forking OSL.
- [ ] **yfinance (or fixture) → normalized CSV → OTL** documented and tested once.

---

## 9. Non-goals (for this prompt)

- Implementing broker execution, live order routing, or tax reporting.
- Replacing OSL `RendererServices` with a generic “data OS” — keep **host** adapters instead.

---

## 10. File references (existing)

| Area | Path |
|------|------|
| Tick / sink contracts | `src/include/OTL/otl_host_io.h` |
| CSV sink | `src/include/OTL/otl_csv_sink.h`, `src/otl_core/otl_csv_sink.cpp` |
| Run loop | `src/otl_core/otl_run.hpp`, `src/otl_core/otl_run.cpp` |
| Stream renderer | `src/otl_core/otl_market_renderer.*` |
| Manifest | `src/otl_bridge/ManifestLoader.hpp` |
| GA | `src/include/OTL/otl_ga.h`, `liboslexec` integration |

---

## 11. Deliverable for the agent

Produce a **design note** (one file) + **incremental PRs** that:

1. Add **`MarketRunContext`** (or equivalent) with minimal churn to `MarketShadingRun::init`.
2. Stub **`AlignmentEngine`** + tests.
3. Stub **one** additional feed adapter behind `IMarketSeriesSource`.
4. Update **README / docs** so external teams (Python UI) know the contract.
5. Add a **Python** normalization path for **yfinance** (or equivalent) per §6, with **offline fixtures** for tests.

---

*This prompt is intentionally implementation-agnostic; choose concrete types and namespaces to match the existing OTL codebase style.*

---

## 12. Implementation status (OpenTradingLanguage fork)

See **[OTL_IMPLEMENTATION_STATUS.md](./OTL_IMPLEMENTATION_STATUS.md)** and **[OTL_IO_CONTRACTS.md](./OTL_IO_CONTRACTS.md)** for what is landed vs planned.

Upstream OSL: [AcademySoftwareFoundation/OpenShadingLanguage](https://github.com/AcademySoftwareFoundation/OpenShadingLanguage).
