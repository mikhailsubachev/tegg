// android-sync §24.1 (D-2812; FR-SYN-20 AC-13, AC-17): the foreground service that keeps a sync run going while Tegg is
// in the background. The Rust shell starts it when a run's first transfer is planned and stops it when the run ends,
// whatever the outcome (`ServiceGuard`); it holds nothing of the run itself: the run is the shell's thread. It never
// restarts by itself (START_NOT_STICKY), and Android 15's dataSync time limit (`onTimeout`) stops it.
package app.tegg.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

class SyncService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            ServiceCompat.startForeground(this, ID, notification(this, count), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } catch (e: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        instance = this
        // `stop` came before Android ran this: the service still had to enter the foreground first.
        if (!wanted) finish()
        return START_NOT_STICKY
    }

    /** Android 15's dataSync limit (API 35). */
    override fun onTimeout(startId: Int, fgsType: Int) {
        wanted = false
        finish()
    }

    /** Android 14's timeout callback (API 34). */
    @Deprecated("API 35 calls onTimeout(Int, Int)")
    override fun onTimeout(startId: Int) {
        wanted = false
        finish()
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    private fun finish() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    companion object {
        private const val ID = 1
        const val CHANNEL = "sync"

        // Read and written on the main thread only (the plugin posts each command there).
        private var wanted = false
        private var count = 0
        private var instance: SyncService? = null

        private fun channel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
            val ch = NotificationChannel(CHANNEL, ctx.getString(R.string.sync_channel_name), NotificationManager.IMPORTANCE_LOW)
            ch.setSound(null, null)
            ch.enableVibration(false)
            ch.setShowBadge(false)
            nm.createNotificationChannel(ch)
        }

        private fun notification(ctx: Context, n: Int): Notification {
            channel(ctx)
            val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
            }
            val tap = open?.let { PendingIntent.getActivity(ctx, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }
            return NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_tegg_sync)
                .setContentTitle(ctx.resources.getQuantityString(R.plurals.sync_notification_title, n, n))
                .setOngoing(true)
                .setSilent(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setContentIntent(tap)
                .build()
        }

        /** `start`: true when Android started the service; any refusal is false and the run goes on (D-2812). */
        fun start(ctx: Context, n: Int): Boolean {
            count = n
            wanted = true
            return try {
                ContextCompat.startForegroundService(ctx, Intent(ctx, SyncService::class.java))
                true
            } catch (e: Exception) {
                // ForegroundServiceStartNotAllowedException (a run that starts in the background) or any other.
                wanted = false
                false
            }
        }

        /** `update`: the notification with the new count, while the service runs. */
        fun update(ctx: Context, n: Int) {
            count = n
            val s = instance ?: return
            if (!wanted) return
            try {
                ctx.getSystemService(NotificationManager::class.java)?.notify(ID, notification(s, n))
            } catch (e: SecurityException) {
                // POST_NOTIFICATIONS refused: nothing is shown.
            }
        }

        /** `stop`: the service leaves the foreground and stops; its notification goes with it. Before Android has run
         *  `onStartCommand`, that call sees `wanted` false and stops it (a service started for the foreground must enter
         *  it before it stops). */
        fun stop() {
            wanted = false
            instance?.finish()
        }
    }
}
