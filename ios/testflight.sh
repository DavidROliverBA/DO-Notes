#!/bin/sh
# Archive the iPhone app (or with `mac`, the Mac app) and upload it to TestFlight (ios/README.md →
# TestFlight). Needs the App Store Connect record (bundle id com.davidroliver.commonplace, with the
# macOS platform added for the Mac) and an Apple ID signed in to Xcode (Settings → Accounts).
# App Store Connect raises the build number itself. Archives go outside ~/Documents, whose iCloud
# file attributes break signatures.
set -e
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
OUT="${OUT:-$HOME/Library/Caches/DONotes-testflight}"
if [ "$1" = mac ]; then SCHEME=CommonplaceMac; DEST='generic/platform=macOS'; NAME=DONotesMac; else SCHEME=Commonplace; DEST='generic/platform=iOS'; NAME=DONotes; fi
mkdir -p "$OUT"
rm -rf "$OUT/$NAME.xcarchive" "$OUT/$NAME-export"
# The standalone client goes inside the app, for folders on the device (Local/LocalFolders.swift).
(cd .. && bun standalone/build.ts)
xcodegen -q
xcodebuild -project Commonplace.xcodeproj -scheme "$SCHEME" -configuration Release -destination "$DEST" \
  -archivePath "$OUT/$NAME.xcarchive" -allowProvisioningUpdates archive
xcodebuild -exportArchive -archivePath "$OUT/$NAME.xcarchive" -exportOptionsPlist ExportOptions.plist \
  -exportPath "$OUT/$NAME-export" -allowProvisioningUpdates
echo "Uploaded. It shows in App Store Connect → TestFlight once Apple has processed it (a few minutes)."
