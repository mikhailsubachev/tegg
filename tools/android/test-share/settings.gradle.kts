// Slice SH (docs/contracts/android-share.md §12.1): the test sender app, a Gradle project of its own. Emulator only; the
// product's Gradle project (app/src-tauri/gen/android) never references it, and apk-check refuses its classes in a
// product APK (§12.3).
rootProject.name = "tegg-test-share"
