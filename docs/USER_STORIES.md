# User stories — OTL / Marketlab

## Epic: End-to-end daily equity strategy (Yahoo → Marketlab → OTL)

### Persona

Joe wants to test a strategy on the **S&P 500** (or a proxy such as `^GSPC` / `SPY`, depending on product choice). He will use **daily** data sourced from **Yahoo Finance** in the shape **Date, Open, High, Low, Close, Adj Close, Volume**, roughly **40 years** of history. He prefers a graph-first workflow in **Marketlab**: feeder → adapter → OTL strategy, with strategy code reading **Global Market Variables** by intuitive **aliases** while logs and contracts use **canonical technical names** (`M_*`).

---

### User story

**As** Joe, **I want** a Marketlab graph where I open a **feeder** node (ticker + starting time / range), connect it to a **Yahoo → OTL adapter** node that shapes rows into OTL’s **canonical global market bundle** (with aliases), then connect an **OTL strategy** node that accesses those globals each bar, **so that** I can iterate on strategy logic without reimplementing fetch, field naming, or time-series alignment.

---

### Scenario (happy path)

1. **Feeder node (Marketlab)**  
   - Data source: Yahoo (public daily equity).  
   - Inputs: **ticker**, **start** (and optionally **end**).  
   - Output rows: **Date, Open, High, Low, Close, Adj Close, Volume** for all available history in range (~40y daily ≈ on the order of 10k rows).

2. **Yahoo → OTL adapter node**  
   - Sits between feeder and OTL.  
   - Maps each **calendar day** into the **versioned canonical global struct** (see project spec: M0 / M0-lite daily rules), including **`M_appl_seq`** (e.g. bar index) for deterministic replay.  
   - **Primary price / signal driver (refinement):** Joe may configure the adapter to use **one** of:
     - **Column select:** bind OTL’s primary price field (e.g. `M_entry_px` or documented bar primary) to a **chosen Yahoo column** — **Open, High, Low, Close, Adj Close**, or **Volume** (with clear semantics when volume is selected as the “primary” scalar for downstream nodes).  
     - **Average True Range (ATR):** compute **ATR** from **High, Low, Close** (and prior **Close** for true range), with adapter parameters such as **period** \(n\) and **smoothing** (e.g. Wilder / RMA vs SMA). Expose the result as a **first-class global** (or as a named derived stream documented alongside M0) so the OTL strategy reads it like any other global.  
   - For **daily bar mode**, applies **M0-lite** rules: synthetic `M_md_entry_type` / neutral `M_md_update_action`, and documented sentinels for fields not meaningful for OHLCV (e.g. NBBO bid/ask when not applicable).  
   - **OHLC preservation:** The adapter still supplies **open / high / low / close / adj close / volume** to the global bundle or companion bar fields so strategies that need range or OHLC logic (including **ATR**) are not limited to a single close series.

3. **OTL strategy node**  
   - Joe codes against **Global Market Variables**, using **aliases** in the editor (e.g. `T` for time) with **canonical `M_*` names** in generated metadata and FIX crosswalk docs.  
   - One execution step per **trading day** (one input row).

4. **Run**  
   - Full-history run completes within project SLA; outputs go to the existing sink(s) (e.g. signals CSV, Marketlab panel).

---

### Acceptance criteria

- **AC1 — Feeder:** Given ticker + start (and optional end), feeder yields Yahoo-shaped daily columns for the requested range.  
- **AC2 — Adapter mapping:** Every output row exposes the **canonical global bundle** plus **bar fields** needed for OHLCV strategies; daily semantics and sentinels are documented.  
- **AC3 — Column select:** Joe can pick **which Yahoo column** drives the adapter’s configured **primary scalar** (and that choice is persisted in the graph and reflected in run metadata).  
- **AC4 — ATR:** With **High, Low, Close** available, Joe can enable **ATR** with configurable **period** and **smoothing**; ATR values are aligned per bar and visible to the OTL node as specified in the adapter contract.  
- **AC5 — Aliasing:** Canonical globals resolve under documented **short aliases** without semantic duplication.  
- **AC6 — Isolation:** The OTL node does not depend on Yahoo-specific column names—only on globals the adapter publishes.  
- **AC7 — Reproducibility:** Same ticker, range, column choice, and ATR parameters → identical global sequence and outputs (deterministic `M_appl_seq` / ordering).

---

### Non-goals (this story)

- Intraday FIX, full order book, or order routing.  
- Corporate actions beyond what Yahoo’s **Adj Close** encodes (document as source of truth).

---

### Implementation notes (for engineers)

- **ATR:** True range per bar: \(\max(H-L, |H-C_{prev}|, |L-C_{prev}|)\); **ATR** is typically Wilder smoothing of TR; seed/warm-up behavior for the first \(n\) bars must be specified.  
- **Column vs ATR:** Column select and ATR are **orthogonal**: e.g. primary series = **Adj Close** for returns while **ATR** is a separate global for sizing; or primary = ATR for a volatility-only experiment—adapter UI should make the data contract explicit.
