import java.security.MessageDigest
import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

// Slice AND-1 (D-2019…D-2021, D-2041; docs/contracts/android-shell.md §8): the release signing key comes from the file
// named by TEGG_ANDROID_SIGNING (never inside the repository); the test APK is the release variant made debuggable by the
// Gradle property `teggDebuggable` (ORG_GRADLE_PROJECT_teggDebuggable=true, set only by `npm run app:android-test`).
val teggSigning = Properties().apply {
    val path = System.getenv("TEGG_ANDROID_SIGNING")
    if (!path.isNullOrBlank() && file(path).exists()) {
        file(path).inputStream().use { load(it) }
    }
}
val teggDebuggable = (findProperty("teggDebuggable") as? String) == "true"
// Slice AND-4 (docs/contracts/android-sync.md §11.3; D-2704, CP-6): `-Ptegg.internet=true` (the release and
// `app:android-test -- --release` only) makes src/internet/AndroidManifest.xml, which declares INTERNET for Google Drive
// sync, the release source set's manifest. The test APK is built without it and has no INTERNET permission.
val teggInternet = (findProperty("tegg.internet") as? String) == "true"

// AND-4 (D-2757, D-2758): rustls-platform-verifier's Android component, vendored (Gradle downloads nothing for it). Its
// version follows Cargo.lock's `rustls-platform-verifier-android`; its SHA-256 is pinned and checked before every build.
val rustlsVerifierVersion = "0.2.0"
val rustlsVerifierSha256 = "aa021794230fbc2f0be355999e2cf67398dd563de066a2e17001ffbd0b69101b"
val rustlsVerifierAar = file("libs/rustls-platform-verifier-$rustlsVerifierVersion.aar")
run {
    val lock = file("../../../Cargo.lock").readLines()
    val i = lock.indexOfFirst { it.trim() == "name = \"rustls-platform-verifier-android\"" }
    require(i >= 0) { "rustls-platform-verifier-android is not in app/src-tauri/Cargo.lock" }
    val locked = lock[i + 1].substringAfter('"').substringBefore('"')
    require(locked == rustlsVerifierVersion) { "Cargo.lock has rustls-platform-verifier-android $locked; vendor its AAR $locked (D-2758)" }
    require(rustlsVerifierAar.isFile) { "missing ${rustlsVerifierAar.path} (D-2758)" }
    val digest = MessageDigest.getInstance("SHA-256").digest(rustlsVerifierAar.readBytes())
    val sha = digest.joinToString("") { b -> "%02x".format(b) }
    require(sha == rustlsVerifierSha256) { "${rustlsVerifierAar.name}: SHA-256 $sha, expected $rustlsVerifierSha256 (D-2758)" }
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

android {
    compileSdk = 36
    namespace = "app.tegg.desktop"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        // D-2019: the release APK is app.tegg.preview (as Tegg.app), the test APK app.tegg.desktop.
        applicationId = System.getenv("TEGG_ANDROID_APP_ID") ?: "app.tegg.desktop"
        // The Kotlin classes stay in app.tegg.desktop (Tauri's identifier, which the JNI names follow); with another
        // application id, `<id>/.MainActivity` resolves through this alias (AND-1 build decision).
        manifestPlaceholders["teggLaunchAlias"] = if (applicationId == "app.tegg.desktop") "app.tegg.desktop.LaunchAlias" else "$applicationId.MainActivity"
        minSdk = 30
        targetSdk = 35
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    signingConfigs {
        create("release") {
            if (teggSigning.getProperty("storeFile") != null) {
                storeFile = file(teggSigning.getProperty("storeFile"))
                storePassword = teggSigning.getProperty("storePassword")
                keyAlias = teggSigning.getProperty("keyAlias")
                keyPassword = teggSigning.getProperty("keyPassword")
            }
        }
    }
    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {
                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            if (teggSigning.getProperty("storeFile") != null) {
                signingConfig = signingConfigs.getByName("release")
            }
            isDebuggable = teggDebuggable
            optimization {
               enable = true
            }
            proguardFiles(
                *fileTree(".") {
                  include("**/*.pro")
                  exclude("build/**")
                }.files.toTypedArray()
            )
        }
    }
    sourceSets {
        getByName("release") {
            if (teggInternet) manifest.srcFile("src/internet/AndroidManifest.xml")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    buildFeatures {
        buildConfig = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    // AND-4 (D-2758): the vendored, hash-checked verifier component (above).
    implementation(files(rustlsVerifierAar))
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = file("tauri.build.gradle.kts"))
