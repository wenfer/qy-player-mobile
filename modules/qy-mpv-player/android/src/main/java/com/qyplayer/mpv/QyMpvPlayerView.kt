package com.qyplayer.mpv

import android.annotation.SuppressLint
import android.app.PictureInPictureParams
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.SurfaceTexture
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.Rational
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.TextureView
import android.widget.LinearLayout
import androidx.core.app.OnPictureInPictureModeChangedProvider
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.content.ContextCompat
import androidx.core.util.Consumer
import dev.jdtech.mpv.MPVLib
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.roundToInt

@SuppressLint("ViewConstructor")
class QyMpvPlayerView(
  context: Context,
  appContext: AppContext
) : ExpoView(context, appContext),
  MPVLib.EventObserver,
  MPVLib.LogObserver {

  companion object {
    private const val TAG = "QyMpvPlayerView"
    private val HTTP_STATUS_REGEX = Regex(
      """(?:http(?:\s+error|\s+status(?:\s+code)?)?|server\s+returned|response\s+code|status(?:\s+code)?)\s*[:=]?\s*([45]\d{2})\b""",
      RegexOption.IGNORE_CASE
    )
  }

  override val shouldUseAndroidLayout: Boolean = true

  private val onLoad by EventDispatcher<Map<String, Any?>>()
  private val onProgress by EventDispatcher<Map<String, Any?>>()
  private val onSeek by EventDispatcher<Map<String, Any?>>()
  private val onBuffer by EventDispatcher<Map<String, Any?>>()
  private val onBandwidthUpdate by EventDispatcher<Map<String, Any?>>()
  private val onTextTracks by EventDispatcher<Map<String, Any?>>()
  private val onEnd by EventDispatcher<Map<String, Any?>>()
  private val onError by EventDispatcher<Map<String, Any?>>()
  private val onPictureInPictureStatusChanged by EventDispatcher<Map<String, Any?>>()
  private val onAudioBecomingNoisy by EventDispatcher<Map<String, Any?>>()
  private val onAudioFocusChanged by EventDispatcher<Map<String, Any?>>()

  private val mainHandler = Handler(Looper.getMainLooper())
  private val released = AtomicBoolean(false)

  private var mpv: MPVLib? = null
  private var isInitialized = false
  private var activeSurface: Surface? = null
  private var ownsActiveSurface = false
  private var useTextureView = false

  private var surfaceView: SurfaceView? = null
  private var textureView: TextureView? = null

  private var currentUri: String? = null
  private var currentHeaderSignature: String? = null
  private var currentCacheSignature: String? = null
  private var pendingUri: String? = null
  private var pendingHeaders: Map<String, Any?>? = null
  private var pendingStartSeconds: Double = 0.0
  private var pendingCacheConfig: Map<String, Any?>? = null

  private var desiredPaused = false
  private var desiredRate = 1.0
  private var desiredVolume = 1.0
  private var desiredRepeat = false
  private var desiredResizeMode = "contain"
  private var desiredMirrored = false
  private var desiredAudioSelection: Map<String, Any?>? = null
  private var desiredTextSelection: Map<String, Any?>? = null
  private var desiredSubtitleDelay = 0.0
  private var desiredSubtitleStyle: Map<String, Any?>? = null
  private var progressIntervalMs = 500L
  private var enterPipOnLeave = false
  private var lastReportedPipActive = false

  private var hasActiveFile = false
  private var expectingReplaceEndFile = false
  private var hasLoadedCurrentFile = false
  private var eofReached = false
  private var pendingSeekNotify = false
  private var lastErrorMessage: String? = null
  private var lastHttpStatusCode: Int? = null

  private var lastTimePos = 0.0
  private var lastDuration = 0.0
  private var lastPlayableDuration = 0.0
  private var lastProgressEmitAtMs = 0L
  private var lastBandwidthEmitAtMs = 0L
  private var lastBufferingState: Boolean? = null
  private var lastBufferingPercent: Int? = null

  private val trackLock = Any()
  private val audioTrackIds = mutableListOf<Int>()
  private val subTrackIds = mutableListOf<Int>()

  private val audioManager: AudioManager? =
    context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private var audioFocusRequest: AudioFocusRequest? = null
  private var hasAudioFocus = false
  private var isDucked = false
  private var noisyReceiverRegistered = false

  private val audioFocusListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
    when (focusChange) {
      AudioManager.AUDIOFOCUS_LOSS,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
        hasAudioFocus = false
        isDucked = false
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
          abandonAudioFocusIfNeeded()
        }
        pauseFromAudioInterruption()
        dispatchMain {
          onAudioFocusChanged(mapOf("hasAudioFocus" to false))
        }
      }
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
        isDucked = true
        applyEffectiveVolume()
      }
      AudioManager.AUDIOFOCUS_GAIN -> {
        hasAudioFocus = true
        isDucked = false
        applyEffectiveVolume()
        dispatchMain {
          onAudioFocusChanged(mapOf("hasAudioFocus" to true))
        }
      }
    }
  }

  private val becomingNoisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(ctx: Context?, intent: Intent?) {
      if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
        pauseFromAudioInterruption()
        dispatchMain {
          onAudioBecomingNoisy(emptyMap())
        }
      }
    }
  }

  private var pipProviderRef: WeakReference<OnPictureInPictureModeChangedProvider>? = null
  private val pipModeListener = Consumer<PictureInPictureModeChangedInfo> { info ->
    emitPipStatusIfChanged(info.isInPictureInPictureMode)
  }

  init {
    setBackgroundColor(Color.BLACK)
    registerPipModeListener()
    ensureRenderSurface()
    initMpvEngine()
  }

  private fun initMpvEngine() {
    if (released.get() || mpv != null) return
    val instance = MPVLib.create(context.applicationContext)
    if (instance == null) {
      Log.e(TAG, "MPVLib.create returned null")
      dispatchMain {
        onError(mapOf("error" to mapOf("errorString" to "无法初始化 MPV 播放引擎")))
      }
      return
    }

    mpv = instance
    instance.addObserver(this)
    instance.addLogObserver(this)

    // Keep vo=null until an Android Surface is attached to prevent EGL/Vulkan surface crashes.
    instance.setOptionString("vo", "null")
    instance.setOptionString("force-window", "no")
    instance.setOptionString("gpu-context", "android")
    instance.setOptionString("gpu-api", "opengl")
    instance.setOptionString("hwdec", "mediacodec,mediacodec-copy")
    instance.setOptionString("hwdec-codecs", "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1")
    instance.setOptionString("tone-mapping", "auto")
    instance.setOptionString("target-colorspace-hint", "yes")
    instance.setOptionString("hdr-compute-peak", "yes")

    instance.setOptionString("ao", "audiotrack,opensles")
    instance.setOptionString("audio-pitch-correction", "yes")
    instance.setOptionString("volume-max", "200")

    instance.setOptionString("sub-auto", "no")
    instance.setOptionString("sub-ass-override", "no")
    instance.setOptionString("embeddedfonts", "yes")
    instance.setOptionString("sub-codepage", "auto")
    instance.setOptionString("demuxer-mkv-subtitle-preroll", "yes")

    instance.setOptionString("cache", "yes")
    instance.setOptionString("keep-open", "no")
    instance.setOptionString("ytdl", "no")
    instance.setOptionString("tls-verify", "no")

    applyResizeOptions(instance, desiredResizeMode)
    instance.setOptionString("loop-file", if (desiredRepeat) "inf" else "no")
    instance.setOptionString("speed", desiredRate.coerceIn(0.1, 8.0).toString())
    instance.setOptionString("volume", computeEffectiveVolumePercent().toString())
    instance.setOptionString("pause", if (desiredPaused) "yes" else "no")

    instance.init()
    isInitialized = true

    applyMirrored(instance, desiredMirrored)
    applySubtitleDelay(instance, desiredSubtitleDelay)
    applySubtitleStyle(instance, desiredSubtitleStyle)

    instance.observeProperty("time-pos", MPVLib.MpvFormat.MPV_FORMAT_DOUBLE)
    instance.observeProperty("duration", MPVLib.MpvFormat.MPV_FORMAT_DOUBLE)
    instance.observeProperty("demuxer-cache-time", MPVLib.MpvFormat.MPV_FORMAT_DOUBLE)
    instance.observeProperty("demuxer-cache-duration", MPVLib.MpvFormat.MPV_FORMAT_DOUBLE)
    instance.observeProperty("cache-speed", MPVLib.MpvFormat.MPV_FORMAT_INT64)
    instance.observeProperty("cache-buffering-state", MPVLib.MpvFormat.MPV_FORMAT_INT64)
    instance.observeProperty("paused-for-cache", MPVLib.MpvFormat.MPV_FORMAT_FLAG)
    instance.observeProperty("core-idle", MPVLib.MpvFormat.MPV_FORMAT_FLAG)
    instance.observeProperty("eof-reached", MPVLib.MpvFormat.MPV_FORMAT_FLAG)
    instance.observeProperty("track-list/count", MPVLib.MpvFormat.MPV_FORMAT_INT64)

    activeSurface?.let { surface ->
      if (surface.isValid) {
        attachSurfaceToMpv(surface, width, height)
      }
    }

    pendingUri?.let { uri ->
      loadMediaUri(uri, pendingHeaders, pendingStartSeconds, pendingCacheConfig)
    }
  }

  private fun ensureRenderSurface() {
    if (released.get()) return
    if (useTextureView) {
      if (textureView != null) return
      detachRenderSurfaceViews()
      val tv = TextureView(context).apply {
        isOpaque = true
        surfaceTextureListener = object : TextureView.SurfaceTextureListener {
          override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
            val s = Surface(st)
            ownsActiveSurface = true
            activeSurface = s
            attachSurfaceToMpv(s, w, h)
          }

          override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) {
            updateSurfaceSize(w, h)
          }

          override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
            detachSurfaceFromMpv()
            return true
          }

          override fun onSurfaceTextureUpdated(st: SurfaceTexture) = Unit
        }
      }
      textureView = tv
      addView(tv, LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    } else {
      if (surfaceView != null) return
      detachRenderSurfaceViews()
      val sv = SurfaceView(context).apply {
        holder.addCallback(object : SurfaceHolder.Callback {
          override fun surfaceCreated(holder: SurfaceHolder) {
            ownsActiveSurface = false
            activeSurface = holder.surface
            attachSurfaceToMpv(holder.surface, width, height)
          }

          override fun surfaceChanged(holder: SurfaceHolder, format: Int, w: Int, h: Int) {
            updateSurfaceSize(w, h)
          }

          override fun surfaceDestroyed(holder: SurfaceHolder) {
            detachSurfaceFromMpv()
          }
        })
      }
      surfaceView = sv
      addView(sv, LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }
  }

  private fun detachRenderSurfaceViews() {
    detachSurfaceFromMpv()
    surfaceView?.let { removeView(it) }
    surfaceView = null
    textureView?.let { removeView(it) }
    textureView = null
  }

  private fun attachSurfaceToMpv(surface: Surface, w: Int, h: Int) {
    val engine = mpv ?: return
    if (!isInitialized || released.get() || !surface.isValid) return
    engine.attachSurface(surface)
    if (w > 0 && h > 0) {
      engine.setPropertyString("android-surface-size", "${w}x${h}")
    }
    engine.setPropertyString("force-window", "yes")
    engine.setPropertyString("vo", "gpu-next")
  }

  private fun updateSurfaceSize(w: Int, h: Int) {
    val engine = mpv ?: return
    if (!isInitialized || released.get() || w <= 0 || h <= 0) return
    engine.setPropertyString("android-surface-size", "${w}x${h}")
  }

  private fun detachSurfaceFromMpv() {
    val engine = mpv
    if (engine != null && isInitialized && !released.get()) {
      try {
        engine.setPropertyString("vo", "null")
        engine.setPropertyString("force-window", "no")
        engine.detachSurface()
      } catch (t: Throwable) {
        Log.w(TAG, "Error detaching surface: ${t.message}")
      }
    }
    if (ownsActiveSurface) {
      activeSurface?.release()
    }
    ownsActiveSurface = false
    activeSurface = null
  }

  fun setUseTextureView(useTexture: Boolean) {
    if (useTextureView == useTexture) return
    useTextureView = useTexture
    ensureRenderSurface()
  }

  fun setSource(source: Map<String, Any?>?) {
    if (released.get()) return
    val uri = source?.get("uri") as? String
    if (uri.isNullOrBlank()) return

    @Suppress("UNCHECKED_CAST")
    val headers = source["headers"] as? Map<String, Any?>
    val startPositionMs = (source["startPosition"] as? Number)?.toDouble() ?: 0.0
    val startSeconds = max(0.0, startPositionMs / 1000.0)

    @Suppress("UNCHECKED_CAST")
    val cacheConfig = source["cacheConfig"] as? Map<String, Any?>

    val headerSig = buildHeaderSignature(headers)
    val cacheSig = buildCacheSignature(cacheConfig)

    if (uri == currentUri && headerSig == currentHeaderSignature && hasActiveFile) {
      if (cacheSig != currentCacheSignature) {
        currentCacheSignature = cacheSig
        pendingCacheConfig = cacheConfig
        val engine = mpv
        if (engine != null && isInitialized) {
          applyCacheConfig(engine, cacheConfig)
        }
      }
      return
    }

    pendingUri = uri
    pendingHeaders = headers
    pendingStartSeconds = startSeconds
    pendingCacheConfig = cacheConfig

    if (isInitialized) {
      loadMediaUri(uri, headers, startSeconds, cacheConfig)
    }
  }

  private fun buildHeaderSignature(headers: Map<String, Any?>?): String {
    if (headers.isNullOrEmpty()) return ""
    return headers.entries
      .sortedBy { it.key }
      .joinToString("\n") { "${it.key}=${it.value ?: ""}" }
  }

  private fun buildCacheSignature(cacheConfig: Map<String, Any?>?): String {
    if (cacheConfig.isNullOrEmpty()) return ""
    return cacheConfig.entries
      .sortedBy { it.key }
      .joinToString(";") { "${it.key}=${it.value ?: ""}" }
  }

  private fun loadMediaUri(
    uri: String,
    headers: Map<String, Any?>?,
    startSeconds: Double,
    cacheConfig: Map<String, Any?>?
  ) {
    val engine = mpv ?: return
    if (!isInitialized || released.get()) return

    currentUri = uri
    currentHeaderSignature = buildHeaderSignature(headers)
    currentCacheSignature = buildCacheSignature(cacheConfig)

    applyHttpHeaders(engine, headers)
    applyCacheConfig(engine, cacheConfig)

    engine.setPropertyString("start", if (startSeconds > 0.0) startSeconds.toString() else "none")
    engine.setPropertyBoolean("pause", desiredPaused)

    expectingReplaceEndFile = hasActiveFile
    hasLoadedCurrentFile = false
    eofReached = false
    lastErrorMessage = null
    lastHttpStatusCode = null
    lastTimePos = startSeconds
    lastDuration = 0.0
    lastPlayableDuration = startSeconds
    lastBufferingState = null
    lastBufferingPercent = null
    synchronized(trackLock) {
      audioTrackIds.clear()
      subTrackIds.clear()
    }

    if (!desiredPaused) {
      requestAudioFocusIfNeeded()
      registerBecomingNoisyReceiver()
    }

    emitBufferState(true)
    engine.command(arrayOf("loadfile", uri, "replace"))
    updateAutoEnterPipParams()
  }

  private fun applyHttpHeaders(engine: MPVLib, headers: Map<String, Any?>?) {
    var userAgent = "QY-PLAYER"
    var referrer = ""
    val headerFields = mutableListOf<String>()

    headers?.forEach { (rawKey, rawVal) ->
      val value = rawVal?.toString() ?: return@forEach
      val lower = rawKey.lowercase()
      when (lower) {
        "user-agent" -> userAgent = value
        "referer", "referrer" -> referrer = value
        else -> headerFields.add("$rawKey: $value")
      }
    }

    engine.setPropertyString("user-agent", userAgent)
    engine.setPropertyString("referrer", referrer)
    engine.setPropertyString(
      "http-header-fields",
      if (headerFields.isEmpty()) "" else headerFields.joinToString(",")
    )
  }

  private fun applyCacheConfig(engine: MPVLib, cacheConfig: Map<String, Any?>?) {
    val cacheSecs = (cacheConfig?.get("cacheSecs") as? Number)?.toInt() ?: 60
    val demuxerMaxBytes = (cacheConfig?.get("demuxerMaxBytes") as? Number)?.toLong() ?: (96L * 1024L * 1024L)
    val demuxerMaxBackBytes = (cacheConfig?.get("demuxerMaxBackBytes") as? Number)?.toLong() ?: (32L * 1024L * 1024L)
    val readaheadSecs = (cacheConfig?.get("demuxerReadaheadSecs") as? Number)?.toInt() ?: cacheSecs

    engine.setPropertyString("cache-secs", cacheSecs.coerceIn(5, 600).toString())
    engine.setPropertyString("demuxer-max-bytes", demuxerMaxBytes.coerceAtLeast(8L * 1024L * 1024L).toString())
    engine.setPropertyString("demuxer-max-back-bytes", demuxerMaxBackBytes.coerceAtLeast(4L * 1024L * 1024L).toString())
    engine.setPropertyString("demuxer-readahead-secs", readaheadSecs.coerceIn(5, 600).toString())
  }

  fun setPaused(paused: Boolean) {
    desiredPaused = paused
    if (isInitialized && !released.get()) {
      mpv?.setPropertyBoolean("pause", paused)
    }
    if (paused) {
      unregisterBecomingNoisyReceiver()
      abandonAudioFocusIfNeeded()
    } else if (hasActiveFile || pendingUri != null) {
      requestAudioFocusIfNeeded()
      registerBecomingNoisyReceiver()
    }
    updateAutoEnterPipParams()
  }

  fun setRate(rate: Double) {
    desiredRate = rate.coerceIn(0.1, 8.0)
    if (isInitialized && !released.get()) {
      mpv?.setPropertyDouble("speed", desiredRate)
    }
  }

  fun setVolume(volume: Double) {
    desiredVolume = volume.coerceIn(0.0, 2.0)
    applyEffectiveVolume()
  }

  private fun computeEffectiveVolumePercent(): Double {
    val factor = if (isDucked) 0.25 else 1.0
    return (desiredVolume * factor * 100.0).coerceIn(0.0, 200.0)
  }

  private fun applyEffectiveVolume() {
    if (isInitialized && !released.get()) {
      mpv?.setPropertyDouble("volume", computeEffectiveVolumePercent())
    }
  }

  fun setRepeat(repeat: Boolean) {
    desiredRepeat = repeat
    if (isInitialized && !released.get()) {
      mpv?.setPropertyString("loop-file", if (repeat) "inf" else "no")
    }
  }

  fun setResizeMode(resizeMode: String) {
    desiredResizeMode = resizeMode
    val engine = mpv ?: return
    if (isInitialized && !released.get()) {
      applyResizeOptions(engine, resizeMode)
    }
  }

  private fun applyResizeOptions(engine: MPVLib, mode: String) {
    when (mode.lowercase()) {
      "cover" -> {
        engine.setPropertyString("keepaspect", "yes")
        engine.setPropertyString("panscan", "1.0")
      }
      "stretch" -> {
        engine.setPropertyString("keepaspect", "no")
        engine.setPropertyString("panscan", "0.0")
      }
      else -> {
        engine.setPropertyString("keepaspect", "yes")
        engine.setPropertyString("panscan", "0.0")
      }
    }
  }

  fun setMirrored(mirrored: Boolean) {
    desiredMirrored = mirrored
    val engine = mpv ?: return
    if (isInitialized && !released.get()) {
      applyMirrored(engine, mirrored)
    }
  }

  private fun applyMirrored(engine: MPVLib, mirrored: Boolean) {
    engine.setPropertyString("vf", if (mirrored) "hflip" else "")
  }

  fun setSelectedAudioTrack(selection: Map<String, Any?>?) {
    desiredAudioSelection = selection
    applySelectedAudioTrack()
  }

  private fun applySelectedAudioTrack() {
    val engine = mpv ?: return
    if (!isInitialized || released.get()) return
    val selection = desiredAudioSelection ?: return
    val type = (selection["type"] as? String)?.lowercase() ?: "system"
    val value = selection["value"]

    when (type) {
      "disabled" -> engine.setPropertyString("aid", "no")
      "system" -> engine.setPropertyString("aid", "auto")
      "index" -> {
        val idx = (value as? Number)?.toInt() ?: return
        val targetId = synchronized(trackLock) {
          when {
            idx in audioTrackIds.indices -> audioTrackIds[idx]
            idx >= 0 && audioTrackIds.isEmpty() -> idx + 1
            else -> null
          }
        }
        if (targetId != null) {
          engine.setPropertyInt("aid", targetId)
        }
      }
      "language" -> {
        val lang = value?.toString()
        if (!lang.isNullOrBlank()) {
          engine.setPropertyString("alang", lang)
        }
      }
    }
  }

  fun setSelectedTextTrack(selection: Map<String, Any?>?) {
    desiredTextSelection = selection
    applySelectedTextTrack()
  }

  private fun applySelectedTextTrack() {
    val engine = mpv ?: return
    if (!isInitialized || released.get()) return
    val selection = desiredTextSelection
    if (selection == null) {
      engine.setPropertyString("sid", "no")
      return
    }
    val type = (selection["type"] as? String)?.lowercase() ?: "disabled"
    val value = selection["value"]

    when (type) {
      "disabled" -> engine.setPropertyString("sid", "no")
      "system" -> engine.setPropertyString("sid", "auto")
      "index" -> {
        val idx = (value as? Number)?.toInt() ?: return
        val targetId = synchronized(trackLock) {
          when {
            idx in subTrackIds.indices -> subTrackIds[idx]
            idx >= 0 && subTrackIds.isEmpty() -> idx + 1
            else -> null
          }
        }
        if (targetId != null) {
          engine.setPropertyInt("sid", targetId)
        }
      }
      "language" -> {
        val lang = value?.toString()
        if (!lang.isNullOrBlank()) {
          engine.setPropertyString("slang", lang)
        }
      }
    }
  }

  fun setSubtitleDelay(delaySeconds: Double) {
    desiredSubtitleDelay = delaySeconds
    val engine = mpv ?: return
    if (isInitialized && !released.get()) {
      applySubtitleDelay(engine, delaySeconds)
    }
  }

  private fun applySubtitleDelay(engine: MPVLib, delaySeconds: Double) {
    engine.setPropertyDouble("sub-delay", delaySeconds)
  }

  fun setSubtitleStyle(style: Map<String, Any?>?) {
    desiredSubtitleStyle = style
    val engine = mpv ?: return
    if (isInitialized && !released.get()) {
      applySubtitleStyle(engine, style)
    }
  }

  private fun applySubtitleStyle(engine: MPVLib, style: Map<String, Any?>?) {
    if (style == null) return

    val fontSize = (style["fontSize"] as? Number)?.toDouble()
    if (fontSize != null && fontSize > 0.0) {
      val mpvFontSize = (fontSize * 2.2).coerceIn(22.0, 110.0)
      engine.setPropertyDouble("sub-font-size", mpvFontSize)
    }
    val paddingBottom = (style["paddingBottom"] as? Number)?.toInt()
    if (paddingBottom != null && paddingBottom >= 0) {
      engine.setPropertyInt("sub-margin-y", paddingBottom.coerceIn(0, 200))
    }
    val opacity = (style["opacity"] as? Number)?.toDouble()
    if (opacity != null) {
      val alpha = (opacity.coerceIn(0.0, 1.0) * 255.0).roundToInt()
      val hexAlpha = String.format("%02X", alpha)
      engine.setPropertyString("sub-color", "#${hexAlpha}FFFFFF")
    }
  }

  fun setProgressUpdateInterval(intervalMs: Double) {
    progressIntervalMs = intervalMs.toLong().coerceIn(100L, 5000L)
  }

  fun setEnterPictureInPictureOnLeave(enabled: Boolean) {
    enterPipOnLeave = enabled
    updateAutoEnterPipParams()
  }

  fun seekTo(timeSeconds: Double) {
    val engine = mpv ?: return
    if (!isInitialized || released.get()) return
    val clamped = max(0.0, timeSeconds)
    pendingSeekNotify = true
    lastTimePos = clamped
    engine.command(arrayOf("seek", clamped.toString(), "absolute"))
  }

  private fun buildPipAspectRatio(): Rational {
    val w = mpv?.getPropertyInt("video-params/w") ?: mpv?.getPropertyInt("width") ?: 16
    val h = mpv?.getPropertyInt("video-params/h") ?: mpv?.getPropertyInt("height") ?: 9
    if (w <= 0 || h <= 0) return Rational(16, 9)
    // Android enforces aspect ratios between 1/2.39 and 2.39/1
    val ratio = w.toDouble() / h.toDouble()
    return when {
      ratio > 2.35 -> Rational(235, 100)
      ratio < 0.425 -> Rational(100, 235)
      else -> Rational(w, h)
    }
  }

  private fun updateAutoEnterPipParams() {
    if (released.get() || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val activity = appContext.currentActivity ?: return
    try {
      val shouldAutoEnter = enterPipOnLeave && !desiredPaused && hasActiveFile
      val params = PictureInPictureParams.Builder()
        .setAspectRatio(buildPipAspectRatio())
        .setAutoEnterEnabled(shouldAutoEnter)
        .build()
      activity.setPictureInPictureParams(params)
    } catch (t: Throwable) {
      Log.w(TAG, "updateAutoEnterPipParams failed: ${t.message}")
    }
  }

  private fun registerPipModeListener() {
    val provider = appContext.currentActivity as? OnPictureInPictureModeChangedProvider ?: return
    pipProviderRef = WeakReference(provider)
    provider.addOnPictureInPictureModeChangedListener(pipModeListener)
  }

  private fun unregisterPipModeListener() {
    val provider = pipProviderRef?.get()
    pipProviderRef = null
    if (provider != null) {
      try {
        provider.removeOnPictureInPictureModeChangedListener(pipModeListener)
      } catch (t: Throwable) {
        Log.w(TAG, "removeOnPictureInPictureModeChangedListener failed: ${t.message}")
      }
    }
  }

  private fun emitPipStatusIfChanged(isActive: Boolean) {
    if (released.get() || lastReportedPipActive == isActive) return
    lastReportedPipActive = isActive
    dispatchMain {
      onPictureInPictureStatusChanged(mapOf("isActive" to isActive))
    }
  }

  fun onUserLeaveHint() {
    if (released.get() || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    // On Android 12+, setAutoEnterEnabled handles leaving automatically
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return
    if (enterPipOnLeave && !desiredPaused && hasActiveFile) {
      enterPictureInPicture()
    }
  }

  fun syncPictureInPictureState() {
    if (released.get() || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val activity = appContext.currentActivity ?: return
    emitPipStatusIfChanged(activity.isInPictureInPictureMode)
  }

  fun enterPictureInPicture() {
    val activity = appContext.currentActivity ?: return
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    try {
      val builder = PictureInPictureParams.Builder()
        .setAspectRatio(buildPipAspectRatio())
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        builder.setAutoEnterEnabled(enterPipOnLeave && !desiredPaused && hasActiveFile)
      }
      val entered = activity.enterPictureInPictureMode(builder.build())
      if (entered) {
        emitPipStatusIfChanged(true)
      }
    } catch (t: Throwable) {
      Log.w(TAG, "enterPictureInPicture failed: ${t.message}")
    }
  }

  private fun pauseFromAudioInterruption() {
    desiredPaused = true
    if (isInitialized && !released.get()) {
      mpv?.setPropertyBoolean("pause", true)
    }
    unregisterBecomingNoisyReceiver()
    updateAutoEnterPipParams()
  }

  private fun requestAudioFocusIfNeeded() {
    val am = audioManager ?: return
    if (hasAudioFocus) return

    val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val req = audioFocusRequest ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
            .build()
        )
        .setAcceptsDelayedFocusGain(false)
        .setOnAudioFocusChangeListener(audioFocusListener, mainHandler)
        .build()
        .also { audioFocusRequest = it }
      am.requestAudioFocus(req)
    } else {
      @Suppress("DEPRECATION")
      am.requestAudioFocus(
        audioFocusListener,
        AudioManager.STREAM_MUSIC,
        AudioManager.AUDIOFOCUS_GAIN
      )
    }

    hasAudioFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
  }

  private fun abandonAudioFocusIfNeeded() {
    val am = audioManager ?: return
    if (!hasAudioFocus && audioFocusRequest == null) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION")
      am.abandonAudioFocus(audioFocusListener)
    }
    hasAudioFocus = false
    isDucked = false
  }

  private fun registerBecomingNoisyReceiver() {
    if (noisyReceiverRegistered || released.get()) return
    try {
      ContextCompat.registerReceiver(
        context.applicationContext,
        becomingNoisyReceiver,
        IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
        ContextCompat.RECEIVER_NOT_EXPORTED
      )
      noisyReceiverRegistered = true
    } catch (t: Throwable) {
      Log.w(TAG, "registerBecomingNoisyReceiver failed: ${t.message}")
    }
  }

  private fun unregisterBecomingNoisyReceiver() {
    if (!noisyReceiverRegistered) return
    noisyReceiverRegistered = false
    try {
      context.applicationContext.unregisterReceiver(becomingNoisyReceiver)
    } catch (t: Throwable) {
      Log.w(TAG, "unregisterBecomingNoisyReceiver failed: ${t.message}")
    }
  }

  private fun collectTracksAndEmitLoad(emitLoadEvent: Boolean) {
    val engine = mpv ?: return
    if (!isInitialized || released.get()) return

    val trackCount = engine.getPropertyInt("track-list/count") ?: 0
    val audioTracks = mutableListOf<Map<String, Any?>>()
    val textTracks = mutableListOf<Map<String, Any?>>()
    val videoTracks = mutableListOf<Map<String, Any?>>()

    val newAudioIds = mutableListOf<Int>()
    val newSubIds = mutableListOf<Int>()

    for (i in 0 until trackCount) {
      val type = engine.getPropertyString("track-list/$i/type") ?: continue
      val id = engine.getPropertyInt("track-list/$i/id") ?: continue
      val title = engine.getPropertyString("track-list/$i/title")
      val lang = engine.getPropertyString("track-list/$i/lang")
      val codec = engine.getPropertyString("track-list/$i/codec")
      val selected = engine.getPropertyBoolean("track-list/$i/selected") ?: false

      when (type) {
        "audio" -> {
          val jsIndex = newAudioIds.size
          newAudioIds.add(id)
          audioTracks.add(
            mapOf(
              "index" to jsIndex,
              "title" to (title ?: lang ?: "音频轨 #${jsIndex + 1}"),
              "language" to lang,
              "type" to codec,
              "selected" to selected
            )
          )
        }
        "sub" -> {
          val jsIndex = newSubIds.size
          newSubIds.add(id)
          textTracks.add(
            mapOf(
              "index" to jsIndex,
              "title" to (title ?: lang ?: "字幕轨 #${jsIndex + 1}"),
              "language" to lang,
              "type" to (codec ?: "srt"),
              "selected" to selected
            )
          )
        }
        "video" -> {
          val w = engine.getPropertyInt("track-list/$i/demux-w") ?: engine.getPropertyInt("width") ?: 0
          val h = engine.getPropertyInt("track-list/$i/demux-h") ?: engine.getPropertyInt("height") ?: 0
          videoTracks.add(
            mapOf(
              "index" to videoTracks.size,
              "trackId" to id.toString(),
              "codecs" to codec,
              "width" to w,
              "height" to h,
              "selected" to selected
            )
          )
        }
      }
    }

    synchronized(trackLock) {
      audioTrackIds.clear()
      audioTrackIds.addAll(newAudioIds)
      subTrackIds.clear()
      subTrackIds.addAll(newSubIds)
    }

    applySelectedAudioTrack()
    applySelectedTextTrack()

    val dur = engine.getPropertyDouble("duration") ?: lastDuration
    val pos = engine.getPropertyDouble("time-pos") ?: lastTimePos
    val vw = engine.getPropertyInt("video-params/w") ?: engine.getPropertyInt("width") ?: 0
    val vh = engine.getPropertyInt("video-params/h") ?: engine.getPropertyInt("height") ?: 0
    if (dur > 0.0) lastDuration = dur

    dispatchMain {
      updateAutoEnterPipParams()
      if (emitLoadEvent) {
        onLoad(
          mapOf(
            "currentTime" to pos,
            "duration" to dur,
            "naturalSize" to mapOf(
              "width" to vw,
              "height" to vh,
              "orientation" to if (vh > vw) "portrait" else "landscape"
            ),
            "audioTracks" to audioTracks,
            "textTracks" to textTracks,
            "videoTracks" to videoTracks
          )
        )
      }
      onTextTracks(mapOf("textTracks" to textTracks))
    }
  }

  private fun emitBufferState(buffering: Boolean, percent: Int? = null) {
    val normalizedPercent = if (buffering) {
      (percent ?: lastBufferingPercent)?.coerceIn(0, 100)
    } else {
      null
    }
    if (lastBufferingState == buffering && lastBufferingPercent == normalizedPercent) return
    lastBufferingState = buffering
    lastBufferingPercent = normalizedPercent
    val payload = mutableMapOf<String, Any?>("isBuffering" to buffering)
    if (normalizedPercent != null) {
      payload["bufferingPercent"] = normalizedPercent
    }
    dispatchMain {
      onBuffer(payload)
    }
  }

  private fun emitProgressIfDue(force: Boolean = false) {
    val now = System.currentTimeMillis()
    if (!force && now - lastProgressEmitAtMs < progressIntervalMs) return
    lastProgressEmitAtMs = now
    val pos = lastTimePos
    val playable = max(pos, lastPlayableDuration)
    val seekable = lastDuration
    dispatchMain {
      onProgress(
        mapOf(
          "currentTime" to pos,
          "playableDuration" to playable,
          "seekableDuration" to seekable
        )
      )
    }
  }

  private fun dispatchMain(block: () -> Unit) {
    if (released.get()) return
    if (Looper.myLooper() == Looper.getMainLooper()) {
      block()
    } else {
      mainHandler.post {
        if (!released.get()) {
          block()
        }
      }
    }
  }

  override fun eventProperty(property: String) = Unit

  override fun eventProperty(property: String, value: Long) {
    if (released.get()) return
    when (property) {
      "cache-speed" -> {
        val now = System.currentTimeMillis()
        if (now - lastBandwidthEmitAtMs >= 500L) {
          lastBandwidthEmitAtMs = now
          val bitrate = max(0.0, value.toDouble() * 8.0)
          dispatchMain {
            onBandwidthUpdate(mapOf("bitrate" to bitrate))
          }
        }
      }
      "cache-buffering-state" -> {
        if (lastBufferingState == true || !hasLoadedCurrentFile) {
          emitBufferState(true, value.toInt())
        }
      }
      "track-list/count" -> {
        if (hasLoadedCurrentFile && value > 0) {
          collectTracksAndEmitLoad(emitLoadEvent = false)
        }
      }
    }
  }

  override fun eventProperty(property: String, value: Double) {
    if (released.get()) return
    when (property) {
      "time-pos" -> {
        lastTimePos = value
        emitProgressIfDue(force = false)
      }
      "duration" -> {
        if (value > 0.0) {
          lastDuration = value
        }
      }
      "demuxer-cache-time" -> {
        if (value > 0.0) {
          lastPlayableDuration = value
          emitProgressIfDue(force = false)
        }
      }
      "demuxer-cache-duration" -> {
        if (value >= 0.0) {
          lastPlayableDuration = lastTimePos + value
          emitProgressIfDue(force = false)
        }
      }
    }
  }

  override fun eventProperty(property: String, value: Boolean) {
    if (released.get()) return
    when (property) {
      "paused-for-cache" -> emitBufferState(value)
      "eof-reached" -> {
        if (value) eofReached = true
      }
      "core-idle" -> {
        if (!value && hasLoadedCurrentFile) {
          emitBufferState(false)
        }
      }
    }
  }

  override fun eventProperty(property: String, value: String) = Unit

  override fun event(eventId: Int) {
    if (released.get()) return
    when (eventId) {
      MPVLib.MpvEvent.MPV_EVENT_START_FILE -> {
        hasActiveFile = true
        expectingReplaceEndFile = false
        eofReached = false
        dispatchMain { updateAutoEnterPipParams() }
      }
      MPVLib.MpvEvent.MPV_EVENT_FILE_LOADED -> {
        hasActiveFile = true
        hasLoadedCurrentFile = true
        emitBufferState(false)
        collectTracksAndEmitLoad(emitLoadEvent = true)
      }
      MPVLib.MpvEvent.MPV_EVENT_SEEK,
      MPVLib.MpvEvent.MPV_EVENT_PLAYBACK_RESTART -> {
        if (pendingSeekNotify) {
          pendingSeekNotify = false
          val seekPos = mpv?.getPropertyDouble("time-pos") ?: lastTimePos
          lastTimePos = seekPos
          dispatchMain {
            onSeek(
              mapOf(
                "currentTime" to seekPos,
                "seekTime" to seekPos
              )
            )
          }
        }
        if (hasLoadedCurrentFile) {
          emitBufferState(false)
        }
      }
      MPVLib.MpvEvent.MPV_EVENT_END_FILE -> {
        if (expectingReplaceEndFile) {
          expectingReplaceEndFile = false
          return
        }
        hasActiveFile = false
        unregisterBecomingNoisyReceiver()
        abandonAudioFocusIfNeeded()
        dispatchMain { updateAutoEnterPipParams() }

        val engine = mpv
        val reachedEof = eofReached ||
          (engine?.getPropertyBoolean("eof-reached") == true) ||
          (hasLoadedCurrentFile && lastDuration > 0.0 && lastTimePos >= lastDuration - 2.0)

        if (reachedEof) {
          emitProgressIfDue(force = true)
          dispatchMain {
            onEnd(emptyMap())
          }
        } else {
          val msg = lastErrorMessage ?: "MPV 播放失败"
          val errorMap = mutableMapOf<String, Any?>("errorString" to msg)
          lastHttpStatusCode?.let { status ->
            errorMap["httpStatusCode"] = status
            errorMap["errorCode"] = status.toString()
          }
          dispatchMain {
            onError(mapOf("error" to errorMap))
          }
        }
      }
    }
  }

  override fun logMessage(prefix: String, level: Int, text: String) {
    val trimmed = text.trim()
    if (trimmed.isEmpty()) return

    if (level in 1..MPVLib.MpvLogLevel.MPV_LOG_LEVEL_WARN) {
      val httpCode = HTTP_STATUS_REGEX.find(trimmed)?.groupValues?.getOrNull(1)?.toIntOrNull()
      if (httpCode != null) {
        lastHttpStatusCode = httpCode
        lastErrorMessage = "$prefix: $trimmed"
      } else if (level <= MPVLib.MpvLogLevel.MPV_LOG_LEVEL_ERROR && lastHttpStatusCode == null) {
        lastErrorMessage = "$prefix: $trimmed"
      }

      if (level <= MPVLib.MpvLogLevel.MPV_LOG_LEVEL_ERROR) {
        Log.e(TAG, "[$prefix] $trimmed")
      } else {
        Log.w(TAG, "[$prefix] $trimmed")
      }
    }
  }

  fun releasePlayer() {
    if (!released.compareAndSet(false, true)) return
    mainHandler.removeCallbacksAndMessages(null)
    unregisterBecomingNoisyReceiver()
    abandonAudioFocusIfNeeded()
    unregisterPipModeListener()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      try {
        appContext.currentActivity?.setPictureInPictureParams(
          PictureInPictureParams.Builder().setAutoEnterEnabled(false).build()
        )
      } catch (_: Throwable) {
      }
    }

    val engine = mpv
    mpv = null
    if (engine != null) {
      try {
        engine.removeObserver(this)
        engine.removeLogObserver(this)
        if (isInitialized) {
          engine.setPropertyString("vo", "null")
          engine.setPropertyString("force-window", "no")
          engine.detachSurface()
          engine.destroy()
        }
      } catch (t: Throwable) {
        Log.w(TAG, "Error releasing MPV: ${t.message}")
      }
    }
    if (ownsActiveSurface) {
      activeSurface?.release()
    }
    ownsActiveSurface = false
    activeSurface = null
    isInitialized = false
  }
}
