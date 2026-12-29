package com.raj.leetalarm

import android.app.*
import android.content.*
import android.content.pm.ServiceInfo
import android.media.*
import android.os.*
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar
import kotlin.concurrent.thread

fun Context.prefs(): SharedPreferences = getSharedPreferences("alarm", Context.MODE_PRIVATE)

fun schedule(c: Context, at: Long) {
    val fire = PendingIntent.getBroadcast(c, 0, Intent(c, AlarmReceiver::class.java), PendingIntent.FLAG_IMMUTABLE)
    val show = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    c.getSystemService(AlarmManager::class.java).setAlarmClock(AlarmManager.AlarmClockInfo(at, show), fire)
}

fun scheduleDaily(c: Context) {
    val minutes = c.prefs().getInt("minutes", -1)
    if (minutes < 0) return
    val t = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, minutes / 60); set(Calendar.MINUTE, minutes % 60)
        set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DATE, 1)
    }
    schedule(c, t.timeInMillis)
}

/** Accepts a problem link, slug or title. */
fun toSlug(text: String) = text.trim().substringAfter("/problems/").substringBefore("/")
    .substringBefore("?").lowercase().replace(Regex("\\s+"), "-")

fun problemExists(slug: String): Boolean {
    val query = "query q(\$s: String!) { question(titleSlug: \$s) { titleSlug } }"
    val body = JSONObject().put("query", query).put("variables", JSONObject().put("s", slug))
    val con = URL("https://leetcode.com/graphql").openConnection() as HttpURLConnection
    con.connectTimeout = 10000; con.readTimeout = 10000; con.doOutput = true
    con.setRequestProperty("Content-Type", "application/json")
    con.setRequestProperty("Referer", "https://leetcode.com")
    con.outputStream.use { it.write(body.toString().toByteArray()) }
    val text = con.inputStream.bufferedReader().use { it.readText() }
    return !JSONObject(text).getJSONObject("data").isNull("question")
}

/** Recent accepted submissions. Unofficial API: may change without notice. */
fun recentAccepted(user: String): List<Pair<String, Long>> {
    val query = "query r(\$u: String!) { matchedUser(username: \$u) { username } " +
        "recentAcSubmissionList(username: \$u, limit: 20) { titleSlug timestamp } }"
    val body = JSONObject().put("query", query).put("variables", JSONObject().put("u", user))
    val con = URL("https://leetcode.com/graphql").openConnection() as HttpURLConnection
    con.connectTimeout = 10000; con.readTimeout = 10000; con.doOutput = true
    con.setRequestProperty("Content-Type", "application/json")
    con.setRequestProperty("Referer", "https://leetcode.com")
    con.outputStream.use { it.write(body.toString().toByteArray()) }
    val data = JSONObject(con.inputStream.bufferedReader().use { it.readText() }).getJSONObject("data")
    require(!data.isNull("matchedUser")) { "User not found" }
    val list = data.getJSONArray("recentAcSubmissionList")
    return (0 until list.length()).map {
        val s = list.getJSONObject(it)
        s.getString("titleSlug") to s.getString("timestamp").toLong()
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        scheduleDaily(c)
        if (i.action == Intent.ACTION_BOOT_COMPLETED) return
        if (!c.prefs().getBoolean("ringing", false)) c.prefs().edit()
            .putBoolean("ringing", true)
            .putString("slug", c.prefs().getString("chosen", "")!!.ifEmpty { "two-sum" })
            .putLong("since", System.currentTimeMillis() / 1000)
            .commit()
        c.startForegroundService(Intent(c, AlarmService::class.java))
    }
}

class AlarmService : Service() {
    private var player: MediaPlayer? = null
    private var lock: PowerManager.WakeLock? = null
    @Volatile private var running = false

    override fun onBind(i: Intent?): IBinder? = null

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("alarm", "Alarm", NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(this, 1, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val note = Notification.Builder(this, "alarm").setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Solve to stop").setContentIntent(open).setFullScreenIntent(open, true)
            .setCategory(Notification.CATEGORY_ALARM).setOngoing(true).build()
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED)
        else startForeground(1, note)
        if (!prefs().getBoolean("ringing", false)) { stopSelf(); return START_NOT_STICKY }
        if (!running) { running = true; ring(); watch() }
        return START_STICKY
    }

    private fun ring() {
        lock = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "leetalarm:ring").apply { acquire(3_600_000L) }
        val audio = getSystemService(AudioManager::class.java)
        audio.setStreamVolume(AudioManager.STREAM_ALARM, audio.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0)
        player = MediaPlayer().apply {
            setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
            setDataSource(this@AlarmService, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            isLooping = true; prepare(); start()
        }
    }

    private fun watch() = thread {
        val p = prefs()
        while (running) {
            val done = runCatching {
                recentAccepted(p.getString("user", "")!!).any {
                    it.first == p.getString("slug", "") && it.second >= p.getLong("since", 0)
                }
            }.getOrDefault(false) // keep ringing on network errors
            if (done) { p.edit().putBoolean("ringing", false).apply(); stopSelf(); break }
            Thread.sleep(15000)
        }
    }

    override fun onDestroy() {
        running = false
        player?.release()
        lock?.let { if (it.isHeld) it.release() }
    }
}
