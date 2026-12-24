//! Two made-up servers to look around in, one of each game: the panel's real page, and answers from demo.json. It works without a panel and
//! without the internet. Times in demo.json are how long ago something was.
use crate::DEMO;
use serde_json::{Value, json};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Url, http::{Method, Request, Response}};

const ANSWERS: &str = include_str!("../demo.json");

macro_rules! file {
    ($name:literal) => { include_bytes!(concat!("../../app/static/", $name)).as_slice() };
}

pub fn answer(request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = request.uri().path();
    if let Some(what) = path.strip_prefix("/api/") {
        let body: Value = serde_json::from_slice(request.body()).unwrap_or_default();
        let (status, said) = api(what, request.uri().query().unwrap_or(""), request.method() == Method::POST, &body);
        return reply(status, "application/json", said.to_string().into_bytes());
    }
    let (kind, data) = match path {
        "/" => return reply(200, "text/html; charset=utf-8", include_str!("../../app/static/index.html").replace("@NAME@", "demo").into_bytes()),
        "/app.js" => ("text/javascript", file!("app.js")),
        "/minecraft.js" => ("text/javascript", file!("minecraft.js")),
        "/zomboid.js" => ("text/javascript", file!("zomboid.js")),
        "/settings.js" => ("text/javascript", file!("settings.js")),
        "/events.js" => ("text/javascript", file!("events.js")),
        "/blocks.js" => ("text/javascript", file!("blocks.js")),
        "/gifts.js" => ("text/javascript", file!("gifts.js")),
        "/scenes.js" => ("text/javascript", file!("scenes.js")),
        "/moments.js" => ("text/javascript", file!("moments.js")),
        "/logo.js" => ("text/javascript", file!("logo.js")),
        "/suggest.js" => ("text/javascript", file!("suggest.js")),
        "/commands.js" | "/names.js" => ("text/javascript", b"".as_slice()),
        "/style.css" => ("text/css", file!("style.css")),
        "/mark.svg" => ("image/svg+xml", file!("mark.svg")),
        "/favicon.svg" => ("image/svg+xml", file!("favicon.svg")),
        "/glow.png" => ("image/png", file!("glow.png")),
        "/patch-notes.md" => ("text/plain; charset=utf-8", file!("patch-notes.md")),
        "/inter.woff2" => ("font/woff2", file!("inter.woff2")),
        "/inter-tight.woff2" => ("font/woff2", file!("inter-tight.woff2")),
        "/jetbrains-mono.woff2" => ("font/woff2", file!("jetbrains-mono.woff2")),
        _ => return reply(404, "text/plain", Vec::new()),
    };
    reply(200, kind, data.to_vec())
}

fn reply(status: u16, kind: &str, data: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().status(status).header("Content-Type", kind).header("Cache-Control", "no-store").body(data).unwrap_or_default()
}

fn api(what: &str, query: &str, post: bool, body: &Value) -> (u16, Value) {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as i64);
    let name = what.rsplit('/').next().unwrap_or(what);
    let name = match (post, body["op"].as_str()) {
        (true, Some(op @ ("players" | "things"))) => op,
        (true, _) if name == "event" => return (200, json!({"ok": true})),  // it plays in the window
        (true, _) => "",
        _ => name,
    };
    let asked = |key: &str| form(query, key);
    let server = what.split_once('/').map_or_else(|| asked("server"), |(id, _)| id.to_string());
    let mut all: Value = serde_json::from_str(ANSWERS).unwrap_or_default();
    let mut answers = all[if server == "zomboid" { "zomboid" } else { "minecraft" }].take();
    let mut said = match name {
        "person" => answers["people"][asked("player")].take(),
        "search" => {
            let words = asked("q").to_lowercase();
            let lines = answers["state"]["log"]["lines"].as_array_mut().map(std::mem::take).unwrap_or_default();
            json!({"more": false, "lines": lines.into_iter().rev().filter(|line| line["text"].as_str().is_some_and(|text| text.to_lowercase().contains(&words))).collect::<Vec<_>>()})
        }
        "about" => all[name].take(),
        _ => answers[name].take(),
    };
    if said.is_null() {
        return if post { (403, json!({"error": "this is a demo, so nothing happens here."})) } else { (404, json!({"error": "not found"})) };
    }
    fresh(&mut said, now);
    if name == "state" {
        said["now"] = now.into();
        if query.contains("cursor=demo") {
            said["log"] = json!({"reset": false, "cursor": "demo", "lines": []});
        }
    }
    (200, said)
}

