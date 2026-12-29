//! Keeps an eye on the panels, and shows a Windows notification when one says that something's wrong. Web pages in an app
//! can't get the notifications a browser gets, so the app asks the panels itself, once a minute.
use crate::{App, DEMO, Panel, address, label, tell};
use serde::Deserialize;
use std::{collections::HashMap, fs, sync::atomic::{AtomicU64, Ordering}, thread, time::{Duration, SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Manager, Url};
use windows::{Data::Xml::Dom::XmlDocument, UI::Notifications::{NotificationSetting, ToastNotification, ToastNotificationManager, ToastNotifier}, core::HSTRING};

const DAY: u64 = 24 * 3600;
const NEWEST: &str = "https://api.github.com/repos/classy117/classypanel/releases/latest";

#[derive(Deserialize)]
struct Alert {
    id: String,
    title: String,
    text: String,
    #[serde(default)]
    open: String,
    /// which of its servers, from panel 2.0 on
    #[serde(default)]
    server: String,
}

impl Alert {
    /// "console-zomboid", or without the server from an older panel
    fn part(&self) -> String {
        if self.open.is_empty() || self.server.is_empty() { self.open.clone() } else { format!("{}-{}", self.open, self.server) }
    }
}

#[derive(Deserialize)]
struct Alerts {
    alerts: Vec<Alert>,
}

/// What was told already, and when: "https://homebase.example.ts.net down-minecraft"
type Told = HashMap<String, u64>;
/// How many times in a row something that was told wasn't there. A panel that wasn't asked for a while first has to look, and
/// says until then that all is well.
type Missed = HashMap<String, u8>;

pub fn begin(app: AppHandle) {
    thread::spawn(move || {
        let Ok(file) = app.path().app_config_dir().map(|folder| folder.join("told.json")) else { return };
        let mut told: Told = fs::read(&file).ok().and_then(|data| serde_json::from_slice(&data).ok()).unwrap_or_default();
        let mut missed = Missed::new();
        thread::sleep(Duration::from_secs(10));  // the panel's own page comes first
        loop {
            let before = told.clone();
            round(&app, &mut told, &mut missed);
            if told != before && let Err(error) = fs::write(&file, serde_json::to_vec(&told).unwrap_or_default()) {
                eprintln!("couldn't keep what was told: {error}");
            }
            thread::sleep(Duration::from_secs(60));
        }
    });
}

/// Once a day: is there a newer app? The menu then has a line that opens the download page. Nothing installs itself.
pub fn newer(app: AppHandle) {
    thread::spawn(move || loop {
        let said = address::agent().get(NEWEST).header("User-Agent", "classypanel-app").call().ok()
            .and_then(|mut answer| answer.body_mut().with_config().limit(200_000).read_to_string().ok())
            .and_then(|said| serde_json::from_str::<serde_json::Value>(&said).ok());
        let newest = said.as_ref().and_then(|said| said["tag_name"].as_str()?.strip_prefix("windows-v"));
        let found = newest.filter(|newest| after(newest, env!("CARGO_PKG_VERSION"))).map(String::from);
        if found.is_some() {
            app.state::<App>().0.lock().unwrap().newer = found;
            tell(&app, "bar");
        }
        thread::sleep(Duration::from_secs(if said.is_some() { DAY } else { 3600 }));  // without the internet, a bit sooner
    });
}

/// If one version like 1.10.0 comes after another. Anything else never does.
fn after(one: &str, other: &str) -> bool {
    let read = |text: &str| -> Option<Vec<u32>> { text.split('.').map(|part| part.parse().ok()).collect::<Option<Vec<u32>>>().filter(|parts| parts.len() == 3) };
    read(one).zip(read(other)).is_some_and(|(one, other)| one > other)
}

fn round(app: &AppHandle, told: &mut Told, missed: &mut Missed) {
    let (panels, showing) = { let state = app.state::<App>(); let now = state.0.lock().unwrap(); (now.kept.panels.clone(), now.showing.clone()) };
    let panels: Vec<Panel> = panels.into_iter().filter(|panel| panel.url != DEMO && !panel.quiet).collect();
    told.retain(|key, _| panels.iter().any(|panel| key.starts_with(&format!("{} ", panel.url))));
    let looking = app.get_window("main").is_some_and(|window| window.is_visible().unwrap_or(false) && window.is_focused().unwrap_or(false));
    for panel in &panels {
        let Some(alerts) = ask(app, &panel.url) else { continue };  // away, signed out, or an older panel. what was told stays
        for alert in news(told, missed, &panel.url, alerts, seconds()) {
            // whoever has that panel in front of them sees it there
            if !(looking && showing == label(&panel.url)) {
                show(app, panel, &alert, panels.len() > 1);
            }
        }
    }
}

/// The ones to tell about: each once, and again every day while it lasts (copies every week), like the panel does it for phones.
fn news(told: &mut Told, missed: &mut Missed, panel: &str, alerts: Vec<Alert>, now: u64) -> Vec<Alert> {
    let key = |alert: &Alert| format!("{panel} {}", alert.id);
    let there: Vec<String> = alerts.iter().map(key).collect();
    told.retain(|key, _| {
        if !key.starts_with(&format!("{panel} ")) {
            return true;
        }
        let times = if there.contains(key) { 0 } else { missed.get(key).unwrap_or(&0) + 1 };
        missed.insert(key.clone(), times);
        times < 3
    });
    alerts.into_iter().filter(|alert| {
        let wait = if alert.id.starts_with("copy") { 7 * DAY } else { DAY };
        let due = told.get(&key(alert)).is_none_or(|at| now.saturating_sub(*at) >= wait);
        if due {
            told.insert(key(alert), now);
        }
        due
    }).collect()
}

fn seconds() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_secs())
}

