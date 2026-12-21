import ExpoModulesCore

public final class PrismVlcModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PrismVlc")

    View(PrismVlcView.self) {
      Events("onLoad", "onError", "onProgress", "onTracksLoaded")

      Prop("sourceUrl") { (view: PrismVlcView, url: String) in
        view.setSource(url: url, userAgent: nil)
      }

      Prop("userAgent") { (view: PrismVlcView, ua: String) in
        view.setUserAgent(ua)
      }

      Prop("paused") { (view: PrismVlcView, paused: Bool) in
        view.setPaused(paused)
      }

      Prop("muted") { (view: PrismVlcView, muted: Bool) in
        view.setMuted(muted)
      }

      Prop("deinterlaceYadif2x") { (view: PrismVlcView, enabled: Bool) in
        view.setDeinterlaceYadif2x(enabled)
      }

      Prop("smoothMotion") { (view: PrismVlcView, enabled: Bool) in
        view.setSmoothMotion(enabled)
      }

      Prop("externalSubtitleUri") { (view: PrismVlcView, uri: String?) in
        view.setExternalSubtitle(uri)
      }

      Prop("subtitleDelayMs") { (view: PrismVlcView, delayMs: Int) in
        view.setSubtitleDelayMs(delayMs)
      }

      Prop("audioTrackIndex") { (view: PrismVlcView, index: Int) in
        view.setAudioTrackIndex(index)
      }

      Prop("subtitleTrackIndex") { (view: PrismVlcView, index: Int) in
        view.setSubtitleTrackIndex(index)
      }

      AsyncFunction("seekTo") { (view: PrismVlcView, seconds: Double) in
        view.seekTo(seconds: seconds)
      }

      AsyncFunction("takeSnapshot") { (view: PrismVlcView, path: String) -> Bool in
        return view.takeSnapshot(to: path)
      }
    }
  }
}
