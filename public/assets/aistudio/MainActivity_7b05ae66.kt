package com.raj.leetalarm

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
            box.addView(TextView(this).apply { textSize = 22f; text = "Solve and submit:\n$slug" })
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
}
