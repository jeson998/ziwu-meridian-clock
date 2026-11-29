fn main() {
    #[cfg(windows)]
    {
        let mut res = winres::WindowsResource::new();
        res.set_icon("assets/app.ico");
        res.set_manifest_file("app.manifest");
        res.set("ProductName", "子午流注·全息经络仪");
        res.set("FileDescription", "子午流注·全息经络仪 v0.4.0 — 三界全息（赛博医枢 / 鎏金铜人 / 灵枢星脉）可交互经络与动态壁纸");
        res.set("LegalCopyright", "MIT License © 2026 jeson998");
        res.set("OriginalFilename", "ZiwuMeridianClock.exe");
        res.set("InternalName", "ZiwuMeridianClock");
        res.set("FileVersion", "0.4.0.0");
        res.set("ProductVersion", "0.4.0.0");
        if let Err(e) = res.compile() {
            println!("cargo:warning=winres compile warning: {e}");
        }
    }
    println!("cargo:rerun-if-changed=assets/app.ico");
    println!("cargo:rerun-if-changed=app.manifest");
}
