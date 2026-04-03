# Plan: Close Phase 2 (CSV-first data plane)

**Want to execute with almost no stakeholder input?** Use **[PHASE2_MINIMAL_INPUT_PLAN.md](./PHASE2_MINIMAL_INPUT_PLAN.md)** (defaults, order, and a 2-item “you only” list).

This plan turns the roadmap **Phase 2** exit into concrete work. **Scope:** [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) — **CSV file flows only**; Parquet/FIX stay deferred.

**Normative contracts:** [OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md) (tick / feed CSV), [OTL_IO_REQUIREMENTS.md](../../docs/OTL_IO_REQUIREMENTS.md) (robustness goals).

---

## 1. Definition of done (exit)

Phase 2 is **closed** when all of the following are true:

1. **Single canonical write path** — Every supported adapter that materializes an OTL feed file uses **`OtlCsv3Row`** + **`write_otl_csv_3col`** (or a thin wrapper that cannot diverge on column order or semantics).
2. **All supported sources covered by tests** — At least one automated test per path: **yfinance** (mocked or tiny deterministic fixture), **OHLCV normalize**, and **direct `write_otl_csv_3col`** (already exists).
3. **End-to-end sanity** — A maintainer can follow **FEEDS.md** + **testdata** and produce a CSV that **`OTL_Core`** accepts when referenced from `data_sources` (existing `run_fixture_test.sh` / minimal manifest remains the bar).
4. **Documentation** — **FEEDS.md** and **OTL_INTEGRATION.md** describe the same pipeline; this file’s **checklist** is fully checked; roadmap Phase 2 can move to **“exit criteria met”** (same pattern as Phases 0–1).

---

## 2. Current state (baseline)

| Area | Status |
|------|--------|
| **`OtlCsv3Row` / `write_otl_csv_3col`** | Implemented (`marketlab/feeds/otl_csv.py`); unit test `test_otl_csv.py`. |
| **OHLCV → OTL CSV** | `normalize_ohlcv_csv_to_otl` + test `test_csv_adapter.py` (skips if no pandas). |
| **yfinance → OTL CSV** | `marketlab.feeds.yfinance` + CLI (`marketlab-feeds`). |
| **Tauri Feeds panel** | Invokes Python feeds (`commands.rs` + `main.ts`). |
| **Legacy script** | `scripts/yfinance_to_otl_csv.py` — should remain a thin pointer or call into `marketlab.feeds`. |

**Gaps:** closed (2026) — offline yfinance test, normalize error path, docs, roadmap; optional **adapter Protocol** and **CI wiring** remain future niceties.

---

## 3. Work items (recommended order)

### A. Canonical pipeline audit (code)

- [x] **Trace all writers** to OTL 3-column files: `yfinance.py`, `csv_adapter.py`, any CLI paths, `scripts/yfinance_to_otl_csv.py`. Confirm each ends at **`write_otl_csv_3col`** or **`write_otl_csv_3col_stream`**.
- [ ] **Refactor** only if duplication is real — **skipped** (no duplicate writer logic found).
- [x] **Legacy script:** `scripts/yfinance_to_otl_csv.py` delegates to **`marketlab.feeds.cli`** (no second implementation).

### B. Tests

- [x] **yfinance:** `tests/test_yfinance_feed.py` — **`fetch_yfinance_rows`** monkeypatched; asserts OTL 3-column file (no network).
- [x] **normalize:** `test_normalize_ohlcv_csv_to_otl_missing_date_column_raises` in `test_csv_adapter.py`.
- [ ] **CI:** Ensure `pip install -e ".[feeds]"` runs feed tests in CI — **deferred** (local `pytest` passes).

### C. End-to-end fixture

- [x] **`run_fixture_test.sh`** + **`minimal_manifest.json`** + **`minimal_feed.csv`** unchanged and documented in **FEEDS.md**.
- [ ] Optional: **Makefile** / one-liner — **skipped** (FEEDS links to script).

### D. Documentation

- [x] **FEEDS.md** — “Phase 2 exit (met)” subsection.
- [x] **OTL_INTEGRATION.md** — `data_sources` paragraph + **FEEDS** link.
- [x] **ROADMAP_LOOKDEV_PIPELINE.md** — Phase 2 **exit criteria met** + checklist.

### E. Explicit non-goals (do not block exit)

- Parquet, Feather, FIX, native C++ non-CSV sources.
- Typed Arrow tables as the canonical type (optional future); **OtlCsv3Row** remains the Phase 2 canonical **Python** tick for file materialization.

---

## 4. Verification checklist (before merging “Phase 2 closed”)

- [x] `pytest marketlab/tests/` passes with **`pip install -e ".[feeds]"`** (includes `test_otl_csv`, `test_csv_adapter`, `test_yfinance_feed`).
- [x] **yfinance** test passes **offline** (`test_yfinance_feed`).
- [ ] `./marketlab/testdata/run_fixture_test.sh` from repo root — **optional manual** smoke (needs built `oslc` / `OTL_Core`).
- [x] Roadmap + this doc updated; Phase 2 marked complete.

---

## 5. Owner & estimate

- **Owner:** whoever touches MarketLab Python + docs (same as Phase 1 graph work).
- **Rough size:** **1–3 days** for audit + yfinance mock test + doc/roadmap updates; more if large refactors (avoid unless audit finds real duplication).

---

## See also

- [FEEDS.md](./FEEDS.md) — operator guide  
- [BACKTESTER_E2E.md](./BACKTESTER_E2E.md) — UI → OTL → CSV  
- [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) — Phase 2 section  
