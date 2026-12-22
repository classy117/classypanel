//! classypanel for Windows: one window that opens the panels you have. It runs no game servers itself.
//!
//! The window holds a few pages. "bar" is the title bar, "menu" the list of panels, and "first" the app's own page for
//! adding one. Those three come with the app. Every panel gets a page of its own next to them, straight from the
//! panel, and that page can't ask the app for anything (see capabilities/).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod address;

use serde::{Deserialize, Serialize};
use std::{collections::HashSet, fs, path::PathBuf, sync::Mutex, time::{Duration, Instant}};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Rect, State, Url, Webview, WebviewUrl, Window, WindowEvent,
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder}, window::{Color, WindowBuilder},
};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

const BAR: f64 = 32.0;  // Microsoft's own height for a title bar
const BLACK: Color = Color(0, 0, 0, 255);
const GUIDE: &str = "https://github.com/classy117/classypanel/blob/main/BETA.md";

#[derive(Clone, Serialize, Deserialize)]
struct Panel {
    name: String,
    url: String,
}

/// What's kept on this pc: which panels there are, and the one that was open. Signing in is up to each panel's own page.
#[derive(Default, Serialize, Deserialize)]
struct Kept {
    panels: Vec<Panel>,
    last: Option<String>,
}

#[derive(Default)]
struct Now {
    kept: Kept,
    /// the page under the title bar
    showing: String,
    /// the panel that can't be reached, and why
    away: Option<(String, String)>,
    /// the panel that's being asked right now, by name
    opening: Option<String>,
    menu_open: bool,
    menu_height: f64,
    menu_closed: Option<Instant>,
    /// panels that have a page already
    pages: HashSet<String>,
}

struct App(Mutex<Now>);

fn keep(app: &AppHandle, kept: &Kept) {
    let Ok(folder) = app.path().app_config_dir() else { return };
    let (file, new) = (folder.join("panels.json"), folder.join("panels.new"));
    // the new file first, so a pc that goes off halfway still has the old one
    let done = fs::create_dir_all(&folder).and_then(|_| fs::write(&new, serde_json::to_vec_pretty(kept).unwrap_or_default())).and_then(|_| fs::rename(&new, &file));
    if let Err(error) = done {
        eprintln!("couldn't keep the list of panels: {error}");
    }
}

fn kept(file: PathBuf) -> Kept {
    let mut kept: Kept = fs::read(file).ok().and_then(|data| serde_json::from_slice(&data).ok()).unwrap_or_default();
    kept.panels.retain(|panel| address::read(&panel.url).is_ok_and(|read| read.panel == panel.url));
    kept
}

fn label(panel: &str) -> String {
    let safe: String = panel.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' }).collect();
    format!("panel-{safe}")
}

/// Puts every page in its place: the bar on top, the one that's showing under it, and the menu below the panel's name.
fn arrange(app: &AppHandle) {
    let Some(window) = app.get_window("main") else { return };
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else { return };
    if size.width == 0 || size.height == 0 {
        return;  // minimized
    }
    let (menu_height, showing) = { let now = app.state::<App>(); let now = now.0.lock().unwrap(); (now.menu_height, now.showing.clone()) };
    let px = |size: f64| (size * scale).round() as u32;
    let bar = px(BAR);
    for page in window.webviews() {
        let (x, y, w, h) = match page.label() {
            "bar" => (0, 0, size.width, bar),
            "menu" => (px(34.0), bar + px(6.0), px(300.0).min(size.width.saturating_sub(px(42.0))), px(menu_height.max(1.0))),
            _ => (0, bar, size.width, size.height.saturating_sub(bar)),
        };
        let _ = page.set_bounds(Rect { position: PhysicalPosition::new(x as i32, y as i32).into(), size: PhysicalSize::new(w, h).into() });
        if page.label() != "bar" && page.label() != "menu" {
            let _ = if page.label() == showing { page.show() } else { page.hide() };
        }
    }
}

/// A new page goes on top of the others, and also covers the edges that resize the window. This puts those back on top.
fn edges(window: &Window) {
    let _ = window.set_resizable(false);
    let _ = window.set_resizable(true);
}

