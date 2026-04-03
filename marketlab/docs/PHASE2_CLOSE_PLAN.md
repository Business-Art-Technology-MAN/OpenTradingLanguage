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

**Gaps to close:** optional **adapter Protocol** (single interface), **yfinance test** (optional, mocked), **doc alignment**, **explicit Phase 2 exit** in roadmap after checklist.

---

## 3. Work items (recommended order)

### A. Canonical pipeline audit (code)

- [ ] **Trace all writers** to OTL 3-column files: `yfinance.py`, `csv_adapter.py`, any CLI paths, `scripts/yfinance_to_otl_csv.py`. Confirm each ends at **`write_otl_csv_3col`** or **`write_otl_csv_3col_stream`**.
- [ ] **Refactor** only if duplication is real: e.g. shared helper `rows_to_otl_path(path, rows: Iterable[OtlCsv3Row])` in `otl_csv.py` (optional nicety).
- [ ] **Legacy script:** Ensure `scripts/yfinance_to_otl_csv.py` delegates to `marketlab.feeds` or documents “use `marketlab-feeds`” as primary (no second implementation).

### B. Tests

- [ ] **yfinance:** Add test that does **not** hit the network — e.g. `unittest.mock.patch` on the fetch used by `fetch_yfinance_to_csv`, or a minimal stub DataFrame → assert output lines match OTL shape (3 columns, no header).
- [ ] **normalize:** Add edge case tests if cheap — empty input, missing volume column (already partially handled), wrong date column → clear error.
- [ ] **CI:** Ensure `pip install -e ".[feeds]"` (or pandas) runs the feeds tests in CI if not already.

### C. End-to-end fixture

- [ ] Confirm **`marketlab/testdata/run_fixture_test.sh`** + **`minimal_manifest.json`** + **`minimal_feed.csv`** still document the OTL bar (update script/docs only if paths drifted).
- [ ] Optional: one **Makefile** or **documented one-liner** in FEEDS: “prove Phase 2” = normalize sample + run OTL (can point to existing script).

### D. Documentation

- [ ] **FEEDS.md** — Short “Phase 2 complete” subsection or pointer to this plan’s exit criteria; confirm CLI flags match `cli.py`.
- [ ] **OTL_INTEGRATION.md** — One paragraph: `data_sources` CSV must match **OTL_IO_CONTRACTS**; link **FEEDS** for how to generate.
- [ ] **ROADMAP_LOOKDEV_PIPELINE.md** — When A–D are done, set Phase 2 **Status: exit criteria met** and add an **exit checklist** (mirror Phase 1).

### E. Explicit non-goals (do not block exit)

- Parquet, Feather, FIX, native C++ non-CSV sources.
- Typed Arrow tables as the canonical type (optional future); **OtlCsv3Row** remains the Phase 2 canonical **Python** tick for file materialization.

---

## 4. Verification checklist (before merging “Phase 2 closed”)

- [ ] `pytest marketlab/tests/test_otl_csv.py marketlab/tests/test_csv_adapter.py` pass with `[feeds]` installed.
- [ ] New or updated yfinance test passes without network.
- [ ] `./marketlab/testdata/run_fixture_test.sh` succeeds from repo root (with built `oslc` / `OTL_Core`) — manual or CI job.
- [ ] Roadmap + this doc updated; Phase 2 marked complete.

---

## 5. Owner & estimate

- **Owner:** whoever touches MarketLab Python + docs (same as Phase 1 graph work).
- **Rough size:** **1–3 days** for audit + yfinance mock test + doc/roadmap updates; more if large refactors (avoid unless audit finds real duplication).

---

## See also

- [FEEDS.md](./FEEDS.md) — operator guide  
- [BACKTESTER_E2E.md](./BACKTESTER_E2E.md) — UI → OTL → CSV  
- [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) — Phase 2 section  
