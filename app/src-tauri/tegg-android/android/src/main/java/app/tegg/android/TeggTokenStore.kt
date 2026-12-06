// Slice AND-4 (docs/contracts/android-sync.md §11.2; D-2703, NFR-SEC-01 AC-8): the Google refresh token, encrypted with
// an AES-256-GCM key `app.tegg.sync.token` in the AndroidKeyStore (non-exportable, no user authentication). The file
// `files/sync/token.bin` holds the 12-byte IV and the ciphertext. Nothing here logs a value; a missing or unusable key
// reads as no token (then the shell shows `Sign in to Google again`).
package app.tegg.android

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class TeggTokenStore(context: Context) {
    private val file = File(File(context.filesDir, "sync"), "token.bin")

    private fun keyStore(): KeyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }

    private fun key(create: Boolean): SecretKey? {
        val ks = keyStore()
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        if (!create) return null
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(false)
                .build(),
        )
        return gen.generateKey()
    }

    /** Encrypts and writes atomically (a temp file in the same folder, then a rename). */
    fun put(value: String) {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key(true))
        val iv = cipher.iv
        require(iv.size == IV_BYTES) { "unexpected IV length" }
        val data = iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        file.parentFile?.mkdirs()
        val tmp = File(file.parentFile, "token.bin.tegg-tmp")
        tmp.outputStream().use { it.write(data); it.fd.sync() }
        if (!tmp.renameTo(file)) {
            tmp.delete()
            error("token store: rename failed")
        }
    }

    /** The token, or null when there is none or it can't be opened. */
    fun get(): String? {
        if (!file.isFile) return null
        return try {
            val data = file.readBytes()
            if (data.size <= IV_BYTES) return null
            val k = key(false) ?: return null
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, k, GCMParameterSpec(128, data, 0, IV_BYTES))
            String(cipher.doFinal(data, IV_BYTES, data.size - IV_BYTES), Charsets.UTF_8)
        } catch (e: Exception) {
            null
        }
    }

    /** Deletes the file and the key. */
    fun drop() {
        file.delete()
        try {
            keyStore().deleteEntry(ALIAS)
        } catch (e: Exception) {
            // no key: nothing to delete
        }
    }

    companion object {
        private const val KEYSTORE = "AndroidKeyStore"
        private const val ALIAS = "app.tegg.sync.token"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val IV_BYTES = 12
    }
}
