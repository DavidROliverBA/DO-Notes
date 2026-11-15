#!/bin/sh
# Build the Mac app to give to people without TestFlight (ios/README.md → The Mac app, to give
# away): signed with the team's Developer ID, notarised by Apple through the Xcode sign-in, and
# zipped as "DO Notes.zip". Built outside ~/Documents, since iCloud's file attributes there
# break the signature. The build number is the number of commits, so each one is higher.
set -e
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
OUT="${OUT:-$HOME/Library/Caches/DONotes-mac}"
rm -rf "$OUT" && mkdir -p "$OUT"
# The standalone client goes inside the app, for folders on the device (Local/LocalFolders.swift).
(cd .. && bun standalone/build.ts)
xcodegen -q
xcodebuild -project Commonplace.xcodeproj -scheme CommonplaceMac -configuration Release \
  -destination 'generic/platform=macOS' -archivePath "$OUT/DONotes.xcarchive" -allowProvisioningUpdates \
  CURRENT_PROJECT_VERSION="$(git rev-list --count HEAD)" archive
xcodebuild -exportArchive -archivePath "$OUT/DONotes.xcarchive" -exportOptionsPlist ExportOptionsMac.plist \
  -exportPath "$OUT/upload" -allowProvisioningUpdates
echo "Sent to Apple for notarisation; waiting (usually a few minutes)."
until xcodebuild -exportNotarizedApp -archivePath "$OUT/DONotes.xcarchive" -exportPath "$OUT/app" >"$OUT/notary.log" 2>&1; do
  grep -qi "invalid\|rejected" "$OUT/notary.log" && { cat "$OUT/notary.log"; exit 1; }
  sleep 30
done
spctl -a -t exec "$OUT/app/DO Notes.app"
ditto -c -k --keepParent "$OUT/app/DO Notes.app" "$OUT/DO Notes.zip"
echo "Notarised: $OUT/DO Notes.zip"
