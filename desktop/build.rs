// The fonts and the glow are the panel's own, so there's one copy of them in the repo.
fn main() {
    for name in ["inter.woff2", "inter-tight.woff2", "glow.png"] {
        let from = format!("../app/static/{name}");
        println!("cargo:rerun-if-changed={from}");
        std::fs::copy(&from, format!("ui/{name}")).unwrap_or_else(|error| panic!("{from}: {error}"));
    }
    // Naming the commands here means that a page can only use what capabilities/ gives it. A panel's page gets nothing.
    let commands = tauri_build::AppManifest::new().commands(&["bar", "window", "menu", "menu_size", "stop_downloads", "choose", "add", "rename", "order", "remove", "sign_out", "first", "connect", "back", "help", "demo", "update"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands)).expect("couldn't build");
}
