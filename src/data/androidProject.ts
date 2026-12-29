export interface AndroidFixNote {
  id: string;
  file: string;
  priority: 'Critical' | 'Reliability' | 'Feature';
  title: string;
  detail: string;
}

export interface AndroidProjectFile {
  id: string;
  path: string;
  label: string;
  language: 'kotlin' | 'xml' | 'properties' | 'markdown';
  changed: boolean;
  summary: string;
  original: string;
  fixed: string;
}

export const ANDROID_FIX_NOTES: AndroidFixNote[] = [
  {
    id: 'fsi',
    file: 'MainActivity.kt',
    priority: 'Critical',
    title: 'Android 14+ Full-Screen Intent permission prompt',
    detail: 'Android 14 disables USE_FULL_SCREEN_INTENT by default for sideloaded apps. MainActivity now checks canUseFullScreenIntent() and opens the exact Settings toggle so the alarm wakes your lock screen.',
  },
  {
    id: 'exact-alarm',
    file: 'Alarm.kt',
    priority: 'Critical',
    title: 'Separate test vs. daily PendingIntent + safe Stop test button',
    detail: 'Uses distinct request codes (101 for tests, 100 for daily) with FLAG_UPDATE_CURRENT and persists is_test so test alarms show a "Stop test alarm" button (and notification action) while real morning alarms stay strict.',
  },
  {
    id: 'reboot-resume',
    file: 'Alarm.kt',
    priority: 'Critical',
    title: 'Resume ringing automatically after a reboot',
    detail: 'If your phone reboots while ringing == true, AlarmReceiver now restarts AlarmService immediately on BOOT_COMPLETED / QUICKBOOT_POWERON instead of returning early.',
  },
  {
    id: 'channel-sound',
    file: 'Alarm.kt',
    priority: 'Reliability',
    title: 'Silent foreground NotificationChannel + vibration fallback',
    detail: 'Silences the HIGH-importance channel via setSound(null, null) so it does not clash with MediaPlayer, and adds a looping VibrationEffect fallback in case system alarm volume is muted.',
  },
  {
    id: 'dnd-safe',
    file: 'Alarm.kt',
    priority: 'Reliability',
    title: 'Safe DND volume override & null ringtone fallback',
    detail: 'Wraps setStreamVolume() in runCatching to prevent SecurityException under strict Do Not Disturb policies, and falls back from TYPE_ALARM to TYPE_RINGTONE to TYPE_NOTIFICATION.',
  },
  {
    id: 'http-hardening',
    file: 'Alarm.kt',
    priority: 'Reliability',
    title: 'Browser-safe headers, HTTP status check, and clean disconnect',
    detail: 'Adds User-Agent and Origin headers, validates HTTP 200..299 status codes, reads error streams cleanly, strips URL #hash/punctuation in toSlug(), and always calls con.disconnect().',
  },
  {
    id: 'daily-queue',
    file: 'Alarm.kt',
    priority: 'Feature',
    title: 'Auto Daily Challenge, rotating queue, and day-of-week mask',
    detail: 'Closes the memorization loophole by supporting LeetCode Daily Challenge auto-fetch or a comma-separated queue that advances after every solved alarm, plus repeat-day selection.',
  },
  {
    id: 'live-status',
    file: 'MainActivity.kt',
    priority: 'Feature',
    title: 'Live polling feedback & manual "Check now" button',
    detail: 'Listens to SharedPreferences updates while ringing so you can see the last check time, latest accepted submission returned by LeetCode, network errors, and trigger an immediate re-check.',
  },
  {
    id: 'offline-unlock',
    file: 'MainActivity.kt',
    priority: 'Feature',
    title: 'High-friction offline emergency unlock',
    detail: 'After 12 consecutive failed network checks (~3 minutes of outage), reveals a 3-step mental arithmetic challenge so a dead Wi-Fi router cannot lock up your phone indefinitely.',
  },
  {
    id: 'battery-opt',
    file: 'MainActivity.kt',
    priority: 'Reliability',
    title: 'Battery optimization exemption button',
    detail: 'Prevents aggressive OEM task killers (Samsung, Xiaomi, OnePlus) from stopping foreground polling while the screen is locked.',
  },
];

