//! classypanel for Windows: one window that opens the panels you have. It runs no game servers itself.
//!
//! The window holds a few pages. "bar" is the title bar, "menu" the list of panels, and "first" the app's own page for
//! adding one. Those three come with the app. Every panel gets a page of its own next to them, straight from the
//! panel, and that page can't ask the app for anything (see capabilities/).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod address;
mod demo;
mod downloads;
mod startup;
mod watch;

use serde::{Deserialize, Serialize};
use std::{collections::{HashMap, HashSet}, fs, path::PathBuf, sync::Mutex, time::{Duration, Instant}};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Rect, State, Url, Webview, WebviewUrl, Window, WindowEvent, menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder}, window::{Color, WindowBuilder},
};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

const BAR: f64 = 32.0;  // Microsoft's own height for a title bar
const BLACK: Color = Color(0, 0, 0, 255);
const DEMO: &str = "http://demo.localhost";  // see demo.rs
const PAGE: &str = "https://classy117.github.io/classypanel/";
const GUIDE: &str = "https://github.com/classy117/classypanel/blob/main/BETA.md";

#[derive(Clone, Serialize, Deserialize)]
struct Panel {
    name: String,
    url: String,
    /// no notifications from this one on this pc
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    quiet: bool,
}

/// What's kept on this pc: which panels there are, and the one that was open. Signing in is up to each panel's own page.
#[derive(Default, Serialize, Deserialize)]
struct Kept {
    panels: Vec<Panel>,
    last: Option<String>,
    /// closing the window leaves the app by the clock, so it can still tell when something's wrong
    #[serde(default)]
    watch: bool,
}

#[derive(Default)]
struct Now {
    kept: Kept,
    /// the page under the title bar
    showing: String,
    /// the panel that can't be reached, and why
    away: Option<(String, String)>,
    /// the panel that's being asked right now
    opening: Option<Panel>,
    /// goes up with everything someone opens, so a slow panel doesn't come up after they've gone somewhere else
    turn: u64,
    /// the page that's showing is hidden, because the window is minimized. it stops asking its panel for news then
    asleep: bool,
    /// the window is closed and only the icon by the clock is there. the panels' pages are gone until it's opened again
    resting: bool,
    /// the window fills the screen
    big: bool,
    menu_open: bool,
    menu_height: f64,
    menu_closed: Option<Instant>,
    /// a version of the app that's newer than this one
    newer: Option<String>,
    /// panels that have a page already
    pages: HashSet<String>,
    /// how many downloads each page has going
    downloads: HashMap<String, usize>,
    /// what the title bar says about them
    loading: Option<String>,
}

struct App(Mutex<Now>);

impl Kept {
    /// if closing the window leaves the app by the clock. it wouldn't have anything to do there without a panel that may notify
    fn stays(&self) -> bool {
        self.watch && self.panels.iter().any(|panel| panel.url != DEMO && !panel.quiet)
    }
}

fn keep(app: &AppHandle, kept: &Kept) {
    let Ok(folder) = app.path().app_config_dir() else { return };
    // the demo is only there until the app closes
    let kept = Kept {
        panels: kept.panels.iter().filter(|panel| panel.url != DEMO).cloned().collect(),
        last: kept.last.clone().filter(|last| last != DEMO),
        watch: kept.watch,
    };
    let (file, new) = (folder.join("panels.json"), folder.join("panels.new"));
    // the new file first, so a pc that goes off halfway still has the old one
    let done = fs::create_dir_all(&folder).and_then(|_| fs::write(&new, serde_json::to_vec_pretty(&kept).unwrap_or_default())).and_then(|_| fs::rename(&new, &file));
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

/// Puts the pages that can be seen in their place: the bar on top, the one that's showing under it, and the menu below the
/// panel's name. It runs for every step while someone resizes the window, so it leaves the others alone.
fn arrange(app: &AppHandle) {
    let Some(window) = app.get_window("main") else { return };
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else { return };
    if size.width == 0 || size.height == 0 || window.is_minimized().unwrap_or(false) {
        return doze(app);
    }
    let (menu_open, menu_height, showing, woke) = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        (now.menu_open, now.menu_height, now.showing.clone(), std::mem::take(&mut now.asleep))
    };
    let px = |size: f64| (size * scale).round() as u32;
    let bar = px(BAR);
    for page in window.webviews() {
        let (x, y, w, h) = match page.label() {
            "bar" => (0, 0, size.width, bar),
            "menu" if menu_open => (px(34.0), bar + px(6.0), px(300.0).min(size.width.saturating_sub(px(42.0))), px(menu_height.max(1.0))),
            name if name == showing => (0, bar, size.width, size.height.saturating_sub(bar)),
            _ => continue,
        };
        let _ = page.set_bounds(Rect { position: PhysicalPosition::new(x as i32, y as i32).into(), size: PhysicalSize::new(w, h).into() });
        if woke && page.label() == showing {
            let _ = page.show();
        }
    }
}

