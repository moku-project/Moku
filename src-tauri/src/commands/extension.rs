use std::path::PathBuf;

// Returned as raw bytes, not JSON: [name length: u32 LE][name UTF-8][file bytes].
#[tauri::command]
pub async fn pick_extension_file(app: tauri::AppHandle) -> Result<tauri::ipc::Response, String> {
    use tauri_plugin_dialog::DialogExt;

    let path = app
        .dialog()
        .file()
        .set_title("Install extension from file")
        .add_filter("Extension", &["apk", "jar", "js"])
        .blocking_pick_file()
        .ok_or("Cancelled")?;

    let path = PathBuf::from(path.to_string());
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    let name = name.into_bytes();
    let name_len = u32::try_from(name.len()).map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(4 + name.len() + bytes.len());
    out.extend_from_slice(&name_len.to_le_bytes());
    out.extend_from_slice(&name);
    out.extend_from_slice(&bytes);
    Ok(tauri::ipc::Response::new(out))
}
