package expo.modules.prismvlc

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import org.videolan.libvlc.LibVLC
import org.videolan.libvlc.Media
import org.videolan.libvlc.MediaPlayer
import org.videolan.libvlc.interfaces.IMedia
import org.videolan.libvlc.util.VLCVideoLayout
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class PrismVlcView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val videoLayout = VLCVideoLayout(context)
  private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

  private var libVlc: LibVLC? = null
  private var mediaPlayer: MediaPlayer? = null
  private var audioFocusRequest: AudioFocusRequest? = null

  private var currentUrl: String = ""
  private var pendingSourceUrl: String = ""
  private var currentUserAgent: String = "VLC/3.0.20 LibVLC"
  private var currentHttpHeaders: Map<String, String> = emptyMap()
  private var needsPlaybackRestart: Boolean = false

  private var deinterlaceYadif2x: Boolean = false
  private var smoothMotionMode: String = "smooth60"
  private var networkCachingMs: Int = 4000
  private var isPausedState: Boolean = false
  private var isMutedState: Boolean = false
  private var currentVolume: Int = 100
  private var aspectRatioMode: String = "contain"
  private var currentPlaybackRate: Float = 1.0f
  private var pendingSubtitleUri: String? = null
  private var pendingSubtitleDelayMs: Int = 0
  private var pendingAudioTrackId: Int? = null
  private var pendingSubtitleTrackId: Int? = null

  private var hasEmittedLoad: Boolean = false
  private var didApplyAspectOnFirstTime: Boolean = false
  private var lastReportedAudioCount: Int = 0
  private var lastReportedSubCount: Int = 0
  private var lastProgressEmitMs: Long = 0
  private var lastStatsEmitMs: Long = 0
  private var lastDisplayedPictures: Int = 0
  private var lastDisplayedTimeMs: Long = 0

  val onLoad by EventDispatcher()
  val onError by EventDispatcher()
  val onProgress by EventDispatcher()
  val onBuffering by EventDispatcher()
  val onTracksLoaded by EventDispatcher()
  val onStats by EventDispatcher()

  init {
    setBackgroundColor(Color.BLACK)
    videoLayout.setBackgroundColor(Color.BLACK)
    addView(
      videoLayout,
      LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    )
  }

  private val layoutRunnable = Runnable {
    measure(
      MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
    )
    layout(left, top, right, bottom)
  }

  override fun requestLayout() {
    super.requestLayout()
    post(layoutRunnable)
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    if (changed || (width > 0 && height > 0)) {
      applyAspectRatio()
    }
  }

  override fun onDetachedFromWindow() {
    stopPlayer()
    super.onDetachedFromWindow()
  }

  // MARK: - Prop Setters

  fun setSourceUrl(url: String) {
    if (url != pendingSourceUrl) {
      pendingSourceUrl = url
      needsPlaybackRestart = true
    }
  }

  fun setUserAgent(ua: String) {
    val trimmed = ua.trim()
    if (trimmed.isNotEmpty() && trimmed != currentUserAgent) {
      currentUserAgent = trimmed
      if (pendingSourceUrl.isNotEmpty()) {
        needsPlaybackRestart = true
      }
    }
  }

  fun setHttpHeaders(headers: Map<String, String>?) {
    val next = headers ?: emptyMap()
    if (next != currentHttpHeaders) {
      currentHttpHeaders = next
      if (pendingSourceUrl.isNotEmpty()) {
        needsPlaybackRestart = true
      }
    }
  }

  fun onPropsUpdated() {
    if (!needsPlaybackRestart) return
    needsPlaybackRestart = false

    if (pendingSourceUrl.isEmpty()) {
      currentUrl = ""
      stopPlayer()
      return
    }

    currentUrl = pendingSourceUrl
    startPlayback()
  }

  fun setDeinterlaceYadif2x(enabled: Boolean) {
    val changed = deinterlaceYadif2x != enabled
    deinterlaceYadif2x = enabled
    if (changed && pendingSourceUrl.isNotEmpty()) {
      needsPlaybackRestart = true
    }
  }

  fun setSmoothMotion(enabled: Boolean) {
    smoothMotionMode = if (enabled) "smooth60" else "off"
  }

  fun setSmoothMotionMode(mode: String) {
    smoothMotionMode = mode
  }

  fun setNetworkCachingMs(ms: Int) {
    val clamped = max(1000, min(10000, ms))
    if (clamped != networkCachingMs) {
      networkCachingMs = clamped
      if (pendingSourceUrl.isNotEmpty()) {
        needsPlaybackRestart = true
      }
    }
  }

  fun setPaused(paused: Boolean) {
    isPausedState = paused
    val player = mediaPlayer ?: return
    if (paused) {
      if (player.isPlaying) {
        player.pause()
      }
    } else {
      requestAudioFocus()
      player.play()
    }
  }

  fun setMuted(muted: Boolean) {
    isMutedState = muted
    mediaPlayer?.volume = if (muted) 0 else currentVolume
  }

  fun setVolume(volume: Double) {
    val clamped = max(0, min(100, (volume * 100.0).roundToInt()))
    currentVolume = clamped
    if (!isMutedState) {
      mediaPlayer?.volume = clamped
    }
  }

  fun setAspectRatio(mode: String) {
    aspectRatioMode = mode
    applyAspectRatio()
  }

  fun setPlaybackRate(rate: Double) {
    val clamped = max(0.25, min(4.0, rate)).toFloat()
    currentPlaybackRate = clamped
    val player = mediaPlayer ?: return
    if (player.rate != clamped) {
      player.rate = clamped
    }
  }

  fun setExternalSubtitle(uri: String?) {
    if (uri.isNullOrEmpty()) {
      pendingSubtitleUri = null
      return
    }
    pendingSubtitleUri = uri
    applyPendingSubtitle()
  }

  fun setSubtitleDelayMs(ms: Int) {
    pendingSubtitleDelayMs = ms
    mediaPlayer?.setSpuDelay(ms.toLong() * 1000L)
  }

  fun setAudioTrackIndex(index: Int) {
    pendingAudioTrackId = index
    mediaPlayer?.setAudioTrack(index)
  }

  fun setSubtitleTrackIndex(index: Int) {
    pendingSubtitleTrackId = index
    mediaPlayer?.setSpuTrack(index)
  }

  fun seekTo(seconds: Double) {
    val player = mediaPlayer ?: return
    if (!seconds.isFinite() || seconds.isNaN()) return
    val clampedMs = max(0L, (seconds * 1000.0).toLong())
    player.time = clampedMs
  }

  fun takeSnapshot(path: String, completion: (Boolean) -> Unit) {
    if (path.isEmpty() || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
      completion(false)
      return
    }
    val surfaceView = findSurfaceView(videoLayout)
    if (surfaceView == null || surfaceView.width <= 0 || surfaceView.height <= 0) {
      completion(false)
      return
    }
    val bitmap = Bitmap.createBitmap(640, 360, Bitmap.Config.ARGB_8888)
    try {
      PixelCopy.request(surfaceView, bitmap, { result ->
        if (result == PixelCopy.SUCCESS) {
          try {
            val file = File(path)
            file.parentFile?.mkdirs()
            FileOutputStream(file).use { out ->
              bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
            }
            bitmap.recycle()
            completion(true)
          } catch (_: Exception) {
            bitmap.recycle()
            completion(false)
          }
        } else {
          bitmap.recycle()
          completion(false)
        }
      }, mainHandler)
    } catch (_: Exception) {
      bitmap.recycle()
      completion(false)
    }
  }

  private fun findSurfaceView(root: View): SurfaceView? {
    if (root is SurfaceView) return root
    if (root is ViewGroup) {
      for (i in 0 until root.childCount) {
        val found = findSurfaceView(root.getChildAt(i))
        if (found != null) return found
      }
    }
    return null
  }

  private fun applyAspectRatio() {
    val player = mediaPlayer ?: return
    when (aspectRatioMode) {
      "16:9" -> {
        player.aspectRatio = "16:9"
        player.videoScale = MediaPlayer.ScaleType.SURFACE_16_9
      }
      "4:3" -> {
        player.aspectRatio = "4:3"
        player.videoScale = MediaPlayer.ScaleType.SURFACE_4_3
      }
      "stretch" -> {
        val w = width
        val h = height
        player.aspectRatio = if (w > 0 && h > 0) "$w:$h" else null
        player.videoScale = MediaPlayer.ScaleType.SURFACE_FILL
      }
      "fill" -> {
        player.aspectRatio = null
        player.videoScale = MediaPlayer.ScaleType.SURFACE_FIT_SCREEN
      }
      else -> {
        player.aspectRatio = null
        player.videoScale = MediaPlayer.ScaleType.SURFACE_BEST_FIT
      }
    }
  }

  // MARK: - Audio Focus

  private fun requestAudioFocus() {
    val am = audioManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
            .build()
        )
        .build()
      audioFocusRequest = req
      am.requestAudioFocus(req)
    } else {
      @Suppress("DEPRECATION")
      am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
    }
  }

  private fun abandonAudioFocus() {
    val am = audioManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
      audioFocusRequest = null
    } else {
      @Suppress("DEPRECATION")
      am.abandonAudioFocus(null)
    }
  }

  // MARK: - Playback Lifecycle

  private fun startPlayback() {
    stopPlayer()
    hasEmittedLoad = false
    didApplyAspectOnFirstTime = false
    lastReportedAudioCount = 0
    lastReportedSubCount = 0
    lastProgressEmitMs = 0
    lastStatsEmitMs = 0
    lastDisplayedPictures = 0
    lastDisplayedTimeMs = 0

    val parsedUri = try {
      Uri.parse(currentUrl)
    } catch (_: Exception) {
      null
    }
    if (parsedUri == null || currentUrl.isBlank()) {
      onError(mapOf("message" to "Geçersiz yayın adresi: $currentUrl"))
      return
    }

    requestAudioFocus()

    val resolvedUa = currentHttpHeaders["User-Agent"]
      ?: currentHttpHeaders["X-User-Agent"]
      ?: currentUserAgent
    val cachingMs = max(1000, min(10000, networkCachingMs))

    val options = arrayListOf(
      "--network-caching=$cachingMs",
      "--live-caching=$cachingMs",
      "--file-caching=$cachingMs",
      "--http-reconnect",
      "--http-continuous",
      "--http-user-agent=$resolvedUa",
      "--subsdec-encoding=Windows-1254",
      "--subsdec-autodetect-utf8"
    )

    if (deinterlaceYadif2x) {
      options.add("--deinterlace=1")
      options.add("--deinterlace-mode=yadif2x")
    }

    if (smoothMotionMode == "smooth60") {
      options.add("--avcodec-skip-frame=0")
      options.add("--avcodec-skip-idct=0")
    } else if (smoothMotionMode == "cinema120") {
      options.add("--avcodec-skip-frame=0")
      options.add("--avcodec-skip-idct=0")
      options.add("--clock-synchro=0")
    }

    val vlc = LibVLC(context, options)
    val player = MediaPlayer(vlc)
    player.attachViews(videoLayout, null, true, false)

    val media = Media(vlc, parsedUri)
    media.setHWDecoderEnabled(true, false)
    media.addOption(":network-caching=$cachingMs")
    media.addOption(":live-caching=$cachingMs")
    media.addOption(":http-reconnect")
    media.addOption(":http-continuous")
    media.addOption(":http-user-agent=$resolvedUa")
    media.addOption(":subsdec-encoding=Windows-1254")
    media.addOption(":subsdec-autodetect-utf8")

    val referer = currentHttpHeaders["Referer"] ?: currentHttpHeaders["referer"]
    if (!referer.isNullOrEmpty()) {
      media.addOption(":http-referrer=$referer")
    }
    val cookie = currentHttpHeaders["Cookie"] ?: currentHttpHeaders["cookie"]
    if (!cookie.isNullOrEmpty()) {
      media.addOption(":http-cookie=$cookie")
    }
    if (deinterlaceYadif2x) {
      media.addOption(":deinterlace=1")
      media.addOption(":deinterlace-mode=yadif2x")
    }

    player.media = media
    media.release()

    player.volume = if (isMutedState) 0 else currentVolume
    player.rate = currentPlaybackRate
    if (pendingSubtitleDelayMs != 0) {
      player.setSpuDelay(pendingSubtitleDelayMs.toLong() * 1000L)
    }

    player.setEventListener { event ->
      mainHandler.post {
        handlePlayerEvent(event)
      }
    }

    libVlc = vlc
    mediaPlayer = player
    if (!isPausedState) {
      player.play()
    }
  }

  private fun applyPendingSubtitle() {
    val player = mediaPlayer ?: return
    val uri = pendingSubtitleUri ?: return
    try {
      player.addSlave(IMedia.Slave.Type.Subtitle, Uri.parse(uri), true)
      pendingSubtitleUri = null
    } catch (_: Exception) {
    }
  }

  private fun stopPlayer() {
    abandonAudioFocus()
    val player = mediaPlayer
    val vlc = libVlc
    mediaPlayer = null
    libVlc = null

    if (player != null) {
      player.setEventListener(null)
      try {
        player.detachViews()
      } catch (_: Exception) {
      }
      Thread {
        try {
          player.stop()
          player.release()
        } catch (_: Exception) {
        }
        try {
          vlc?.release()
        } catch (_: Exception) {
        }
      }.start()
    } else if (vlc != null) {
      Thread {
        try {
          vlc.release()
        } catch (_: Exception) {
        }
      }.start()
    }
  }

  private fun handlePlayerEvent(event: MediaPlayer.Event) {
    val player = mediaPlayer ?: return
    when (event.type) {
      MediaPlayer.Event.Playing -> {
        if (!hasEmittedLoad) {
          hasEmittedLoad = true
          onLoad(mapOf("engine" to "LibVLC-Android", "yadif2x" to deinterlaceYadif2x))
        }
        if (!didApplyAspectOnFirstTime) {
          didApplyAspectOnFirstTime = true
          applyAspectRatio()
        }
        onBuffering(mapOf("isBuffering" to false, "buffering" to 100.0))
        if (pendingSubtitleDelayMs != 0) {
          player.setSpuDelay(pendingSubtitleDelayMs.toLong() * 1000L)
        }
        player.volume = if (isMutedState) 0 else currentVolume
        if (player.rate != currentPlaybackRate) {
          player.rate = currentPlaybackRate
        }
        pendingAudioTrackId?.let { player.setAudioTrack(it) }
        pendingSubtitleTrackId?.let { player.setSpuTrack(it) }
        applyAspectRatio()
        applyPendingSubtitle()
        emitTracksIfReady()
        emitStatsIfReady(force = true)
      }
      MediaPlayer.Event.Buffering -> {
        val pct = event.buffering.toDouble()
        onBuffering(mapOf("isBuffering" to (pct < 100.0), "buffering" to pct))
      }
      MediaPlayer.Event.EncounteredError -> {
        onError(mapOf("message" to "LibVLC yayın bağlantısını açamadı."))
      }
      MediaPlayer.Event.TimeChanged -> {
        val now = System.currentTimeMillis()
        if (!hasEmittedLoad) {
          hasEmittedLoad = true
          onLoad(mapOf("engine" to "LibVLC-Android", "yadif2x" to deinterlaceYadif2x))
        }
        if (!didApplyAspectOnFirstTime) {
          didApplyAspectOnFirstTime = true
          applyAspectRatio()
        }
        if (now - lastProgressEmitMs < 450L) return
        lastProgressEmitMs = now

        val currentSec = max(0.0, player.time.toDouble() / 1000.0)
        val durationSec = max(0.0, player.length.toDouble() / 1000.0)
        val targetVol = if (isMutedState) 0 else currentVolume
        if (player.volume != targetVol) {
          player.volume = targetVol
        }
        onProgress(
          mapOf(
            "currentTime" to currentSec,
            "duration" to durationSec
          )
        )
        emitTracksIfReady()
        emitStatsIfReady(force = false)
      }
    }
  }

  private fun emitStatsIfReady(force: Boolean) {
    val player = mediaPlayer ?: return
    val now = System.currentTimeMillis()
    if (!force && now - lastStatsEmitMs < 1000L) return
    lastStatsEmitMs = now

    val videoTrack = player.currentVideoTrack
    val width = max(0, videoTrack?.width ?: 0)
    val height = max(0, videoTrack?.height ?: 0)
    val stats = player.media?.stats
    val rawBitrate = max(stats?.inputBitrate ?: 0f, stats?.demuxBitrate ?: 0f)
    val bitrateKbps = max(0, (rawBitrate * 8000.0).roundToInt())
    val lostPictures = max(0, stats?.lostPictures ?: 0)
    val displayed = max(0, stats?.displayedPictures ?: 0)

    var fps = 0
    if (lastDisplayedTimeMs > 0 && now > lastDisplayedTimeMs && displayed >= lastDisplayedPictures) {
      val deltaPics = (displayed - lastDisplayedPictures).toDouble()
      val deltaSec = (now - lastDisplayedTimeMs).toDouble() / 1000.0
      if (deltaSec > 0) {
        fps = max(0, (deltaPics / deltaSec).roundToInt())
      }
    }
    lastDisplayedPictures = displayed
    lastDisplayedTimeMs = now

    onStats(
      mapOf(
        "engine" to "LibVLC-Android",
        "width" to width,
        "height" to height,
        "bitrateKbps" to bitrateKbps,
        "fps" to fps,
        "lostPictures" to lostPictures
      )
    )
  }

  private fun emitTracksIfReady() {
    val player = mediaPlayer ?: return
    val audioList = player.audioTracks ?: emptyArray()
    val subList = player.spuTracks ?: emptyArray()

    if (audioList.isEmpty() && subList.isEmpty()) return
    if (audioList.size == lastReportedAudioCount && subList.size == lastReportedSubCount) return

    lastReportedAudioCount = audioList.size
    lastReportedSubCount = subList.size

    val audioTracks = audioList.map { mapOf("id" to it.id, "name" to (it.name ?: "Ses ${it.id}")) }
    val subtitleTracks = subList.map { mapOf("id" to it.id, "name" to (it.name ?: "Altyazı ${it.id}")) }

    onTracksLoaded(
      mapOf(
        "audioTracks" to audioTracks,
        "subtitleTracks" to subtitleTracks
      )
    )
  }
}