fn tell(app: &AppHandle, page: &str) {
    if let Some(page) = app.get_webview(page) {
        let _ = page.eval("window.draw && draw()");
    }
}

fn outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "https" | "http") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

fn own_page(app: &AppHandle, name: &str) -> tauri::Result<Webview> {
    let window = app.get_window("main").ok_or(tauri::Error::WindowNotFound)?;
    let page = WebviewBuilder::new(name, WebviewUrl::App(format!("{name}.html").into())).background_color(BLACK).browser_accelerator_keys(false)
        .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri").on_new_window(|_, _| NewWindowResponse::Deny);
    window.add_child(page, PhysicalPosition::new(0, 0), PhysicalSize::new(1, 1))
}

/// The menu has to be the newest page to be in front, so it's made again after a panel's page.
fn new_menu(app: &AppHandle) -> tauri::Result<()> {
    if let Some(old) = app.get_webview("menu") {
        old.close()?;
    }
    own_page(app, "menu")?.hide()
}

fn show(app: &AppHandle, page: &str) {
    app.state::<App>().0.lock().unwrap().showing = page.to_string();
    arrange(app);
    tell(app, "bar");
    if let Some(page) = app.get_webview(page) {
        let _ = page.set_focus();
    }
}

fn first_page(app: &AppHandle, away: Option<(String, String)>) {
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        (now.away, now.opening) = (away, None);
    }
    tell(app, "first");
    show(app, "first");
}

fn close_menu(app: &AppHandle) {
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        if !now.menu_open {
            return;
        }
        (now.menu_open, now.menu_closed) = (false, Some(Instant::now()));
    }
    if let Some(menu) = app.get_webview("menu") {
        let _ = menu.hide();
    }
    tell(app, "bar");
}

/// Opens a panel, and adds it if it's new. It's asked first, so a wrong address gets words instead of a browser's error page.
fn open(app: &AppHandle, to: address::Address) -> Result<(), String> {
    let name = address::ask(&to.panel)?;
    let is = label(&to.panel);
    let whole = match &to.pair {
        Some(code) => format!("{}/#pair={code}", to.panel),
        None => format!("{}/", to.panel),
    };
    let made = !app.state::<App>().0.lock().unwrap().pages.insert(is.clone());
    if !made {
        let made = panel_page(app, &is, &to.panel, &whole).and_then(|_| new_menu(app));
        if let Err(error) = made {
            app.state::<App>().0.lock().unwrap().pages.remove(&is);
            return Err(format!("windows couldn't open the page. {error}"));
        }
        if let Some(window) = app.get_window("main") {
            edges(&window);
        }
    } else if to.pair.is_some() && let Some(page) = app.get_webview(&is) {
        // only the part after # changes, so the page has to be told to start again
        let _ = page.eval(format!("location.replace({}); location.reload()", serde_json::to_string(&whole).unwrap_or_default()));
    }
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        (now.away, now.opening) = (None, None);
        now.kept.last = Some(to.panel.clone());
        match now.kept.panels.iter_mut().find(|panel| panel.url == to.panel) {
            Some(panel) => panel.name = name.unwrap_or_else(|| panel.name.clone()),
            None => now.kept.panels.push(Panel { name: name.unwrap_or_else(|| address::short(&to.panel)), url: to.panel }),
        }
        keep(app, &now.kept);
    }
    show(app, &is);
    Ok(())
}

/// Behind a cloudflare login, the panel's name only shows once someone is through it. So the page is asked again when it's there.
fn learn_name(page: &Webview, panel: &str) {
    let (app, panel) = (page.app_handle().clone(), panel.to_string());
    let _ = page.eval_with_callback("(document.getElementById('ownerName') || {}).value || ''", move |said| {
        let Some(name) = serde_json::from_str::<String>(&said).ok().and_then(|said| address::tidy(&said)) else { return };
        {
            let state = app.state::<App>();
            let mut now = state.0.lock().unwrap();
            match now.kept.panels.iter_mut().find(|kept| kept.url == panel) {
                Some(kept) if kept.name != name => kept.name = name,
                _ => return,
            }
            keep(&app, &now.kept);
        }
        tell(&app, "bar");
    });
}

