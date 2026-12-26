//! Two made-up servers to look around in, one of each game: the panel's real page, and demo.js, which answers instead of a server. It works
//! without a panel and without the internet. The demo on the website is the same one (see site/build.sh). This only hands out the files.
use tauri::http::{Request, Response};

macro_rules! file {
    ($name:literal) => { include_bytes!(concat!("../../app/static/", $name)).as_slice() };
}

/// Drawn for this demo, in the order of the made-up players' ids. None of them is from the game.
const SKINS: [&[u8]; 5] = [include_bytes!("../skins/1.png"), include_bytes!("../skins/2.png"), include_bytes!("../skins/3.png"), include_bytes!("../skins/4.png"), include_bytes!("../skins/5.png")];
const FIRST: &str = "<script src=\"/minecraft.js\"></script>";  // demo.js goes before it, so it's there when the page asks its first question

pub fn answer(request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = request.uri().path();
    if let Some(skin) = path.strip_prefix("/skins/").and_then(|name| name.strip_suffix(".png")?.parse::<usize>().ok()).and_then(|number| SKINS.get(number.wrapping_sub(1))) {
        return reply(200, "image/png", skin.to_vec());
    }
    let (kind, data) = match path {
        "/" => return reply(200, "text/html; charset=utf-8", page().into_bytes()),
        "/demo.js" => ("text/javascript", include_bytes!("../demo.js").as_slice()),
        "/demo.json" => ("application/json", include_bytes!("../demo.json").as_slice()),
        "/app.js" => ("text/javascript", file!("app.js")),
        "/minecraft.js" => ("text/javascript", file!("minecraft.js")),
        "/zomboid.js" => ("text/javascript", file!("zomboid.js")),
        "/settings.js" => ("text/javascript", file!("settings.js")),
        "/events.js" => ("text/javascript", file!("events.js")),
        "/stage.js" => ("text/javascript", file!("stage.js")),
        "/cast.js" => ("text/javascript", file!("cast.js")),
        "/journey.js" => ("text/javascript", file!("journey.js")),
        "/town.js" => ("text/javascript", file!("town.js")),
        "/meadow.js" => ("text/javascript", file!("meadow.js")),
        "/places.js" => ("text/javascript", file!("places.js")),
        "/vistas.js" => ("text/javascript", file!("vistas.js")),
        "/villages.js" => ("text/javascript", file!("villages.js")),
        "/house.js" => ("text/javascript", file!("house.js")),
        "/mine.js" => ("text/javascript", file!("mine.js")),
        "/quiet.js" => ("text/javascript", file!("quiet.js")),
        "/play.js" => ("text/javascript", file!("play.js")),
        "/towntales.js" => ("text/javascript", file!("towntales.js")),
        "/meadowtales.js" => ("text/javascript", file!("meadowtales.js")),
        "/housetales.js" => ("text/javascript", file!("housetales.js")),
        "/placetales.js" => ("text/javascript", file!("placetales.js")),
        "/minetales.js" => ("text/javascript", file!("minetales.js")),
        "/quiettales.js" => ("text/javascript", file!("quiettales.js")),
        "/trips.js" => ("text/javascript", file!("trips.js")),
        "/gifts.js" => ("text/javascript", file!("gifts.js")),
        "/shows.js" => ("text/javascript", file!("shows.js")),
        "/view.js" => ("text/javascript", file!("view.js")),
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

fn page() -> String {
    include_str!("../../app/static/index.html").replace("@NAME@", "demo").replace(FIRST, &format!("<script src=\"/demo.js\"></script>\n{FIRST}"))
}

fn reply(status: u16, kind: &str, data: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().status(status).header("Content-Type", kind).header("Cache-Control", "no-store").body(data).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::DEMO;

    /// The page's own files are listed by hand above, so a new one in index.html is easily forgotten. Without one, the page breaks.
    #[test]
    fn every_file_of_the_page() {
        let get = |path: &str| answer(Request::builder().uri(format!("{DEMO}{path}")).body(Vec::new()).unwrap());
        let page = String::from_utf8(get("/").into_body()).unwrap();
        let files: Vec<&str> = page.lines().filter(|line| line.starts_with("<script src") || line.contains("rel=\"stylesheet\"") || line.contains("rel=\"preload\""))
            .filter_map(|line| line.split_once("src=\"").or(line.split_once("href=\""))?.1.split('"').next()).collect();
        assert!(files.len() > 10 && files.contains(&"/demo.js"), "{files:?}");
        for file in files.into_iter().chain(["/demo.json", "/patch-notes.md", "/skins/1.png", "/skins/5.png"]) {
            assert_eq!(get(file).status(), 200, "{file} is missing in demo.rs");
        }
        for file in ["/skins/0.png", "/skins/6.png", "/api/state"] {
            assert_eq!(get(file).status(), 404);
        }
    }
}
