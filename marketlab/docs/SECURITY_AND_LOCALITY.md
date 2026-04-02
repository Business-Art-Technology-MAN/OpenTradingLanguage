# Security and locality (confidential model development)

MarketLab is aimed at **highly confidential** strategy and model work. The product posture is **local-first**: data and logic stay on the user’s machine unless **you** explicitly move them elsewhere.

The recommended desktop shell is **[Tauri](https://tauri.app/)** (see [UI_GAFFER_PARITY.md](./UI_GAFFER_PARITY.md)). This document states **what to guarantee** in implementation and operations.

---

## 1. Locality (default)

| Principle | Practice |
|-----------|----------|
| **No required cloud** | Authoring, graph editing, `oslc`, and `OTL_Core` runs work **offline**. No account, sync, or API is required for core workflows. |
| **Paths stay local** | Manifests, `.osl`, CSV feeds, and signal outputs reference **filesystem paths** chosen by the user. Do not silently upload paths or file contents. |
| **Process boundaries** | Run `OTL_Core` and compilers as **local subprocesses** (as in [OTL_INTEGRATION.md](./OTL_INTEGRATION.md)). Logs and stderr remain on disk or in-memory in the app. |
| **Optional remote feeds** | If you later add REST/WebSocket data, treat it as an **explicit** data source with user configuration—not a default telemetry channel. |

---

## 2. Confidentiality

| Risk | Mitigation |
|------|------------|
| **Accidental exfiltration** | Disable or do not ship **crash reporters**, **analytics**, **update channels**, and **online license checks** that phone home by default. If you add opt-in updates, document exactly what is sent. |
| **Secrets in repos** | Never commit API keys, broker credentials, or internal paths. Use **environment variables** or OS **keychain/credential manager** for any future live-feed credentials. |
| **Clipboard / screen** | Document for users that OS-level screenshot and clipboard policies are outside the app; for maximum control, run on **dedicated hardware** or **VMs** with corporate policy. |
| **Backups** | User-controlled: encrypted disks, air-gapped machines, or policy-driven backup tools—not MarketLab uploading to a vendor cloud. |

---

## 3. Tauri-specific notes

- **No bundled Chromium** in the default Tauri model (uses the **system webview**), which reduces third-party surface area versus Electron for many deployments.
- **Rust backend** should only expose **explicit** IPC commands (read file, run OTL, save manifest). Avoid generic “fetch arbitrary URL” APIs from the UI unless gated for known endpoints.
- **Content Security Policy** in the webview: default-deny **remote** script/style unless you intentionally allow a documented integration.
- **Code signing** (Windows/macOS): sign release binaries per your org’s policy so users can trust the binary; signing does not imply cloud use.

---

## 4. Air-gapped and locked-down environments

- Support **fully offline** installs: vendored OTL binaries, local Python optional, no mandatory download on first launch.
- Document **`OTL_CORE_EXE`** and paths so automation can run **headless** without the UI (CI on isolated runners, or batch jobs on secure hosts).

---

## 5. What this document does not solve

- **Organizational policy** (NDA, clean room, classification) is yours to define.
- **Host compromise** (malware, keyloggers) is outside application scope; standard endpoint security still applies.

---

## 6. Related docs

- [OTL_INTEGRATION.md](./OTL_INTEGRATION.md) — subprocess contract, env vars, CSV outputs  
- [UI_GAFFER_PARITY.md](./UI_GAFFER_PARITY.md) — Tauri + Gaffer-like UI targets
