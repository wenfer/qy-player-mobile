const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('expo/config-plugins');

const INSTALL_MARKER = 'NativeCrashRecorder.install(this)';
const PACKAGE_MARKER = 'add(DebugLogPackage())';

function buildNativeCrashRecorderKt(packageName) {
  return `package ${packageName}

import android.app.Application
import android.os.Build
import android.os.Process
import android.util.Log
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

object NativeCrashRecorder {
    private const val CRASH_LOG_FILE = "qy_native_crash_log.txt"
    private const val MAX_LOG_BYTES = 128 * 1024

    @Volatile
    private var installed = false

    fun install(app: Application) {
        if (installed) return
        installed = true

        val previousHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            try {
                recordCrash(app, thread, throwable)
            } catch (_: Throwable) {
                // Never interfere with crash propagation
            } finally {
                previousHandler?.uncaughtException(thread, throwable)
            }
        }
    }

    private fun recordCrash(app: Application, thread: Thread, throwable: Throwable) {
        val timestamp = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US).format(Date())
        val stackTrace = Log.getStackTraceString(throwable)
        val headerAndTrace = buildString {
            appendLine("=== NATIVE FATAL CRASH ===")
            appendLine("Timestamp: $timestamp")
            appendLine("Thread: \${thread.name} (id=\${thread.id})")
            appendLine("Device: \${Build.MANUFACTURER} \${Build.MODEL} (Android \${Build.VERSION.RELEASE}, SDK \${Build.VERSION.SDK_INT})")
            appendLine("ABI: \${Build.SUPPORTED_ABIS.joinToString(",")}")
            appendLine("StackTrace:")
            appendLine(stackTrace.trimEnd())
        }

        val file = File(app.filesDir, CRASH_LOG_FILE)
        val existing = if (file.exists()) file.readText() else ""
        // Persist fatal stack trace first before reading logcat so it is never lost on slow logcat
        writeBounded(file, headerAndTrace + "=== END NATIVE CRASH ===\\n\\n" + existing)

        val recentLogcat = readOwnPidLogcat(150)
        if (recentLogcat.isNotBlank()) {
            val fullEntry = buildString {
                append(headerAndTrace)
                appendLine("RecentProcessLogcat:")
                appendLine(recentLogcat.trimEnd())
                appendLine("=== END NATIVE CRASH ===")
                appendLine()
            }
            writeBounded(file, fullEntry + existing)
        }
    }

    private fun writeBounded(file: File, content: String) {
        val bounded = if (content.length > MAX_LOG_BYTES) {
            content.substring(0, MAX_LOG_BYTES)
        } else {
            content
        }
        file.writeText(bounded)
    }

    fun readOwnPidLogcat(maxLines: Int = 250): String {
        var process: java.lang.Process? = null
        return try {
            val pid = Process.myPid().toString()
            process = ProcessBuilder(
                "logcat", "-d", "-v", "threadtime", "-t", maxLines.toString(), "--pid=$pid"
            ).redirectErrorStream(true).start()
            val reader = process.inputStream.bufferedReader()
            val text = reader.readText()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                process.waitFor(800, TimeUnit.MILLISECONDS)
            } else {
                process.waitFor()
            }
            text
        } catch (_: Throwable) {
            ""
        } finally {
            try {
                process?.destroy()
            } catch (_: Throwable) {
                // ignore
            }
        }
    }

    fun readCrashLog(app: Application): String {
        return try {
            val file = File(app.filesDir, CRASH_LOG_FILE)
            if (file.exists()) file.readText() else ""
        } catch (_: Throwable) {
            ""
        }
    }

    fun clearCrashLog(app: Application) {
        try {
            val file = File(app.filesDir, CRASH_LOG_FILE)
            if (file.exists()) file.delete()
        } catch (_: Throwable) {
            // ignore
        }
    }
}
`;
}

function buildDebugLogModuleKt(packageName) {
  return `package ${packageName}

import android.app.Application
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class DebugLogModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "QYDebugLog"

    @ReactMethod
    fun getDiagnostics(promise: Promise) {
        Thread {
            try {
                val app = reactContext.applicationContext as Application
                val crashLog = NativeCrashRecorder.readCrashLog(app)
                val logcat = NativeCrashRecorder.readOwnPidLogcat(250)
                val result = Arguments.createMap().apply {
                    putString("nativeCrashLog", crashLog)
                    putString("processLogcat", logcat)
                    putString("manufacturer", Build.MANUFACTURER)
                    putString("model", Build.MODEL)
                    putString("systemVersion", Build.VERSION.RELEASE)
                    putInt("sdkInt", Build.VERSION.SDK_INT)
                    putString("abis", Build.SUPPORTED_ABIS.joinToString(","))
                }
                promise.resolve(result)
            } catch (t: Throwable) {
                promise.reject("ERR_DEBUG_LOG", t.message, t)
            }
        }.start()
    }

    @ReactMethod
    fun clearNativeLogs(promise: Promise) {
        Thread {
            try {
                val app = reactContext.applicationContext as Application
                NativeCrashRecorder.clearCrashLog(app)
                promise.resolve(null)
            } catch (t: Throwable) {
                promise.reject("ERR_CLEAR_DEBUG_LOG", t.message, t)
            }
        }.start()
    }
}

class DebugLogPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(DebugLogModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;
}

module.exports = function withNativeCrashLogger(config) {
  const packageName = config.android?.package || 'com.qyplayer.mobile';

  config = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const packagePath = packageName.replace(/\./g, path.sep);
      const targetDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app/src/main/java',
        packagePath
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'NativeCrashRecorder.kt'),
        buildNativeCrashRecorderKt(packageName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'DebugLogModule.kt'),
        buildDebugLogModuleKt(packageName),
        'utf8'
      );
      return modConfig;
    },
  ]);

  config = withMainApplication(config, (modConfig) => {
    if (modConfig.modResults.language !== 'kt') {
      throw new Error(
        `withNativeCrashLogger expects kt MainApplication, got ${modConfig.modResults.language}`
      );
    }

    let contents = modConfig.modResults.contents;

    if (!contents.includes(PACKAGE_MARKER)) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{)/,
        `$1\n          ${PACKAGE_MARKER}`
      );
      if (!contents.includes(PACKAGE_MARKER)) {
        throw new Error(
          'withNativeCrashLogger: failed to inject NativeCrashLoggerPackage into MainApplication.kt'
        );
      }
    }

    if (!contents.includes(INSTALL_MARKER)) {
      contents = contents.replace(
        /(override\s+fun\s+onCreate\(\)\s*\{\s*\n\s*super\.onCreate\(\))/,
        `$1\n    ${INSTALL_MARKER}`
      );
      if (!contents.includes(INSTALL_MARKER)) {
        throw new Error(
          'withNativeCrashLogger: failed to inject NativeCrashRecorder.install into MainApplication.kt'
        );
      }
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });

  return config;
};
