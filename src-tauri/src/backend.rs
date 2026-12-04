use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

pub struct Backend {
    child: Mutex<Option<Child>>,
    // Held across a whole start or restart, so two callers (the boot probe and a retry, or a
    // reloaded window racing the first one) can't both spawn a server.
    lifecycle: Mutex<()>,
    #[cfg(windows)]
    job: std::sync::OnceLock<Option<job::Job>>,
    url: Mutex<Option<String>>,
    data_dir: Mutex<Option<PathBuf>>,
    log_tail: Mutex<Vec<String>>,
}

impl Backend {
    pub fn new() -> Self {
        Backend {
            child: Mutex::new(None),
            lifecycle: Mutex::new(()),
            #[cfg(windows)]
            job: std::sync::OnceLock::new(),
            url: Mutex::new(None),
            data_dir: Mutex::new(None),
            log_tail: Mutex::new(Vec::new()),
        }
    }
}

#[derive(serde::Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum BackendEvent {
    Starting,
    Ready { url: String, version: String },
    Failed { message: String, log: String },
    Crashed { code: Option<i32>, log: String },
}

const READY_TIMEOUT_SECS: u64 = 20;
const STDIN_EXIT_GRACE: Duration = Duration::from_secs(5);
#[cfg(unix)]
const SIGTERM_GRACE: Duration = Duration::from_secs(10);
const DEFAULT_PORT: &str = "6007";
const LOG_CAP: usize = 4000;
const TSUNAGU_EXE: &str = if cfg!(windows) {
    "tsunagu.exe"
} else {
    "tsunagu"
};

async fn push_log(app: &AppHandle, line: String) {
    let st = app.state::<Backend>();
    {
        let mut t = st.log_tail.lock().await;
        t.push(line.clone());
        let n = t.len();
        if n > LOG_CAP {
            t.drain(0..n - LOG_CAP);
        }
    }
    let _ = app.emit("backend-log", line);
}

fn resource_root(app: &AppHandle) -> PathBuf {
    let res = app
        .path()
        .resource_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    if res.join(TSUNAGU_EXE).exists() {
        return res;
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources");
    if dev.join(TSUNAGU_EXE).exists() {
        return dev;
    }
    res
}

fn tsunagu_bin(app: &AppHandle) -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("TSUNAGU_BIN").map(PathBuf::from) {
        if p.exists() {
            return Some(p);
        }
    }
    let p = resource_root(app).join(TSUNAGU_EXE);
    p.exists().then_some(p)
}