fn panel_page(app: &AppHandle, is: &str, panel: &str, whole: &str) -> tauri::Result<Webview> {
    let window = app.get_window("main").ok_or(tauri::Error::WindowNotFound)?;
    let url = Url::parse(whole).map_err(|_| tauri::Error::WindowNotFound)?;
    let (panel, there, elsewhere) = (panel.to_string(), app.clone(), app.clone());
    let named = panel.clone();
    let page = WebviewBuilder::new(is, WebviewUrl::External(url)).background_color(BLACK).zoom_hotkeys_enabled(true)
        .disable_drag_drop_handler()  // so mods can be dropped on the panel's page, as in a browser
        .on_navigation(move |url| {
            let stays = address::belongs(&panel, url);
            if !stays {
                outside(&there, url);
            }
            stays
        })
        .on_page_load(move |page, load| {
            if load.event() == PageLoadEvent::Finished && load.url().origin().ascii_serialization() == named {
                learn_name(&page, &named);
            }
        })
        .on_new_window(move |url, _| {
            outside(&elsewhere, &url);
            NewWindowResponse::Deny
        });
    window.add_child(page, PhysicalPosition::new(0, 0), PhysicalSize::new(1, 1))
}

fn go(app: &AppHandle, url: &str) {
    let Ok(to) = address::read(url) else { return };
    let there = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        let Some(name) = now.kept.panels.iter().find(|panel| panel.url == url).map(|panel| panel.name.clone()) else { return };
        let there = now.pages.contains(&label(url));
        now.opening = (!there).then_some(name);
        there
    };
    if there {
        // it's been open before, and its own page says so when the server is away
        {
            let state = app.state::<App>();
            let mut now = state.0.lock().unwrap();
            now.kept.last = Some(url.to_string());
            keep(app, &now.kept);
        }
        return show(app, &label(url));
    }
    tell(app, "first");
    show(app, "first");
    if let Err(why) = open(app, to) {
        first_page(app, Some((url.to_string(), why)));
    }
}

// What the app's own pages can ask for. They're async, because a page can't be made on the thread that draws the window.

#[derive(Serialize)]
struct Bar {
    name: String,
    big: bool,
    focused: bool,
    menu: bool,
    open: Option<String>,
    panels: Vec<Panel>,
}

#[tauri::command]
async fn bar(window: Window, state: State<'_, App>) -> Result<Bar, String> {
    // these wait for the thread that draws the window, which may be waiting for the lock. so they come before it
    let (big, focused) = (window.is_maximized().unwrap_or(false), window.is_focused().unwrap_or(true));
    let now = state.0.lock().unwrap();
    let open = now.kept.panels.iter().find(|panel| label(&panel.url) == now.showing);
    Ok(Bar {
        name: open.map_or("classypanel".into(), |panel| panel.name.clone()),
        big,
        focused,
        menu: now.menu_open,
        open: open.map(|panel| panel.url.clone()),
        panels: now.kept.panels.clone(),
    })
}

#[tauri::command]
async fn window(window: Window, button: String) {
    let _ = match button.as_str() {
        "small" => window.minimize(),
        "big" if window.is_maximized().unwrap_or(false) => window.unmaximize(),
        "big" => window.maximize(),
        "close" => window.close(),
        _ => Ok(()),
    };
}

#[tauri::command]
async fn menu(app: AppHandle, open: bool) {
    if !open {
        return close_menu(&app);
    }
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        // pressing the name while the menu is open closes it, because it loses the focus. that press shouldn't open it again
        if now.menu_open || now.menu_closed.is_some_and(|at| at.elapsed() < Duration::from_millis(300)) {
            return;
        }
        now.menu_open = true;
    }
    tell(&app, "menu");
    tell(&app, "bar");
}

/// The menu says how tall it is once it's drawn. Only then does it show, so it never jumps.
#[tauri::command]
async fn menu_size(app: AppHandle, height: f64) {
    let open = { let state = app.state::<App>(); let mut now = state.0.lock().unwrap(); now.menu_height = height.clamp(40.0, 520.0); now.menu_open };
    if let (true, Some(menu)) = (open, app.get_webview("menu")) {
        arrange(&app);
        let _ = menu.show();
        let _ = menu.set_focus();
    }
}

