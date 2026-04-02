# MarketLab

**MarketLab** is the authoring environment for Open Trading Language (OTL) strategies: a **node graph + code** workflow inspired by DCC **look development** (see [Gaffer](https://www.gafferhq.org/documentation/) and similar tools), adapted for **market models**, **OSL “market shaders”**, and **backtests**.

The **desktop UI** targets **Gaffer-like layout and visual style** (dockable panels, dark theme, node graph chrome) using a **[Tauri](https://tauri.app/)** shell—see [`docs/UI_GAFFER_PARITY.md`](docs/UI_GAFFER_PARITY.md). **Confidential, local-first** operation is a requirement—see [`docs/SECURITY_AND_LOCALITY.md`](docs/SECURITY_AND_LOCALITY.md).

This repository directory is the home for:

- **Product docs** — lookdev workflow (`docs/LOOKDEV_WORKFLOW.md`), **UI parity** (`docs/UI_GAFFER_PARITY.md`), **security & locality** (`docs/SECURITY_AND_LOCALITY.md`).
- **Host integration** — how MarketLab talks to `OTL_Core`, manifests, and signals CSV (`docs/OTL_INTEGRATION.md`).
- **Python package** (`src/marketlab`) — manifest model, future graph engine, and backtest orchestration.

The OTL compiler and execution engine remain in the parent **OpenTradingLanguage** tree (`OTL_Core`, `oslc`, `ManifestLoader`).

## Quick start (developers)

```bash
cd marketlab
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
python -c "from marketlab.manifest import ExecutionManifest; print(ExecutionManifest(strategy_name='demo', version='1', execution_order=[], nodes=[]))"
```

Set `OTL_CORE_EXE` to your built `OTL_Core` binary when running backtests (see `docs/OTL_INTEGRATION.md`).

## Layout

| Path | Purpose |
|------|---------|
| `docs/LOOKDEV_WORKFLOW.md` | Feature pillars and user-facing workflow (Gaffer-inspired). |
| `docs/UI_GAFFER_PARITY.md` | Layout and style parity with Gaffer; Tauri front-end spec. |
| `docs/SECURITY_AND_LOCALITY.md` | Confidential model dev; local-first and Tauri security notes. |
| `docs/OTL_INTEGRATION.md` | Subprocess, env vars, manifest JSON, CSV outputs. |
| `src/marketlab/` | Python package: manifest schema, future graph and runners. |

## License

Align with the parent OpenTradingLanguage project (BSD-3-Clause where applicable).
