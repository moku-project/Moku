use std::path::PathBuf;
use tauri::Manager;

fn backup_dir(app: &tauri::AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("backups")
}

// Sent as raw bytes: a Vec<u8> crosses IPC as a JSON array of numbers, several times its size.
fn read_file(path: String) -> Result<tauri::ipc::Response, String> {
    std::fs::read(path)
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.to_string())
}

fn unix_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

// The JS side sends the zip as the raw invoke body, not a JSON number array.
fn raw_body<'a>(request: &'a tauri::ipc::Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => Ok(bytes),
        _ => Err("expected raw bytes".into()),
    }
}

#[tauri::command]
pub async fn export_app_data(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    use tauri_plugin_dialog::DialogExt;

    let bytes = raw_body(&request)?;

    let filename = format!("moku-backup-{}.zip", unix_now());

    let path = app
        .dialog()
        .file()
        .set_title("Save Moku app data backup")
        .set_file_name(&filename)
        .add_filter("Moku Backup", &["zip"])
        .blocking_save_file()
        .ok_or("Cancelled")?;

    std::fs::write(PathBuf::from(path.to_string()), bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn save_image(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    use tauri_plugin_dialog::DialogExt;

    let bytes = raw_body(&request)?;
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_else(|| "page.jpg".into());
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_string()).unwrap_or_default();

    let mut dialog = app.dialog().file().set_file_name(&name);
    if !ext.is_empty() {
        dialog = dialog.add_filter("Image", &[ext.as_str()]);
    }
    let path = dialog.blocking_save_file().ok_or("Cancelled")?;
    std::fs::write(PathBuf::from(path.to_string()), bytes).map_err(|e| e.to_string())
}

// Headers are ASCII, so the JS side percent-encodes the name.
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
pub async fn import_app_data(app: tauri::AppHandle) -> Result<tauri::ipc::Response, String> {
    use tauri_plugin_dialog::DialogExt;

    let path = app
        .dialog()
        .file()
        .set_title("Open Moku app data backup")
        .add_filter("Moku Backup", &["zip"])
        .blocking_pick_file()
        .ok_or("Cancelled")?;

    read_file(path.to_string())
}

#[tauri::command]
pub async fn import_mihon_backup(app: tauri::AppHandle) -> Result<tauri::ipc::Response, String> {
    use tauri_plugin_dialog::DialogExt;

    // Pick + read in one round trip — a separate JS readFile() call hit fs scope errors.
    let path = app
        .dialog()
        .file()
        .set_title("Open Tachiyomi/Mihon backup")
        .add_filter("Backup", &["tachibk"])
        .blocking_pick_file()
        .ok_or("Cancelled")?;

    read_file(path.to_string())
}

#[tauri::command(async)]
pub fn auto_backup_app_data(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let bytes = raw_body(&request)?;
    let dir = backup_dir(&app);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    let dest = dir.join(format!("auto-moku-backup-{}.zip", unix_now()));
    std::fs::write(&dest, bytes).map_err(|e| e.to_string())?;

    let mut entries: Vec<_> = std::fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter(|e| {
            e.file_name()
                .to_string_lossy()
                .starts_with("auto-moku-backup-")
        })
        .collect();

    entries.sort_by_key(|e| e.file_name());

    for old in entries.iter().take(entries.len().saturating_sub(5)) {
        let _ = std::fs::remove_file(old.path());
    }

    Ok(())
}

#[tauri::command(async)]
pub fn get_auto_backup_dir(app: tauri::AppHandle) -> String {
    let dir = backup_dir(&app);
    let _ = std::fs::create_dir_all(&dir);
    dir.to_string_lossy().into_owned()
}
