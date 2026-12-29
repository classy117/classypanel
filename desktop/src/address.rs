//! Where a panel is: reading what someone pasted, and asking that address if there's a classypanel.
use std::{sync::LazyLock, time::Duration};
use tauri::Url;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

const CLOUDFLARE: &str = ".cloudflareaccess.com";

#[derive(Debug, PartialEq)]
pub struct Address {
    /// `https://homebase.example.ts.net`, and nothing after it
    pub panel: String,
    /// what a pairing link or a friend's invite has after the #. it's a key, so it's never kept
    pub key: Option<String>,
}

/// The panel in an address, a pairing link or an invite. The panel only answers on https, or on this computer itself (an `ssh -L` tunnel).
pub fn read(text: &str) -> Result<Address, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("paste the address of your panel first.".into());
    }
    let wrong = || "that doesn't look like an address. it should be like https://homebase.example.ts.net".to_string();
    let whole = if text.contains("://") {
        text.to_string()
    } else if here(text.split(['/', ':', '#', '?']).next().unwrap_or("")) {
        format!("http://{text}")
    } else {
        format!("https://{text}")
    };
    let url = Url::parse(&whole).map_err(|_| wrong())?;
    let host = url.host_str().unwrap_or("");
    if host.is_empty() || !(host.contains('.') || here(host)) || !url.username().is_empty() || url.password().is_some() {
        return Err(wrong());
    }
    match url.scheme() {
        "https" => {}
        "http" if here(host) => {}
        "http" => return Err("that address isn't private, because it starts with http. panels use https.".into()),
        _ => return Err(wrong()),
    }
    let key = url.fragment().filter(|part| part.split_once('=').is_some_and(|(kind, code)| {
        matches!(kind, "pair" | "join") && (8..=64).contains(&code.len()) && code.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    }));
    Ok(Address { panel: url.origin().ascii_serialization(), key: key.map(String::from) })
}

fn here(host: &str) -> bool {
    host == "localhost" || host == "127.0.0.1"
}

/// If a page of the panel may open this itself. Everything else goes to the normal browser.
pub fn belongs(panel: &str, url: &Url) -> bool {
    url.as_str() == "about:blank" || url.origin().ascii_serialization() == panel || (url.scheme() == "https" && url.host_str().is_some_and(|host| host.ends_with(CLOUDFLARE)))
}

static AGENT: LazyLock<ureq::Agent> = LazyLock::new(|| {
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    ureq::Agent::config_builder().tls_config(tls).timeout_global(Some(Duration::from_secs(10)))
        .max_redirects(0).max_redirects_will_error(false).http_status_as_error(false).build().into()
});

pub fn agent() -> &'static ureq::Agent {
    &AGENT
}

/// The panel's own name for itself, or in words why it can't be opened. No name if there's a cloudflare login in front.
pub fn ask(panel: &str) -> Result<Option<String>, String> {
    let mut answer = agent().get(format!("{panel}/")).call()
        .map_err(|_| "nothing answers there. check that the server is on and, if you use tailscale, that it's connected on this pc.".to_string())?;
    // behind a cloudflare login, the login page comes first
    let sent_to = answer.headers().get("location").and_then(|to| to.to_str().ok()).and_then(|to| Url::parse(to).ok());
    if answer.status().is_redirection() && sent_to.is_some_and(|to| to.host_str().is_some_and(|to| to.ends_with(CLOUDFLARE))) {
        return Ok(None);
    }
    let other = || "something answers there, but it isn't a classypanel.".to_string();
    let page = answer.body_mut().with_config().limit(1_000_000).read_to_string().map_err(|_| other())?;
    if !page.contains("id=\"boot\"") || !page.contains("classypanel") {
        return Err(other());
    }
    Ok(name(&page))
}

/// If a panel answers, for the light next to it in the menu. "wait" is when only what's in front of it does, like while it restarts.
/// A cloudflare login answers also when the panel is off, so without the cookies of someone who's signed in there's no telling.
pub fn light(panel: &str, cookies: &str) -> &'static str {
    let mut asked = agent().get(format!("{panel}/"));
    if !cookies.is_empty() {
        asked = asked.header("Cookie", cookies);
    }
    match asked.config().timeout_global(Some(Duration::from_secs(5))).build().call() {
        Ok(answer) if matches!(answer.status().as_u16(), 502..=504) => "wait",
        Ok(answer) if answer.status().is_server_error() => "off",
        Ok(answer) => {
            let to = answer.headers().get("location").and_then(|to| to.to_str().ok()).and_then(|to| Url::parse(to).ok());
            if to.is_some_and(|to| to.host_str().is_some_and(|to| to.ends_with(CLOUDFLARE))) { "login" } else { "on" }
        }
        Err(_) => "off",
    }
}

