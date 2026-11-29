package expo.modules.monivranative

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle

// Speed-check lab only. Lives in its own process (":restart", AndroidManifest.xml), so it outlives the application's process:
// the application asks for it, then ends itself; this activity, seen on the screen by the system, starts the application's
// launch screen in a new task, so the next start is a new process. (A process that starts its own launch screen and then kills
// itself is not restarted by Android: the activity it was starting dies with it. The same approach as the ProcessPhoenix library.)
class RestartActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    @Suppress("DEPRECATION")
    val next = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra("next", Intent::class.java) else intent.getParcelableExtra<Intent>("next")
    if (next != null) startActivity(next)
    finish()
    Runtime.getRuntime().exit(0)
  }
}
