import AVFoundation
import ExpoModulesCore
import MobileVLCKit
import UIKit

private final class VlcDelegateProxy: NSObject, VLCMediaPlayerDelegate {
  weak var owner: PrismVlcView?

  init(owner: PrismVlcView) {
    self.owner = owner
    super.init()
  }

  func mediaPlayerStateChanged(_ aNotification: Notification) {
    DispatchQueue.main.async { [weak self] in
      self?.owner?.handlePlayerStateChanged()
    }
  }

  func mediaPlayerTimeChanged(_ aNotification: Notification) {
    DispatchQueue.main.async { [weak self] in
      self?.owner?.handlePlayerTimeChanged()
    }
  }
}

public final class PrismVlcView: ExpoView {
  private static let stopQueue = DispatchQueue(label: "com.karab.prismtv.vlc.stop", qos: .userInitiated)
  private static let snapshotQueue = DispatchQueue(label: "com.karab.prismtv.vlc.snapshot", qos: .utility)

  private let drawableView = UIView()
  private nonisolated(unsafe) var player: VLCMediaPlayer?
  private var delegateProxy: VlcDelegateProxy?

  private var currentUrl: String = ""
  private var pendingSourceUrl: String = ""
  private var currentUserAgent: String = "VLC/3.0.20 LibVLC"
  private var currentHttpHeaders: [String: String] = [:]
  private var needsPlaybackRestart: Bool = false

  private var deinterlaceYadif2x: Bool = false
  private var smoothMotionMode: String = "smooth60"
  private var networkCachingMs: Int = 4000
  private var isPausedState: Bool = false
  private var isMutedState: Bool = false
  private var currentVolume: Int32 = 100
  private var aspectRatioMode: String = "contain"
  private var currentPlaybackRate: Float = 1.0
  private var wasPlayingBeforeInterruption: Bool = false
  private var pendingSubtitleUri: String?
  private var pendingSubtitleDelayMs: Int = 0
  private var pendingAudioTrackIndex: Int?
  private var pendingSubtitleTrackIndex: Int?

  private var hasEmittedLoad: Bool = false
  private var hasEmittedEnded: Bool = false
  private var didApplyAspectOnFirstTime: Bool = false
  private var aspectRatioCStr: UnsafeMutablePointer<CChar>?
  private var cropGeometryCStr: UnsafeMutablePointer<CChar>?
  private var lastReportedAudioCount: Int = 0
  private var lastReportedSubCount: Int = 0
  private var lastProgressEmit: TimeInterval = 0
  private var lastStatsEmit: TimeInterval = 0
  private var lastDisplayedPictures: Int32 = 0
  private var lastDisplayedTime: TimeInterval = 0