fn doze(app: &AppHandle) {
    let showing = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        if now.asleep {
            return;
        }
        now.asleep = true;
        now.showing.clone()
    };
    if let Some(page) = app.get_webview(&showing) {
        let _ = page.hide();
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

/// The menu has to be the newest page to be in front, so it goes when a panel gets a page, and is made again after that.
fn need_menu(app: &AppHandle) -> tauri::Result<()> {
    if app.get_webview("menu").is_none() {
        let menu = own_page(app, "menu")?;
        menu.hide()?;
        if let Some(window) = app.get_window("main") {
            // its real width before it measures its height, or every word gets a line of its own
            let scale = window.scale_factor().unwrap_or(1.0);
            let _ = menu.set_size(PhysicalSize::new((300.0 * scale).round() as u32, (100.0 * scale).round() as u32));
            edges(&window);
        }
    }
    Ok(())
}

fn show(app: &AppHandle, page: &str) {
    let before = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        now.asleep = true;  // so arrange shows it, once it has its size
        std::mem::replace(&mut now.showing, page.to_string())
    };
    if before != page && let Some(before) = app.get_webview(&before) {
        let _ = before.hide();
    }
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

fn new_turn(app: &AppHandle) -> u64 {
    let state = app.state::<App>();
    let mut now = state.0.lock().unwrap();
    now.turn += 1;
    now.turn
}

fn is_turn(app: &AppHandle, turn: u64) -> bool {
    app.state::<App>().0.lock().unwrap().turn == turn
}

/// Opens a panel, and adds it if it's new. It's asked first, so a wrong address gets words instead of a browser's error page.
fn open(app: &AppHandle, to: address::Address, turn: u64) -> Result<(), String> {
    let name = if to.panel == DEMO { Some("demo".into()) } else { address::ask(&to.panel)? };
    if !is_turn(app, turn) {
        return Ok(());  // they've gone somewhere else in the meantime
    }
    let is = label(&to.panel);
    let whole = match &to.key {
        Some(key) => format!("{}/#{key}", to.panel),
        None => format!("{}/", to.panel),
    };
    let new = app.state::<App>().0.lock().unwrap().pages.insert(is.clone());
    if new {
        close_menu(app);
        if let Some(menu) = app.get_webview("menu") {
            let _ = menu.close();
        }
        if let Err(error) = panel_page(app, &is, &to.panel, &whole) {
            app.state::<App>().0.lock().unwrap().pages.remove(&is);
            return Err(format!("windows couldn't open the page. {error}"));
        }
        if let Some(window) = app.get_window("main") {
            edges(&window);
        }
    } else if to.key.is_some() && let Some(page) = app.get_webview(&is) {
        // only the part after # changes, so the page has to be told to start again
        let _ = page.eval(format!("location.replace({}); location.reload()", serde_json::to_string(&whole).unwrap_or_default()));
    }
    let stays = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        (now.away, now.opening) = (None, None);
        now.kept.last = Some(to.panel.clone());
        match now.kept.panels.iter_mut().find(|panel| panel.url == to.panel) {
            Some(panel) => panel.name = name.unwrap_or_else(|| panel.name.clone()),
            None => now.kept.panels.push(Panel { name: name.unwrap_or_else(|| address::short(&to.panel)), url: to.panel, quiet: false }),
        }
        keep(app, &now.kept);
        now.kept.stays()
    };
    keep_watch(app, stays);
    show(app, &is);
    if new && let Err(error) = need_menu(app) {  // so it's there when they press the name
        eprintln!("couldn't make the menu: {error}");
    }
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

/// What a panel's page knows about this app, for the notifications in its settings. Only the panel's own address gets it, not a
/// login in front of it. "allowed" is what Windows says.
fn about_notifications(app: &AppHandle, panel: &str) -> Option<String> {
    let (notifications, closed) = {
        let state = app.state::<App>();
        let now = state.0.lock().unwrap();
        (!now.kept.panels.iter().find(|kept| kept.url == panel)?.quiet, now.kept.watch)
    };
    let said = serde_json::json!({"notifications": notifications, "closed": closed, "starts": true, "allowed": watch::allowed(app)});
    Some(format!("if (location.origin === {}) {{ window.classypanelApp = {said}; dispatchEvent(new Event('classypanel-app')); }}", serde_json::to_string(panel).ok()?))
}

/// "closed" is the same for every panel, so all their pages hear about it.
fn tell_panels(app: &AppHandle) {
    let panels: Vec<String> = app.state::<App>().0.lock().unwrap().kept.panels.iter().filter(|panel| panel.url != DEMO).map(|panel| panel.url.clone()).collect();
    for panel in panels {
        if let (Some(page), Some(said)) = (app.get_webview(&label(&panel)), about_notifications(app, &panel)) {
            let _ = page.eval(said);
        }
    }
}

/// A panel's page can't use the app's commands. All it can ask for is this, by going to a classypanel://notifications/... link
/// that never opens: its own notifications on this pc, keeping watch while the window is closed, and a test.
fn asked(app: &AppHandle, panel: &str, url: &Url) {
    // the page has to be the panel's own, and not a login in front of it
    let own = app.get_webview(&label(panel)).and_then(|page| page.url().ok()).is_some_and(|at| at.origin().ascii_serialization() == panel);
    if !own || panel == DEMO || url.host_str() != Some("notifications") {
        return;
    }
    let what = url.path().trim_start_matches('/');
    if what == "test" {
        watch::test(app, panel);
        return tell_panels(app);
    }
    let stays = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        match what {
            "on" | "off" => {
                let Some(kept) = now.kept.panels.iter_mut().find(|kept| kept.url == panel) else { return };
                kept.quiet = what == "off";
            }
            "closed-on" | "closed-off" => now.kept.watch = what == "closed-on",
            _ => return,
        }
        keep(app, &now.kept);
        now.kept.stays()
    };
    keep_watch(app, stays);
    tell_panels(app);
}

