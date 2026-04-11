# Risk parity demo: four Yahoo feeds → shaders → portfolio → analytics

End-to-end **Market Lab** story you can run after `pip install -e "marketlab/[feeds]"`:

1. **Load** SPY, TLT, GSG, UUP from Yahoo into feeder CSVs (OTL 3-column: `unix_ts, price, volume`).
2. **Connect** each feed to its own **shader** segment (same `otl_rp_asset_feature.osl` master, four node ids).
3. **Portfolio** host node **concatenates** OTL signal rows whose `layer_id` is one of the four shaders.
4. **Analytics** runs on **`sh_spy`** by default (single return stream). Point `source_node` at **`pf`** only if you understand the mixed time-index semantics (see below).

## Yahoo symbols (ETF proxies)

| Role | Ticker | Note |
|------|--------|------|
| US equities | **SPY** | |
| Long duration | **TLT** | |
| Commodities (GSCI-like) | **GSG** | iShares GSCI Commodity ETF; futures GSCI has no single Yahoo symbol |
| USD (DXY-like) | **UUP** | Invesco DB US Dollar Index Bullish; spot **DXY** is not a Yahoo equity |

Override dates: `START=2015-01-01 ./fetch_yahoo_feeds.sh`

## 1) Feed CSVs (required)

**Shipped samples:** The repo includes small **`data/*_otl.csv`** files (OTL 3-column, `#` comments allowed) so **`OTL_Core` runs without Yahoo**. Replace them with real history when ready.

**Optional — Yahoo:** `fetch_yahoo_feeds.sh` overwrites those four paths.

```bash
cd /path/to/OpenTradingLanguage
chmod +x examples/risk_parity_demo/fetch_yahoo_feeds.sh
./examples/risk_parity_demo/fetch_yahoo_feeds.sh
```

If you see **`could not read file`** for a feed, the path is missing or wrong — use **absolute** paths in the UI or run the fetch script from §1.

**Manifest `execution_order`:** must list **each `feed_*` followed by its `sh_*`**, then **`pf`** and **`viz` last**. If the graph editor reorders ids (e.g. alphabetically), fix the JSON so host nodes are not interleaved between feeds, or OTL may start the wrong segment first and still fail loading CSVs.

## 2) Compile the per-asset shader

From repo root (absolute `-I` avoids `oslc` include quirks in subfolders):

```bash
STDOSL="$(pwd)/src/shaders"
./build/bin/oslc -I"$STDOSL" examples/risk_parity_demo/otl_rp_asset_feature.osl \
  -o examples/risk_parity_demo/otl_rp_asset_feature.oso
```

## 3) Run OTL_Core

Paths in `rp_yahoo_four_manifest.json` are **relative to the manifest’s directory**.

```bash
./build/bin/OTL_Core --manifest examples/risk_parity_demo/rp_yahoo_four_manifest.json \
  --output-signals /tmp/rp_four_signals.csv
```

## 4) Market Lab UI

1. `export OTL_CORE_EXE=/path/to/build/bin/OTL_Core`
2. `cd marketlab/ui && npm run tauri dev`
3. **Backtest** → absolute path to  
   `…/OpenTradingLanguage/examples/risk_parity_demo/rp_yahoo_four_manifest.json`
4. Output CSV path optional; **Run backtest**
5. Select **`viz`** (analytics) in the graph — metrics use **`sh_spy`** (`return_column` **out_0**). Select **`pf`** to edit portfolio params.

Host steps (portfolio artifact, analytics) run in the **Tauri** app after OTL returns; see **[../marketlab/docs/BACKTESTER_E2E.md](../marketlab/docs/BACKTESTER_E2E.md)**.

## How this relates to `examples/risk_parity/`

- **`examples/risk_parity/`** — **one** feed, **four stacked** OSL layers (`out`→`cin`): inverse-vol **weights** on three **synthetic** buckets (pedagogical RP stack).
- **`examples/risk_parity_demo/`** — **four** feeds (four OTL **segments**), **one** layer each, same feature mapping as layer 0 of that stack, then **host portfolio** + **analytics**.

True **multi-asset inverse-covariance / HRP** in one OSL group would need either a **merged multivariate row** product-side or a **host** numerical pass; this demo keeps OTL honest and wires the **graph** you described.

## Analytics `source_node`

- **`sh_spy`** (default): one equity curve from SPY segment **out_0** (log-scale feature, not a simple return — tune `return_column` / shader for your metric).
- **`pf`**: concatenated rows from all four layers — overlapping **tick_index** per segment; use for **inspection**, not naive Sharpe without alignment logic.

To emphasize **risk-parity-style weights** in one graph, keep using **`examples/risk_parity/risk_parity_manifest.json`** on a **single** feed; use **this** demo for **multi-feed orchestration** and portfolio plumbing.