export const ANDROID_FILES: AndroidProjectFile[] = [
  {
    id: 'alarm-kt',
    path: 'app/src/main/java/com/raj/leetalarm/Alarm.kt',
    label: 'Alarm.kt',
    language: 'kotlin',
    changed: true,
    summary: 'Adds reboot-while-ringing resume, vibration fallback, daily challenge fetch, rotating queue, day bitmask, live check telemetry, and hardened HTTP client.',
    original: `package com.raj.leetalarm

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
    .substringBefore("?").lowercase().replace(Regex("\\\\s+"), "-")

fun problemExists(slug: String): Boolean {
    val query = "query q(\\$s: String!) { question(titleSlug: \\$s) { titleSlug } }"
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
    val query = "query r(\\$u: String!) { matchedUser(username: \\$u) { username } " +
        "recentAcSubmissionList(username: \\$u, limit: 20) { titleSlug timestamp } }"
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
}`,
    fixed: `package com.raj.leetalarm

import android.app.*
import android.content.*
import android.content.pm.ServiceInfo
import android.media.*
import android.net.Uri
import android.os.*
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar
import kotlin.concurrent.thread

const val EXTRA_IS_TEST = "is_test"
const val ACTION_CHECK_NOW = "com.raj.leetalarm.CHECK_NOW"
const val ACTION_STOP_TEST = "com.raj.leetalarm.STOP_TEST"
const val ACTION_OFFLINE_STOP = "com.raj.leetalarm.OFFLINE_STOP"
const val CHANNEL_ID = "leetalarm_ring_v3"
const val POLL_INTERVAL_MS = 15_000L
const val OFFLINE_UNLOCK_THRESHOLD = 12 // ~3 minutes of failed network checks

fun Context.prefs(): SharedPreferences = getSharedPreferences("alarm", Context.MODE_PRIVATE)

fun schedule(c: Context, at: Long, isTest: Boolean = false) {
    val alarmManager = c.getSystemService(AlarmManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
        return
    }
    val reqCode = if (isTest) 101 else 100
    val fireIntent = Intent(c, AlarmReceiver::class.java).putExtra(EXTRA_IS_TEST, isTest)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val fire = PendingIntent.getBroadcast(c, reqCode, fireIntent, flags)
    val show = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), flags)
    alarmManager.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), fire)
}

/** Schedules the next alarm matching the saved days_mask (bit 0 = Sunday .. bit 6 = Saturday). */
fun scheduleDaily(c: Context) {
    val p = c.prefs()
    val minutes = p.getInt("minutes", -1)
    val daysMask = p.getInt("days_mask", 0b1111111)
    if (minutes < 0 || daysMask == 0) return

    val now = System.currentTimeMillis()
    val candidate = Calendar.getInstance()
    for (offset in 0..7) {
        candidate.timeInMillis = now
        candidate.add(Calendar.DATE, offset)
        candidate.set(Calendar.HOUR_OF_DAY, minutes / 60)
        candidate.set(Calendar.MINUTE, minutes % 60)
        candidate.set(Calendar.SECOND, 0)
        candidate.set(Calendar.MILLISECOND, 0)
        val dayBit = 1 shl (candidate.get(Calendar.DAY_OF_WEEK) - 1)
        if (candidate.timeInMillis > now && (daysMask and dayBit) != 0) {
            schedule(c, candidate.timeInMillis, isTest = false)
            return
        }
    }
}

/** Accepts a problem link, slug, or title and strips fragments/punctuation. */
fun toSlug(text: String): String = text.trim()
    .substringAfter("/problems/")
    .substringBefore("/")
    .substringBefore("?")
    .substringBefore("#")
    .lowercase()
    .replace(Regex("[^a-z0-9\\\\s-]"), "")
    .trim()
    .replace(Regex("\\\\s+"), "-")
    .replace(Regex("-+"), "-")

private fun postLeetCode(query: String, variables: JSONObject): JSONObject {
    val body = JSONObject().put("query", query).put("variables", variables)
    val con = URL("https://leetcode.com/graphql").openConnection() as HttpURLConnection
    try {
        con.requestMethod = "POST"
        con.connectTimeout = 10_000
        con.readTimeout = 10_000
        con.doOutput = true
        con.setRequestProperty("Content-Type", "application/json")
        con.setRequestProperty("Referer", "https://leetcode.com")
        con.setRequestProperty("Origin", "https://leetcode.com")
        con.setRequestProperty("User-Agent", "Mozilla/5.0 (compatible; LeetAlarm/1.2)")
        con.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }

        val code = con.responseCode
        val stream = if (code in 200..299) con.inputStream else con.errorStream
        val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
        require(code in 200..299) { "LeetCode HTTP $code" }
        return JSONObject(text).getJSONObject("data")
    } finally {
        con.disconnect()
    }
}

fun problemExists(slug: String): Boolean {
    if (slug.isEmpty()) return false
    val query = "query q(\\$s: String!) { question(titleSlug: \\$s) { titleSlug } }"
    val data = postLeetCode(query, JSONObject().put("s", slug))
    return !data.isNull("question")
}

fun fetchDailySlug(): String {
    val query = "query d { activeDailyCodingChallengeQuestion { question { titleSlug } } }"
    val data = postLeetCode(query, JSONObject())
    val daily = data.optJSONObject("activeDailyCodingChallengeQuestion")
        ?: error("Daily challenge unavailable")
    return daily.getJSONObject("question").getString("titleSlug")
}

/** Recent accepted submissions. Unofficial API: may change without notice. */
fun recentAccepted(user: String): List<Pair<String, Long>> {
    require(user.isNotBlank()) { "Username is empty" }
    val query = "query r(\\$u: String!) { matchedUser(username: \\$u) { username } " +
        "recentAcSubmissionList(username: \\$u, limit: 20) { titleSlug timestamp } }"
    val data = postLeetCode(query, JSONObject().put("u", user))
    require(!data.isNull("matchedUser")) { "User not found" }
    val list = data.getJSONArray("recentAcSubmissionList")
    return (0 until list.length()).map {
        val s = list.getJSONObject(it)
        s.getString("titleSlug") to s.getString("timestamp").toLong()
    }
}

private fun pickTargetSlug(p: SharedPreferences): String {
    val mode = p.getString("mode", "single") ?: "single"
    if (mode == "daily") {
        val daily = runCatching { fetchDailySlug() }.getOrNull()
        if (!daily.isNullOrBlank()) return daily
    }
    if (mode == "queue") {
        val raw = p.getString("queue", "").orEmpty()
        val items = raw.split(",").map { toSlug(it) }.filter { it.isNotEmpty() }
        val idx = p.getInt("queue_idx", 0)
        if (items.isNotEmpty()) return items[idx % items.size]
    }
    return p.getString("chosen", "").orEmpty().ifEmpty { "two-sum" }
}

private fun advanceQueueIfNeeded(p: SharedPreferences, solvedSlug: String) {
    if (p.getString("mode", "single") != "queue") return
    val items = p.getString("queue", "").orEmpty()
        .split(",").map { toSlug(it) }.filter { it.isNotEmpty() }
    if (items.isEmpty()) return
    val idx = p.getInt("queue_idx", 0) % items.size
    if (items[idx] == solvedSlug) {
        p.edit().putInt("queue_idx", (idx + 1) % items.size).apply()
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val p = c.prefs()
        val isBoot = i.action == Intent.ACTION_BOOT_COMPLETED ||
            i.action == "android.intent.action.QUICKBOOT_POWERON"

        if (isBoot) {
            scheduleDaily(c)
            // Resume ringing if the phone rebooted mid-alarm
            if (p.getBoolean("ringing", false)) {
                c.startForegroundService(Intent(c, AlarmService::class.java))
            }
            return
        }

        val isTest = i.getBooleanExtra(EXTRA_IS_TEST, false)
        if (!isTest) scheduleDaily(c)

        if (!p.getBoolean("ringing", false)) {
            val slug = pickTargetSlug(p)
            p.edit()
                .putBoolean("ringing", true)
                .putBoolean("is_test", isTest)
                .putString("slug", slug)
                .putLong("since", System.currentTimeMillis() / 1000L)
                .putInt("failed_checks", 0)
                .putString("last_error", "")
                .putString("latest_ac_slug", "")
                .putLong("latest_ac_ts", 0L)
                .putLong("last_check_ms", 0L)
                .commit()
        }
        c.startForegroundService(Intent(c, AlarmService::class.java))
    }
}

class AlarmService : Service() {
    private var player: MediaPlayer? = null
    private var lock: PowerManager.WakeLock? = null
    private var vibrator: Vibrator? = null
    @Volatile private var running = false
    @Volatile private var checkingNow = false

    override fun onBind(i: Intent?): IBinder? = null

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        val p = prefs()
        if (i?.action == ACTION_OFFLINE_STOP) {
            stopAndFinish()
            return START_NOT_STICKY
        }
        if (i?.action == ACTION_STOP_TEST) {
            if (p.getBoolean("is_test", false) || !p.getBoolean("ringing", false)) {
                stopAndFinish()
                return START_NOT_STICKY
            }
        }

        val nm = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(CHANNEL_ID, "Active Alarm", NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(null, null) // Keep notification silent so MediaPlayer plays cleanly
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(channel)

        val slug = p.getString("slug", "two-sum").orEmpty()
        val isTest = p.getBoolean("is_test", false)
        val open = PendingIntent.getActivity(
            this, 1, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val noteBuilder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(if (isTest) "Test alarm — solve or stop" else "Solve to stop alarm")
            .setContentText(slug)
            .setContentIntent(open)
            .setFullScreenIntent(open, true)
            .setCategory(Notification.CATEGORY_ALARM)
            .setOngoing(true)

        if (isTest) {
            val stopTestPi = PendingIntent.getService(
                this,
                2,
                Intent(this, AlarmService::class.java).setAction(ACTION_STOP_TEST),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            noteBuilder.addAction(Notification.Action.Builder(null, "Stop test", stopTestPi).build())
        }

        val note = noteBuilder.build()

        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED)
        } else {
            startForeground(1, note)
        }

        if (!p.getBoolean("ringing", false)) {
            stopAndFinish()
            return START_NOT_STICKY
        }
        if (!running) {
            running = true
            ring()
            watch()
        } else if (i?.action == ACTION_CHECK_NOW) {
            thread { checkOnce() }
        }
        return START_STICKY
    }

    private fun resolveAlarmUri(): Uri? =
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

    private fun startVibrationFallback() {
        runCatching {
            val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                getSystemService(VibratorManager::class.java).defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Vibrator::class.java)
            }
            vibrator = vib
            val pattern = longArrayOf(0, 600, 400, 600, 800)
            vib.vibrate(VibrationEffect.createWaveform(pattern, 0))
        }
    }

    private fun stopAlarmOutputs() {
        runCatching { vibrator?.cancel() }
        vibrator = null
        runCatching { player?.stop() }
        runCatching { player?.release() }
        player = null
        lock?.let { if (it.isHeld) runCatching { it.release() } }
        lock = null
    }

    private fun stopAndFinish() {
        running = false
        prefs().edit()
            .putBoolean("ringing", false)
            .putBoolean("is_test", false)
            .commit()
        stopAlarmOutputs()
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        runCatching { getSystemService(NotificationManager::class.java).cancel(1) }
        stopSelf()
    }

    private fun ring() {
        stopAlarmOutputs()
        lock = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "leetalarm:ring")
            .apply { acquire(3_600_000L) }

        val audio = getSystemService(AudioManager::class.java)
        runCatching {
            audio.setStreamVolume(
                AudioManager.STREAM_ALARM,
                audio.getStreamMaxVolume(AudioManager.STREAM_ALARM),
                0
            )
        }

        startVibrationFallback()

        val uri = resolveAlarmUri() ?: return
        runCatching {
            player = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                setDataSource(this@AlarmService, uri)
                isLooping = true
                prepare()
                start()
            }
        }
    }

    private fun checkOnce(): Boolean {
        if (!running || checkingNow) return false
        checkingNow = true
        val p = prefs()
        try {
            val user = p.getString("user", "").orEmpty()
            val targetSlug = p.getString("slug", "").orEmpty()
            val since = p.getLong("since", 0L)
            val list = recentAccepted(user)
            val latest = list.firstOrNull()
            val solved = list.any { it.first == targetSlug && it.second >= since }
            p.edit()
                .putLong("last_check_ms", System.currentTimeMillis())
                .putInt("failed_checks", 0)
                .putString("last_error", "")
                .putString("latest_ac_slug", latest?.first.orEmpty())
                .putLong("latest_ac_ts", latest?.second ?: 0L)
                .apply()
            if (solved) {
                advanceQueueIfNeeded(p, targetSlug)
                stopAndFinish()
                return true
            }
        } catch (err: Exception) {
            val fails = p.getInt("failed_checks", 0) + 1
            p.edit()
                .putLong("last_check_ms", System.currentTimeMillis())
                .putInt("failed_checks", fails)
                .putString("last_error", err.message ?: "Network error")
                .apply()
        } finally {
            checkingNow = false
        }
        return false
    }

    private fun watch() = thread {
        while (running) {
            if (checkOnce()) break
            try {
                Thread.sleep(POLL_INTERVAL_MS)
            } catch (_: InterruptedException) {
                break
            }
        }
    }

    override fun onDestroy() {
        running = false
        stopAlarmOutputs()
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        super.onDestroy()
    }
}`,
  },
  {
    id: 'main-kt',
    path: 'app/src/main/java/com/raj/leetalarm/MainActivity.kt',
    label: 'MainActivity.kt',
    language: 'kotlin',
    changed: true,
    summary: 'Adds live polling telemetry, manual Check now button, Daily/Queue mode picker, repeat-day checkboxes, permission prompts, and offline math unlock after repeated network failures.',
    original: `package com.raj.leetalarm

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.*
import android.widget.*
import kotlin.concurrent.thread

class MainActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
    }

    override fun onResume() { super.onResume(); render() }

    private fun render() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; fitsSystemWindows = true; setPadding(48, 48, 48, 48)
        }
        fun button(label: String, action: () -> Unit) =
            box.addView(Button(this).apply { text = label; setOnClickListener { action() } })

        if (prefs().getBoolean("ringing", false)) {
            val slug = prefs().getString("slug", "")!!
            box.addView(TextView(this).apply { textSize = 22f; text = "Solve and submit:\\n$slug" })
            button("Open problem") {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://leetcode.com/problems/$slug/")))
            }
            // resumes ringing and checking if the app was force-stopped
            startForegroundService(Intent(this, AlarmService::class.java))
        } else {
            val user = EditText(this).apply { hint = "LeetCode username"; setText(prefs().getString("user", "")) }
            val picker = TimePicker(this)
            val problem = EditText(this).apply {
                hint = "Problem link or name (required)"; setText(prefs().getString("chosen", ""))
            }
            box.addView(user); box.addView(problem); box.addView(picker)
            fun save(then: () -> Unit) {
                val name = user.text.toString().trim()
                val slug = toSlug(problem.text.toString())
                thread {
                    val ok = runCatching { recentAccepted(name); require(slug.isNotEmpty() && problemExists(slug)) }.isSuccess
                    runOnUiThread {
                        if (ok) { prefs().edit().putString("user", name).putString("chosen", slug).apply(); then() }
                        else toast("Check the username, problem and internet")
                    }
                }
            }
            button("Set daily alarm") {
                save {
                    prefs().edit().putInt("minutes", picker.hour * 60 + picker.minute).apply()
                    scheduleDaily(this); toast("Alarm set")
                }
            }
            button("Test in 10 seconds") {
                save { schedule(this, System.currentTimeMillis() + 10000); toast("Lock your phone now") }
            }
        }
        setContentView(ScrollView(this).apply { addView(box) })
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()
}`,
    fixed: `package com.raj.leetalarm

import android.app.Activity
import android.app.AlarmManager
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.*
import android.provider.Settings
import android.text.InputType
import android.widget.*
import java.text.DateFormat
import java.util.Date
import kotlin.concurrent.thread
import kotlin.random.Random

class MainActivity : Activity() {
    private val prefListener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
        if (key in setOf("ringing", "is_test", "last_check_ms", "last_error", "failed_checks", "latest_ac_slug", "latest_ac_ts")) {
            runOnUiThread { render() }
        }
    }

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
        }
    }

    override fun onResume() {
        super.onResume()
        prefs().registerOnSharedPreferenceChangeListener(prefListener)
        if (prefs().getBoolean("ringing", false)) {
            // Resumes ringing and polling if the app was reopened after force-stop
            startForegroundService(Intent(this, AlarmService::class.java))
        }
        render()
    }

    override fun onPause() {
        prefs().unregisterOnSharedPreferenceChangeListener(prefListener)
        super.onPause()
    }

    private fun showOfflineUnlockDialog() {
        val a = Random.nextInt(19, 49)
        val b = Random.nextInt(7, 14)
        val c = Random.nextInt(11, 60)
        val answer = a * b + c
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_NUMBER
            hint = "Answer"
        }
        AlertDialog.Builder(this)
            .setTitle("Offline emergency unlock")
            .setMessage("Network checks have failed repeatedly. Solve to silence:\\n$a x $b + $c = ?")
            .setView(input)
            .setPositiveButton("Unlock") { _, _ ->
                if (input.text.toString().trim().toIntOrNull() == answer) {
                    startService(Intent(this, AlarmService::class.java).setAction(ACTION_OFFLINE_STOP))
                } else {
                    toast("Incorrect answer — keep trying")
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun render() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            fitsSystemWindows = true
            setPadding(48, 48, 48, 48)
        }
        fun button(label: String, action: () -> Unit) =
            box.addView(Button(this).apply { text = label; setOnClickListener { action() } })

        val p = prefs()
        if (p.getBoolean("ringing", false)) {
            val slug = p.getString("slug", "two-sum").orEmpty()
            val isTest = p.getBoolean("is_test", false)
            val sinceSec = p.getLong("since", 0L)
            val lastMs = p.getLong("last_check_ms", 0L)
            val fails = p.getInt("failed_checks", 0)
            val lastErr = p.getString("last_error", "").orEmpty()
            val latestAc = p.getString("latest_ac_slug", "").orEmpty()
            val latestAcTs = p.getLong("latest_ac_ts", 0L)
            val fmt = DateFormat.getTimeInstance(DateFormat.MEDIUM)

            box.addView(TextView(this).apply {
                textSize = 24f
                text = if (isTest) "Test alarm:\\nSolve $slug" else "Solve and submit:\\n$slug"
            })
            val statusLines = buildString {
                if (isTest) {
                    append("Test mode — submit an Accepted solution after the start time, or tap Stop test alarm below.")
                } else {
                    append("Checking LeetCode every 15s for a new Accepted submission.")
                }
                if (sinceSec > 0L) {
                    append("\\nAlarm started: ")
                    append(fmt.format(Date(sinceSec * 1000L)))
                }
                if (lastMs > 0L) {
                    append("\\nLast check: ")
                    append(fmt.format(Date(lastMs)))
                }
                if (latestAc.isNotEmpty()) {
                    append("\\nLatest AC: $latestAc")
                    if (latestAcTs > 0L) {
                        append(" at ")
                        append(fmt.format(Date(latestAcTs * 1000L)))
                        if (latestAc == slug && sinceSec > 0L && latestAcTs < sinceSec) {
                            append(" (before alarm started — submit again)")
                        }
                    }
                }
                if (lastErr.isNotEmpty()) append("\\nNetwork error ($fails): $lastErr")
            }
            box.addView(TextView(this).apply {
                text = statusLines
                setPadding(0, 16, 0, 24)
            })
            button("Open problem on LeetCode") {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://leetcode.com/problems/$slug/")))
            }
            button("Check submission now") {
                startForegroundService(Intent(this, AlarmService::class.java).setAction(ACTION_CHECK_NOW))
            }
            if (isTest) {
                button("Stop test alarm") {
                    runCatching {
                        startService(Intent(this, AlarmService::class.java).setAction(ACTION_STOP_TEST))
                    }.onFailure {
                        p.edit().putBoolean("ringing", false).putBoolean("is_test", false).commit()
                        stopService(Intent(this, AlarmService::class.java))
                    }
                    toast("Test alarm stopped")
                }
            }
            if (fails >= OFFLINE_UNLOCK_THRESHOLD) {
                button("Offline emergency unlock ($fails failed checks)") {
                    showOfflineUnlockDialog()
                }
            }
        } else {
            val nm = getSystemService(NotificationManager::class.java)
            val am = getSystemService(AlarmManager::class.java)
            val pm = getSystemService(PowerManager::class.java)

            if (Build.VERSION.SDK_INT >= 34 && !nm.canUseFullScreenIntent()) {
                button("Allow full-screen lockscreen alarm") {
                    startActivity(Intent(
                        Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                        Uri.parse("package:$packageName")
                    ))
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                button("Allow exact alarms") {
                    startActivity(Intent(
                        Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:$packageName")
                    ))
                }
            }
            if (!pm.isIgnoringBatteryOptimizations(packageName)) {
                button("Exempt from battery optimization") {
                    startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                }
            }

            val user = EditText(this).apply {
                hint = "LeetCode username"
                setText(p.getString("user", ""))
            }
            val modes = arrayOf("Single problem", "Daily challenge", "Rotating queue")
            val currentMode = p.getString("mode", "single") ?: "single"
            val modeSpinner = Spinner(this).apply {
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, modes)
                setSelection(when (currentMode) { "daily" -> 1; "queue" -> 2; else -> 0 })
            }
            val problem = EditText(this).apply {
                hint = "Problem link/slug (or comma-separated queue)"
                setText(if (currentMode == "queue") p.getString("queue", "") else p.getString("chosen", ""))
            }
            val picker = TimePicker(this).apply {
                val savedMin = p.getInt("minutes", -1)
                if (savedMin >= 0) { hour = savedMin / 60; minute = savedMin % 60 }
            }
            val dayRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            val dayLabels = arrayOf("S", "M", "T", "W", "T", "F", "S")
            val mask = p.getInt("days_mask", 0b1111111)
            val dayChecks = dayLabels.mapIndexed { idx, lbl ->
                CheckBox(this).apply {
                    text = lbl
                    isChecked = (mask and (1 shl idx)) != 0
                    dayRow.addView(this)
                }
            }

            box.addView(user)
            box.addView(modeSpinner)
            box.addView(problem)
            box.addView(dayRow)
            box.addView(picker)

            fun save(then: () -> Unit) {
                val name = user.text.toString().trim()
                val modeKey = when (modeSpinner.selectedItemPosition) { 1 -> "daily"; 2 -> "queue"; else -> "single" }
                val rawProb = problem.text.toString().trim()
                val slug = toSlug(rawProb)
                val queueList = rawProb.split(",").map { toSlug(it) }.filter { it.isNotEmpty() }
                val nextMask = dayChecks.foldIndexed(0) { idx, acc, cb -> if (cb.isChecked) acc or (1 shl idx) else acc }

                if (name.isEmpty()) { toast("Enter your LeetCode username"); return }
                if (nextMask == 0) { toast("Select at least one day"); return }
                if (modeKey == "single" && slug.isEmpty()) { toast("Enter a problem link or slug"); return }
                if (modeKey == "queue" && queueList.isEmpty()) { toast("Enter comma-separated problem slugs"); return }

                thread {
                    val result = runCatching {
                        recentAccepted(name)
                        when (modeKey) {
                            "single" -> require(problemExists(slug)) { "Problem not found: $slug" }
                            "queue" -> require(problemExists(queueList.first())) { "First queue problem not found" }
                        }
                    }
                    runOnUiThread {
                        result.onSuccess {
                            val ed = p.edit()
                                .putString("user", name)
                                .putString("mode", modeKey)
                                .putInt("days_mask", nextMask)
                            if (modeKey == "queue") {
                                ed.putString("queue", queueList.joinToString(",")).putInt("queue_idx", 0)
                            } else if (modeKey == "single") {
                                ed.putString("chosen", slug)
                            }
                            ed.apply()
                            then()
                        }.onFailure { err ->
                            toast(err.message ?: "Check username, problem, and internet")
                        }
                    }
                }
            }

            button("Set daily alarm") {
                save {
                    p.edit().putInt("minutes", picker.hour * 60 + picker.minute).apply()
                    scheduleDaily(this)
                    toast("Daily alarm set")
                }
            }
            button("Test in 10 seconds") {
                save {
                    schedule(this, System.currentTimeMillis() + 10_000L, isTest = true)
                    toast("Lock your phone now")
                }
            }
        }
        setContentView(ScrollView(this).apply { addView(box) })
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()
}`,
  },
  {
    id: 'manifest-xml',
    path: 'app/src/main/AndroidManifest.xml',
    label: 'AndroidManifest.xml',
    language: 'xml',
    changed: true,
    summary: 'Adds VIBRATE permission for vibration fallback, android:exported="false" on AlarmService, and QUICKBOOT_POWERON filter.',
    original: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET"/>
  <uses-permission android:name="android.permission.WAKE_LOCK"/>
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
  <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT"/>
  <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED"/>
  <uses-permission android:name="android.permission.USE_EXACT_ALARM"/>
  <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32"/>
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SYSTEM_EXEMPTED"/>
  <application android:label="LeetAlarm" android:theme="@android:style/Theme.DeviceDefault.NoActionBar">
    <activity android:name=".MainActivity" android:exported="true" android:launchMode="singleTask"
        android:showWhenLocked="true" android:turnScreenOn="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
    </activity>
    <service android:name=".AlarmService" android:foregroundServiceType="systemExempted"/>
    <receiver android:name=".AlarmReceiver" android:exported="false">
      <intent-filter><action android:name="android.intent.action.BOOT_COMPLETED"/></intent-filter>
    </receiver>
  </application>
</manifest>`,
    fixed: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET"/>
  <uses-permission android:name="android.permission.WAKE_LOCK"/>
  <uses-permission android:name="android.permission.VIBRATE"/>
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
  <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT"/>
  <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED"/>
  <uses-permission android:name="android.permission.USE_EXACT_ALARM"/>
  <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32"/>
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SYSTEM_EXEMPTED"/>
  <application android:label="LeetAlarm" android:theme="@android:style/Theme.DeviceDefault.NoActionBar">
    <activity android:name=".MainActivity" android:exported="true" android:launchMode="singleTask"
        android:showWhenLocked="true" android:turnScreenOn="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
    </activity>
    <service android:name=".AlarmService" android:exported="false" android:foregroundServiceType="systemExempted"/>
    <receiver android:name=".AlarmReceiver" android:exported="false">
      <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED"/>
        <action android:name="android.intent.action.QUICKBOOT_POWERON"/>
      </intent-filter>
    </receiver>
  </application>
</manifest>`,
  },
  {
    id: 'app-gradle',
    path: 'app/build.gradle.kts',
    label: 'app/build.gradle.kts',
    language: 'kotlin',
    changed: false,
    summary: 'Clean zero-dependency Gradle module targeting API 35 with Java 17.',
    original: `plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "com.raj.leetalarm"
    compileSdk = 35
    defaultConfig { applicationId = "com.raj.leetalarm"; minSdk = 26; targetSdk = 35; versionCode = 1; versionName = "1.0" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}`,
    fixed: `plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "com.raj.leetalarm"
    compileSdk = 35
    defaultConfig { applicationId = "com.raj.leetalarm"; minSdk = 26; targetSdk = 35; versionCode = 1; versionName = "1.0" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}`,
  },
  {
    id: 'root-gradle',
    path: 'build.gradle.kts',
    label: 'build.gradle.kts',
    language: 'kotlin',
    changed: false,
    summary: 'AGP 8.7.3 and Kotlin 2.0.21 plugins configured cleanly.',
    original: `plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}`,
    fixed: `plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}`,
  },
  {
    id: 'settings-gradle',
    path: 'settings.gradle.kts',
    label: 'settings.gradle.kts',
    language: 'kotlin',
    changed: false,
    summary: 'Defines LeetAlarm root project and :app module.',
    original: `pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = "LeetAlarm"
include(":app")`,
    fixed: `pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = "LeetAlarm"
include(":app")`,
  },
  {
    id: 'wrapper-props',
    path: 'gradle/wrapper/gradle-wrapper.properties',
    label: 'gradle-wrapper.properties',
    language: 'properties',
    changed: false,
    summary: 'Compatible Gradle 8.9 distribution for AGP 8.7.3.',
    original: `distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip`,
    fixed: `distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip`,
  },
  {
    id: 'readme-md',
    path: 'README.md',
    label: 'README.md',
    language: 'markdown',
    changed: true,
    summary: 'Step-by-step setup guide included in the exported Android ZIP.',
    original: `# LeetAlarm\nOriginal attachments did not include a README.`,
    fixed: `# LeetAlarm (Patched Android Project)

## Setup in Android Studio
1. Extract this folder and open it in Android Studio (JDK 17 required).
2. Let Gradle sync (AGP 8.7.3, Gradle 8.9, Kotlin 2.0.21, compileSdk 35).
3. Install onto a physical Android device (recommended for lockscreen alarm testing).

## Required Device Permissions
On first launch, tap the permission buttons shown at the top of MainActivity:
- Notifications (Android 13+)
- Full-screen lockscreen alarms (Android 14+)
- Exact alarms (Android 12+)
- Exempt from battery optimization (keeps background polling alive on Samsung/Xiaomi/OnePlus/Pixel)

## Modes Included
- **Single problem**: Verifies one fixed slug or link.
- **Daily challenge**: Automatically pulls LeetCode's daily problem when the alarm rings.
- **Rotating queue**: Enter comma-separated slugs (e.g. \`two-sum, valid-parentheses, lru-cache\`). Automatically advances after each solved alarm.

## Safety Net & Testing
- **Test alarms**: When you tap **Test in 10 seconds**, a **Stop test alarm** button appears inside the app and on the notification so you can silence tests immediately. Real scheduled morning alarms keep strict verification.
- **Offline unlock**: If LeetCode or Wi-Fi is unreachable for 12 consecutive checks (~3 minutes), an **Offline emergency unlock** button appears with a 3-step math problem so your phone won't lock up forever.
`,
  },
];