fn panel_page(app: &AppHandle, is: &str, panel: &str, whole: &str) -> tauri::Result<Webview> {
    let window = app.get_window("main").ok_or(tauri::Error::WindowNotFound)?;
    let url = Url::parse(whole).map_err(|_| tauri::Error::WindowNotFound)?;
    let (panel, there, elsewhere) = (panel.to_string(), app.clone(), app.clone());
    let named = panel.clone();
    let first = about_notifications(app, &panel).unwrap_or_default();
    let page = WebviewBuilder::new(is, WebviewUrl::External(url)).background_color(BLACK).zoom_hotkeys_enabled(true)
        .disable_drag_drop_handler()  // so mods can be dropped on the panel's page, as in a browser
        .initialization_script(first)
        .on_navigation(move |url| {
            if url.scheme() == "classypanel" {
                let (app, panel, url) = (there.clone(), panel.clone(), url.clone());
                std::thread::spawn(move || asked(&app, &panel, &url));  // not on the thread that draws the window
                return false;
            }
            let stays = address::belongs(&panel, url);
            if !stays {
                outside(&there, url);
            }
            stays
        })
        .on_page_load(move |page, load| {
            if load.event() == PageLoadEvent::Finished && load.url().origin().ascii_serialization() == named {
                learn_name(&page, &named);
                // what the page started with is from when it was made
                let (app, panel) = (page.app_handle().clone(), named.clone());
                std::thread::spawn(move || if let (Some(page), Some(said)) = (app.get_webview(&label(&panel)), about_notifications(&app, &panel)) {
                    let _ = page.eval(said);
                });
            }
        })
        .on_new_window(move |url, _| {
            outside(&elsewhere, &url);
            NewWindowResponse::Deny
        });
    let page = window.add_child(page, PhysicalPosition::new(0, 0), PhysicalSize::new(1, 1))?;
    downloads::follow(&page);
    Ok(page)
}

/// Opens a panel that's on the list. "part" is what its page should show, if a notification was about that.
fn go(app: &AppHandle, url: &str, part: Option<String>) {
    let there = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        let Some(panel) = now.kept.panels.iter().find(|panel| panel.url == url).cloned() else { return };
        let there = now.pages.contains(&label(url));
        now.opening = (!there).then_some(panel);
        there
    };
    let turn = new_turn(app);
    if there {
        // it's been open before, and its own page says so when the server is away
        {
            let state = app.state::<App>();
            let mut now = state.0.lock().unwrap();
            now.kept.last = Some(url.to_string());
            keep(app, &now.kept);
        }
        if let (Some(part), Some(page)) = (part, app.get_webview(&label(url))) {
            let _ = page.eval(format!("location.hash = {}", serde_json::to_string(&part).unwrap_or_default()));
        }
        return show(app, &label(url));
    }
    tell(app, "first");
    show(app, "first");
    if let Err(why) = open(app, address::Address { panel: url.to_string(), key: part }, turn) && is_turn(app, turn) {
        first_page(app, Some((url.to_string(), why)));
    }
}

