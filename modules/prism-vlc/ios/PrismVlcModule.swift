import AVFoundation
import ExpoModulesCore
import MediaPlayer
import UIKit

public final class PrismVlcModule: Module {
  private var hiddenVolumeView: MPVolumeView?

  public func definition() -> ModuleDefinition {
    Name("PrismVlc")

    Events("onDownloadProgress", "onDownloadComplete", "onDownloadError")

    OnCreate {
      PrismBgDownloader.shared.setEventHandler { [weak self] name, body in
        self?.sendEvent(name, body)
      }
    }

    OnDestroy {
      PrismBgDownloader.shared.setEventHandler(nil)
      DispatchQueue.main.async { [weak self] in
        self?.hiddenVolumeView?.removeFromSuperview()
        self?.hiddenVolumeView = nil
      }
    }

    AsyncFunction("startBackgroundDownload") { (id: String, url: String, destPath: String, headers: [String: String]?) -> Bool in
      return PrismBgDownloader.shared.startDownload(id: id, urlString: url, destPath: destPath, headers: headers)
    }

    AsyncFunction("pauseBackgroundDownload") { (id: String, promise: Promise) in
      PrismBgDownloader.shared.pauseDownload(id: id) { resumeDataBase64 in
        promise.resolve(resumeDataBase64)
      }
    }

    AsyncFunction("resumeBackgroundDownload") { (id: String, resumeDataBase64: String?, url: String, destPath: String, headers: [String: String]?) -> Bool in
      return PrismBgDownloader.shared.resumeDownload(
        id: id,
        resumeDataBase64: resumeDataBase64,
        urlString: url,
        destPath: destPath,
        headers: headers
      )
    }

    AsyncFunction("cancelBackgroundDownload") { (id: String, promise: Promise) in
      PrismBgDownloader.shared.cancelDownload(id: id) { cancelled in
        promise.resolve(cancelled)
      }
    }

    AsyncFunction("getAllBackgroundDownloadTasks") { (promise: Promise) in
      PrismBgDownloader.shared.getAllTasks { tasks in
        promise.resolve(tasks)
      }
    }

    AsyncFunction("ackBackgroundDownloadEvents") { (ids: [String]) in
      PrismBgDownloader.shared.ackPersistedEvents(ids: ids)
    }

    AsyncFunction("getSystemVolume") { () -> Double in
      return Double(AVAudioSession.sharedInstance().outputVolume)
    }.runOnQueue(.main)

    AsyncFunction("setSystemVolume") { (level: Double) -> Bool in
      let clamped = Float(max(0.0, min(1.0, level)))
      let windowScene = UIApplication.shared.connectedScenes
        .compactMap { $0 as? UIWindowScene }
        .first(where: { $0.activationState == .foregroundActive })
        ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
      guard let window = windowScene?.windows.first(where: { $0.isKeyWindow }) ?? windowScene?.windows.first else {
        return false
      }
      let volumeView: MPVolumeView
      if let existing = self.hiddenVolumeView {
        volumeView = existing
      } else {
        let created = MPVolumeView(frame: CGRect(x: -1000, y: -1000, width: 1, height: 1))
        created.alpha = 0.01
        self.hiddenVolumeView = created
        volumeView = created
      }
      if volumeView.superview == nil {
        window.addSubview(volumeView)
      }
      var updated = false
      for subview in volumeView.subviews {
        if let slider = subview as? UISlider {
          slider.setValue(clamped, animated: false)
          slider.sendActions(for: .valueChanged)
          updated = true
          break
        }
      }
      return updated
    }.runOnQueue(.main)

    View(PrismVlcView.self) {
      Events("onLoad", "onError", "onProgress", "onBuffering", "onTracksLoaded", "onStats", "onEnded", "onPausedBySystem")

      Prop("sourceUrl") { (view: PrismVlcView, url: String) in
        view.setSourceUrl(url)
      }

      Prop("userAgent") { (view: PrismVlcView, ua: String) in
        view.setUserAgent(ua)
      }

      Prop("httpHeaders") { (view: PrismVlcView, headers: [String: String]?) in
        view.setHttpHeaders(headers)
      }

      Prop("paused") { (view: PrismVlcView, paused: Bool) in
        view.setPaused(paused)
      }

      Prop("muted") { (view: PrismVlcView, muted: Bool) in
        view.setMuted(muted)
      }

      Prop("volume") { (view: PrismVlcView, volume: Double) in
        view.setVolume(volume)
      }

      Prop("aspectRatio") { (view: PrismVlcView, mode: String) in
        view.setAspectRatio(mode)
      }

      Prop("deinterlaceYadif2x") { (view: PrismVlcView, enabled: Bool) in
        view.setDeinterlaceYadif2x(enabled)
      }

      Prop("smoothMotion") { (view: PrismVlcView, enabled: Bool) in
        view.setSmoothMotion(enabled)
      }

      Prop("smoothMotionMode") { (view: PrismVlcView, mode: String) in
        view.setSmoothMotionMode(mode)
      }

      Prop("externalSubtitleUri") { (view: PrismVlcView, uri: String?) in
        view.setExternalSubtitle(uri)
      }

      Prop("subtitleDelayMs") { (view: PrismVlcView, delayMs: Int) in
        view.setSubtitleDelayMs(delayMs)
      }

      Prop("audioTrackIndex") { (view: PrismVlcView, index: Int?) in
        view.setAudioTrackIndex(index)
      }

      Prop("subtitleTrackIndex") { (view: PrismVlcView, index: Int?) in
        view.setSubtitleTrackIndex(index)
      }

      Prop("networkCachingMs") { (view: PrismVlcView, ms: Int) in
        view.setNetworkCachingMs(ms)
      }

      Prop("playbackRate") { (view: PrismVlcView, rate: Double) in
        view.setPlaybackRate(rate)
      }

      OnViewDidUpdateProps { (view: PrismVlcView) in
        view.onPropsUpdated()
      }

      AsyncFunction("seekTo") { (view: PrismVlcView, seconds: Double) in
        view.seekTo(seconds: seconds)
      }.runOnQueue(.main)

      AsyncFunction("takeSnapshot") { (view: PrismVlcView, path: String, promise: Promise) in
        view.takeSnapshot(to: path) { success in
          promise.resolve(success)
        }
      }.runOnQueue(.main)
    }
  }
}
