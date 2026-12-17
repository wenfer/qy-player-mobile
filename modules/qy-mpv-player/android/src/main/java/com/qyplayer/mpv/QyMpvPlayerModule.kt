package com.qyplayer.mpv

import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class QyMpvPlayerModule : Module() {
  private var activeViewRef: WeakReference<QyMpvPlayerView>? = null

  private fun registerActiveView(view: QyMpvPlayerView) {
    activeViewRef = WeakReference(view)
  }

  private fun unregisterActiveView(view: QyMpvPlayerView) {
    if (activeViewRef?.get() === view) {
      activeViewRef = null
    }
  }

  override fun definition() = ModuleDefinition {
    Name("QyMpvPlayer")

    Property("isAvailable") {
      true
    }

    OnUserLeavesActivity {
      activeViewRef?.get()?.onUserLeaveHint()
    }

    OnActivityEntersForeground {
      activeViewRef?.get()?.syncPictureInPictureState()
    }

    View(QyMpvPlayerView::class) {
      Events(
        "onLoad",
        "onProgress",
        "onSeek",
        "onBuffer",
        "onBandwidthUpdate",
        "onTextTracks",
        "onEnd",
        "onError",
        "onPictureInPictureStatusChanged",
        "onAudioBecomingNoisy",
        "onAudioFocusChanged"
      )

      Prop("source") { view: QyMpvPlayerView, source: Map<String, Any?>? ->
        view.setSource(source)
      }

      Prop("paused") { view: QyMpvPlayerView, paused: Boolean? ->
        view.setPaused(paused ?: false)
      }

      Prop("rate") { view: QyMpvPlayerView, rate: Double? ->
        view.setRate(rate ?: 1.0)
      }

      Prop("volume") { view: QyMpvPlayerView, volume: Double? ->
        view.setVolume(volume ?: 1.0)
      }

      Prop("repeat") { view: QyMpvPlayerView, repeat: Boolean? ->
        view.setRepeat(repeat ?: false)
      }

      Prop("resizeMode") { view: QyMpvPlayerView, resizeMode: String? ->
        view.setResizeMode(resizeMode ?: "contain")
      }

      Prop("mirrored") { view: QyMpvPlayerView, mirrored: Boolean? ->
        view.setMirrored(mirrored ?: false)
      }

      Prop("selectedAudioTrack") { view: QyMpvPlayerView, track: Map<String, Any?>? ->
        view.setSelectedAudioTrack(track)
      }

      Prop("selectedTextTrack") { view: QyMpvPlayerView, track: Map<String, Any?>? ->
        view.setSelectedTextTrack(track)
      }

      Prop("subtitleDelay") { view: QyMpvPlayerView, delaySeconds: Double? ->
        view.setSubtitleDelay(delaySeconds ?: 0.0)
      }

      Prop("subtitleStyle") { view: QyMpvPlayerView, style: Map<String, Any?>? ->
        view.setSubtitleStyle(style)
      }

      Prop("progressUpdateInterval") { view: QyMpvPlayerView, intervalMs: Double? ->
        view.setProgressUpdateInterval(intervalMs ?: 500.0)
      }

      Prop("useTextureView") { view: QyMpvPlayerView, useTexture: Boolean? ->
        view.setUseTextureView(useTexture ?: false)
      }

      Prop("enterPictureInPictureOnLeave") { view: QyMpvPlayerView, enabled: Boolean? ->
        view.setEnterPictureInPictureOnLeave(enabled ?: false)
      }

      OnViewDidUpdateProps { view: QyMpvPlayerView ->
        registerActiveView(view)
      }

      AsyncFunction("seek") { view: QyMpvPlayerView, timeSeconds: Double ->
        view.seekTo(timeSeconds)
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("enterPictureInPicture") { view: QyMpvPlayerView ->
        registerActiveView(view)
        view.enterPictureInPicture()
      }.runOnQueue(Queues.MAIN)

      OnViewDestroys { view: QyMpvPlayerView ->
        unregisterActiveView(view)
        view.releasePlayer()
      }
    }
  }
}