#[tauri::command]
async fn choose(app: AppHandle, url: String) {
    close_menu(&app);
    go(&app, &url);
}

#[tauri::command]
async fn add(app: AppHandle) {
    close_menu(&app);
    first_page(&app, None);
}

/// Forgets a panel, and signs this pc out of it.
#[tauri::command]
async fn remove(app: AppHandle, url: String) {
    let is = label(&url);
    let was_open = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        if !now.kept.panels.iter().any(|panel| panel.url == url) {
            return;
        }
        now.kept.panels.retain(|panel| panel.url != url);
        if now.kept.last.as_ref() == Some(&url) {
            now.kept.last = None;
        }
        now.pages.remove(&is);
        keep(&app, &now.kept);
        now.showing == is
    };
    if let Some(page) = app.get_webview(&is) {
        let _ = page.close();
    }
    if let (Some(bar), Ok(to)) = (app.get_webview("bar"), Url::parse(&url)) {
        for cookie in bar.cookies_for_url(to).unwrap_or_default() {
            let _ = bar.delete_cookie(cookie);
        }
    }
    if was_open {
        close_menu(&app);
        first_page(&app, None);
    } else {
        tell(&app, "menu");
        tell(&app, "bar");
    }
}

#[derive(Serialize)]
struct First {
    opening: Option<String>,
    away: Option<Away>,
    /// there's a panel to go back to
    back: bool,
}

#[derive(Serialize)]
struct Away {
    name: String,
    url: String,
    why: String,
}

#[tauri::command]
async fn first(state: State<'_, App>) -> Result<First, String> {
    let now = state.0.lock().unwrap();
    let away = now.away.as_ref().and_then(|(url, why)| {
        let panel = now.kept.panels.iter().find(|panel| &panel.url == url)?;
        Some(Away { name: panel.name.clone(), url: url.clone(), why: why.clone() })
    });
    Ok(First { opening: now.opening.clone(), away, back: now.kept.last.is_some() })
}

#[tauri::command]
async fn connect(app: AppHandle, text: String) -> Result<(), String> {
    open(&app, address::read(&text)?)
}

#[tauri::command]
async fn back(app: AppHandle) {
    let last = app.state::<App>().0.lock().unwrap().kept.last.clone();
    if let Some(url) = last {
        go(&app, &url);
    }
}

#[tauri::command]
async fn help(app: AppHandle) {
    if let Ok(url) = Url::parse(GUIDE) {
        outside(&app, &url);
    }
}

fn start(app: &AppHandle) -> tauri::Result<()> {
    let window = WindowBuilder::new(app, "main").title("classypanel").inner_size(1280.0, 860.0).min_inner_size(400.0, 480.0).prevent_overflow().center()
        .decorations(false).shadow(true).background_color(BLACK).theme(Some(tauri::Theme::Dark)).build()?;
    let there = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
            close_menu(&there);
            arrange(&there);
            tell(&there, "bar");
        }
        WindowEvent::Focused(_) => tell(&there, "bar"),
        _ => {}
    });
    let app = app.clone();
    // pages can't be made while the app is still starting, so that happens next to it
    std::thread::spawn(move || {
        let made = own_page(&app, "bar").and_then(|_| own_page(&app, "first")).and_then(|_| new_menu(&app));
        if let Err(error) = made {
            eprintln!("couldn't open the window's pages: {error}");
            return app.exit(1);
        }
        edges(&window);
        let last = app.state::<App>().0.lock().unwrap().kept.last.clone();
        match last {
            Some(url) => {
                arrange(&app);
                go(&app, &url);
            }
            None => first_page(&app, None),
        }
    });
    Ok(())
}

fn main() {
    tauri::Builder::default()
        // a second start only brings the window back
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED).build())
        .invoke_handler(tauri::generate_handler![bar, window, menu, menu_size, choose, add, remove, first, connect, back, help])
        .setup(|app| {
            let file = app.path().app_config_dir()?.join("panels.json");
            app.manage(App(Mutex::new(Now { kept: kept(file), menu_height: 100.0, ..Now::default() })));
            start(app.handle())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("couldn't start classypanel");
}
