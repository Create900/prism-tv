import ExpoModulesCore
import UIKit
import MobileVLCKit

public final class PrismVlcView: ExpoView, VLCMediaPlayerDelegate {
  private let drawableView = UIView()
  private var player: VLCMediaPlayer?
  private var currentUrl: String = ""
  private var currentUserAgent: String = "VLC/3.0.20 LibVLC"
  private var deinterlaceYadif2x: Bool = true
  private var smoothMotion: Bool = true
  private var isPausedState: Bool = false
  private var isMutedState: Bool = false
  private var pendingSubtitleUri: String?
  private var hasReportedTracks: Bool = false
  private var lastProgressEmit: TimeInterval = 0

  let onLoad = EventDispatcher()
  let onError = EventDispatcher()
  let onProgress = EventDispatcher()
  let onTracksLoaded = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .black
    clipsToBounds = true
    drawableView.backgroundColor = .black
    drawableView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    drawableView.frame = bounds
    addSubview(drawableView)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    drawableView.frame = bounds
  }

  public override func removeFromSuperview() {
    stopPlayer()
    super.removeFromSuperview()
  }

  func setSource(url: String, userAgent: String?) {
    if let ua = userAgent, !ua.isEmpty {
      currentUserAgent = ua
    }
    guard !url.isEmpty, url != currentUrl else { return }
    currentUrl = url
    startPlayback()
  }

  func setUserAgent(_ ua: String) {
    guard !ua.isEmpty else { return }
    currentUserAgent = ua
  }

  func setDeinterlaceYadif2x(_ enabled: Bool) {
    let changed = deinterlaceYadif2x != enabled
    deinterlaceYadif2x = enabled
    if changed, let p = player {
      if enabled {
        p.setDeinterlaceFilter("yadif2x")
      } else {
        p.setDeinterlaceFilter(nil)
      }
    }
  }

  func setSmoothMotion(_ enabled: Bool) {
    smoothMotion = enabled
  }

  func setPaused(_ paused: Bool) {
    isPausedState = paused
    guard let p = player else { return }
    if paused {
      p.pause()
    } else {
      p.play()
    }
  }

  func setMuted(_ muted: Bool) {
    isMutedState = muted
    player?.audio?.isMuted = muted
  }

  func setExternalSubtitle(_ uri: String?) {
    guard let uri = uri, !uri.isEmpty else {
      pendingSubtitleUri = nil
      return
    }
    pendingSubtitleUri = uri
    applyPendingSubtitle()
  }

  func setSubtitleDelayMs(_ ms: Int) {
    // VLC uses microseconds
    player?.currentVideoSubTitleDelay = ms * 1000
  }

  func setAudioTrackIndex(_ index: Int) {
    player?.currentAudioTrackIndex = Int32(index)
  }

  func setSubtitleTrackIndex(_ index: Int) {
    player?.currentVideoSubTitleIndex = Int32(index)
  }

  func seekTo(seconds: Double) {
    guard let p = player else { return }
    let ms = Int32(max(0, seconds * 1000.0))
    p.time = VLCTime(int: ms)
  }

  func takeSnapshot(to path: String) -> Bool {
    guard let p = player else { return false }
    p.saveVideoSnapshot(at: path, withWidth: 640, andHeight: 360)
    return FileManager.default.fileExists(atPath: path)
  }

  private func startPlayback() {
    stopPlayer()
    hasReportedTracks = false

    guard let mediaURL = URL(string: currentUrl) else {
      onError(["message": "Geçersiz yayın adresi: \(currentUrl)"])
      return
    }

    var options: [String] = [
      "--network-caching=1500",
      "--live-caching=1000",
      "--file-caching=1500",
      "--http-reconnect",
      "--avcodec-hw=any",
      "--http-user-agent=\(currentUserAgent)"
    ]

    if deinterlaceYadif2x {
      options.append("--deinterlace=1")
      options.append("--deinterlace-mode=yadif2x")
    }

    if smoothMotion {
      options.append("--clock-jitter=0")
      options.append("--avcodec-skip-frame=0")
      options.append("--avcodec-skip-idct=0")
    }

    let vlcPlayer = VLCMediaPlayer(options: options)
    vlcPlayer?.delegate = self
    vlcPlayer?.drawable = drawableView

    let media = VLCMedia(url: mediaURL)
    media.addOption(":http-user-agent=\(currentUserAgent)")
    if deinterlaceYadif2x {
      media.addOption(":deinterlace=1")
      media.addOption(":deinterlace-mode=yadif2x")
    }
    vlcPlayer?.media = media
    vlcPlayer?.audio?.isMuted = isMutedState

    player = vlcPlayer
    if !isPausedState {
      vlcPlayer?.play()
    }
  }

  private func applyPendingSubtitle() {
    guard let p = player, let uri = pendingSubtitleUri, let subURL = URL(string: uri) else { return }
    p.addPlaybackSlave(subURL, type: .subtitle, enforce: true)
    pendingSubtitleUri = nil
  }

  private func stopPlayer() {
    if let p = player {
      p.delegate = nil
      p.stop()
      p.drawable = nil
      player = nil
    }
  }

  public func mediaPlayerStateChanged(_ aNotification: Notification) {
    guard let p = player else { return }
    switch p.state {
    case .playing:
      onLoad(["engine": "VLCKit", "yadif2x": deinterlaceYadif2x])
      if deinterlaceYadif2x {
        p.setDeinterlaceFilter("yadif2x")
      }
      applyPendingSubtitle()
      emitTracksIfReady()
    case .error:
      onError(["message": "VLCKit yayın bağlantısını açamadı."])
    default:
      break
    }
  }

  public func mediaPlayerTimeChanged(_ aNotification: Notification) {
    let now = Date().timeIntervalSince1970
    guard now - lastProgressEmit >= 0.45, let p = player else { return }
    lastProgressEmit = now

    let currentSec = Double(p.time.intValue) / 1000.0
    let durationSec = Double(p.media?.length.intValue ?? 0) / 1000.0
    onProgress([
      "currentTime": max(0, currentSec),
      "duration": max(0, durationSec)
    ])
    emitTracksIfReady()
  }

  private func emitTracksIfReady() {
    guard !hasReportedTracks, let p = player else { return }
    let audioNames = (p.audioTrackNames as? [String]) ?? []
    let audioIndexes = (p.audioTrackIndexes as? [NSNumber]) ?? []
    let subNames = (p.videoSubTitlesNames as? [String]) ?? []
    let subIndexes = (p.videoSubTitlesIndexes as? [NSNumber]) ?? []

    if audioNames.isEmpty && subNames.isEmpty { return }
    hasReportedTracks = true

    var audioTracks: [[String: Any]] = []
    for (idx, name) in audioNames.enumerated() {
      let trackId = idx < audioIndexes.count ? audioIndexes[idx].intValue : idx
      audioTracks.append(["id": trackId, "name": name])
    }

    var subtitleTracks: [[String: Any]] = []
    for (idx, name) in subNames.enumerated() {
      let trackId = idx < subIndexes.count ? subIndexes[idx].intValue : idx
      subtitleTracks.append(["id": trackId, "name": name])
    }

    onTracksLoaded([
      "audioTracks": audioTracks,
      "subtitleTracks": subtitleTracks
    ])
  }
}
