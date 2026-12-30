#[cfg(target_os = "windows")]
mod windows_hello {
    use windows::{
        core::HSTRING,
        Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier},
        Win32::UI::WindowsAndMessaging::{
            BringWindowToTop, FindWindowW, IsIconic, SetForegroundWindow, ShowWindow, SW_RESTORE,
        },
    };

    fn to_wide(s: &str) -> Vec<u16> {
        use std::os::windows::ffi::OsStrExt;
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn try_focus_hello_dialog() -> bool {
        let cls = to_wide("Credential Dialog Xaml Host");
        unsafe {
            let Ok(hwnd) = FindWindowW(
                windows::core::PCWSTR(cls.as_ptr()),
                windows::core::PCWSTR::null(),
            ) else {
                return false;
            };
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            let _ = BringWindowToTop(hwnd);
            let _ = SetForegroundWindow(hwnd);
            true
        }
    }

    fn nudge_focus(retries: u32, delay_ms: u64) {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            for _ in 0..retries {
                if try_focus_hello_dialog() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            }
        });
    }

    pub fn authenticate(reason: &str) -> Result<(), String> {
        let reason = reason.to_owned();
        let (tx, rx) = std::sync::mpsc::channel();

        std::thread::spawn(move || {
            nudge_focus(5, 250);
            let outcome =
                UserConsentVerifier::RequestVerificationAsync(&HSTRING::from(reason.as_str()))
                    .and_then(|op| {
                        nudge_focus(5, 250);
                        op.join()
                    });
            let _ = tx.send(outcome);
        });

        let result = rx
            .recv()
            .map_err(|e| format!("internalError:{e:?}"))?
            .map_err(|e| format!("internalError:{e:?}"))?;

        match result {
            UserConsentVerificationResult::Verified => Ok(()),
            UserConsentVerificationResult::Canceled => Err("userCancel".into()),
            UserConsentVerificationResult::RetriesExhausted => Err("biometryLockout".into()),
            UserConsentVerificationResult::DeviceBusy => Err("systemCancel".into()),
            UserConsentVerificationResult::DeviceNotPresent => Err("biometryNotAvailable".into()),
            UserConsentVerificationResult::DisabledByPolicy => Err("biometryNotAvailable".into()),
            UserConsentVerificationResult::NotConfiguredForUser => {
                Err("biometryNotEnrolled".into())
            }
            _ => Err("authenticationFailed".into()),
        }
    }

    pub fn is_available() -> bool {
        use windows::Security::Credentials::UI::UserConsentVerifierAvailability;
        UserConsentVerifier::CheckAvailabilityAsync()
            .and_then(|op| op.join())
            .map(|a| a == UserConsentVerifierAvailability::Available)
            .unwrap_or(false)
    }
}

// Polkit asks the desktop's agent, so fprintd, Howdy or the login password all work through PAM.
#[cfg(target_os = "linux")]
mod polkit {
    use std::os::unix::fs::MetadataExt;
    use std::process::Command;

    const ACTION: &str = "io.github.MokuProject.Moku.unlock";

    pub fn is_available() -> bool {
        Command::new("pkaction")
            .args(["--action-id", ACTION])
            .output()
            .is_ok_and(|o| o.status.success())
    }

    // pid,start-time,uid, so a recycled pid can't borrow the answer.
    fn subject() -> Option<String> {
        let stat = std::fs::read_to_string("/proc/self/stat").ok()?;
        let start = stat.rsplit_once(')')?.1.split_whitespace().nth(19)?.to_owned();
        let uid = std::fs::metadata("/proc/self").ok()?.uid();
        Some(format!("{},{start},{uid}", std::process::id()))
    }

    pub fn authenticate() -> Result<(), String> {
        let subject = subject().ok_or("internalError:no process subject")?;
        let out = Command::new("pkcheck")
            .args(["--action-id", ACTION, "--process", &subject, "--allow-user-interaction"])
            .output()
            .map_err(|_| "biometryNotAvailable".to_string())?;
        match out.status.code() {
            Some(0) => Ok(()),
            Some(2) => Err("biometryNotAvailable".into()),
            Some(3) => Err("userCancel".into()),
            _ => Err("authenticationFailed".into()),
        }
    }
}

// async: a sync command runs on the main thread and freezes the window.
#[tauri::command(async)]
pub fn biometric_authenticate(_reason: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    return windows_hello::authenticate(&_reason);
    #[cfg(target_os = "linux")]
    return polkit::authenticate();
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    Err("notSupported".into())
}

/// The unlock method's name when one is set up here, e.g. Windows Hello.
#[tauri::command(async)]
pub fn biometric_method() -> Option<&'static str> {
    #[cfg(target_os = "windows")]
    return windows_hello::is_available().then_some("Windows Hello");
    #[cfg(target_os = "linux")]
    return polkit::is_available().then_some("Polkit");
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    None
}
