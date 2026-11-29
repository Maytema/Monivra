package expo.modules.monivranative

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Process
import java.io.File

// Speed-check lab only. Lives in its own process (":restart", AndroidManifest.xml), so it outlives the application's process:
// the application asks for it; this activity ends the application's process, waits until it is gone, then starts the
// launch screen in a new task, so the next start is a new process. (A process that starts its own launch screen and then kills
// itself is not restarted by Android: the activity it was starting dies with it. The same approach as the ProcessPhoenix library.)
class RestartActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    @Suppress("DEPRECATION")
    val next = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra("next", Intent::class.java) else intent.getParcelableExtra<Intent>("next")
    // The application's process is ended HERE and waited for before its launch screen is asked for: asked for while that process is
    // still alive, the system starts the screen in it, and the screen dies when the process ends a moment later (the restart of
    // lab run 2 stopped at step 7 so).
    val pid = intent.getIntExtra("pid", -1)
    if (pid > 0 && pid != Process.myPid()) {
      Process.killProcess(pid)
      var waited = 0
      while (File("/proc/$pid").exists() && waited < 3000) {
        Thread.sleep(50)
        waited += 50
      }
      Thread.sleep(250)
    }
    if (next != null) startActivity(next)
    finish()
    Runtime.getRuntime().exit(0)
  }
}
