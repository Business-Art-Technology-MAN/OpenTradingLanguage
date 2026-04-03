# Market data feeds (CSV + yfinance)

**Roadmap scope:** Phase 2 focuses on **CSV file flows** into OTL `data_sources` (yfinance + OHLCV normalization). **Parquet / FIX** and other formats are **deferred** until that baseline is solid — see **[ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md)** Phase 2.

OTL_Core ingests **backtest CSV** via `otl::InMemoryMarketSeriesSource::load_from_backtest_csv` — see **[OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)** in the parent repo for `TickSample` fields.

The **`marketlab.feeds`** package produces the **3-column** shape the loader accepts **without a header**:

```text
unix_ts,price_tick,volume
```

Each line is: **UTC epoch seconds (float)**, **last/close price**, **volume**.

### Phase 2 exit (CSV data plane — met)

The **canonical** materialization path is **`OtlCsv3Row`** + **`write_otl_csv_3col`** (`marketlab/feeds/otl_csv.py`). **yfinance** and **OHLCV normalize** both end there; **`scripts/yfinance_to_otl_csv.py`** delegates to **`marketlab.feeds.cli`**. Tests: `tests/test_otl_csv.py`, `tests/test_csv_adapter.py`, `tests/test_yfinance_feed.py` (offline yfinance path). End-to-end OTL smoke: **`marketlab/testdata/run_fixture_test.sh`**. Details: **[PHASE2_CLOSE_PLAN.md](./PHASE2_CLOSE_PLAN.md)**.

---

## Install (optional adapters)

```bash
cd marketlab
pip install -e ".[feeds]"
```

This pulls **pandas** and **yfinance**. Core `marketlab` stays dependency-light; `feeds` is optional.

---

## yfinance → OTL CSV

Download history and write a file you can point `data_sources` at in your manifest (path **relative to the manifest** is best).

```bash
# CLI (entry point)
marketlab-feeds yfinance AAPL -o ./aapl_otl.csv --start 2020-01-01

# Or module form
python -m marketlab.feeds yfinance BTC-USD --interval 1d -o /tmp/btc_otl.csv
```

Flags:

| Flag | Meaning |
|------|--------|
| `--interval` | e.g. `1d`, `1h` (yfinance) |
| `--start` / `--end` | `YYYY-MM-DD` |
| `--auto-adjust` | Use adjusted close |

**Python API:**

```python
from pathlib import Path
from marketlab.feeds.yfinance import fetch_yfinance_to_csv

n = fetch_yfinance_to_csv("MSFT", Path("msft_otl.csv"), start="2019-01-01")
```

---

## Normalize an existing OHLCV CSV

Broker or Yahoo **export** files often have `Date,Open,High,Low,Close,Volume`. Convert to OTL 3-column:

```bash
marketlab-feeds normalize ./download.csv -o ./feed_otl.csv --date-column Date --price-column Close --volume-column Volume
```

**Python API:**

```python
from marketlab.feeds.csv_adapter import normalize_ohlcv_csv_to_otl

normalize_ohlcv_csv_to_otl("in.csv", "out_otl.csv", date_column="Date")
```

---

## Wire into a manifest

1. Place the generated OTL CSV next to your `manifest.json` (or use an absolute path in `data_sources`).
2. Set `data_sources` to map a feed id → filename, e.g. `"corn_data_feeder": "aapl_otl.csv"`.
3. Ensure `execution_order` and `getattribute_bindings` / `params` match your shader (see [OTL_INTEGRATION.md](./OTL_INTEGRATION.md)).
4. Run **`OTL_Core`** or **MarketLab → Run backtest**.

---

## Desktop (MarketLab Tauri)

You can run the same flows from the app’s left **Feeds** column (no terminal required):

- **Yahoo Finance** — symbol, interval, optional start/end, auto-adjust → choose an output path and **Save to file & fetch…**
- **Normalize CSV** — input file, output path, date/price/volume columns → **Normalize**

The UI invokes `python -m marketlab.feeds …` with the same flags as the CLI. Setup:

1. **`OTL_CORE_EXE`** must point at your `OTL_Core` binary when you launch MarketLab (the app uses it to locate the repo and, when present, sets **`PYTHONPATH`** to `…/marketlab/src` so an editable checkout works without `pip install`).
2. Install optional deps: `cd marketlab && pip install -e ".[feeds]"` (pandas + yfinance).
3. **`MARKETLAB_PYTHON`** (optional) — full path to the interpreter to use instead of auto-detection (`python3` or `marketlab/.venv` next to the OTL tree inferred from `OTL_CORE_EXE`).

If Python or imports fail, error messages include the same install hint as **`feeds_python_hint`** in the backend.

---

## Limitations and ethics

- **yfinance** uses unofficial Yahoo endpoints — fine for **research**; production may need a licensed vendor.
- **Survivorship, splits, timezone** — treat pulls as **convenience**; validate for your strategy.
- **Rate limits** — cache CSVs; avoid hammering Yahoo in CI.

---

## See also

- Root script (legacy pointer): `scripts/yfinance_to_otl_csv.py` — prefer **`marketlab-feeds`** or **`python -m marketlab.feeds`**.
- [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) — Phase 2 data plane (**CSV-first**; Parquet/FIX deferred).
- [OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md) — I/O robustness and execution vs analysis semantics.
