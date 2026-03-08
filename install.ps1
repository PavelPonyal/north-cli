# North AI CLI Installer for PowerShell
Write-Host "🚀 Installing/Updating North AI CLI..." -ForegroundColor Green

# Check if already installed
if (Get-Command north -ErrorAction SilentlyContinue) {
    try {
        $currentVersion = & north --version 2>$null
        Write-Host "📦 Current version: $currentVersion" -ForegroundColor Blue
    } catch {
        Write-Host "📦 Current version: unknown" -ForegroundColor Blue
    }
}

# Get latest version info
Write-Host "🔍 Checking latest version..." -ForegroundColor Yellow
$latestVersion = "0.1.0"

# Download binary
Write-Host "📥 Downloading North CLI v$latestVersion for Windows..." -ForegroundColor Yellow

try {
    # Download Windows binary
    Invoke-WebRequest -Uri "https://northai.ru/north-windows.exe" -OutFile "north.exe" -UseBasicParsing
    Write-Host "📁 North CLI downloaded to $(Get-Location)\north.exe" -ForegroundColor Green
    Write-Host "📁 Add $(Get-Location) to your PATH or move north.exe to a directory in PATH" -ForegroundColor Cyan
    Write-Host "🎯 Run '.\north.exe --help' to get started" -ForegroundColor Green
    Write-Host "🔄 To update later: iwr 'https://gist.githubusercontent.com/PavelPonyal/395a64031509fe6bfd971b38bbf9e15a/raw/ed2ae89a46a234292c4ba4c1583cac8008d88128/gistfile1.txt' | iex" -ForegroundColor Cyan
} catch {
    Write-Host "❌ Failed to download North CLI" -ForegroundColor Red
    Write-Host "🔗 Please check: https://northai.ru/north-windows.exe" -ForegroundColor Yellow
    exit 1
}

Write-Host "✅ North AI CLI v$latestVersion installed successfully!" -ForegroundColor Green
