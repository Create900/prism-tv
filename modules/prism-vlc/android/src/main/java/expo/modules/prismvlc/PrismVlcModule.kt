package expo.modules.prismvlc

import android.content.Context
import android.media.AudioManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PrismVlcModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PrismVlc")

    Events("onDownloadProgress", "onDownloadComplete", "onDownloadError")

    AsyncFunction("startBackgroundDownload") { _: String, _: String, _: String, _: Map<String, String>? ->
      false
    }

    AsyncFunction("pauseBackgroundDownload") { _: String ->
      null as String?
    }

    AsyncFunction("resumeBackgroundDownload") { _: String, _: String?, _: String, _: String, _: Map<String, String>? ->
      false
    }

    AsyncFunction("cancelBackgroundDownload") { _: String ->
      false
    }

    AsyncFunction("getAllBackgroundDownloadTasks") {
      emptyList<Map<String, Any>>()
    }

    AsyncFunction("ackBackgroundDownloadEvents") { _: List<String> ->
      // No-op on Android
    }

    AsyncFunction("getSystemVolume") {
      val ctx = appContext.reactContext ?: return@AsyncFunction 1.0
      val am = ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return@AsyncFunction 1.0
      val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
      val current = am.getStreamVolume(AudioManager.STREAM_MUSIC)
      current.toDouble() / max.toDouble()
    }

    AsyncFunction("setSystemVolume") { level: Double ->
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      val am = ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return@AsyncFunction false
      val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
      val target = (level.coerceIn(0.0, 1.0) * max).toInt()
      am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
      true
    }

    View(PrismVlcView::class) {
      Events("onLoad", "onError", "onProgress", "onBuffering", "onTracksLoaded", "onStats")

      Prop("sourceUrl") { view: PrismVlcView, url: String ->
        view.setSourceUrl(url)
      }

      Prop("url") { view: PrismVlcView, url: String ->
        view.setSourceUrl(url)
      }

      Prop("userAgent") { view: PrismVlcView, ua: String ->
        view.setUserAgent(ua)
      }

      Prop("httpHeaders") { view: PrismVlcView, headers: Map<String, String>? ->
        view.setHttpHeaders(headers)
      }

      Prop("paused") { view: PrismVlcView, paused: Boolean ->
        view.setPaused(paused)
      }

      Prop("isPaused") { view: PrismVlcView, paused: Boolean ->
        view.setPaused(paused)
      }

      Prop("muted") { view: PrismVlcView, muted: Boolean ->
        view.setMuted(muted)
      }

      Prop("isMuted") { view: PrismVlcView, muted: Boolean ->
        view.setMuted(muted)
      }

      Prop("volume") { view: PrismVlcView, volume: Double ->
        view.setVolume(volume)
      }

      Prop("aspectRatio") { view: PrismVlcView, mode: String ->
        view.setAspectRatio(mode)
      }

      Prop("deinterlaceYadif2x") { view: PrismVlcView, enabled: Boolean ->
        view.setDeinterlaceYadif2x(enabled)
      }

      Prop("smoothMotion") { view: PrismVlcView, enabled: Boolean ->
        view.setSmoothMotion(enabled)
      }

      Prop("smoothMotionMode") { view: PrismVlcView, mode: String ->
        view.setSmoothMotionMode(mode)
      }

      Prop("externalSubtitleUri") { view: PrismVlcView, uri: String? ->
        view.setExternalSubtitle(uri)
      }

      Prop("subtitleDelayMs") { view: PrismVlcView, delayMs: Int ->
        view.setSubtitleDelayMs(delayMs)
      }

      Prop("audioTrackIndex") { view: PrismVlcView, index: Int ->
        view.setAudioTrackIndex(index)
      }

      Prop("subtitleTrackIndex") { view: PrismVlcView, index: Int ->
        view.setSubtitleTrackIndex(index)
      }

      Prop("networkCachingMs") { view: PrismVlcView, ms: Int ->
        view.setNetworkCachingMs(ms)
      }

      Prop("playbackRate") { view: PrismVlcView, rate: Double ->
        view.setPlaybackRate(rate)
      }

      OnViewDidUpdateProps { view: PrismVlcView ->
        view.onPropsUpdated()
      }

      AsyncFunction("seekTo") { view: PrismVlcView, seconds: Double ->
        view.seekTo(seconds)
      }

      AsyncFunction("takeSnapshot") { view: PrismVlcView, path: String, promise: Promise ->
        view.takeSnapshot(path) { success ->
          promise.resolve(success)
        }
      }
    }
  }
}
