mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::otl_core_exe_status,
            commands::run_otl_backtest,
            commands::read_signals_csv_preview,
            commands::resolve_manifest_sibling_path,
            commands::read_text_file,
            commands::write_text_file,
            commands::compile_osl_shader,
            commands::feeds_python_hint,
            commands::fetch_yfinance_feed,
            commands::normalize_csv_feed,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tauri application");
}