  let onLoad = EventDispatcher()
  let onError = EventDispatcher()
  let onProgress = EventDispatcher()
  let onTracksLoaded = EventDispatcher()
  let onStats = EventDispatcher()
  let onEnded = EventDispatcher()
  let onPausedBySystem = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .black
    clipsToBounds = true
    drawableView.backgroundColor = .black
    drawableView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    drawableView.frame = bounds
    addSubview(drawableView)
    registerAudioSessionObservers()
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    delegateProxy = nil
    let arPtr = aspectRatioCStr
    aspectRatioCStr = nil
    let cgPtr = cropGeometryCStr
    cropGeometryCStr = nil
    if let p = player {
      player = nil
      p.delegate = nil
      p.drawable = nil
      PrismVlcView.stopQueue.async {
        p.stop()
        if let arPtr { free(arPtr) }
        if let cgPtr { free(cgPtr) }
      }
    } else {
      if let arPtr { free(arPtr) }
      if let cgPtr { free(cgPtr) }
    }
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    drawableView.frame = bounds
    applyAspectRatio()
  }

  public override func removeFromSuperview() {
    stopPlayer()
    super.removeFromSuperview()
  }

  // MARK: - Prop Setters (committed in onPropsUpdated)

  func setSourceUrl(_ url: String) {
    if url != pendingSourceUrl {
      pendingSourceUrl = url
      needsPlaybackRestart = true
    }
  }

  func setUserAgent(_ ua: String) {
    let trimmed = ua.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty, trimmed != currentUserAgent else { return }
    currentUserAgent = trimmed
    if !pendingSourceUrl.isEmpty {
      needsPlaybackRestart = true
    }
  }

  func setHttpHeaders(_ headers: [String: String]?) {
    let next = headers ?? [:]
    if next != currentHttpHeaders {
      currentHttpHeaders = next
      if !pendingSourceUrl.isEmpty {
        needsPlaybackRestart = true
      }
    }
  }

  func onPropsUpdated() {
    guard needsPlaybackRestart else { return }
    needsPlaybackRestart = false

    guard !pendingSourceUrl.isEmpty else {
      currentUrl = ""
      stopPlayer()
      return
    }

    currentUrl = pendingSourceUrl
    startPlayback()
  }

  func setDeinterlaceYadif2x(_ enabled: Bool) {
    let changed = deinterlaceYadif2x != enabled
    deinterlaceYadif2x = enabled
    if changed, let p = player {
      p.setDeinterlaceFilter(enabled ? "yadif2x" : nil)
    }
  }

  func setSmoothMotion(_ enabled: Bool) {
    smoothMotionMode = enabled ? "smooth60" : "off"
  }

  func setSmoothMotionMode(_ mode: String) {
    if mode != smoothMotionMode {
      smoothMotionMode = mode
      if !pendingSourceUrl.isEmpty {
        needsPlaybackRestart = true
      }
    }
  }

  func setNetworkCachingMs(_ ms: Int) {
    let clamped = max(1000, min(10000, ms))
    if clamped != networkCachingMs {
      networkCachingMs = clamped
      if !pendingSourceUrl.isEmpty {
        needsPlaybackRestart = true
      }
    }
  }

  func setPaused(_ paused: Bool) {
    isPausedState = paused
    guard let p = player else { return }
    if paused {
      p.pause()
    } else {
      configureAudioSession()
      p.play()
    }
  }

  func setMuted(_ muted: Bool) {
    isMutedState = muted
    player?.audio?.isMuted = muted
  }

  func setVolume(_ volume: Double) {
    let clamped = Int32(max(0, min(100, (volume * 100.0).rounded())))
    currentVolume = clamped
    player?.audio?.volume = clamped
  }

  func setAspectRatio(_ mode: String) {
    aspectRatioMode = mode
    applyAspectRatio()
  }

  func setPlaybackRate(_ rate: Double) {
    let clamped = Float(max(0.25, min(4.0, rate)))
    currentPlaybackRate = clamped
    if let p = player, p.rate != clamped {
      p.rate = clamped
    }
  }

  private func setVideoAspectRatioCString(_ value: String?) {
    guard let p = player else { return }
    let oldPtr = aspectRatioCStr
    if let value = value, let dup = strdup(value) {
      aspectRatioCStr = dup
      p.videoAspectRatio = dup
    } else {
      aspectRatioCStr = nil
      p.videoAspectRatio = nil
    }
    if let oldPtr = oldPtr {
      free(oldPtr)
    }
  }

  private func setVideoCropGeometryCString(_ value: String?) {
    guard let p = player else { return }
    let oldPtr = cropGeometryCStr
    if let value = value, let dup = strdup(value) {
      cropGeometryCStr = dup
      p.videoCropGeometry = dup
    } else {
      cropGeometryCStr = nil
      p.videoCropGeometry = nil
    }
    if let oldPtr = oldPtr {
      free(oldPtr)
    }
  }

  private func applyAspectRatio() {
    guard let p = player else { return }
    switch aspectRatioMode {
    case "16:9":
      p.scaleFactor = 0
      setVideoCropGeometryCString(nil)
      setVideoAspectRatioCString("16:9")
    case "4:3":
      p.scaleFactor = 0
      setVideoCropGeometryCString(nil)
      setVideoAspectRatioCString("4:3")
    case "stretch":
      p.scaleFactor = 0
      setVideoCropGeometryCString(nil)
      let w = Int(bounds.width.rounded())
      let h = Int(bounds.height.rounded())
      if w > 0 && h > 0 {
        setVideoAspectRatioCString("\(w):\(h)")
      } else {
        setVideoAspectRatioCString(nil)
      }
    case "fill":
      p.scaleFactor = 0
      setVideoAspectRatioCString(nil)
      let w = Int(bounds.width.rounded())
      let h = Int(bounds.height.rounded())
      if w > 0 && h > 0 {
        setVideoCropGeometryCString("\(w):\(h)")
      } else {
        setVideoCropGeometryCString(nil)
      }
    default:
      p.scaleFactor = 0
      setVideoAspectRatioCString(nil)
      setVideoCropGeometryCString(nil)
    }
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
    pendingSubtitleDelayMs = ms
    // VLC uses microseconds
    player?.currentVideoSubTitleDelay = ms * 1000
  }

  func setAudioTrackIndex(_ index: Int) {
    pendingAudioTrackIndex = index
    player?.currentAudioTrackIndex = Int32(index)
  }

  func setSubtitleTrackIndex(_ index: Int) {
    pendingSubtitleTrackIndex = index
    player?.currentVideoSubTitleIndex = Int32(index)
  }

  func seekTo(seconds: Double) {
    guard let p = player, seconds.isFinite, !seconds.isNaN else { return }
    let clampedMs = max(0.0, min(seconds * 1000.0, Double(Int32.max)))
    p.time = VLCTime(int: Int32(clampedMs))
  }

  func takeSnapshot(to path: String, completion: @escaping @Sendable (Bool) -> Void) {
    guard let p = player, !path.isEmpty else {
      completion(false)
      return
    }
    let fileManager = FileManager.default
    if fileManager.fileExists(atPath: path) {
      try? fileManager.removeItem(atPath: path)
    }
    p.saveVideoSnapshot(at: path, withWidth: 640, andHeight: 360)

    PrismVlcView.snapshotQueue.async {
      let fm = FileManager()
      for _ in 0..<16 {
        if let attrs = try? fm.attributesOfItem(atPath: path),
           let size = attrs[.size] as? NSNumber,
           size.intValue > 0 {
          DispatchQueue.main.async { completion(true) }
          return
        }
        Thread.sleep(forTimeInterval: 0.05)
      }
      DispatchQueue.main.async { completion(false) }
    }
  }

  // MARK: - Audio Session

  private func configureAudioSession() {
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .moviePlayback, options: [.allowAirPlay])
    try? session.setActive(true)
  }

  private func registerAudioSessionObservers() {
    let nc = NotificationCenter.default
    nc.addObserver(
      self,
      selector: #selector(handleAudioInterruption(_:)),
      name: AVAudioSession.interruptionNotification,
      object: AVAudioSession.sharedInstance()
    )
    nc.addObserver(
      self,
      selector: #selector(handleRouteChange(_:)),
      name: AVAudioSession.routeChangeNotification,
      object: AVAudioSession.sharedInstance()
    )
  }

  @objc private func handleAudioInterruption(_ notification: Notification) {
    guard let info = notification.userInfo,
          let typeVal = info[AVAudioSessionInterruptionTypeKey] as? UInt,
          let type = AVAudioSession.InterruptionType(rawValue: typeVal) else { return }
    let optVal = info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0

    DispatchQueue.main.async { [weak self] in
      guard let self = self, let p = self.player else { return }
      switch type {
      case .began:
        self.wasPlayingBeforeInterruption = p.isPlaying
        if p.isPlaying {
          p.pause()
        }
      case .ended:
        let options = AVAudioSession.InterruptionOptions(rawValue: optVal)
        if options.contains(.shouldResume), self.wasPlayingBeforeInterruption, !self.isPausedState {
          self.configureAudioSession()
          p.play()
        }
        self.wasPlayingBeforeInterruption = false
      @unknown default:
        break
      }
    }
  }

  @objc private func handleRouteChange(_ notification: Notification) {
    guard let info = notification.userInfo,
          let reasonVal = info[AVAudioSessionRouteChangeReasonKey] as? UInt,
          let reason = AVAudioSession.RouteChangeReason(rawValue: reasonVal) else { return }

    if reason == .oldDeviceUnavailable {
      DispatchQueue.main.async { [weak self] in
        guard let self = self, let p = self.player, p.isPlaying else { return }
        self.isPausedState = true
        p.pause()
        self.onPausedBySystem([:])
      }
    }
  }

  // MARK: - Playback Lifecycle

  private func startPlayback() {
    stopPlayer()
    hasEmittedLoad = false
    hasEmittedEnded = false
    didApplyAspectOnFirstTime = false
    lastReportedAudioCount = 0
    lastReportedSubCount = 0
    lastProgressEmit = 0
    lastStatsEmit = 0
    lastDisplayedPictures = 0
    lastDisplayedTime = 0

    guard let mediaURL = URL(string: currentUrl) else {
      onError(["message": "Geçersiz yayın adresi: \(currentUrl)"])
      return
    }

    configureAudioSession()

    let resolvedUa = currentHttpHeaders["User-Agent"] ?? currentHttpHeaders["X-User-Agent"] ?? currentUserAgent
    let cachingMs = max(1000, min(10000, networkCachingMs))
    var options: [String] = [
      "--network-caching=\(cachingMs)",
      "--live-caching=\(cachingMs)",
      "--file-caching=\(cachingMs)",
      "--http-reconnect",
      "--http-continuous",
      "--avcodec-hw=any",
      "--http-user-agent=\(resolvedUa)",
      "--subsdec-encoding=Windows-1254",
      "--subsdec-autodetect-utf8"
    ]

    if deinterlaceYadif2x {
      options.append("--deinterlace=1")
      options.append("--deinterlace-mode=yadif2x")
    }

    if smoothMotionMode == "smooth60" {
      options.append("--avcodec-skip-frame=0")
      options.append("--avcodec-skip-idct=0")
    } else if smoothMotionMode == "cinema120" {
      options.append("--avcodec-skip-frame=0")
      options.append("--avcodec-skip-idct=0")
      options.append("--clock-synchro=0")
    }

    let proxy = VlcDelegateProxy(owner: self)
    delegateProxy = proxy

    let vlcPlayer = VLCMediaPlayer(options: options)
    vlcPlayer.delegate = proxy
    vlcPlayer.drawable = drawableView

    let media = VLCMedia(url: mediaURL)
    media.addOption(":network-caching=\(cachingMs)")
    media.addOption(":live-caching=\(cachingMs)")
    media.addOption(":http-reconnect")
    media.addOption(":http-continuous")
    media.addOption(":http-user-agent=\(resolvedUa)")
    media.addOption(":subsdec-encoding=Windows-1254")
    media.addOption(":subsdec-autodetect-utf8")

    if let referer = currentHttpHeaders["Referer"] ?? currentHttpHeaders["referer"] {
      media.addOption(":http-referrer=\(referer)")
    }
    if let cookie = currentHttpHeaders["Cookie"] ?? currentHttpHeaders["cookie"] {
      media.addOption(":http-cookie=\(cookie)")
    }

    if deinterlaceYadif2x {
      media.addOption(":deinterlace=1")
      media.addOption(":deinterlace-mode=yadif2x")
    }

    vlcPlayer.media = media
    vlcPlayer.audio?.isMuted = isMutedState
    vlcPlayer.audio?.volume = currentVolume
    vlcPlayer.rate = currentPlaybackRate
    if pendingSubtitleDelayMs != 0 {
      vlcPlayer.currentVideoSubTitleDelay = pendingSubtitleDelayMs * 1000
    }

    player = vlcPlayer
    if !isPausedState {
      vlcPlayer.play()
      vlcPlayer.audio?.isMuted = isMutedState
    }
  }

  private func applyPendingSubtitle() {
    guard let p = player, let uri = pendingSubtitleUri, let subURL = URL(string: uri) else { return }
    p.addPlaybackSlave(subURL, type: .subtitle, enforce: true)
    pendingSubtitleUri = nil
  }

  private func stopPlayer() {
    delegateProxy = nil
    guard let p = player else { return }
    player = nil
    p.delegate = nil
    p.drawable = nil
    PrismVlcView.stopQueue.async {
      p.stop()
    }
  }

  // MARK: - VLCMediaPlayerDelegate Callbacks

  fileprivate func handlePlayerStateChanged() {
    guard let p = player else { return }
    switch p.state {
    case .playing:
      if !hasEmittedLoad {
        hasEmittedLoad = true
        onLoad(["engine": "VLCKit", "yadif2x": deinterlaceYadif2x])
      }
      if deinterlaceYadif2x {
        p.setDeinterlaceFilter("yadif2x")
      }
      if pendingSubtitleDelayMs != 0 {
        p.currentVideoSubTitleDelay = pendingSubtitleDelayMs * 1000
      }
      p.audio?.isMuted = isMutedState
      p.audio?.volume = currentVolume
      if p.rate != currentPlaybackRate {
        p.rate = currentPlaybackRate
      }
      if let aIdx = pendingAudioTrackIndex {
        p.currentAudioTrackIndex = Int32(aIdx)
      }
      if let sIdx = pendingSubtitleTrackIndex {
        p.currentVideoSubTitleIndex = Int32(sIdx)
      }
      applyAspectRatio()
      applyPendingSubtitle()
      emitTracksIfReady()
      emitStatsIfReady(force: true)
    case .ended:
      if !hasEmittedEnded {
        hasEmittedEnded = true
        onEnded([:])
      }
    case .error:
      onError(["message": "VLCKit yayın bağlantısını açamadı."])
    default:
      break
    }
  }

  fileprivate func handlePlayerTimeChanged() {
    let now = Date().timeIntervalSince1970
    guard let p = player else { return }

    if !hasEmittedLoad {
      hasEmittedLoad = true
      onLoad(["engine": "VLCKit", "yadif2x": deinterlaceYadif2x])
    }
    if !didApplyAspectOnFirstTime {
      didApplyAspectOnFirstTime = true
      applyAspectRatio()
    }

    guard now - lastProgressEmit >= 0.45 else { return }
    lastProgressEmit = now

    let currentSec = Double(p.time.intValue) / 1000.0
    let durationSec = Double(p.media?.length.intValue ?? 0) / 1000.0
    if p.audio?.isMuted != isMutedState {
      p.audio?.isMuted = isMutedState
    }
    onProgress([
      "currentTime": max(0, currentSec),
      "duration": max(0, durationSec)
    ])
    emitTracksIfReady()
    emitStatsIfReady(force: false)
  }

  private func emitStatsIfReady(force: Bool) {
    guard let p = player else { return }
    let now = Date().timeIntervalSince1970
    if !force && now - lastStatsEmit < 1.0 { return }
    lastStatsEmit = now

    let size = p.videoSize
    let width = max(0, Int(size.width.rounded()))
    let height = max(0, Int(size.height.rounded()))
    let media = p.media
    let rawBitrate = max(media?.inputBitrate ?? 0, media?.demuxBitrate ?? 0)
    let bitrateKbps = max(0, Int((rawBitrate * 8000.0).rounded()))
    let lostPictures = max(0, Int(media?.numberOfLostPictures ?? 0))
    let displayed = Int32(media?.numberOfDisplayedPictures ?? 0)

    var fps = 0
    if lastDisplayedTime > 0 && now > lastDisplayedTime && displayed >= lastDisplayedPictures {
      let deltaPics = Double(displayed - lastDisplayedPictures)
      let deltaTime = now - lastDisplayedTime
      let computedFps = (deltaPics / deltaTime).rounded()
      fps = max(0, Int(computedFps))
    }
    lastDisplayedPictures = displayed
    lastDisplayedTime = now

    onStats([
      "engine": "VLCKit",
      "width": width,
      "height": height,
      "bitrateKbps": bitrateKbps,
      "fps": fps,
      "lostPictures": lostPictures
    ])
  }

  private func emitTracksIfReady() {
    guard let p = player else { return }
    let audioNames = (p.audioTrackNames as? [String]) ?? []
    let audioIndexes = (p.audioTrackIndexes as? [NSNumber]) ?? []
    let subNames = (p.videoSubTitlesNames as? [String]) ?? []
    let subIndexes = (p.videoSubTitlesIndexes as? [NSNumber]) ?? []

    if audioNames.isEmpty && subNames.isEmpty { return }
    if audioNames.count == lastReportedAudioCount && subNames.count == lastReportedSubCount {
      return
    }
    lastReportedAudioCount = audioNames.count
    lastReportedSubCount = subNames.count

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
