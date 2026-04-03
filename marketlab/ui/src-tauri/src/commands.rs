//! OTL_Core subprocess — see `marketlab/docs/OTL_INTEGRATION.md`.
//! Python feed tools (`marketlab.feeds`) — see `marketlab/docs/FEEDS.md`.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OtlBacktestResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// Reads `OTL_CORE_EXE` for UI display (empty if unset).
#[tauri::command]
pub fn otl_core_exe_status() -> String {
    std::env::var("OTL_CORE_EXE").unwrap_or_default()
}

/// Runs `OTL_Core --manifest <path> [--output-signals <csv>]`.
#[tauri::command]
pub fn run_otl_backtest(
    manifest_path: String,
    output_signals_path: Option<String>,
) -> Result<OtlBacktestResult, String> {
    let exe = std::env::var("OTL_CORE_EXE").map_err(|_| {
        "OTL_CORE_EXE is not set. Set it to the OTL_Core binary path before starting MarketLab."
            .to_string()
    })?;

    let manifest_path = manifest_path.trim();
    if manifest_path.is_empty() {
        return Err("Manifest path is empty.".to_string());
    }

    // Resolve to an absolute path so OTL_Core can open the file even when the UI's cwd
    // is `marketlab/ui` (relative paths like `testdata/...` would otherwise fail).
    let manifest_abs = std::fs::canonicalize(manifest_path).map_err(|e| {
        format!(
            "Manifest path not found or not accessible: {manifest_path}\n\
             ({e}).\n\
             Use a full absolute path (e.g. /home/you/.../minimal_manifest.json), or a path \
             relative to the directory where you started `npm run tauri dev`."
        )
    })?;

    let mut cmd = std::process::Command::new(&exe);
    // Run with cwd = manifest directory so OTL_Core's `searchpath:shader` matches CLI runs
    // from that folder (avoids injecting `marketlab/ui/src-tauri` from the Tauri process cwd).
    if let Some(manifest_dir) = manifest_abs.parent() {
        cmd.current_dir(manifest_dir);
    }
    cmd.arg("--manifest").arg(manifest_abs.as_os_str());
    if let Some(p) = output_signals_path {
        let p = p.trim();
        if !p.is_empty() {
            // Do not canonicalize — path may not exist until OTL_Core creates it.
            cmd.arg("--output-signals").arg(p);
        }
    }

    let out = cmd
        .output()
        .map_err(|e| format!("Failed to spawn OTL_Core ({exe}): {e}"))?;

    Ok(OtlBacktestResult {
        exit_code: out.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SignalsCsvPreview {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub resolved_path: String,
    pub truncated: bool,
}

fn split_csv_line(line: &str) -> Vec<String> {
    line.split(',')
        .map(|s| s.trim().to_string())
        .collect()
}

/// Resolve output CSV path the same way OTL_Core does when cwd is the manifest directory:
/// absolute paths as-is; relative paths relative to the manifest’s folder.
fn resolve_signals_csv_path(manifest_abs: &Path, output_raw: &str) -> PathBuf {
    let p = Path::new(output_raw.trim());
    if p.is_absolute() {
        return p.to_path_buf();
    }
    manifest_abs
        .parent()
        .map(|dir| dir.join(p))
        .unwrap_or_else(|| p.to_path_buf())
}

/// Resolve a path relative to the manifest file’s directory (same rules as OTL_Core and
/// `read_signals_csv_preview`). Used by the UI so manifest-relative paths are not resolved
/// against the Tauri process cwd (`src-tauri`).
#[tauri::command]
pub fn resolve_manifest_sibling_path(
    manifest_path: String,
    relative_path: String,
) -> Result<String, String> {
    let manifest_path = manifest_path.trim();
    let relative_path = relative_path.trim();
    if manifest_path.is_empty() {
        return Err("Manifest path is empty.".to_string());
    }
    if relative_path.is_empty() {
        return Err("Relative path is empty.".to_string());
    }
    let manifest_abs = std::fs::canonicalize(manifest_path).map_err(|e| {
        format!("Could not resolve manifest path {manifest_path}: {e}")
    })?;
    let resolved = resolve_signals_csv_path(&manifest_abs, relative_path);
    Ok(resolved.to_string_lossy().to_string())
}

/// Read the first `max_rows` data rows (after header) from a signals CSV.
#[tauri::command]
pub fn read_signals_csv_preview(
    manifest_path: String,
    output_signals_path: String,
    max_rows: Option<u32>,
) -> Result<SignalsCsvPreview, String> {
    let manifest_path = manifest_path.trim();
    let output_signals_path = output_signals_path.trim();
    if manifest_path.is_empty() || output_signals_path.is_empty() {
        return Err("Manifest path and output CSV path are required.".to_string());
    }

    let manifest_abs = std::fs::canonicalize(manifest_path).map_err(|e| {
        format!("Could not resolve manifest path {manifest_path}: {e}")
    })?;

    let cap = max_rows.unwrap_or(50).max(1).min(500) as usize;

    let resolved = resolve_signals_csv_path(&manifest_abs, output_signals_path);
    let path = std::fs::canonicalize(&resolved).map_err(|_| {
        format!(
            "Signals CSV not found at {} (resolved from manifest dir + output path). \
             Run backtest with this output path, or create the file.",
            resolved.display()
        )
    })?;

    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("Could not read {}: {e}", path.display()))?;

    let lines: Vec<String> = text
        .lines()
        .map(|s| s.trim_end_matches('\r').to_string())
        .filter(|s| !s.is_empty())
        .collect();

    if lines.is_empty() {
        return Ok(SignalsCsvPreview {
            headers: vec![],
            rows: vec![],
            resolved_path: path.display().to_string(),
            truncated: false,
        });
    }

    let headers = split_csv_line(&lines[0]);
    let data_line_count = lines.len().saturating_sub(1);
    let take = cap.min(data_line_count);
    let truncated = data_line_count > take;

    let mut rows: Vec<Vec<String>> = Vec::with_capacity(take);
    for line in lines.iter().skip(1).take(take) {
        rows.push(split_csv_line(line));
    }

    Ok(SignalsCsvPreview {
        headers,
        rows,
        resolved_path: path.display().to_string(),
        truncated,
    })
}

/// Max UTF-8 text size for shader read/write (local editor only).
const MAX_SHADER_TEXT_BYTES: usize = 4 * 1024 * 1024;

/// Read a UTF-8 text file (`.osl`, `.otl`, etc.).
#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("Path is empty.".to_string());
    }
    let p = std::fs::canonicalize(path).map_err(|e| format!("Could not resolve path: {e}"))?;
    let meta = std::fs::metadata(&p).map_err(|e| format!("Could not read metadata: {e}"))?;
    if meta.len() as usize > MAX_SHADER_TEXT_BYTES {
        return Err(format!(
            "File too large (max {} MiB)",
            MAX_SHADER_TEXT_BYTES / (1024 * 1024)
        ));
    }
    std::fs::read_to_string(&p).map_err(|e| format!("Could not read {}: {e}", p.display()))
}

