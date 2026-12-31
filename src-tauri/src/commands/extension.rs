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

    super::named_file(path.to_string().into())
}
