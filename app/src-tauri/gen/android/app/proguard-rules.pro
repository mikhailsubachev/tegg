# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
# Slice AND-4 (docs/contracts/android-sync.md §21, D-2757): R8 can't see JNI use. rustls-platform-verifier's Kotlin
# classes (called from Rust) and the native method of TeggTls (called from the storage plugin).
-keep, includedescriptorclasses class org.rustls.platformverifier.** { *; }
-keepclasseswithmembernames class app.tegg.android.TeggTls { native <methods>; }
# Slice EX-P (docs/contracts/android-export.md §3): the print page calls the bridge's methods by name, and PdfFile must stay
# in the package android.print, whose callbacks have constructors only visible there.
-keep class android.print.PdfFile { *; }
-keep class android.print.PdfFile$* { *; }
-keepclassmembers class app.tegg.android.** { @android.webkit.JavascriptInterface <methods>; }
