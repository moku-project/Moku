use std::path::PathBuf;
use tauri::Manager;

// Server-supplied paths: URLs, files or UNC paths must never reach the opener.
fn openable_dir(path: &str) -> Result<PathBuf, String> {
    let raw = path.trim();
    if raw.is_empty() {
        return Err("no path given".into());
    }
    if raw.starts_with(r"\\") || raw.starts_with("//") {
        return Err("network paths aren't opened".into());
    }
    // "C:\..." is a drive, not a scheme; anything longer before the colon is a URL scheme.
    if let Some((scheme, _)) = raw.split_once(':') {
        let looks_like_scheme = scheme.len() > 1
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));
        if looks_like_scheme {
            return Err("only folders can be opened".into());
        }
    }
    let p = std::path::Path::new(raw);
    if !p.is_absolute() {
        return Err("only absolute paths can be opened".into());
    }
    let canon = std::fs::canonicalize(p).map_err(|e| e.to_string())?;
    if !canon.is_dir() {
        return Err("not a folder".into());
    }
    #[cfg(target_os = "windows")]
    {
        // canonicalize gives verbatim paths: \\?\C:\dir or \\?\UNC\host\share.
        let s = canon.to_string_lossy();
        if s.starts_with(r"\\?\UNC\") {
            return Err("network paths aren't opened".into());
        }
        if let Some(local) = s.strip_prefix(r"\\?\") {
            return Ok(PathBuf::from(local));
        }
    }
    Ok(canon)
}

#[tauri::command]
pub fn get_platform_ui_scale(window: tauri::Window) -> f64 {
    window.scale_factor().unwrap_or(1.0)
}

#[tauri::command]
pub async fn restart_app(app: tauri::AppHandle) -> Result<(), String> {
    // process::restart skips RunEvent::Exit, which would leave the bundled server running.
    crate::backend::stop(&app.state::<crate::backend::Backend>()).await;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use tauri::Emitter;
        let installer = crate::commands::updater::PENDING_INSTALLER
            .lock()
            .map_err(|e| e.to_string())?
            .take();
        if let Some(installer) = installer {
            std::process::Command::new(&installer)
                .creation_flags(0x0800_0000)
                .spawn()
                .map_err(|e| e.to_string())?;
            let _ = app.emit("update-launching", ());
            app.exit(0);
            return Ok(());
        }
    }
    app.request_restart();
    Ok(())
}

// async: canonicalize on a network drive or a sleeping disk can block for seconds.
#[tauri::command(async)]
pub fn open_path(path: String) -> Result<(), String> {
    launch(openable_dir(&path)?.as_os_str())
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    let scheme = url.split_once(':').map(|(s, _)| s.to_ascii_lowercase());
    if !matches!(scheme.as_deref(), Some("http" | "https" | "mailto")) {
        return Err("only web and mail links can be opened".into());
    }
    launch(std::ffi::OsStr::new(&url))
}

fn launch(target: &std::ffi::OsStr) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let opener = "explorer";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let opener = "xdg-open";
    let mut cmd = std::process::Command::new(opener);
    cmd.arg(target);
    // Our bundled libraries (Nix wrapper, AppImage) crash host apps like the browser.
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    cmd.env_remove("LD_LIBRARY_PATH");
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    // Some openers run as long as the window they open, so reap off this thread.
    std::thread::spawn(move || child.wait());
    Ok(())
}

#[tauri::command]
pub async fn pick_downloads_folder(app: tauri::AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    app.dialog()
        .file()
        .set_title("Choose Downloads Folder")
        .blocking_pick_folder()
        .map(|p| p.to_string())
}

#[tauri::command]
pub fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command(async)]
pub fn list_system_fonts() -> Vec<String> {
    use font_kit::source::SystemSource;
    let mut families = SystemSource::new().all_families().unwrap_or_default();
    families.retain(|f| !f.is_empty() && !f.starts_with('.'));
    families.sort_by_key(|f| f.to_lowercase());
    families.dedup();
    families
}

fn remove_dir_best_effort(path: &std::path::Path) {
    if path.is_file() {
        let _ = std::fs::remove_file(path);
    } else if path.is_dir() {
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                remove_dir_best_effort(&entry.path());
            }
        }
        let _ = std::fs::remove_dir(path);
    }
}

fn wait_until_deletable(path: &std::path::Path, timeout_secs: u64) -> bool {
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(timeout_secs);
    while std::time::Instant::now() < deadline {
        let locked = if path.is_file() {
            std::fs::OpenOptions::new().write(true).open(path).is_err()
        } else if path.is_dir() {
            std::fs::read_dir(path).is_err()
        } else {
            return true;
        };
        if !locked {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    false
}

#[tauri::command]
pub async fn clear_moku_cache(app: tauri::AppHandle) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("no main window")?;

    let (tx, rx) = tokio::sync::oneshot::channel::<Result<(), String>>();

    window
        .with_webview(move |_wv| {
            let _ = tx.send(Ok(()));
        })
        .map_err(|e| e.to_string())?;

    rx.await.map_err(|e| e.to_string())??;

    let cache_dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    if cache_dir.exists() {
        wait_until_deletable(&cache_dir, 3);
        remove_dir_best_effort(&cache_dir);
        std::fs::create_dir_all(&cache_dir).map_err(|e| e.to_string())?;
    }

    Ok(())
}