/// Puts the window back in front, also when it was closed and the app kept watch. "to" is what a pressed notification is about.
fn bring(app: &AppHandle, to: Option<(String, Option<String>)>) {
    let Some(window) = app.get_window("main") else { return };
    let (rested, last) = { let state = app.state::<App>(); let mut now = state.0.lock().unwrap(); (std::mem::take(&mut now.resting), now.kept.last.clone()) };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    arrange(app);
    let app = app.clone();
    match to.or(last.filter(|_| rested).map(|url| (url, None))) {
        Some((url, part)) => { std::thread::spawn(move || go(&app, &url, part)); }  // not on the thread that draws the window
        None if rested => first_page(&app, None),
        None => {}
    }
}

/// The window closes, but the app keeps watch. Without the panels' pages it takes much less memory, and they'd only go on
/// asking for news that nobody sees.
fn rest(app: &AppHandle, window: &Window) {
    close_menu(app);
    let _ = window.hide();
    new_turn(app);
    doze(app);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(3));  // a download that was only just asked for has to show up first
        rest_pages(&app);
    });
}

/// A page that's downloading something stays until that's done, and this runs again then.
fn rest_pages(app: &AppHandle) {
    if app.get_window("main").is_none_or(|window| window.is_visible().unwrap_or(true)) {
        return;
    }
    let pages = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        if !now.downloads.is_empty() || now.resting {
            return;
        }
        (now.resting, now.asleep, now.opening, now.away, now.showing) = (true, true, None, None, "first".into());
        std::mem::take(&mut now.pages)
    };
    for page in pages.iter().map(String::as_str).chain(["menu"]) {
        if let Some(page) = app.get_webview(page) {
            let _ = page.close();
        }
    }
}

/// The app was started again while it's open: from the start menu, or by a pressed notification.
fn again(app: &AppHandle, started: &[String]) {
    if !startup::quietly(started.iter()) {
        bring(app, started.iter().find_map(|word| address::read_link(word)));
    }
}

/// Everything that goes with "also when the app is closed": the icon by the clock, and starting there with Windows.
fn keep_watch(app: &AppHandle, on: bool) {
    if let Err(error) = by_the_clock(app, on) {
        eprintln!("couldn't change the icon by the clock: {error}");
    }
    if let Err(error) = startup::with_windows(on) {
        eprintln!("couldn't change if it starts with windows: {error}");
    }
}

/// The icon by the clock, which is only there while the app keeps watch.
fn by_the_clock(app: &AppHandle, on: bool) -> tauri::Result<()> {
    if !on {
        app.remove_tray_by_id("clock");
        return Ok(());
    }
    if app.tray_by_id("clock").is_some() {
        return Ok(());
    }
    let menu = MenuBuilder::new(app).text("open", "Open classypanel").text("quit", "Quit").build()?;
    let mut tray = TrayIconBuilder::with_id("clock").tooltip("classypanel").menu(&menu).show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => bring(app, None),
            "quit" => downloads::quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                bring(tray.app_handle(), None);
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app).map(|_| ())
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
    newer: Option<String>,
    loading: Option<String>,
    version: &'static str,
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
        newer: now.newer.clone(),
        loading: now.loading.clone(),
        version: env!("CARGO_PKG_VERSION"),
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
async fn stop_downloads(app: AppHandle) {
    downloads::stop(&app);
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
    if app.get_webview("menu").is_some() {
        tell(&app, "menu");
    } else if need_menu(&app).is_err() {  // a new one draws itself
        return close_menu(&app);
    }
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
    go(&app, &url, None);
}

#[tauri::command]
async fn add(app: AppHandle) {
    close_menu(&app);
    new_turn(&app);
    first_page(&app, None);
}

/// Forgets a panel, and signs this pc out of it.
#[tauri::command]
async fn remove(app: AppHandle, url: String) {
    let is = label(&url);
    let (was_open, stays) = {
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
        now.downloads.remove(&is);
        keep(&app, &now.kept);
        (now.showing == is || now.opening.as_ref().is_some_and(|panel| panel.url == url), now.kept.stays())
    };
    keep_watch(&app, stays);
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
        new_turn(&app);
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
    /// the demo is on the list already
    demo: bool,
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
    Ok(First { opening: now.opening.as_ref().map(|panel| panel.name.clone()), away, back: now.kept.last.is_some(), demo: now.kept.panels.iter().any(|panel| panel.url == DEMO) })
}

