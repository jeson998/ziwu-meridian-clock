use std::fs;
use std::path::{Path, PathBuf};

use http::{header, Response, StatusCode};

fn mime_for_ext(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "bin" => "application/octet-stream",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "webp" => "image/webp",
        _ => "application/octet-stream",
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn resolve_web_dir() -> Option<PathBuf> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidate = dir.join("web");
            if candidate.join("index.html").is_file() {
                return Some(candidate);
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        let c1 = cwd.join("web");
        if c1.join("index.html").is_file() {
            return Some(c1);
        }
        if let Some(parent) = cwd.parent() {
            let c2 = parent.join("web");
            if c2.join("index.html").is_file() {
                return Some(c2);
            }
        }
    }
    None
}

pub fn serve_local_asset(web_root: &Path, uri_path: &str) -> Response<std::borrow::Cow<'static, [u8]>> {
    let decoded = percent_decode(uri_path);
    let rel = decoded.trim_start_matches('/');
    let rel = if rel.is_empty() { "index.html" } else { rel };

    let root_canon = match fs::canonicalize(web_root) {
        Ok(p) => p,
        Err(_) => {
            return Response::builder()
                .status(StatusCode::INTERNAL_SERVER_ERROR)
                .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
                .body(std::borrow::Cow::Borrowed(b"Web root missing".as_slice()))
                .unwrap();
        }
    };

    let candidate = web_root.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
    let full = match fs::canonicalize(&candidate) {
        Ok(p) if p.starts_with(&root_canon) && p.is_file() => p,
        _ => {
            return Response::builder()
                .status(StatusCode::NOT_FOUND)
                .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
                .body(std::borrow::Cow::Borrowed(b"Not Found".as_slice()))
                .unwrap();
        }
    };

    let ext = full
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    let mime = mime_for_ext(ext);

    match fs::read(&full) {
        Ok(data) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, mime)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::CACHE_CONTROL, "no-cache")
            .body(std::borrow::Cow::Owned(data))
            .unwrap(),
        Err(_) => Response::builder()
            .status(StatusCode::INTERNAL_SERVER_ERROR)
            .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
            .body(std::borrow::Cow::Borrowed(b"Read Error".as_slice()))
            .unwrap(),
    }
}
