//! Downloads, like a backup of a whole world. The page's own browser saves them in the Downloads folder and shows how far they
//! are. This only knows that one is going, because closing the window or its page would stop it.
use crate::{App, rest_pages};
use tauri::{AppHandle, Manager, Webview};
use webview2_com::{DownloadStartingEventHandler, Microsoft::Web::WebView2::Win32::*, StateChangedEventHandler};
use windows::{Win32::UI::WindowsAndMessaging::{IDYES, MB_DEFBUTTON2, MB_ICONWARNING, MB_YESNO, MessageBoxW}, core::{Interface, w}};

pub fn follow(page: &Webview) {
    let (app, is) = (page.app_handle().clone(), page.label().to_string());
    let asked = page.with_webview(move |page| {
        let done = unsafe { page.controller().CoreWebView2() }.and_then(|page| page.cast::<ICoreWebView2_4>()).and_then(|page| {
            let starting = DownloadStartingEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let (app, is, mut going) = (app.clone(), is.clone(), true);
                count(&app, &is, true);
                let changed = StateChangedEventHandler::create(Box::new(move |download, _| {
                    let Some(download) = download else { return Ok(()) };
                    let mut state = COREWEBVIEW2_DOWNLOAD_STATE::default();
                    unsafe { download.State(&mut state)? };
                    // someone can pause it and go on later, so this can change more than once
                    let now = state == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS;
                    if now != going {
                        going = now;
                        count(&app, &is, now);
                    }
                    Ok(())
                }));
                unsafe { args.DownloadOperation()?.add_StateChanged(&changed, &mut 0) }
            }));
            unsafe { page.add_DownloadStarting(&starting, &mut 0) }
        });
        if let Err(error) = done {
            eprintln!("couldn't follow the downloads: {error}");
        }
    });
    if let Err(error) = asked {
        eprintln!("couldn't follow the downloads: {error}");
    }
}

fn count(app: &AppHandle, page: &str, more: bool) {
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        let going = now.downloads.entry(page.to_string()).or_default();
        *going = if more { *going + 1 } else { going.saturating_sub(1) };
        now.downloads.retain(|_, going| *going > 0);
    }
    if !more {
        // the window was closed while this went on. now its pages can go too, but not from inside the page itself
        let app = app.clone();
        std::thread::spawn(move || rest_pages(&app));
    }
}

pub fn going(app: &AppHandle) -> bool {
    !app.state::<App>().0.lock().unwrap().downloads.is_empty()
}

/// Closes the app, but asks first if that would stop a download.
pub fn quit(app: &AppHandle) {
    if !going(app) {
        return app.exit(0);
    }
    let app = app.clone();
    std::thread::spawn(move || {  // it waits for an answer, and the window has to go on in the meantime
        let window = app.get_window("main").filter(|window| window.is_visible().unwrap_or(false)).and_then(|window| window.hwnd().ok());
        let words = w!("Something is still downloading, and closing classypanel stops it. Close it anyway?");
        if unsafe { MessageBoxW(window, words, w!("classypanel"), MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2) } == IDYES {
            app.exit(0);
        }
    });
}
