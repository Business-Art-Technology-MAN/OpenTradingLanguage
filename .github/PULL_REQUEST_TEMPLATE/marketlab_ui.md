## Description

<!-- What this PR changes in `marketlab/ui/` (Tauri shell, layout, theme, IPC). -->

## Tests

<!-- `cd marketlab/ui && npm run build` — add UI tests when introduced. -->

## Gaffer parity & locality (UI review)

Copy of the acceptance checklist from [`marketlab/docs/UI_GAFFER_PARITY.md`](../../marketlab/docs/UI_GAFFER_PARITY.md) §6. Check items that **this PR** satisfies; leave others for follow-ups.

- [ ] Default window layout matches Gaffer’s **panel balance** (graph dominant; parameters and secondary panels visible without feeling “empty” or “web app”).
- [ ] Dark theme matches **contrast and border** quality (no harsh pure black/white).
- [ ] Node graph **nodes and noodles** read as the same family as Gaffer at a screenshot distance.
- [ ] OSL / log panels use **monospace** and density similar to Gaffer’s editors.
- [ ] No cloud-only UI affordances (see [`marketlab/docs/SECURITY_AND_LOCALITY.md`](../../marketlab/docs/SECURITY_AND_LOCALITY.md)).

## Checklist (project-wide)

- [ ] I have read the [contribution guidelines](../../CONTRIBUTING.md).
- [ ] I have updated the documentation, if applicable (including `marketlab/docs/` when behavior or setup changes).
- [ ] I have ensured that the change is tested somewhere in the testsuite (adding new test cases if necessary), where applicable.
- [ ] My code follows the prevailing code style of this project.
