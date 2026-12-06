# Spike: TLS for the Android sync transport (CP-1, D-2733)

Date: 2026-12-06. Throwaway code on branch `worktree-agent-ac1771fba781f7249` (commit `67d28fd7`, not merged).

## Verdict: GO, on three conditions

- Built and linked for `aarch64-linux-android`; the desktop `cargo check` passes and `reqwest` is not in the macOS tree.
- On the emulator (`tegg-and-35`, API 35, arm64): GET `https://www.googleapis.com/discovery/v1/apis/drive/v3/rest`
  returned HTTP 200 over TLS 1.3 (`TLS13_AES_256_GCM_SHA384`), verified by Android's trust manager. `expired.badssl.com`
  was refused (`invalid peer certificate: Expired`). `https://example.com/` was refused by `allowed_url` before any socket.
- The Kotlin HTTPS fallback is not needed.

Conditions:

1. **`rustls-platform-verifier` 0.7.1, not 0.6.x.** 0.6.2 refuses every Google certificate as `Revoked` (Android's
   checker wants OCSP; Google's leaf certificates carry only a CRL point). 0.7.1 fetches CRLs. Its Android AAR
   (`org.rustls:rustls-platform-verifier:0.2.0`, 10 KB, MIT OR Apache-2.0) is no longer inside the crate: Gradle fetches
   it from the project's GitHub Maven archive, or it is vendored with a pinned hash. Exactly one copy of the crate must
   resolve (`reqwest` accepts `>=0.6,<0.8`); a `cargo tree -d` check catches two.
2. **Revocation checking makes one plain-HTTP request to Google's certificate host `c.pki.goog`** (tcpdump: DNS and a
   SYN to port 80, from Android's Java layer below `allowed_url`). The first check takes about 740 ms, later ones about
   60 ms. NFR-SEC-01 AC-7's two hosts then don't hold at the socket level unless Google's certificate hosts are added,
   or revocation checking is avoided (the Kotlin fallback, or a verifier with bundled roots).
3. **`ring`'s rustls provider is deprecated in rustls 0.23.48** (no post-quantum algorithms). It works today; revisit at
   rustls 0.24 (aws-lc-rs needs a C/CMake build for Android).

## What the build needs

- Android-only dependencies of the app crate (nothing in `crates/`, D-2705): `reqwest` 0.13 with
  `rustls-no-provider`; `rustls` 0.23 with `ring`, `std`, `tls12`; `rustls-platform-verifier` 0.7; `jni` 0.22.
- Init: Kotlin `object TeggTls { @JvmStatic external fun init(context: Context) }`, called first in the storage
  plugin's `load` with the application context. Rust installs `ring` as the default provider, then calls
  `rustls_platform_verifier::android::init_with_env(env, context)`.
- Gradle: the AAR `org.rustls:rustls-platform-verifier`, its version read from `Cargo.lock`.
- R8 keeps: `org.rustls.platformverifier.**` and `TeggTls`'s native methods; the R8-built APK verified certificates.
- Client: `redirect(Policy::none())`, connect timeout 8 s, read timeout 30 s, `no_proxy()`.
- New Tauri commands need ACL entries.

## Numbers

- Licences: all 16 crates new to the Android closure pass the allow list. Run over the app crate's whole Android closure,
  the rule fails on 5 crates already there (Tauri's `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`,
  `selectors`, MPL-2.0).
- Test APK: 25.68 MB → 28.31 MB (+2.63 MB, +10.2 %), almost all in `libtegg_app_lib.so`. Measure after deleting the old
  APK: Gradle's incremental packaging can leave dead space.

## Readings for the contract's tests

- `https://www.googleapis.com:443/x` passes `allowed_url` (the parser drops the default port).
- Host names are compared lower-cased.

## Carry into the AND-4 build

- The fakes never exercise TLS, so a real-host check (manual or nightly) is needed; 0.6.x would have passed every stub test.
- Product code doesn't log, so a TLS failure shows only as `InvalidCertificate(...)`.
