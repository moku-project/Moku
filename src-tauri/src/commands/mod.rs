pub mod backup;
pub mod biometric;
pub mod extension;
pub mod storage;
pub mod system;
pub mod updater;

// Returned as raw bytes, not JSON: [name length: u32 LE][name UTF-8][file bytes].
pub(crate) fn named_file(path: std::path::PathBuf) -> Result<tauri::ipc::Response, String> {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
        .into_bytes();
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    let name_len = u32::try_from(name.len()).map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(4 + name.len() + bytes.len());
    out.extend_from_slice(&name_len.to_le_bytes());
    out.extend_from_slice(&name);
    out.extend_from_slice(&bytes);
    Ok(tauri::ipc::Response::new(out))
}
