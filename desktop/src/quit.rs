//! On a Mac, ⌘Q, the Dock and turning off the computer end the app without closing its window, so nobody would be asked.

use crate::{AppState, would_be_lost};
use objc2::ffi::class_addMethod;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{MainThreadMarker, sel};
use objc2_app_kit::{NSApplication, NSApplicationTerminateReply};
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter, Manager};

static APP: OnceLock<AppHandle> = OnceLock::new();

/// The system asks this before ending the app. What it does if the person accepts is what the window does when it closes.
extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: &NSApplication) -> NSApplicationTerminateReply {
    let Some(app) = APP.get().filter(|app| would_be_lost(&app.state::<AppState>())) else {
        return NSApplicationTerminateReply::TerminateNow;
    };
    // Without a window there is nobody to ask.
    let Some(window) = app.webview_windows().into_values().next() else { return NSApplicationTerminateReply::TerminateNow };
    if window.emit("close-asked", ()).is_err() {
        return NSApplicationTerminateReply::TerminateNow;
    }
    // It may be hidden, and the question is inside.
    let _ = (window.unminimize(), window.show(), window.set_focus());
    NSApplicationTerminateReply::TerminateCancel
}

/// Tao, which runs the app, doesn't answer that question, so its delegate learns to. If one day it does, its answer stays.
pub fn ask_first(app: &AppHandle) {
    let _ = APP.set(app.clone());
    let Some(main) = MainThreadMarker::new() else { return };
    let system = NSApplication::sharedApplication(main);
    let Some(delegate) = system.delegate() else { return };
    let object: &AnyObject = delegate.as_ref();
    let class: *const AnyClass = object.class();
    // SAFETY: the types are the ones of `applicationShouldTerminate:`: it gives an `NSUInteger` and gets an object. A class
    // that is already in use can get a method, and it doesn't replace one that is there.
    unsafe {
        let answer = std::mem::transmute::<extern "C-unwind" fn(&AnyObject, Sel, &NSApplication) -> NSApplicationTerminateReply, Imp>(
            should_terminate,
        );
        class_addMethod(class.cast_mut(), sel!(applicationShouldTerminate:), answer, c"Q@:@".as_ptr());
    }
    // It sees what its delegate answers when it gets it.
    system.setDelegate(None);
    system.setDelegate(Some(&delegate));
}
