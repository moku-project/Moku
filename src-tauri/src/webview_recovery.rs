//! When the webview's content process dies (out of memory, a GPU or driver crash), the window goes blank and
//! stays blank until Moku is restarted; Tauri doesn't recover on its own. Reload the page instead: the app
//! reconnects to its server, and work the server runs, like bulk migrations, carries on meanwhile.

use tauri::{Runtime, WebviewWindow};

pub fn install<R: Runtime>(window: &WebviewWindow<R>) {
    let result = window.with_webview(|webview| {
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            webview.inner().connect_web_process_terminated(|view, reason| {
                eprintln!("webview: content process ended ({reason:?}); reloading");
                view.reload();
            });
        }

        #[cfg(windows)]
        unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
            };
            use webview2_com::ProcessFailedEventHandler;

            let Ok(core) = webview.controller().CoreWebView2() else {
                return;
            };
            let handler = ProcessFailedEventHandler::create(Box::new(|sender, args| {
                let (Some(sender), Some(args)) = (sender, args) else {
                    return Ok(());
                };
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                args.ProcessFailedKind(&mut kind)?;
                // With the browser process gone the webview itself is unusable, and a reload can't help.
                if kind != COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                    eprintln!("webview: process failed ({}); reloading", kind.0);
                    let _ = sender.Reload();
                }
                Ok(())
            }));
            let mut token = 0i64;
            let _ = core.add_ProcessFailed(&handler, &mut token);
        }

        #[cfg(not(any(target_os = "linux", windows)))]
        let _ = webview;
    });
    if let Err(e) = result {
        eprintln!("webview: couldn't watch for crashes: {e}");
    }
}