fn form(query: &str, key: &str) -> String {
    Url::parse(&format!("{DEMO}/?{query}")).ok().and_then(|url| url.query_pairs().find(|(name, _)| name == key).map(|(_, value)| value.into_owned())).unwrap_or_default()
}

fn fresh(value: &mut Value, now: i64) {
    match value {
        Value::Object(all) => for (key, one) in all.iter_mut() {
            match (key.as_str(), one.as_i64()) {
                ("time" | "next" | "seen" | "first", Some(ago)) => *one = (now + ago).into(),
                ("points", _) => for point in one.as_array_mut().into_iter().flatten() {
                    point[0] = (now / 1000 + point[0].as_i64().unwrap_or(0)).into();
                },
                ("visits", _) => for time in one.as_array_mut().into_iter().flatten().filter_map(Value::as_array_mut).flatten() {
                    if let Some(ago) = time.as_i64() {
                        *time = (now + ago).into();
                    }
                },
                _ => fresh(one, now),
            }
        },
        Value::Array(all) => all.iter_mut().for_each(|one| fresh(one, now)),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answers() {
        let (status, state) = api("state", "server=&cursor=", false, &Value::Null);
        assert_eq!(status, 200);
        let now = state["now"].as_i64().unwrap();
        let said = state["log"]["lines"].as_array().unwrap().last().unwrap()["time"].as_i64().unwrap();
        assert!((60_000..600_000).contains(&(now - said)));
        assert!(state["backups"]["next"].as_i64().unwrap() > now);
        assert_eq!(api("state", "server=minecraft&cursor=demo", false, &Value::Null).1["log"]["lines"].as_array().unwrap().len(), 0);
        assert_eq!(api("minecraft/history", "", false, &Value::Null).1["points"][287][0].as_i64().unwrap(), now / 1000);
        assert_eq!(api("minecraft/files", "", true, &json!({"op": "players"})).0, 200);
        assert_eq!(api("minecraft/restart", "", true, &json!({})).0, 403);
        assert_eq!(api("minecraft/search", "q=The%20Bridge", false, &Value::Null).1["lines"].as_array().unwrap().len(), 1);
        let bea = &api("minecraft/files", "", true, &json!({"op": "players"})).1["players"][0];
        let person = api("minecraft/person", &format!("player={}&name=BlockyBea", bea["id"].as_str().unwrap()), false, &Value::Null).1;
        assert!(person["first"].as_i64().unwrap() < now && person["visits"][0][0].as_i64().unwrap() < now && person["visits"][0][1].is_null());
        assert_eq!(api("skin", "", false, &Value::Null).0, 404);
        assert_eq!(api("about", "", false, &Value::Null).1["servers"].as_array().unwrap().len(), 2);
        assert_eq!(state["id"], "minecraft");
        assert_eq!(api("state", "server=zomboid&cursor=", false, &Value::Null).1["id"], "zomboid");
        for id in ["minecraft", "zomboid"] {
            assert_eq!(api(&format!("{id}/outside"), "glance=1", false, &Value::Null).1["weather"], "clear");
            assert_eq!(api(&format!("{id}/event"), "", true, &json!({"do": "rain"})).0, 200);
            assert_eq!(api(&format!("{id}/stop"), "", true, &json!({})).0, 403);
        }
        assert!(!api("zomboid/options", "", true, &json!({"op": "things"})).1["items"].as_array().unwrap().is_empty());
        let rosie = &api("zomboid/files", "", true, &json!({"op": "players"})).1["players"][0];
        assert!(api("zomboid/person", &format!("player={}", rosie["id"].as_str().unwrap()), false, &Value::Null).1["killed"].is_i64());
    }
}