fn tsunagu_data_dir(app: &AppHandle) -> PathBuf {
    if let Some(d) = std::env::var_os("TSUNAGU_DATA_DIR").map(PathBuf::from) {
        let _ = std::fs::create_dir_all(&d);
        return d;
    }
    let base = if cfg!(target_os = "linux") {
        dirs::data_dir()
    } else {
        dirs::config_dir()
    };
    let dir = base
        .or_else(|| app.path().app_config_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."))
        .join(if cfg!(target_os = "linux") {
            "tsunagu"
        } else {
            "Tsunagu"
        });
    let _ = std::fs::create_dir_all(&dir);
    dir
}

// Windows has no pdeathsig. A Job Object with KILL_ON_JOB_CLOSE ends the server when Moku's last
// handle to the job closes, which the OS does however Moku exits, crashes included.
#[cfg(windows)]
mod job {
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    pub struct Job(HANDLE);
    // A job handle is a plain kernel handle, usable from any thread. It is never closed: it lives
    // as long as Moku, and its closing is what kills the server.
    unsafe impl Send for Job {}
    unsafe impl Sync for Job {}

    impl Job {
        pub fn new() -> windows::core::Result<Self> {
            unsafe {
                let h = CreateJobObjectW(None, None)?;
                let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                if let Err(e) = SetInformationJobObject(
                    h,
                    JobObjectExtendedLimitInformation,
                    &info as *const _ as *const core::ffi::c_void,
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                ) {
                    let _ = CloseHandle(h);
                    return Err(e);
                }
                Ok(Job(h))
            }
        }

        pub fn assign(&self, child: &tokio::process::Child) -> windows::core::Result<()> {
            let Some(raw) = child.raw_handle() else {
                return Ok(());
            };
            unsafe { AssignProcessToJobObject(self.0, HANDLE(raw as _)) }
        }
    }
}

/// Where our server should answer, from http_addr in tsunagu.toml, as a loopback URL.
fn expected_url(data: &Path) -> String {
    let addr = std::fs::read_to_string(data.join("tsunagu.toml"))
        .ok()
        .and_then(|toml| {
            toml.lines().find_map(|l| {
                let (k, v) = l.split_once('=')?;
                (k.trim() == "http_addr").then(|| {
                    v.split('#')
                        .next()
                        .unwrap_or("")
                        .trim()
                        .trim_matches('"')
                        .to_string()
                })
            })
        })
        .unwrap_or_default();
    let port = addr
        .rsplit_once(':')
        .map(|(_, p)| p)
        .filter(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
        .unwrap_or(DEFAULT_PORT);
    format!("http://127.0.0.1:{port}")
}

async fn healthy(client: &tauri_plugin_http::reqwest::Client, url: &str) -> bool {
    client
        .get(format!("{url}/healthz"))
        .timeout(Duration::from_millis(800))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

/// Ends processes that run `bin` with `--data-dir data`, returning how many it signalled.
fn kill_leftovers(bin: &Path, data: &Path, force: bool) -> usize {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let Ok(mut sys) = System::new() else {
        return 0;
    };
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing()
            .with_exe(UpdateKind::Always)
            .with_cmd(UpdateKind::Always),
    );
    let canon = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let (bin, data) = (canon(bin), canon(data));
    let mut n = 0;
    for p in sys.processes().values() {
        if p.exe().map(canon).as_deref() != Some(bin.as_path()) {
            continue;
        }
        let on_our_data = p
            .cmd()
            .windows(2)
            .any(|w| w[0] == "--data-dir" && canon(Path::new(&w[1])) == data);
        if !on_our_data {
            continue;
        }
        let signalled = if force {
            p.kill()
        } else {
            p.kill_with(sysinfo::Signal::Term).unwrap_or_else(|| p.kill())
        };
        if signalled {
            n += 1;
        }
    }
    n
}

/// A server already answering where ours is about to listen is usually one a previous Moku left
/// behind (a crash on Windows or macOS, where nothing ended it). Two servers on one data dir would
/// share its database, so a leftover running our binary on our data dir is stopped first. A server
/// the user runs themselves is left alone; ours then listens on another port, as Tsunagu does when
/// its port is taken, and Moku connects to the URL it reports.
async fn clear_stale_server(app: &AppHandle, bin: &Path, data: &Path) {
    let url = expected_url(data);
    let client = tauri_plugin_http::reqwest::Client::new();
    if !healthy(&client, &url).await {
        return;
    }
    let scan = |force: bool| {
        let (bin, data) = (bin.to_path_buf(), data.to_path_buf());
        tokio::task::spawn_blocking(move || kill_leftovers(&bin, &data, force))
    };
    let n = scan(false).await.unwrap_or(0);
    if n == 0 {
        push_log(
            app,
            format!("moku: another server already answers at {url}; ours will listen elsewhere"),
        )
        .await;
        return;
    }
    push_log(app, format!("moku: stopping {n} leftover server(s) at {url}")).await;
    for _ in 0..25 {
        if !healthy(&client, &url).await {
            return;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    let _ = scan(true).await;
    tokio::time::sleep(Duration::from_millis(300)).await;
}

/// Asks the server to stop and waits for it. Closing its stdin is the signal: started with
/// TSUNAGU_EXIT_WITH_STDIN=1, Tsunagu shuts down cleanly on EOF. A Tsunagu too old for that is
/// sent SIGTERM on Unix, and killed if it still hasn't exited.
async fn shutdown_child(mut child: Child) {
    drop(child.stdin.take());
    if tokio::time::timeout(STDIN_EXIT_GRACE, child.wait())
        .await
        .is_ok()
    {
        return;
    }
    #[cfg(unix)]
    if let Some(pid) = child.id() {
        use nix::sys::signal::{kill, Signal};
        use nix::unistd::Pid;
        let _ = kill(Pid::from_raw(pid as i32), Signal::SIGTERM);
        if tokio::time::timeout(SIGTERM_GRACE, child.wait())
            .await
            .is_ok()
        {
            return;
        }
    }
    let _ = child.kill().await;
}

async fn tail_string(state: &State<'_, Backend>) -> String {
    state.log_tail.lock().await.join("\n")
}

async fn fail_start(
    app: &AppHandle,
    state: &State<'_, Backend>,
    message: String,
) -> Result<(), String> {
    if let Some(mut child) = state.child.lock().await.take() {
        // It never became ready, so there is nothing to shut down cleanly.
        let _ = child.kill().await;
    }
    let log = tail_string(state).await;
    app.emit(
        "backend",
        BackendEvent::Failed {
            message,
            log: log.clone(),
        },
    )
    .ok();
    Err(log)
}

/// Starts the server. Callers hold `lifecycle`, so only one start runs at a time.
async fn start(app: AppHandle) -> Result<(), String> {
    let state = app.state::<Backend>();
    app.emit("backend", BackendEvent::Starting).ok();

    let root = resource_root(&app);
    let data = tsunagu_data_dir(&app);
    *state.data_dir.lock().await = Some(data.clone());
    state.log_tail.lock().await.clear();

    let Some(bin) = tsunagu_bin(&app) else {
        let msg = "server binary not found (no TSUNAGU_BIN, no bundled sidecar)".to_string();
        app.emit(
            "backend",
            BackendEvent::Failed {
                message: msg.clone(),
                log: String::new(),
            },
        )
        .ok();
        return Err(msg);
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755));
    }

    clear_stale_server(&app, &bin, &data).await;

    // No TSUNAGU_ADDR: it overrides http_addr in tsunagu.toml, which is how users open the server to
    // other devices. Tsunagu's own default is already 127.0.0.1:6007, and Moku connects to whatever
    // URL it reports when ready.
    //
    // stdin is a pipe Moku holds open for the server's whole life and never writes to. With
    // TSUNAGU_EXIT_WITH_STDIN=1 the server exits when it reads EOF, which happens when Moku closes
    // it to stop the server, and also when Moku dies by any means and the OS closes the pipe.
    let mut cmd = Command::new(&bin);
    cmd.arg("--data-dir")
        .arg(&data)
        .env("TSUNAGU_EXIT_WITH_STDIN", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    if root.join("sandbox").is_dir() {
        cmd.env("TSUNAGU_RESOURCE_DIR", &root);
    }
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    #[cfg(target_os = "linux")]
    unsafe {
        cmd.pre_exec(|| {
            nix::sys::prctl::set_pdeathsig(nix::sys::signal::Signal::SIGTERM)
                .map_err(std::io::Error::from)
        });
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            let msg = format!("could not launch the server ({}): {e}", bin.display());
            app.emit(
                "backend",
                BackendEvent::Failed {
                    message: msg.clone(),
                    log: String::new(),
                },
            )
            .ok();
            return Err(msg);
        }
    };

    #[cfg(windows)]
    {
        let job = state.job.get_or_init(|| match job::Job::new() {
            Ok(j) => Some(j),
            Err(e) => {
                eprintln!("backend: could not create a job object: {e}");
                None
            }
        });
        if let Some(job) = job {
            if let Err(e) = job.assign(&child) {
                push_log(&app, format!("moku: could not tie the server to Moku's lifetime: {e}"))
                    .await;
            }
        }
    }

    if let Some(stderr) = child.stderr.take() {
        let app2 = app.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(l)) = lines.next_line().await {
                push_log(&app2, l).await;
            }
        });
    }

    let stdout = child.stdout.take().unwrap();
    let (ready_tx, ready_rx) = tokio::sync::oneshot::channel::<(String, String)>();
    {
        let app2 = app.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            let mut ready_tx = Some(ready_tx);
            while let Ok(Some(l)) = lines.next_line().await {
                if let Some(tx) = ready_tx.take() {
                    let mut url = String::new();
                    let mut ver = String::new();
                    if let Some(rest) = l.strip_prefix("TSUNAGU_READY ") {
                        for kv in rest.split_whitespace() {
                            if let Some(v) = kv.strip_prefix("url=") {
                                url = v.to_string();
                            } else if let Some(v) = kv.strip_prefix("version=") {
                                ver = v.to_string();
                            }
                        }
                    }
                    if url.is_empty() {
                        ready_tx = Some(tx);
                    } else {
                        let _ = tx.send((url, ver));
                    }
                }
                push_log(&app2, l).await;
            }
        });
    }

    // Stored right away so quitting while the server starts still stops it.
    *state.child.lock().await = Some(child);

    let ready = tokio::time::timeout(Duration::from_secs(READY_TIMEOUT_SECS), ready_rx).await;

    let (url, version) = match ready {
        Ok(Ok(r)) => r,
        Ok(Err(_)) => {
            return fail_start(&app, &state, "the server exited before it was ready".into()).await
        }
        Err(_) => {
            let msg = format!("the server did not start within {READY_TIMEOUT_SECS}s");
            return fail_start(&app, &state, msg).await;
        }
    };
    if state.child.lock().await.is_none() {
        // Stopped (Moku quitting) while it was starting.
        return Err("the server was stopped while starting".into());
    }
    *state.url.lock().await = Some(url.clone());

    let app3 = app.clone();
    tokio::spawn(async move {
        let st = app3.state::<Backend>();
        loop {
            tokio::time::sleep(Duration::from_millis(500)).await;
            let exited = {
                let mut guard = st.child.lock().await;
                let Some(c) = guard.as_mut() else { return };
                match c.try_wait() {
                    Ok(Some(status)) => {
                        *guard = None;
                        Some(status.code())
                    }
                    Ok(None) => None,
                    Err(_) => return,
                }
            };
            if let Some(code) = exited {
                let log = st.log_tail.lock().await.join("\n");
                app3.emit("backend", BackendEvent::Crashed { code, log })
                    .ok();
                return;
            }
        }
    });

    let client = tauri_plugin_http::reqwest::Client::new();
    for _ in 0..50 {
        if healthy(&client, &url).await {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }

    app.emit("backend", BackendEvent::Ready { url, version })
        .ok();
    Ok(())
}

