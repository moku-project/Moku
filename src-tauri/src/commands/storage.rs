use serde::Serialize;
use serde_json::{Map, Value};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use sysinfo::Disks;
use tauri::Emitter;
use tauri::Manager;
use walkdir::WalkDir;

static STORE_LOCK: Mutex<()> = Mutex::new(());

fn store_path(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{name}.json")))
}

// A file that exists but won't parse is moved aside and reported, so the next save can't overwrite it.
fn read_store(path: &Path) -> Result<Map<String, Value>, String> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Map::new()),
        Err(e) => return Err(format!("Couldn't read {}: {e}", path.display())),
    };
    serde_json::from_slice(&bytes).map_err(|e| {
        let secs = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let aside = path.with_extension(format!("json.corrupt-{secs}"));
        match std::fs::rename(path, &aside) {
            Ok(()) => format!("{} is damaged ({e}); it was kept as {}", path.display(), aside.display()),
            Err(re) => format!("{} is damaged ({e}) and couldn't be moved aside: {re}", path.display()),
        }
    })
}

// Written beside the old file and renamed over it, so a crash mid-save leaves the previous copy whole.
fn write_store(path: &Path, map: &Map<String, Value>) -> std::io::Result<()> {
    let dir = path.parent().expect("store path has a parent");
    std::fs::create_dir_all(dir)?;
    let tmp = path.with_extension("json.tmp");
    let mut file = std::fs::File::create(&tmp)?;
    file.write_all(&serde_json::to_vec_pretty(map)?)?;
    file.sync_all()?;
    std::fs::rename(&tmp, path)?;
    #[cfg(unix)]
    std::fs::File::open(dir)?.sync_all()?;
    Ok(())
}

fn update_store(
    app: &tauri::AppHandle,
    name: &str,
    update: impl FnOnce(&mut Map<String, Value>),
) -> Result<(), String> {
    let path = store_path(app, name)?;
    let _lock = STORE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut map = read_store(&path)?;
    update(&mut map);
    write_store(&path, &map).map_err(|e| format!("Couldn't save {}: {e}", path.display()))
}

fn read_store_key(app: &tauri::AppHandle, name: &str, key: &str) -> Result<Option<Value>, String> {
    let path = store_path(app, name)?;
    let _lock = STORE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    Ok(read_store(&path)?.remove(key))
}

#[tauri::command(async)]
pub fn load_store(app: tauri::AppHandle, key: String) -> Result<Option<String>, String> {
    Ok(read_store_key(&app, &key, &key)?.map(|v| v.to_string()))
}

#[tauri::command(async)]
pub fn save_store(app: tauri::AppHandle, key: String, value: String) -> Result<(), String> {
    let parsed: Value = serde_json::from_str(&value).map_err(|e| e.to_string())?;
    update_store(&app, &key, |map| {
        map.insert(key.clone(), parsed);
    })
}

#[tauri::command(async)]
pub fn store_credential(app: tauri::AppHandle, key: String, value: String) -> Result<(), String> {
    update_store(&app, "credentials", |map| {
        if value.is_empty() {
            map.remove(&key);
        } else {
            map.insert(key, Value::String(value));
        }
    })
}

#[tauri::command(async)]
pub fn get_credential(app: tauri::AppHandle, key: String) -> Result<Option<String>, String> {
    Ok(read_store_key(&app, "credentials", &key)?.and_then(|v| v.as_str().map(str::to_owned)))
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

// The library-folder check is what stops this writing anywhere on disk.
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
    use super::{in_local_library, read_store, write_store};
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

    #[test]
    fn store_round_trip_and_damaged_file_kept() {
        let dir = std::env::temp_dir().join(format!("moku-store-test-{}", std::process::id()));
        let path = dir.join("settings.json");
        let mut map = serde_json::Map::new();
        map.insert("settings".into(), serde_json::json!({ "theme": "dark" }));
        write_store(&path, &map).unwrap();
        assert_eq!(read_store(&path).unwrap(), map);

        std::fs::write(&path, b"{\"settings\": {\"th").unwrap();
        assert!(read_store(&path).is_err());
        assert!(!path.exists());
        let kept = std::fs::read_dir(&dir).unwrap().flatten()
            .any(|e| e.file_name().to_string_lossy().starts_with("settings.json.corrupt-"));
        assert!(kept);
        assert!(read_store(&path).unwrap().is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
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
