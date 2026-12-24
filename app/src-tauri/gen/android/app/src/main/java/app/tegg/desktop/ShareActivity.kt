package app.tegg.desktop

import android.app.Activity
import android.os.Bundle
import app.tegg.android.ShareIntake

/**
 * Slice SH (FR-CAP-08 AC-1, AC-7, AC-40; android-share §2, §3.1): "Tegg" in the share menu and in the text selection
 * menu. An app that starts it for a result (the selection menu always does) gets it into its own task, `singleTask` or
 * not; a `MainActivity` there would be a second one, and moving its task back after Save would take that app along. So
 * this activity, which shows nothing, hands the share to `MainActivity` in Tegg's task and finishes. It sets no result,
 * so a source app's selected text stays as it was.
 */
class ShareActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    ShareIntake.handOver(this, savedInstanceState, MainActivity::class.java)
    // `Theme.NoDisplay`: it has to finish before it is resumed.
    finish()
  }
}
