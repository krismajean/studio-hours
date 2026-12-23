#!/bin/sh
# Build Studio Timer. "sh tools/timer/build.sh install" also copies it to ~/Applications and opens it.
# Needs only the Xcode command line tools.
set -e
here=$(cd "$(dirname "$0")" && pwd)
app="$here/build/Studio Timer.app"
rm -rf "$here/build"
mkdir -p "$app/Contents/MacOS"
swiftc -O -parse-as-library -swift-version 5 -target "$(uname -m)-apple-macosx14.0" "$here/Timer.swift" -o "$app/Contents/MacOS/StudioTimer"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>dev.studiohours.timer</string>
  <key>CFBundleName</key><string>Studio Timer</string>
  <key>CFBundleExecutable</key><string>StudioTimer</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSUIElement</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
codesign --force --sign - "$app" 2>/dev/null
echo "Built: $app"
if [ "$1" = "install" ]; then
  mkdir -p "$HOME/Applications"
  pkill -x StudioTimer 2>/dev/null || true
  rm -rf "$HOME/Applications/Studio Timer.app"
  cp -R "$app" "$HOME/Applications/"
  open "$HOME/Applications/Studio Timer.app"
  echo "Installed to ~/Applications"
fi
