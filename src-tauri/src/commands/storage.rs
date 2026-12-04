use serde::Serialize;
use std::path::PathBuf;
use sysinfo::Disks;
use tauri::Emitter;
use tauri::Manager;
use tauri_plugin_store::StoreExt;
use walkdir::WalkDir;

#[tauri::command(async)]
pub fn load_store(app: tauri::AppHandle, key: String) -> Result<Option<String>, String> {
    let store = app
        .store(format!("{}.json", key))
        .map_err(|e| e.to_string())?;
    let value = store.get(&key);
    Ok(value.map(|v| v.to_string()))
}

#[tauri::command(async)]
pub fn save_store(app: tauri::AppHandle, key: String, value: String) -> Result<(), String> {
    let store = app
        .store(format!("{}.json", key))
        .map_err(|e| e.to_string())?;
    let parsed: serde_json::Value = serde_json::from_str(&value).map_err(|e| e.to_string())?;
    store.set(key, parsed);
    store.save().map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn store_credential(app: tauri::AppHandle, key: String, value: String) -> Result<(), String> {
    let store = app.store("credentials.json").map_err(|e| e.to_string())?;
    if value.is_empty() {
        store.delete(&key);
    } else {
        store.set(&key, serde_json::Value::String(value));
    }
    store.save().map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn get_credential(app: tauri::AppHandle, key: String) -> Result<Option<String>, String> {
    let store = app.store("credentials.json").map_err(|e| e.to_string())?;
    Ok(store
        .get(&key)
        .and_then(|v| v.as_str().map(|s| s.to_owned())))
}

#[derive(Serialize)]
pub struct StorageInfo {
    pub manga_bytes: u64,
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub path: String,
}

fn moku_data_dir(app: &tauri::AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
}

fn resolve_downloads_path(app: &tauri::AppHandle, downloads_path: &str) -> PathBuf {
    if !downloads_path.trim().is_empty() {
        return PathBuf::from(downloads_path.trim());
    }
    moku_data_dir(app).join("downloads")
}

#[tauri::command(async)]
pub fn get_storage_info(
    app: tauri::AppHandle,
    downloads_path: String,
) -> Result<StorageInfo, String> {
    let path = resolve_downloads_path(&app, &downloads_path);

    let manga_bytes = if path.exists() {
        WalkDir::new(&path)
            .into_iter()
            .filter_map(|e| e.ok())
            .filter_map(|e| e.metadata().ok())
            .filter(|m| m.is_file())
            .map(|m| m.len())
            .sum()
    } else {
        0
    };

    let stat_path = if path.exists() {
        path.clone()
    } else {
        dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"))
    };

    let disks = Disks::new_with_refreshed_list().map_err(|e| format!("Could not list disks: {e}"))?;
    let disk = disks
        .iter()
        .filter(|d| stat_path.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .ok_or_else(|| "Could not find disk for path".to_string())?;

    Ok(StorageInfo {
        manga_bytes,
        total_bytes: disk.total_space(),
        free_bytes: disk.available_space(),
        path: path.to_string_lossy().into_owned(),
    })
}

#[tauri::command]
pub fn get_default_downloads_path(app: tauri::AppHandle) -> String {
    resolve_downloads_path(&app, "")
        .to_string_lossy()
        .into_owned()
}

// async: a network drive or a sleeping disk can take seconds to answer.
#[tauri::command(async)]
pub fn check_path_exists(path: String) -> bool {
    std::path::Path::new(path.trim()).is_dir()
}

#[tauri::command(async)]
pub fn create_directory(path: String) -> Result<(), String> {
    std::fs::create_dir_all(path.trim()).map_err(|e| e.to_string())
}

/// Copies one file into the local source library, for importing comics, novels and videos the user picked or
/// dropped. The webview's own file access is limited to library folders and doesn't reach files nested inside
/// a dropped folder, so the copy happens here; the destination must still be inside a library folder, so this
/// can't be used to write anywhere else.
#[tauri::command(async)]
pub fn copy_into_library(from: String, to: String) -> Result<(), String> {
    let from = PathBuf::from(from);
    let to = PathBuf::from(to);
    if !in_local_library(&to) {
        return Err(format!("{} isn't inside a local library folder", to.display()));
    }
    if !std::fs::metadata(&from).map(|m| m.is_file()).unwrap_or(false) {
        return Err(format!("{} isn't a file", from.display()));
    }
    std::fs::copy(&from, &to).map(|_| ()).map_err(|e| e.to_string())
}

/// Whether path lies under `.../local/{manga,anime,novels}/`, the folders the local source reads, with no `..`.
fn in_local_library(path: &std::path::Path) -> bool {
    use std::path::Component;
    let parts: Vec<_> = path.components().collect();
    if parts.iter().any(|c| matches!(c, Component::ParentDir)) {
        return false;
    }
    parts.windows(2).enumerate().any(|(i, w)| {
        let (Component::Normal(a), Component::Normal(b)) = (w[0], w[1]) else { return false };
        a == "local" && matches!(b.to_str(), Some("manga" | "anime" | "novels")) && i + 2 < parts.len()
    })
}

#[cfg(test)]
mod tests {
    use super::in_local_library;
    use std::path::Path;

    #[test]
    fn only_library_folders() {
        assert!(in_local_library(Path::new("/home/u/.local/share/tsunagu/media/local/manga/Series/Ch 1/001.png")));
        assert!(in_local_library(Path::new("C:/Users/u/AppData/Roaming/Tsunagu/media/local/novels/Book.epub")));
        assert!(!in_local_library(Path::new("/home/u/.local/share/tsunagu/media/local/manga")));
        assert!(!in_local_library(Path::new("/home/u/.config/autostart/evil.desktop")));
        assert!(!in_local_library(Path::new("/srv/media/local/manga/../../../etc/passwd")));
        assert!(!in_local_library(Path::new("/srv/media/local/music/x.mp3")));
    }
}

#[tauri::command]
pub async fn migrate_downloads(
    app: tauri::AppHandle,
    src: String,
    dst: String,
) -> Result<(), String> {
    use std::fs;

    let src_path = PathBuf::from(src.trim());
    let dst_path = PathBuf::from(dst.trim());

    if !src_path.is_dir() {
        return Ok(());
    }

    // Nested folders would copy into themselves, then get deleted with the source.
    let canon = |p: &PathBuf| fs::canonicalize(p).unwrap_or_else(|_| p.clone());
    let (src_real, dst_real) = (canon(&src_path), canon(&dst_path));
    if dst_real.starts_with(&src_real) || src_real.starts_with(&dst_real) {
        return Err("The new downloads folder can't be inside the old one, or the other way round.".into());
    }

    let total: u64 = WalkDir::new(&src_path)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .count() as u64;

    let _ = app.emit(
        "migrate_progress",
        serde_json::json!({ "done": 0u64, "total": total, "current": "" }),
    );

    let mut done: u64 = 0;

    for entry in WalkDir::new(&src_path).into_iter().filter_map(|e| e.ok()) {
        let rel = entry
            .path()
            .strip_prefix(&src_path)
            .map_err(|e| e.to_string())?;
        let target = dst_path.join(rel);

        if entry.file_type().is_dir() {
            fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::copy(entry.path(), &target).map_err(|e| e.to_string())?;
            done += 1;
            let _ = app.emit(
                "migrate_progress",
                serde_json::json!({
                    "done": done, "total": total, "current": rel.to_string_lossy()
                }),
            );
        }
    }

    fs::remove_dir_all(&src_path).map_err(|e| e.to_string())?;
    Ok(())
}
