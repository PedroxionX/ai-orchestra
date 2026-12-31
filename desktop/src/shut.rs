//! On a Mac, a page can look for a name or open a connection without going through the proxy of the window and without its
//! rules knowing it: `preconnect` and `dns-prefetch`. This list of WebKit stops them, for the UI and for every mockup.

use block2::RcBlock;
use objc2::MainThreadMarker;
use objc2::rc::Retained;
use objc2_foundation::{NSError, NSString};
use objc2_web_kit::{WKContentRuleList, WKContentRuleListStore, WKWebView};
use std::sync::{Condvar, Mutex};
use std::time::Duration;
use tauri::WebviewWindow;

/// The UI, what it asks for and the mockups have addresses of their own, that never leave this computer.
const RULES: &str = r#"[
    { "trigger": { "url-filter": "^http" }, "action": { "type": "block" } },
    { "trigger": { "url-filter": "^ws" }, "action": { "type": "block" } }
]"#;
const PATIENCE: Duration = Duration::from_secs(10);

/// Whether the way out is shut. `None` until WebKit has read the rules, which takes it a moment.
static SHUT: (Mutex<Option<bool>>, Condvar) = (Mutex::new(None), Condvar::new());

fn answer(shut: bool) {
    *SHUT.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(shut);
    SHUT.1.notify_all();
}

pub fn shut(window: &WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|view| {
        // SAFETY: Tauri gives the `WKWebView` of the window, alive, and in the main thread.
        let Some(web) = (unsafe { Retained::retain(view.inner().cast::<WKWebView>()) }) else { return answer(false) };
        let store = MainThreadMarker::new().and_then(|main| unsafe { WKContentRuleListStore::defaultStore(main) });
        let Some(store) = store else { return answer(false) };
        let done = RcBlock::new(move |list: *mut WKContentRuleList, _: *mut NSError| {
            // SAFETY: WebKit gives a list that is alive during the call, or nothing.
            let list = unsafe { list.as_ref() };
            if let Some(list) = list {
                unsafe { web.configuration().userContentController().addContentRuleList(list) };
            }
            answer(list.is_some());
        });
        let (name, rules) = (NSString::from_str("no-way-out"), NSString::from_str(RULES));
        // SAFETY: the block keeps what it uses, and WebKit calls it in the main thread.
        unsafe {
            store.compileContentRuleListForIdentifier_encodedContentRuleList_completionHandler(Some(&name), Some(&rules), Some(&done))
        };
    })
}

/// Waits for the rules. Without them, a mockup isn't given. Never in the main thread, which is the one that puts them.
pub fn is_shut() -> bool {
    let shut = SHUT.0.lock().unwrap_or_else(|e| e.into_inner());
    let (shut, _) = SHUT.1.wait_timeout_while(shut, PATIENCE, |s| s.is_none()).unwrap_or_else(|e| e.into_inner());
    *shut == Some(true)
}