#[tauri::command]
async fn connect(app: AppHandle, text: String) -> Result<(), String> {
    let to = address::read(&text)?;
    let turn = new_turn(&app);
    open(&app, to, turn)
}

#[tauri::command]
async fn back(app: AppHandle) {
    let last = app.state::<App>().0.lock().unwrap().kept.last.clone();
    if let Some(url) = last {
        go(&app, &url, None);
    }
}

#[tauri::command]
async fn demo(app: AppHandle) -> Result<(), String> {
    let turn = new_turn(&app);
    open(&app, address::Address { panel: DEMO.into(), key: None }, turn)
}

#[tauri::command]
async fn update(app: AppHandle) {
    close_menu(&app);
    if let Ok(url) = Url::parse(PAGE) {
        outside(&app, &url);
    }
}

#[tauri::command]
async fn help(app: AppHandle) {
    if let Ok(url) = Url::parse(GUIDE) {
        outside(&app, &url);
    }
}

/// "quietly" is only the icon by the clock, when Windows starts the app.
fn start(app: &AppHandle, quietly: bool) -> tauri::Result<()> {
    let window = WindowBuilder::new(app, "main").title("classypanel").inner_size(1280.0, 860.0).min_inner_size(400.0, 480.0).prevent_overflow().center()
        .decorations(false).shadow(true).background_color(BLACK).theme(Some(tauri::Theme::Dark)).visible(!quietly).build()?;
    if quietly {
        window.hide()?;  // filling the screen, like last time, would show it
    }
    let there = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
            close_menu(&there);
            arrange(&there);
            // only the shape of one button depends on it
            let big = there.get_window("main").is_some_and(|window| window.is_maximized().unwrap_or(false));
            let changed = std::mem::replace(&mut there.state::<App>().0.lock().unwrap().big, big) != big;
            if changed {
                tell(&there, "bar");
            }
        }
        WindowEvent::CloseRequested { api, .. } => {
            let stays = there.state::<App>().0.lock().unwrap().kept.stays();
            if let (true, Some(window)) = (stays, there.get_window("main")) {
                api.prevent_close();
                rest(&there, &window);
            } else if downloads::going(&there) {
                api.prevent_close();
                downloads::quit(&there);
            }
        }
        WindowEvent::Focused(_) => tell(&there, "bar"),
        _ => {}
    });
    let app = app.clone();
    // pages can't be made while the app is still starting, so that happens next to it
    std::thread::spawn(move || {
        let made = own_page(&app, "bar").and_then(|_| own_page(&app, "first"));
        if let Err(error) = made {
            eprintln!("couldn't open the window's pages: {error}");
            return app.exit(1);
        }
        edges(&window);
        let (last, watching) = { let state = app.state::<App>(); let now = state.0.lock().unwrap(); (now.kept.last.clone(), now.kept.stays()) };
        keep_watch(&app, watching);
        if quietly {
            watch::newer(app.clone());
            return watch::begin(app);
        }
        // a notification that was pressed after the app closed
        let pressed = std::env::args().find_map(|word| address::read_link(&word))
            .filter(|(url, _)| app.state::<App>().0.lock().unwrap().kept.panels.iter().any(|panel| &panel.url == url));
        match pressed.or(last.map(|url| (url, None))) {
            Some((url, part)) => {
                arrange(&app);
                go(&app, &url, part);
            }
            None => first_page(&app, None),
        }
        watch::newer(app.clone());
        watch::begin(app);
    });
    Ok(())
}

fn main() {
    tauri::Builder::default()
        // a second start only brings the window back
        .plugin(tauri_plugin_single_instance::init(|app, started, _| again(app, &started)))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED).build())
        .register_uri_scheme_protocol("demo", |_, request| demo::answer(request))
        .invoke_handler(tauri::generate_handler![bar, window, menu, menu_size, stop_downloads, choose, add, remove, first, connect, back, help, demo, update])
        .setup(|app| {
            let file = app.path().app_config_dir()?.join("panels.json");
            let kept = kept(file);
            let quietly = startup::quietly(std::env::args());
            if quietly && !kept.stays() {
                std::process::exit(0);  // there's nothing to watch any more
            }
            // like it was closed: the first press opens the last panel
            app.manage(App(Mutex::new(Now { kept, menu_height: 100.0, resting: quietly, asleep: quietly, showing: if quietly { "first".into() } else { String::new() }, ..Now::default() })));
            start(app.handle(), quietly)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("couldn't start classypanel");
}
