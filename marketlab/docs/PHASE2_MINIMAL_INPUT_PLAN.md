# Phase 2 close — minimal-input execution plan

**Executed:** repository work completed per this runbook (tests + docs + roadmap); optional **manual** `run_fixture_test.sh` remains for maintainers with a local OTL build.

Use this when you want the work **finished without back-and-forth**. Product scope is **already fixed** in [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) (CSV-only; Parquet/FIX later) and [PHASE2_CLOSE_PLAN.md](./PHASE2_CLOSE_PLAN.md). **No new feature decisions** are required to execute this plan.

---

## Defaults (do not ask — use these)

| Topic | Decision |
|-------|----------|
| Scope | CSV feed files only; OTL 3-column, no header ([OTL_IO_CONTRACTS.md](../../docs/OTL_IO_CONTRACTS.md)). |
| yfinance test | **Mock** the network; no live Yahoo calls in CI. |
| Refactors | **Minimal** — only extract helpers if an audit finds duplicated write logic. |
| Legacy `scripts/yfinance_to_otl_csv.py` | Prefer **import + call** `marketlab.feeds` or print deprecation + exit code 2 pointing to `marketlab-feeds` — **no** second CSV writer implementation. |
| CI | If `marketlab` tests are not in CI yet, **skip** adding global CI in this pass; only ensure **local** `pytest` passes with `pip install -e ".[feeds]"`. (CI can be a follow-up ticket.) |

---

## What you need to do (short)

1. **Optional:** After the implementer opens a PR, run **`./marketlab/testdata/run_fixture_test.sh`** from the repo root **once** (needs local `oslc` + `OTL_Core` build). This is the only manual smoke test; skip if you trust CI/tests only.  
2. **Review / merge** the PR when green.

You do **not** need to pick formats, APIs, or roadmap scope — those are set above.

---

## Execution order (implementer checklist)

Do these **in order**. Stop only on failing tests or missing files (fix forward; don’t escalate unless the repo is broken).

1. **Audit** — Grep for `write_otl_csv`, `write_otl_csv_3col`, and file writes in `marketlab/feeds/`, `marketlab/feeds/cli.py`, `scripts/yfinance_to_otl_csv.py`. Confirm each OTL feed file ends on the canonical writer.  
2. **Legacy script** — Wire or deprecate per defaults table.  
3. **Test: yfinance** — Add `tests/test_yfinance_feed.py` (or extend `test_csv_adapter`’s package) with **mocked** `yfinance` / `pandas` path so **no network**. Assert: N rows, 3 columns, no header line.  
4. **Test: normalize** — Add one test for **wrong `date_column`** → `KeyError` or clear error (if not already).  
5. **Fixture** — `read_file` + `run_fixture_test.sh` paths: fix only if broken.  
6. **Docs** — `FEEDS.md`: one paragraph “Phase 2 exit = canonical CSV pipeline + tests above.” `OTL_INTEGRATION.md`: one paragraph linking FEEDS + OTL_IO_CONTRACTS for `data_sources`.  
7. **Roadmap** — [ROADMAP_LOOKDEV_PIPELINE.md](./ROADMAP_LOOKDEV_PIPELINE.md) Phase 2: set **Status: exit criteria met** and add exit checklist `[x]` items (mirror Phase 1).  
8. **PHASE2_CLOSE_PLAN.md** — Check off sections **A–D** verification boxes as completed.

---

## Done when

- `pytest marketlab/tests/` passes with **`pip install -e ".[feeds]"`**.  
- New yfinance test passes **offline**.  
- Roadmap Phase 2 marked **met**; [PHASE2_CLOSE_PLAN.md](./PHASE2_CLOSE_PLAN.md) checklists updated.

---

## See also

- [PHASE2_CLOSE_PLAN.md](./PHASE2_CLOSE_PLAN.md) — full detail and rationale  
- [FEEDS.md](./FEEDS.md) — operator commands  
