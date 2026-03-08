#!/bin/bash

# North AI CLI Installer
echo "🚀 Installing/Updating North AI CLI..."

# Check if already installed
if command -v north &> /dev/null; then
    CURRENT_VERSION=$(north --version 2>/dev/null || echo "unknown")
    echo "📦 Current version: $CURRENT_VERSION"
fi

# Detect OS
if [[ "$OSTYPE" == "linux-gnu"* ]]; then
    PLATFORM="linux"
elif [[ "$OSTYPE" == "darwin"* ]]; then
    PLATFORM="macos"
elif [[ "$OSTYPE" == "msys" ]] || [[ "$OSTYPE" == "win32" ]]; then
    PLATFORM="windows"
else
    echo "❌ Unsupported platform: $OSTYPE"
    exit 1
fi

# Get latest version info
echo "🔍 Checking latest version..."
LATEST_VERSION=$(curl -sSL https://northai.ru/version.txt 2>/dev/null || echo "0.1.0")

# Download binary
echo "📥 Downloading North CLI v$LATEST_VERSION for $PLATFORM..."

if [[ "$PLATFORM" == "windows" ]]; then
    curl -fsSL https://northai.ru/north-windows.exe -o north.exe
    echo "📁 Adding to PATH..."
    echo "Add $(pwd) to your PATH or move north.exe to a directory in PATH"
else
    curl -fsSL https://northai.ru/north-$PLATFORM -o north
    chmod +x north
    echo "📁 Installing to /usr/local/bin..."
    sudo mv north /usr/local/bin/north
fi

echo "✅ North AI CLI v$LATEST_VERSION installed successfully!"
echo "🎯 Run 'north --help' to get started"
echo "🔄 To update later: curl -sSL https://northai.ru/install.sh | bash"
