#!/bin/sh
# Slice SH (docs/contracts/android-share.md §12.1): the LA layer's test sender app.
#   tools/android/test-share.sh build      builds tools/android/test-share into .verify/android/test-share.apk (debug-signed)
#   tools/android/test-share.sh install    installs it on the running emulator
#   tools/android/test-share.sh uninstall  removes it
# Emulator only: the product's Gradle project never references it, and apk-check refuses it in a product APK (§12.3).
set -e
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
. "$here/env.sh"
ID=app.tegg.testshare
OUT="$repo/.verify/android/test-share.apk"
case "$1" in
  build)
    mkdir -p "$(dirname "$OUT")"
    (cd "$here/test-share" && sh ./gradlew --quiet --no-configuration-cache assembleDebug)
    cp "$here/test-share/build/outputs/apk/debug/tegg-test-share-debug.apk" "$OUT"
    ;;
  install)
    [ -f "$OUT" ] || { echo "test-share: $OUT is missing; run test-share.sh build first" >&2; exit 1; }
    adb install -r -t "$OUT" >/dev/null
    ;;
  uninstall)
    adb uninstall "$ID" >/dev/null 2>&1 || true
    ;;
  *) echo "usage: test-share.sh build|install|uninstall" >&2; exit 2 ;;
esac