pub async fn stop(state: &State<'_, Backend>) {
    let Some(child) = state.child.lock().await.take() else {
        return;
    };
    shutdown_child(child).await;
}

#[tauri::command]
pub async fn backend_url(state: State<'_, Backend>) -> Result<Option<String>, ()> {
    Ok(state.url.lock().await.clone())
}

#[tauri::command]
pub async fn backend_data_dir(state: State<'_, Backend>) -> Result<Option<String>, ()> {
    Ok(state
        .data_dir
        .lock()
        .await
        .clone()
        .map(|p| p.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn get_backend_log(state: State<'_, Backend>) -> Result<Vec<String>, ()> {
    Ok(state.log_tail.lock().await.clone())
}

#[tauri::command]
pub async fn start_backend(app: AppHandle, state: State<'_, Backend>) -> Result<(), String> {
    // A second caller waits here for the first start to finish, then finds the server running.
    let _starting = state.lifecycle.lock().await;
    if state.child.lock().await.is_some() {
        return Ok(());
    }
    start(app).await
}

#[tauri::command]
pub async fn restart_backend(app: AppHandle, state: State<'_, Backend>) -> Result<(), String> {
    let _starting = state.lifecycle.lock().await;
    stop(&state).await;
    *state.url.lock().await = None;
    start(app).await
}