/// Write UTF-8 text (creates or overwrites the file).
#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    if contents.len() > MAX_SHADER_TEXT_BYTES {
        return Err(format!(
            "Content too large (max {} MiB)",
            MAX_SHADER_TEXT_BYTES / (1024 * 1024)
        ));
    }
    let path = path.trim();
    if path.is_empty() {
        return Err("Path is empty.".to_string());
    }
    let p = Path::new(path);
    if let Some(parent) = p.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            std::fs::create_dir_all(parent).map_err(|e| {
                format!(
                    "Could not create parent directory {}: {e}",
                    parent.display()
                )
            })?;
        }
    }
    std::fs::write(p, contents.as_bytes())
        .map_err(|e| format!("Could not write {}: {e}", p.display()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OslCompileResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub oso_path: String,
}

fn find_oslc_exe() -> Result<PathBuf, String> {
    if let Ok(p) = std::env::var("OSLC_EXE") {
        let pb = PathBuf::from(p.trim());
        if pb.exists() {
            return Ok(pb);
        }
        return Err(format!("OSLC_EXE does not exist: {}", pb.display()));
    }
    if let Ok(otl) = std::env::var("OTL_CORE_EXE") {
        let otl = Path::new(otl.trim());
        if let Some(bin) = otl.parent() {
            let cand = bin.join(if cfg!(windows) { "oslc.exe" } else { "oslc" });
            if cand.exists() {
                return Ok(cand);
            }
        }
    }
    Ok(PathBuf::from(if cfg!(windows) {
        "oslc.exe"
    } else {
        "oslc"
    }))
}

fn find_osl_include_dir() -> Result<PathBuf, String> {
    if let Ok(p) = std::env::var("OSL_INCLUDE_DIR") {
        let pb = PathBuf::from(p.trim());
        if pb.is_dir() {
            return Ok(pb);
        }
        return Err(format!("OSL_INCLUDE_DIR is not a directory: {}", pb.display()));
    }
    if let Ok(otl) = std::env::var("OTL_CORE_EXE") {
        let otl = Path::new(otl.trim());
        if let Some(repo) = otl.parent().and_then(|x| x.parent()).and_then(|x| x.parent()) {
            let cand = repo.join("src/shaders");
            if cand.join("stdosl.h").exists() {
                return Ok(cand);
            }
        }
    }
    Err(
        "Could not find OSL headers (stdosl.h). Set OSL_INCLUDE_DIR to the directory containing stdosl.h \
         (e.g. …/OpenTradingLanguage/src/shaders), or set OTL_CORE_EXE to …/build/bin/OTL_Core."
            .to_string(),
    )
}

/// Run `oslc -I<include> <file.osl> -o <file.oso>` after save.
#[tauri::command]
pub fn compile_osl_shader(osl_source_path: String) -> Result<OslCompileResult, String> {
    let osl = Path::new(osl_source_path.trim());
    if osl.as_os_str().is_empty() {
        return Err("Shader path is empty.".to_string());
    }
    let osl_abs = std::fs::canonicalize(osl).map_err(|e| format!("Could not resolve path: {e}"))?;
    let ext = osl_abs
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "osl" && ext != "otl" {
        return Err("compile_osl_shader only runs for .osl or .otl files.".to_string());
    }

    let oslc = find_oslc_exe()?;
    let include = find_osl_include_dir()?;
    if !include.join("stdosl.h").exists() {
        return Err(format!(
            "stdosl.h not found under {} — fix OSL_INCLUDE_DIR",
            include.display()
        ));
    }

    let oso = osl_abs.with_extension("oso");
    let mut cmd = std::process::Command::new(&oslc);
    cmd.arg("-I").arg(&include);
    cmd.arg(&osl_abs);
    cmd.arg("-o").arg(&oso);
    if let Some(dir) = osl_abs.parent() {
        cmd.current_dir(dir);
    }

    let out = cmd
        .output()
        .map_err(|e| format!("Failed to run oslc ({:?}): {e}", oslc))?;

    Ok(OslCompileResult {
        exit_code: out.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
        oso_path: oso.display().to_string(),
    })
}

// --- Python `marketlab.feeds` (yfinance + CSV normalize) ---

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedsToolResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// Python interpreter used for `python -m marketlab.feeds …`.
/// Prefer `MARKETLAB_PYTHON`, else `marketlab/.venv` next to OTL repo root from `OTL_CORE_EXE`, else `python3`.
fn python_for_feeds() -> PathBuf {
    if let Ok(p) = std::env::var("MARKETLAB_PYTHON") {
        return PathBuf::from(p.trim());
    }
    if let Ok(otl) = std::env::var("OTL_CORE_EXE") {
        let otl = Path::new(otl.trim());
        if let Some(repo) = otl.parent().and_then(|x| x.parent()).and_then(|x| x.parent()) {
            let cand = repo
                .join("marketlab")
                .join(".venv")
                .join("bin")
                .join(if cfg!(windows) {
                    "python.exe"
                } else {
                    "python"
                });
            if cand.exists() {
                return cand;
            }
        }
    }
    PathBuf::from(if cfg!(windows) {
        "python"
    } else {
        "python3"
    })
}

/// If `OTL_CORE_EXE` points at `…/build/bin/OTL_Core`, set `PYTHONPATH=…/marketlab/src` when that tree exists (editable install without pip).
fn maybe_pythonpath_for_marketlab_src() -> Option<PathBuf> {
    let otl = std::env::var("OTL_CORE_EXE").ok()?;
    let otl = Path::new(otl.trim());
    let repo = otl.parent()?.parent()?.parent()?;
    let src = repo.join("marketlab").join("src");
    if src.join("marketlab").join("__init__.py").exists() {
        Some(src)
    } else {
        None
    }
}

#[tauri::command]
pub fn feeds_python_hint() -> String {
    let py = python_for_feeds();
    format!(
        "Using {} for marketlab.feeds (set MARKETLAB_PYTHON to override). Install: cd marketlab && pip install -e \".[feeds]\"",
        py.display()
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchYfinanceArgs {
    pub symbol: String,
    pub output_path: String,
    pub interval: Option<String>,
    pub start: Option<String>,
    pub end: Option<String>,
    pub auto_adjust: Option<bool>,
}

/// Run `python -m marketlab.feeds yfinance … -o <path>`.
#[tauri::command]
pub fn fetch_yfinance_feed(args: FetchYfinanceArgs) -> Result<FeedsToolResult, String> {
    let py = python_for_feeds();
    let sym = args.symbol.trim();
    let out = args.output_path.trim();
    if sym.is_empty() || out.is_empty() {
        return Err("Symbol and output path are required.".to_string());
    }

    let mut cmd = std::process::Command::new(&py);
    cmd.arg("-m").arg("marketlab.feeds").arg("yfinance").arg(sym).arg("-o").arg(out);
    if let Some(i) = args.interval.as_ref().filter(|s| !s.is_empty()) {
        cmd.arg("--interval").arg(i);
    }
    if let Some(s) = args.start.as_ref().filter(|s| !s.is_empty()) {
        cmd.arg("--start").arg(s);
    }
    if let Some(e) = args.end.as_ref().filter(|s| !s.is_empty()) {
        cmd.arg("--end").arg(e);
    }
    if args.auto_adjust == Some(true) {
        cmd.arg("--auto-adjust");
    }
    if let Some(pp) = maybe_pythonpath_for_marketlab_src() {
        cmd.env("PYTHONPATH", pp);
    }

    let child = cmd
        .output()
        .map_err(|e| format!("Could not run {}: {e}\n{}", py.display(), feeds_python_hint()))?;

    Ok(FeedsToolResult {
        exit_code: child.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&child.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&child.stderr).into_owned(),
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizeCsvArgs {
    pub input_path: String,
    pub output_path: String,
    pub date_column: Option<String>,
    pub price_column: Option<String>,
    pub volume_column: Option<String>,
}

/// Run `python -m marketlab.feeds normalize …`.
#[tauri::command]
pub fn normalize_csv_feed(args: NormalizeCsvArgs) -> Result<FeedsToolResult, String> {
    let py = python_for_feeds();
    let inp = args.input_path.trim();
    let out = args.output_path.trim();
    if inp.is_empty() || out.is_empty() {
        return Err("Input and output paths are required.".to_string());
    }

    let mut cmd = std::process::Command::new(&py);
    cmd.arg("-m")
        .arg("marketlab.feeds")
        .arg("normalize")
        .arg(inp)
        .arg("-o")
        .arg(out);
    if let Some(c) = args.date_column.as_ref().filter(|s| !s.is_empty()) {
        cmd.arg("--date-column").arg(c);
    }
    if let Some(c) = args.price_column.as_ref().filter(|s| !s.is_empty()) {
        cmd.arg("--price-column").arg(c);
    }
    if let Some(c) = args.volume_column.as_ref().filter(|s| !s.is_empty()) {
        cmd.arg("--volume-column").arg(c);
    }
    if let Some(pp) = maybe_pythonpath_for_marketlab_src() {
        cmd.env("PYTHONPATH", pp);
    }

    let child = cmd
        .output()
        .map_err(|e| format!("Could not run {}: {e}\n{}", py.display(), feeds_python_hint()))?;

    Ok(FeedsToolResult {
        exit_code: child.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&child.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&child.stderr).into_owned(),
    })
}