/// The cookies of whoever is signed in on the panel's page here.
pub fn cookies(app: &AppHandle, panel: &str) -> Option<String> {
    let cookies = app.get_webview("bar")?.cookies_for_url(Url::parse(panel).ok()?).ok()?;
    let cookies: Vec<String> = cookies.iter().map(|cookie| format!("{}={}", cookie.name(), cookie.value())).collect();
    (!cookies.is_empty()).then(|| cookies.join("; "))
}

/// Asks as whoever is signed in on the panel's page here.
fn ask(app: &AppHandle, panel: &str) -> Option<Vec<Alert>> {
    let cookies = cookies(app, panel)?;
    let mut answer = address::agent().get(format!("{panel}/api/alerts")).header("Cookie", cookies).call().ok()?;
    if answer.status() != 200 {
        return None;
    }
    let said = answer.body_mut().with_config().limit(200_000).read_to_string().ok()?;
    Some(serde_json::from_str::<Alerts>(&said).ok()?.alerts)
}

/// One that someone asked for, to see what they look like. The words are the app's own, so a page can't use this to say something.
pub fn test(app: &AppHandle, panel: &str) {
    static LAST: AtomicU64 = AtomicU64::new(0);
    if seconds().saturating_sub(LAST.swap(seconds(), Ordering::Relaxed)) < 2 {
        return;
    }
    let Some(panel) = app.state::<App>().0.lock().unwrap().kept.panels.iter().find(|kept| kept.url == panel).cloned() else { return };
    let text = format!("Nothing is wrong. When something is, {} tells you like this.", panel.shown());
    show(app, &panel, &Alert { id: "test".into(), title: "It works".into(), text, open: String::new(), server: String::new() }, false);
}

/// Something about the app itself, like a download that's done.
pub fn say(app: &AppHandle, panel: &Panel, title: &str, text: String) {
    show(app, panel, &Alert { id: "app".into(), title: title.into(), text, open: String::new(), server: String::new() }, false);
}

/// False when notifications are turned off for this app in Windows itself. "Do not disturb" isn't in that.
pub fn allowed(app: &AppHandle) -> bool {
    notifier(app).and_then(|windows| windows.Setting()).map_or(true, |setting| setting == NotificationSetting::Enabled)
}

fn notifier(app: &AppHandle) -> windows::core::Result<ToastNotifier> {
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(&app.config().identifier))
}

/// Pressing it opens a classypanel: link, which Windows gives to this app, also if it was closed in the meantime.
fn show(app: &AppHandle, panel: &Panel, alert: &Alert, several: bool) {
    let text = |text: &str| {
        let short: String = text.chars().filter(|c| !c.is_control()).take(300).collect();
        short.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
    };
    let whose = if several { format!("<text placement=\"attribution\">{}</text>", text(panel.shown())) } else { String::new() };
    let toast = format!("<toast activationType=\"protocol\" launch=\"{}\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text>{whose}</binding></visual></toast>",
        text(&address::link(&panel.url, &alert.part())), text(&alert.title), text(&alert.text));
    let shown = (|| {
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from(toast))?;
        notifier(app)?.Show(&ToastNotification::CreateToastNotification(&xml)?)
    })();
    if let Err(error) = shown {
        eprintln!("couldn't show a notification: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert!(after("1.10.0", "1.9.3") && after("2.0.0", "1.99.99"));
        assert!(!after("1.0.0", "1.0.0") && !after("0.9.0", "1.0.0") && !after("1.0", "0.1.0") && !after("9.9.9-beta", "1.0.0"));
    }

    #[test]
    fn says_which_server() {
        let part = |said: &str| serde_json::from_str::<Alert>(said).unwrap().part();
        assert_eq!(part(r#"{"id": "down-zomboid", "title": "", "text": "", "open": "console", "server": "zomboid", "since": 1}"#), "console-zomboid");
        assert_eq!(part(r#"{"id": "down-zomboid", "title": "", "text": "", "open": "console"}"#), "console");
        assert_eq!(part(r#"{"id": "disk", "title": "", "text": "", "open": "", "server": ""}"#), "");
    }

    #[test]
    fn tells_once() {
        let alerts = |ids: &[&str]| ids.iter().map(|id| Alert { id: id.to_string(), title: String::new(), text: String::new(), open: String::new(), server: String::new() }).collect::<Vec<_>>();
        let (mut told, mut missed) = (Told::new(), Missed::new());
        let mut ask = |panel: &str, ids: &[&str], now: u64| news(&mut told, &mut missed, panel, alerts(ids), now).into_iter().map(|alert| alert.id).collect::<Vec<_>>();
        assert_eq!(ask("https://a", &["down-minecraft", "copy-minecraft"], 0), ["down-minecraft", "copy-minecraft"]);
        assert!(ask("https://a", &["down-minecraft", "copy-minecraft"], 60).is_empty());
        assert_eq!(ask("https://b", &["down-minecraft"], 60), ["down-minecraft"]);
        assert_eq!(ask("https://a", &["down-minecraft", "copy-minecraft"], DAY), ["down-minecraft"]);
        assert!(ask("https://a", &[], DAY + 60).is_empty());
        assert!(ask("https://a", &["down-minecraft", "copy-minecraft"], DAY + 120).is_empty());
        for minute in 3..6 {
            assert!(ask("https://a", &["copy-minecraft"], DAY + minute * 60).is_empty());
        }
        assert_eq!(ask("https://a", &["down-minecraft", "copy-minecraft"], DAY + 360), ["down-minecraft"]);
        assert!(ask("https://b", &["down-minecraft"], DAY).is_empty());
    }
}
