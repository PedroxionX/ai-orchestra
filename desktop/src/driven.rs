//! Only for the tests on a Mac, where nothing else can handle the window: it does what it reads. The app that is
//! installed doesn't have it: it is only built with the feature `driven`.

use objc2::{MainThreadMarker, sel};
use objc2_app_kit::NSApplication;
use objc2_foundation::NSObjectNSDelayedPerforming;
use serde_json::{Value, json};
use std::io::{BufRead, Write, stdin, stdout};
use tauri::{AppHandle, Manager};

fn say(id: &Value, app: &AppHandle, said: &str) {
    let mut out = stdout().lock();
    let _ = writeln!(out, "driven {}", json!({ "id": id, "said": said, "windows": app.webview_windows().len() }));
    let _ = out.flush();
}

pub fn listen(app: AppHandle) {
    std::thread::spawn(move || {
        for line in stdin().lock().lines().map_while(Result::ok) {
            let Ok(asked) = serde_json::from_str::<Value>(&line) else { continue };
            let id = asked["id"].clone();
            let window = app.webview_windows().into_values().next();
            match (asked["do"].as_str(), window) {
                (Some("run"), Some(w)) => {
                    let to = app.clone();
                    let _ = w.eval_with_callback(asked["code"].as_str().unwrap_or_default(), move |said| say(&id, &to, &said));
                }
                (Some("close"), Some(w)) => {
                    let _ = w.close();
                    say(&id, &app, "");
                }
                // The same as ⌘Q, as soon as the app has nothing in its hands.
                (Some("quit"), _) => {
                    say(&id, &app, "");
                    let _ = app.run_on_main_thread(|| {
                        let Some(main) = MainThreadMarker::new() else { return };
                        // SAFETY: `terminate:` gets who asks for it, which may be nobody.
                        unsafe {
                            NSApplication::sharedApplication(main).performSelector_withObject_afterDelay(sel!(terminate:), None, 0.0)
                        };
                    });
                }
                _ => say(&id, &app, ""),
            }
        }
    });
}