/// What a panel is called until it says so itself: the first part of its address.
pub fn short(panel: &str) -> String {
    panel.split("://").last().unwrap_or(panel).split(['.', ':']).next().unwrap_or(panel).to_string()
}

/// What a pressed notification opens: a panel, and the part of its page it's about. The installer makes this app the one that
/// opens classypanel: links. Any web page can have such a link too, so it only goes to panels that are on the list already.
pub fn link(panel: &str, part: &str) -> String {
    Url::parse_with_params("classypanel://open", [("panel", panel), ("part", part)]).map_or_else(|_| "classypanel://open".into(), String::from)
}

pub fn read_link(text: &str) -> Option<(String, Option<String>)> {
    let url = Url::parse(text).ok().filter(|url| url.scheme() == "classypanel")?;
    let find = |name: &str| url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value.into_owned());
    let part = find("part").filter(|part| (1..=40).contains(&part.len()) && part.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'));
    Some((find("panel")?, part))
}

fn name(page: &str) -> Option<String> {
    let field = page.split("id=\"ownerName\"").nth(1)?.split('>').next()?;
    let said = field.split("value=\"").nth(1)?.split('"').next()?;
    tidy(&said.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#x27;", "'").replace("&amp;", "&"))
}

/// A name that fits the title bar, if there's anything in it.
pub fn tidy(said: &str) -> Option<String> {
    let said: String = said.trim().chars().filter(|c| !c.is_control()).take(40).collect();
    (!said.is_empty()).then_some(said)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn panel(text: &str) -> String {
        read(text).unwrap().panel
    }

    #[test]
    fn addresses() {
        assert_eq!(panel(" homebase.example.ts.net "), "https://homebase.example.ts.net");
        assert_eq!(panel("https://Homebase.example.ts.net/?signin"), "https://homebase.example.ts.net");
        assert_eq!(panel("localhost:8090"), "http://localhost:8090");
        assert_eq!(panel("http://127.0.0.1:8090/"), "http://127.0.0.1:8090");
        for no in ["", "homebase", "http://homebase.example.com", "file:///c:/", "javascript:alert(1)", "https://me:secret@example.com", "https://localhost.evil@"] {
            assert!(read(no).is_err(), "{no}");
        }
    }

    #[test]
    fn links() {
        let link = read("https://homebase.example.ts.net/#pair=abcdEFGH1234_-xy").unwrap();
        assert_eq!(link, Address { panel: "https://homebase.example.ts.net".into(), key: Some("pair=abcdEFGH1234_-xy".into()) });
        assert_eq!(read("https://homebase.example.ts.net/#join=ABCDEFGH-JK").unwrap().key.unwrap(), "join=ABCDEFGH-JK");
        assert_eq!(read("https://homebase.example.ts.net/#pair=short").unwrap().key, None);
        assert_eq!(read("https://homebase.example.ts.net/#other=ABCDEFGH-JK").unwrap().key, None);
        assert_eq!(read("https://homebase.example.ts.net/#pair=abcdEFGH1234';x()").unwrap().key, None);
    }

    #[test]
    fn notification_links() {
        let panel = "https://homebase.example.ts.net";
        assert_eq!(read_link(&link(panel, "console")), Some((panel.into(), Some("console".into()))));
        assert_eq!(read_link(&link(panel, "")), Some((panel.into(), None)));
        assert_eq!(read_link(&link(panel, "x');y(")), Some((panel.into(), None)));
        assert_eq!(read_link("https://open/?panel=x"), None);
        assert_eq!(read_link("--hidden"), None);
    }

    #[test]
    fn stays_in_the_app() {
        let may = |url: &str| belongs("https://a.example.com", &Url::parse(url).unwrap());
        assert!(may("https://a.example.com/?signin") && may("https://team.cloudflareaccess.com/x") && may("about:blank"));
        assert!(!may("https://b.example.com/") && !may("http://a.example.com/") && !may("https://a.example.com.evil.net/") && !may("https://evilcloudflareaccess.com/"));
    }

    #[test]
    fn names() {
        assert_eq!(name(r#"<input id="ownerName" type="text" name="username" value="Tom &amp; Jo&#x27;s" hidden>"#).unwrap(), "Tom & Jo's");
        assert_eq!(name("<p>"), None);
        assert_eq!(short("https://homebase.example.ts.net"), "homebase");
        assert_eq!(short("http://localhost:8090"), "localhost");
    }
}
