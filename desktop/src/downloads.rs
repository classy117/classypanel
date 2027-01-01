//! Downloads, like a backup of a whole world or the script for copies on this pc. They go to the Downloads folder. The browser in
//! here has no window of its own for them, so the title bar says how far they are, and what's done is shown in its folder.
use crate::{App, label, rest_pages, tell, watch};
use std::{path::Path, sync::atomic::{AtomicBool, Ordering}, time::{Duration, Instant, SystemTime}};
use tauri::{AppHandle, Manager, Webview};
use tauri_plugin_opener::OpenerExt;
use webview2_com::{BytesReceivedChangedEventHandler, DownloadStartingEventHandler, Microsoft::Web::WebView2::Win32::*, StateChangedEventHandler, take_pwstr};
use windows::{Win32::UI::WindowsAndMessaging::{IDYES, MB_DEFBUTTON2, MB_ICONWARNING, MB_YESNO, MessageBoxW}, core::{Interface, PWSTR, w}};

/// Someone pressed "stop". Every download that's going sees it the next time something comes in.
static STOP: AtomicBool = AtomicBool::new(false);

pub fn follow(page: &Webview) {
    let (app, is) = (page.app_handle().clone(), page.label().to_string());
    let asked = page.with_webview(move |page| {
        let done = unsafe { page.controller().CoreWebView2() }.and_then(|page| page.cast::<ICoreWebView2_4>()).and_then(|page| {
            let starting = DownloadStartingEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                unsafe { args.SetHandled(true)? };  // the title bar shows it
                let (app, is, began, mut going) = (app.clone(), is.clone(), Instant::now(), true);
                count(&app, &is, true);
                let there = app.clone();
                let coming = BytesReceivedChangedEventHandler::create(Box::new(move |download, _| {
                    let Some(download) = download else { return Ok(()) };
                    let (mut here, mut all) = (0, 0);
                    unsafe { download.BytesReceived(&mut here)?; download.TotalBytesToReceive(&mut all)? };
                    if STOP.load(Ordering::Relaxed) {
                        return unsafe { download.Cancel() };
                    }
                    loading(&there, so_far(here, all));
                    Ok(())
                }));
                let changed = StateChangedEventHandler::create(Box::new(move |download, _| {
                    let Some(download) = download else { return Ok(()) };
                    let mut state = COREWEBVIEW2_DOWNLOAD_STATE::default();
                    unsafe { download.State(&mut state)? };
                    if state == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS || !going {
                        return Ok(());
                    }
                    going = false;
                    let mut file = PWSTR::null();
                    unsafe { download.ResultFilePath(&mut file)? };
                    ended(&app, &is, take_pwstr(file), state == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED, began.elapsed());
                    count(&app, &is, false);
                    Ok(())
                }));
                unsafe {
                    let download = args.DownloadOperation()?;
                    download.add_BytesReceivedChanged(&coming, &mut 0)?;
                    download.add_StateChanged(&changed, &mut 0)
                }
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

fn so_far(here: i64, all: i64) -> String {
    if all > 0 { format!("downloading, {}%", (here.max(0) * 100 / all).min(100)) } else { format!("downloading, {} mb", here / 1_000_000) }
}

fn loading(app: &AppHandle, words: String) {
    let changed = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        let words = (!now.downloads.is_empty()).then_some(words);
        std::mem::replace(&mut now.loading, words.clone()) != words
    };
    if changed {
        tell(app, "bar");
    }
}

/// The panel's page says how it went. Something small that was just asked for is also shown in its folder, and who isn't looking
/// at that page by then gets a notification. So does everyone whose panel is from before 2.0.0, because its page can't say it.
fn ended(app: &AppHandle, page: &str, file: String, whole: bool, took: Duration) {
    let since = SystemTime::now() - took - Duration::from_secs(5);
    let stopped = !whole && STOP.load(Ordering::Relaxed);
    let (app, page) = (app.clone(), page.to_string());
    std::thread::spawn(move || {  // it asks the window, and this isn't the place to wait for that
        let name = Path::new(&file).file_name().map_or(String::new(), |name| name.to_string_lossy().into_owned());
        let showing = app.state::<App>().0.lock().unwrap().showing == page;
        let open = showing && app.get_window("main").is_some_and(|window| window.is_visible().unwrap_or(false));
        let seen = open && app.get_window("main").is_some_and(|window| window.is_focused().unwrap_or(false));
        let shown = whole && took < Duration::from_secs(20) && open && app.opener().reveal_item_in_dir(&file).is_ok();
        let how = if whole { "saved" } else if stopped { "stopped" } else { "broken" };
        let words = format!("typeof downloaded === 'function' && downloaded({}, '{how}')", serde_json::json!(name));
        let (there, of) = (app.clone(), page.clone());
        let otherwise = move || if !stopped && !shown { notify(&there, &of, &name, whole) };
        match app.get_webview(&page) {
            Some(page) if seen => {
                let _ = page.eval_with_callback(words, move |said| if said != "true" { otherwise() });
            }
            there => {
                if let Some(page) = there {
                    let _ = page.eval(words);
                }
                otherwise();
            }
        }
        // When a file with the same name was there before and is gone now, the browser takes "name (1)" and leaves an empty "name".
        // (Windows gives a new file the birthday of one that just had its name, so this goes by when it was last written.)
        if let Some(first) = without_number(&file) && std::fs::metadata(&first).is_ok_and(|left| left.len() == 0 && left.modified().is_ok_and(|at| at >= since)) {
            let _ = std::fs::remove_file(&first);
        }
    });
}

/// "server (1).tar.gz" was going to be "server.tar.gz".
fn without_number(file: &str) -> Option<String> {
    let (start, rest) = file.rsplit_once(" (")?;
    let (number, end) = rest.split_once(')')?;
    (!number.is_empty() && number.chars().all(|c| c.is_ascii_digit()) && end.starts_with('.')).then(|| format!("{start}{end}"))
}

fn notify(app: &AppHandle, page: &str, name: &str, whole: bool) {
    let panel = app.state::<App>().0.lock().unwrap().kept.panels.iter().find(|panel| label(&panel.url) == page).cloned();
    let (title, text) = if whole { ("Downloaded", format!("{name} is in your Downloads folder.")) }
        else { ("A download stopped halfway", format!("{name} isn't all there. Try it again in the panel.")) };
    if let Some(panel) = panel {
        watch::say(app, &panel, title, text);
    }
}

fn count(app: &AppHandle, page: &str, more: bool) {
    let none = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        let going = now.downloads.entry(page.to_string()).or_default();
        *going = if more { *going + 1 } else { going.saturating_sub(1) };
        now.downloads.retain(|_, going| *going > 0);
        now.downloads.is_empty()
    };
    if none {
        STOP.store(false, Ordering::Relaxed);
    }
    if more || none {
        loading(app, "downloading".into());
    }
    if !more {
        // the window was closed while this went on. now its pages can go too, but not from inside the page itself
        let app = app.clone();
        std::thread::spawn(move || rest_pages(&app));
    }
}

/// Its pc is off the list, so its downloads are over, and the title bar stops talking about them.
pub fn forget(app: &AppHandle, page: &str) {
    let none = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        now.downloads.remove(page).is_some() && now.downloads.is_empty()
    };
    if none {
        STOP.store(false, Ordering::Relaxed);
        loading(app, String::new());
    }
}

pub fn going(app: &AppHandle) -> bool {
    !app.state::<App>().0.lock().unwrap().downloads.is_empty()
}

pub fn stop(app: &AppHandle) {
    if going(app) {
        STOP.store(true, Ordering::Relaxed);
    }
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

#[cfg(test)]
mod tests {
    use super::{so_far, without_number};

    #[test]
    fn numbered() {
        assert_eq!(without_number("C:\\Downloads\\server-1 (12).tar.gz").unwrap(), "C:\\Downloads\\server-1.tar.gz");
        assert_eq!(without_number("C:\\Users\\Ann (work)\\server-1.tar.gz"), None);
        assert_eq!(without_number("server-1.tar.gz"), None);
    }

    #[test]
    fn how_far() {
        assert_eq!(so_far(0, 5_000_000_000), "downloading, 0%");
        assert_eq!(so_far(2_600_000_000, 5_000_000_000), "downloading, 52%");
        assert_eq!(so_far(7, 7), "downloading, 100%");
        assert_eq!(so_far(12_000_000, -1), "downloading, 12 mb");
    }
}
