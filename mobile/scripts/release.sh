#!/usr/bin/env bash
# Builds a signed APK and publishes it as a GitHub release; phones running the app see it
# as "Yeni sürüm var" and install it from inside the app.
#
#   scripts/release.sh "Bu sürümde: ürünler, satış ekranı…" [1.2.0]
#
# If the current versionCode was already released, it is bumped first. The build runs in its
# own memory-capped systemd unit (this laptop's oomd otherwise kills the terminal).
set -euo pipefail
cd "$(dirname "$0")/.."
NOTES="${1:?Sürüm notu yazın: scripts/release.sh \"Ne değişti\" [sürüm]}"
REPO=muriarty1893/kara-kapli
TC=$HOME/.cache/claude-android
[ -f "$HOME/.config/karakapli-signing/signing.properties" ] || { echo "İmza anahtarı yok: ~/.config/karakapli-signing"; exit 1; }

CODE=$(node -p "require('./app.json').expo.android.versionCode")
if gh release view "build-$CODE" -R "$REPO" >/dev/null 2>&1; then
  CODE=$((CODE + 1))
fi
VERSION="${2:-$(node -p "require('./app.json').expo.version")}"
node -e "
const fs=require('fs');const d=require('./app.json');
d.expo.android.versionCode=$CODE;d.expo.version='$VERSION';
fs.writeFileSync('app.json',JSON.stringify(d,null,2)+'\n');"
echo "== build-$CODE (Sürüm $VERSION)"

npx expo prebuild --platform android --no-install >/dev/null
npx tsc --noEmit
npx vitest run >/dev/null

LOG=$(mktemp)
systemd-run --user --wait --collect --unit="karakapli-release-$CODE" -p MemoryMax=4500M -p MemorySwapMax=1500M \
  --setenv=JAVA_HOME="$TC/jdk-21.0.12.1+1" --setenv=ANDROID_HOME="$TC/sdk" --setenv=ANDROID_SDK_ROOT="$TC/sdk" --setenv=CMAKE_BUILD_PARALLEL_LEVEL=2 --setenv=NODE_OPTIONS=--max-old-space-size=1536 \
  --working-directory="$PWD/android" bash -c "export PATH=\$JAVA_HOME/bin:\$PATH; ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --console=plain --max-workers=2 > $LOG 2>&1"
grep -q "BUILD SUCCESSFUL" "$LOG" || { tail -30 "$LOG"; exit 1; }

APK=android/app/build/outputs/apk/release/app-release.apk
OUT="../KaraKapli-$VERSION-$CODE.apk"
cp "$APK" "$OUT"
cp "$APK" ../KaraKapli.apk
# A copy under a name that never changes, so the download site can link to
# releases/latest/download/HesapDefteri.apk. The in-app updater takes the first .apk.
cp "$APK" ../HesapDefteri.apk
gh release create "build-$CODE" "$OUT" ../HesapDefteri.apk -R "$REPO" --title "Sürüm $VERSION" --notes "$NOTES"
echo "== Yayınlandı: build-$CODE. Telefonlar uygulamayı açınca güncellemeyi görecek."
