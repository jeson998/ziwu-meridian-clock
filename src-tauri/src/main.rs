#![windows_subsystem = "windows"]

mod app;
mod log;
mod protocol;
mod settings;
mod tray;
mod webview_ctrl;
mod win32;

fn main() {
    let _instance = match win32::SingleInstanceGuard::acquire() {
        Some(g) => g,
        None => return,
    };

    log::info(format!(
        "==== 启动 {} v{} (Rust Native Host) ====",
        app::APP_TITLE,
        env!("CARGO_PKG_VERSION")
    ));

    let Some(web_root) = protocol::resolve_web_dir() else {
        let msg = "找不到 web 资源目录（需与 ZiwuMeridianClock.exe 放在同一文件夹）。\n请将压缩包完整解压后再运行。";
        log::error(msg);
        win32::show_message_box(app::APP_TITLE, msg, true);
        return;
    };
    log::info(format!("Web 资源目录: {}", web_root.display()));

    app::run(web_root);
}
