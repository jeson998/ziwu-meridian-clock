# Build on Windows (PowerShell 5+/7, Rust MSVC toolchain). Usage: .\scripts\build.ps1 [-Version 0.2.0]
param([string]$Version = "")
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$cargoToml = Join-Path $Root "src-tauri/Cargo.toml"
if (-not $Version) {
    $m = Select-String -Path $cargoToml -Pattern '^\s*version\s*=\s*"([^"]+)"' | Select-Object -First 1
    if (-not $m) { throw "Cannot resolve version from $cargoToml" }
    $Version = $m.Matches[0].Groups[1].Value
}

$Out = Join-Path $Root "dist"
$Pkg = Join-Path $Out "ZiwuMeridianClock"
if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Pkg | Out-Null

# Locate MSVC Build Tools automatically if cl.exe is not already on PATH
$hasCl = $null -ne (Get-Command cl.exe -ErrorAction SilentlyContinue)
Push-Location (Join-Path $Root "src-tauri")
try {
    if ($hasCl) {
        cargo build --release
        if ($LASTEXITCODE -ne 0) { throw "cargo build --release failed" }
    } else {
        $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
        if (Test-Path $vswhere) {
            $vsPath = & $vswhere -latest -products * -property installationPath
            $vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
            if (Test-Path $vcvars) {
                cmd /c "call `"$vcvars`" >nul && cargo build --release"
                if ($LASTEXITCODE -ne 0) { throw "cargo build --release failed" }
            } else {
                cargo build --release
                if ($LASTEXITCODE -ne 0) { throw "cargo build --release failed" }
            }
        } else {
            cargo build --release
            if ($LASTEXITCODE -ne 0) { throw "cargo build --release failed" }
        }
    }
} finally {
    Pop-Location
}

$exePath = Join-Path $Root "src-tauri/target/release/ZiwuMeridianClock.exe"
if (-not (Test-Path $exePath)) { throw "Missing release binary: $exePath" }

Copy-Item $exePath $Pkg
Copy-Item (Join-Path $Root "web") (Join-Path $Pkg "web") -Recurse
Copy-Item "src-tauri/使用说明.txt","src-tauri/README_Lively.txt","LICENSE","THIRD_PARTY_NOTICES.md" $Pkg
Copy-Item (Join-Path $Root "licenses") (Join-Path $Pkg "licenses") -Recurse

$zip = Join-Path $Out "ZiwuMeridianClock-v$Version-win-x64.zip"
$web = Join-Path $Out "ZiwuMeridianClock-v$Version-web.zip"
Compress-Archive -Path $Pkg -DestinationPath $zip -CompressionLevel Optimal
Compress-Archive -Path (Join-Path $Pkg "web") -DestinationPath $web -CompressionLevel Optimal

Get-FileHash $zip, $web -Algorithm SHA256 | ForEach-Object {
    "{0}  {1}" -f $_.Hash.ToLower(), (Split-Path $_.Path -Leaf)
} | Set-Content (Join-Path $Out "SHA256SUMS.txt") -Encoding ascii

$exeMB = [math]::Round((Get-Item $exePath).Length / 1MB, 2)
$zipMB = [math]::Round((Get-Item $zip).Length / 1MB, 2)
$webMB = [math]::Round((Get-Item $web).Length / 1MB, 2)
Write-Host ("Built v{0}: exe={1} MB, win-x64.zip={2} MB, web.zip={3} MB" -f $Version, $exeMB, $zipMB, $webMB)
Get-Content (Join-Path $Out "SHA256SUMS.txt")
Write-Host "done: $Out"
