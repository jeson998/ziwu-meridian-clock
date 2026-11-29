# Deploy the static web/ bundle to Cloudflare Pages.
# Usage: .\scripts\deploy-pages.ps1 [-ProjectName ziwu-meridian-clock] [-Branch main]
param(
    [string]$ProjectName = "ziwu-meridian-clock",
    [string]$Branch = "main"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$WebDir = Join-Path $Root "web"
if (-not (Test-Path (Join-Path $WebDir "index.html"))) {
    throw "Missing web/index.html under $Root"
}

Write-Host "Deploying '$WebDir' to Cloudflare Pages project '$ProjectName' (branch: $Branch)..."
wrangler pages deploy web --project-name $ProjectName --branch $Branch
if ($LASTEXITCODE -ne 0) {
    throw "wrangler pages deploy failed with exit code $LASTEXITCODE"
}
Write-Host "Cloudflare Pages deployment succeeded."
