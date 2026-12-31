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
use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::{GUITHREADINFO, GetGUIThreadInfo, HWND_TOP, IsChild, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos}};

const BAR: f64 = 32.0;  // Microsoft's own height for a title bar
const MENU: f64 = 380.0;  // how wide the list of panels is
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
    /// what it's called in this app only, if someone picked a name in the menu. "name" is what the panel calls itself
    #[serde(default, skip_serializing_if = "Option::is_none")]
    called: Option<String>,
}

impl Panel {
    fn shown(&self) -> &str {
        self.called.as_deref().unwrap_or(&self.name)
    }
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
    /// when the menu showed, and nothing until then
    menu_shown: Option<Instant>,
    /// how big the window was the last time it said so
    size: Option<PhysicalSize<u32>>,
    /// someone is signed in to the panel that's showing, so the menu can sign them out
    signed_in: bool,
    /// goes up every time the menu opens, so that whoever keeps the lights of an earlier one stops
    menu_turn: u64,
    /// the light of each panel in the menu, and when it was seen
    lights: HashMap<String, (&'static str, Instant)>,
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
            "menu" if menu_open => (px(34.0), bar + px(6.0), px(MENU).min(size.width.saturating_sub(px(42.0))), px(menu_height.max(1.0))),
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
    let page = WebviewBuilder::new(name, WebviewUrl::App(format!("{name}.html").into())).background_color(BLACK).focused(false).browser_accelerator_keys(false)
        .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri").on_new_window(|_, _| NewWindowResponse::Deny);
    window.add_child(page, PhysicalPosition::new(0, 0), PhysicalSize::new(1, 1))
}

/// A new page goes on top of the menu too. The menu may be open while a panel's page comes, so it stays the same one.
fn raise_menu(app: &AppHandle) {
    if let Some(menu) = app.get_webview("menu") {
        let _ = menu.with_webview(|page| {
            let mut whole = HWND::default();
            unsafe {
                if page.controller().ParentWindow(&mut whole).is_ok() {
                    let _ = SetWindowPos(whole, Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                }
            }
        });
    }
}

fn need_menu(app: &AppHandle) -> tauri::Result<()> {
    if app.get_webview("menu").is_none() {
        let menu = own_page(app, "menu")?;
        menu.hide()?;
        if let Some(window) = app.get_window("main") {
            // its real width before it measures its height, or every word gets a line of its own
            let scale = window.scale_factor().unwrap_or(1.0);
            let _ = menu.set_size(PhysicalSize::new((MENU * scale).round() as u32, (100.0 * scale).round() as u32));
            edges(&window);
        }
    }
    Ok(())
}

fn show(app: &AppHandle, page: &str) {
    let (before, menu_open) = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        now.asleep = true;  // so arrange shows it, once it has its size
        (std::mem::replace(&mut now.showing, page.to_string()), now.menu_open)
    };
    if before != page && let Some(before) = app.get_webview(&before) {
        let _ = before.hide();
    }
    arrange(app);
    tell(app, "bar");
    if menu_open {
        tell(app, "menu");  // someone's in it, and a page that's only now there doesn't take that away
    } else if let Some(page) = app.get_webview(page) {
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
        if let Err(error) = panel_page(app, &is, &to.panel, &whole) {
            app.state::<App>().0.lock().unwrap().pages.remove(&is);
            return Err(format!("windows couldn't open the page. {error}"));
        }
        raise_menu(app);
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
            None => now.kept.panels.push(Panel { name: name.unwrap_or_else(|| address::short(&to.panel)), url: to.panel, quiet: false, called: None }),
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
    let said = serde_json::json!({"notifications": notifications, "closed": closed, "starts": true, "signs_out": true, "allowed": watch::allowed(app)});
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
    let page = WebviewBuilder::new(is, WebviewUrl::External(url)).background_color(BLACK).focused(false).zoom_hotkeys_enabled(true)  // "show" gives it the focus, unless the menu is open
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
    if to.is_some() {
        close_menu(app);
    }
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
struct Listed {
    name: String,
    /// what the panel calls itself
    given: String,
    url: String,
    /// "on", "wait", "off" or "login", and nothing for the demo
    light: &'static str,
}

#[derive(Serialize)]
struct Bar {
    name: String,
    big: bool,
    focused: bool,
    menu: bool,
    open: Option<String>,
    signed_in: bool,
    panels: Vec<Listed>,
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
        name: open.map_or("classypanel".into(), |panel| panel.shown().to_string()),
        big,
        focused,
        menu: now.menu_open,
        open: open.map(|panel| panel.url.clone()),
        signed_in: now.signed_in,
        panels: now.kept.panels.iter().map(|panel| Listed { name: panel.shown().into(), given: panel.name.clone(), url: panel.url.clone(), light: if panel.url == DEMO { "" } else { now.lights.get(&panel.url).map_or("wait", |light| light.0) } }).collect(),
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
async fn menu(app: AppHandle, open: bool, lost: Option<bool>) {
    if !open {
        // The menu's page also says it lost the focus while windows only moves it around inside of it. Taking it back then made the
        // page say so again, and that went on until the menu closed by itself. So windows is asked where the focus really is.
        if lost == Some(true) {
            std::thread::sleep(Duration::from_millis(60));  // until it got to wherever it's going
            if app.get_webview("menu").is_some_and(|menu| has_focus(&menu)) {
                return;
            }
        }
        // The press that opens the menu also gives the bar the focus, and windows can be late with that: then it takes it from the
        // menu again, and the menu went away as soon as it was there. So right after it opened, it takes the focus back instead.
        let early = {
            let state = app.state::<App>();
            let now = state.0.lock().unwrap();
            now.menu_open && now.menu_shown.is_none_or(|at| at.elapsed() < Duration::from_millis(500))
        };
        if lost == Some(true) && early {
            if let Some(menu) = app.get_webview("menu") {
                let _ = menu.set_focus();
            }
            return;
        }
        return close_menu(&app);
    }
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        // pressing the name while the menu is open closes it, because it loses the focus. that press shouldn't open it again
        if now.menu_open || now.menu_closed.is_some_and(|at| at.elapsed() < Duration::from_millis(300)) {
            return;
        }
        (now.menu_open, now.menu_shown, now.signed_in) = (true, None, false);
    }
    look_signed_in(&app);
    keep_lights(&app);
    if app.get_webview("menu").is_some() {
        tell(&app, "menu");
    } else if need_menu(&app).is_err() {  // a new one draws itself
        return close_menu(&app);
    }
    tell(&app, "bar");
}

/// If what someone types goes to this page.
fn has_focus(page: &Webview) -> bool {
    let (say, said) = std::sync::mpsc::channel();
    let asked = page.with_webview(move |page| {
        let (mut whole, mut now) = (HWND::default(), GUITHREADINFO { cbSize: size_of::<GUITHREADINFO>() as u32, ..Default::default() });
        // 0 is whichever window is in front, so this is also right when that's another program's
        let has = unsafe { page.controller().ParentWindow(&mut whole).is_ok() && GetGUIThreadInfo(0, &mut now).is_ok() && (now.hwndFocus == whole || IsChild(whole, now.hwndFocus).as_bool()) };
        let _ = say.send(has);
    });
    asked.is_ok() && said.recv_timeout(Duration::from_secs(1)).unwrap_or(false)
}

/// Asks every panel on the list if it's there, again and again while the menu is open. Each has a thread of its own, so one that's off
/// doesn't hold up the others.
fn keep_lights(app: &AppHandle) {
    let (turn, urls) = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        now.menu_turn += 1;
        now.lights.retain(|_, light| light.1.elapsed() < Duration::from_secs(60));  // what was true an hour ago says nothing
        (now.menu_turn, now.kept.panels.iter().map(|panel| panel.url.clone()).filter(|url| url != DEMO).collect::<Vec<_>>())
    };
    for url in urls {
        let app = app.clone();
        std::thread::spawn(move || {
            let (mut missed, mut waiting) = (0, None::<Instant>);
            loop {
                let asked = Instant::now();
                let mut light = address::light(&url, &watch::cookies(&app, &url).unwrap_or_default());
                // one missed answer is a hiccup, unless nothing came for all of five seconds. a restart is over in two minutes
                missed = if light != "off" { 0 } else if asked.elapsed() > Duration::from_secs(4) { 2 } else { missed + 1 };
                if light == "wait" && waiting.get_or_insert_with(Instant::now).elapsed() > Duration::from_secs(120) {
                    light = "off";
                } else if light == "off" && missed == 1 {
                    light = "wait";
                } else if light != "wait" {
                    waiting = None;
                }
                let news = {
                    let state = app.state::<App>();
                    let mut now = state.0.lock().unwrap();
                    if !now.menu_open || now.menu_turn != turn || !now.kept.panels.iter().any(|panel| panel.url == url) {
                        return;
                    }
                    // one that was off already stays red while it's asked again
                    if missed == 1 && now.lights.get(&url).is_some_and(|was| was.0 == "off") {
                        light = "off";
                    }
                    now.lights.insert(url.clone(), (light, Instant::now())).is_none_or(|was| was.0 != light)
                };
                if news {
                    tell(&app, "menu");
                }
                std::thread::sleep(Duration::from_secs(if light == "wait" { 1 } else { 4 }));
            }
        });
    }
}

/// The panel that's showing, if its page is the panel's own and not a login in front of it. There's nobody to sign out of the demo.
fn showing_panel(app: &AppHandle) -> Option<(String, Webview)> {
    let url = {
        let state = app.state::<App>();
        let now = state.0.lock().unwrap();
        now.kept.panels.iter().find(|panel| panel.url != DEMO && label(&panel.url) == now.showing)?.url.clone()
    };
    let page = app.get_webview(&label(&url))?;
    let own = page.url().is_ok_and(|at| at.origin().ascii_serialization() == url);
    own.then_some((url, page))
}

/// Asks the panel's page if someone is signed in. The menu doesn't wait for it: a page that's stuck never answers.
fn look_signed_in(app: &AppHandle) {
    let Some((url, page)) = showing_panel(app) else { return };
    let app = app.clone();
    let _ = page.eval_with_callback("Boolean(document.getElementById('logout') && !(document.getElementById('panel') || { hidden: true }).hidden)", move |said| {
        if said != "true" {
            return;
        }
        {
            let state = app.state::<App>();
            let mut now = state.0.lock().unwrap();
            if !now.menu_open || now.showing != label(&url) {
                return;
            }
            now.signed_in = true;
        }
        tell(&app, "menu");
    });
}

/// Signs out of the panel that's showing, the way its own button does. "url" is the one the menu was drawn for.
#[tauri::command]
async fn sign_out(app: AppHandle, url: String) {
    close_menu(&app);
    if let Some((_, page)) = showing_panel(&app).filter(|(showing, _)| showing == &url) {
        let _ = page.eval("document.getElementById('logout').click()");
    }
}

/// The menu says how tall it is every time it's drawn. Only after the first time does it show, so it never jumps, and only then does
/// it get the focus: it's drawn again whenever a light changes.
#[tauri::command]
async fn menu_size(app: AppHandle, height: f64) {
    let (open, first, changed) = {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        let height = height.clamp(40.0, 520.0);
        let (first, changed) = (now.menu_open && now.menu_shown.is_none(), now.menu_height != height);
        now.menu_height = height;
        if first {
            now.menu_shown = Some(Instant::now());
        }
        (now.menu_open, first, changed)
    };
    if open && (first || changed) {
        arrange(&app);
    }
    if let (true, Some(menu)) = (first, app.get_webview("menu")) {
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

/// What a panel is called in this app. Nothing changes on the panel itself, and an empty name gives it its own again.
#[tauri::command]
async fn rename(app: AppHandle, url: String, name: String) {
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        let Some(panel) = now.kept.panels.iter_mut().find(|panel| panel.url == url) else { return };
        panel.called = address::tidy(&name).filter(|called| *called != panel.name);
        keep(&app, &now.kept);
    }
    tell(&app, "menu");
    tell(&app, "bar");
}

/// The order of the list. A panel that isn't named here goes to the end.
#[tauri::command]
async fn order(app: AppHandle, urls: Vec<String>) {
    {
        let state = app.state::<App>();
        let mut now = state.0.lock().unwrap();
        now.kept.panels.sort_by_key(|panel| urls.iter().position(|url| *url == panel.url).unwrap_or(usize::MAX));
        keep(&app, &now.kept);
    }
    tell(&app, "menu");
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
    /// there's a pc on the list, so this is about another one
    more: bool,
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
        Some(Away { name: panel.shown().to_string(), url: url.clone(), why: why.clone() })
    });
    Ok(First { opening: now.opening.as_ref().map(|panel| panel.shown().to_string()), away, back: now.kept.last.is_some(), more: now.kept.panels.iter().any(|panel| panel.url != DEMO), demo: now.kept.panels.iter().any(|panel| panel.url == DEMO) })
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
            // windows also says this when only the window's edges were put back
            let size = there.get_window("main").and_then(|window| window.inner_size().ok());
            if std::mem::replace(&mut there.state::<App>().0.lock().unwrap().size, size) != size {
                close_menu(&there);
            }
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
        .invoke_handler(tauri::generate_handler![bar, window, menu, menu_size, stop_downloads, choose, add, rename, order, remove, sign_out, first, connect, back, help, demo, update])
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
