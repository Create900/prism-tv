import ExpoModulesCore
import Foundation
import UIKit

public final class PrismBgDownloadAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    guard identifier == PrismBgDownloader.sessionIdentifier else { return }
    PrismBgDownloader.shared.setBackgroundCompletionHandler(completionHandler)
  }
}

private struct BgTaskMeta: Codable {
  let id: String
  let dest: String
}

private struct PersistedTaskEvent: Codable {
  let id: String
  let status: String
  let progress: Double
  let bytesWritten: Int64
  let totalBytesExpected: Int64
  let localUri: String
  let error: String
}

public final class PrismBgDownloader: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
  public static let sessionIdentifier = "\(Bundle.main.bundleIdentifier ?? "com.karab.prismtv").bgdownload"
  private static let persistedEventsKey = "com.karab.prismtv.bgdownload.events"

  public static let shared = PrismBgDownloader()

  private struct ResumeFallbackInfo {
    let urlString: String
    let destPath: String
    let headers: [String: String]?
  }

  private let lock = NSLock()
  private let delegateQueue: OperationQueue = {
    let q = OperationQueue()
    q.maxConcurrentOperationCount = 1
    q.name = "com.karab.prismtv.bgdownload.delegate"
    return q
  }()

  private var session: URLSession!
  private var eventHandler: ((String, [String: Any]) -> Void)?
  private var backgroundCompletionHandler: (() -> Void)?
  private var lastProgressEmit: [String: TimeInterval] = [:]
  private var pauseRequestedIds: Set<String> = []
  private var cancelRequestedIds: Set<String> = []
  private var resumeFallbackMap: [String: ResumeFallbackInfo] = [:]

  private override init() {
    super.init()
    let config = URLSessionConfiguration.background(withIdentifier: Self.sessionIdentifier)
    config.sessionSendsLaunchEvents = true
    config.isDiscretionary = false
    config.allowsCellularAccess = true
    config.waitsForConnectivity = true
    config.httpMaximumConnectionsPerHost = 4
    self.session = URLSession(configuration: config, delegate: self, delegateQueue: delegateQueue)
  }

  public func setEventHandler(_ handler: ((String, [String: Any]) -> Void)?) {
    lock.lock()
    self.eventHandler = handler
    lock.unlock()
  }

  public func setBackgroundCompletionHandler(_ handler: @escaping () -> Void) {
    lock.lock()
    self.backgroundCompletionHandler = handler
    lock.unlock()
  }

  private func emit(_ name: String, body: [String: Any]) {
    lock.lock()
    let handler = self.eventHandler
    lock.unlock()
    guard let handler = handler else { return }
    DispatchQueue.main.async {
      handler(name, body)
    }
  }

  private func encodeMeta(id: String, destPath: String) -> String? {
    let relative = Self.toRelativeDest(destPath)
    let meta = BgTaskMeta(id: id, dest: relative)
    guard let data = try? JSONEncoder().encode(meta) else { return nil }
    return String(data: data, encoding: .utf8)
  }

  private func decodeMeta(from task: URLSessionTask) -> BgTaskMeta? {
    guard let desc = task.taskDescription,
          let data = desc.data(using: .utf8),
          let meta = try? JSONDecoder().decode(BgTaskMeta.self, from: data) else {
      return nil
    }
    return meta
  }

  private static func normalizePath(_ pathOrUri: String) -> String {
    if pathOrUri.hasPrefix("file://"), let url = URL(string: pathOrUri) {
      return url.path
    }
    return pathOrUri
  }

  private static func toRelativeDest(_ pathOrUri: String) -> String {
    let path = normalizePath(pathOrUri)
    if let range = path.range(of: "/Documents/") {
      return String(path[range.upperBound...]).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }
    if let range = path.range(of: "prism_downloads/") {
      return String(path[range.lowerBound...])
    }
    return path
  }

  private static func resolveDestUrl(from storedDest: String) -> URL {
    let docsUrl = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
      ?? URL(fileURLWithPath: NSTemporaryDirectory())
    let rel = toRelativeDest(storedDest)
    if !rel.hasPrefix("/") {
      return docsUrl.appendingPathComponent(rel)
    }
    return URL(fileURLWithPath: rel)
  }

  private static func toFileUri(_ storedDest: String) -> String {
    return resolveDestUrl(from: storedDest).absoluteString
  }

  private func savePersistedEvent(_ event: PersistedTaskEvent) {
    lock.lock()
    defer { lock.unlock() }
    var dict = loadPersistedEventsLocked()
    dict[event.id] = event
    if let data = try? JSONEncoder().encode(dict) {
      UserDefaults.standard.set(data, forKey: Self.persistedEventsKey)
    }
  }

  private func removePersistedEvent(id: String) {
    lock.lock()
    defer { lock.unlock() }
    var dict = loadPersistedEventsLocked()
    if dict.removeValue(forKey: id) != nil {
      if let data = try? JSONEncoder().encode(dict) {
        UserDefaults.standard.set(data, forKey: Self.persistedEventsKey)
      }
    }
  }

  private func peekAllPersistedEvents() -> [PersistedTaskEvent] {
    lock.lock()
    defer { lock.unlock() }
    let dict = loadPersistedEventsLocked()
    return Array(dict.values)
  }

  public func ackPersistedEvents(ids: [String]) {
    guard !ids.isEmpty else { return }
    lock.lock()
    defer { lock.unlock() }
    var dict = loadPersistedEventsLocked()
    var changed = false
    for id in ids {
      if dict.removeValue(forKey: id) != nil {
        changed = true
      }
    }
    if changed {
      if dict.isEmpty {
        UserDefaults.standard.removeObject(forKey: Self.persistedEventsKey)
      } else if let data = try? JSONEncoder().encode(dict) {
        UserDefaults.standard.set(data, forKey: Self.persistedEventsKey)
      }
    }
  }

  private func loadPersistedEventsLocked() -> [String: PersistedTaskEvent] {
    guard let data = UserDefaults.standard.data(forKey: Self.persistedEventsKey),
          let dict = try? JSONDecoder().decode([String: PersistedTaskEvent].self, from: data) else {
      return [:]
    }
    return dict
  }

  public func startDownload(id: String, urlString: String, destPath: String, headers: [String: String]?) -> Bool {
    guard let url = URL(string: urlString) else { return false }
    removePersistedEvent(id: id)

    lock.lock()
    pauseRequestedIds.remove(id)
    cancelRequestedIds.remove(id)
    lastProgressEmit.removeValue(forKey: id)
    lock.unlock()

    var request = URLRequest(url: url)
    request.httpMethod = "GET"
    if let headers = headers {
      for (key, value) in headers {
        request.setValue(value, forHTTPHeaderField: key)
      }
    }

    let task = session.downloadTask(with: request)
    task.taskDescription = encodeMeta(id: id, destPath: destPath)
    task.resume()
    return true
  }

  public func resumeDownload(
    id: String,
    resumeDataBase64: String?,
    urlString: String,
    destPath: String,
    headers: [String: String]?
  ) -> Bool {
    removePersistedEvent(id: id)

    lock.lock()
    pauseRequestedIds.remove(id)
    cancelRequestedIds.remove(id)
    lastProgressEmit.removeValue(forKey: id)
    lock.unlock()

    if let b64 = resumeDataBase64, !b64.isEmpty, let resumeData = Data(base64Encoded: b64) {
      lock.lock()
      resumeFallbackMap[id] = ResumeFallbackInfo(urlString: urlString, destPath: destPath, headers: headers)
      lock.unlock()
      let task = session.downloadTask(withResumeData: resumeData)
      task.taskDescription = encodeMeta(id: id, destPath: destPath)
      task.resume()
      return true
    }

    return startDownload(id: id, urlString: urlString, destPath: destPath, headers: headers)
  }

  public func pauseDownload(id: String, completion: @escaping (String?) -> Void) {
    session.getAllTasks { [weak self] tasks in
      guard let self = self else {
        completion(nil)
        return
      }
      guard let target = tasks.compactMap({ $0 as? URLSessionDownloadTask }).first(where: {
        self.decodeMeta(from: $0)?.id == id
      }) else {
        completion(nil)
        return
      }

      self.lock.lock()
      self.pauseRequestedIds.insert(id)
      self.lock.unlock()

      target.cancel { data in
        completion(data?.base64EncodedString())
      }
    }
  }

  public func cancelDownload(id: String, completion: @escaping (Bool) -> Void) {
    removePersistedEvent(id: id)
    session.getAllTasks { [weak self] tasks in
      guard let self = self else {
        completion(false)
        return
      }
      let matching = tasks.filter { self.decodeMeta(from: $0)?.id == id }
      self.lock.lock()
      self.cancelRequestedIds.insert(id)
      self.pauseRequestedIds.remove(id)
      self.resumeFallbackMap.removeValue(forKey: id)
      self.lock.unlock()

      for task in matching {
        task.cancel()
      }
      completion(!matching.isEmpty)
    }
  }

  public func getAllTasks(completion: @escaping ([[String: Any]]) -> Void) {
    session.getAllTasks { [weak self] tasks in
      guard let self = self else {
        completion([])
        return
      }
      var result: [[String: Any]] = []
      var activeIds = Set<String>()

      for task in tasks {
        guard let meta = self.decodeMeta(from: task) else { continue }
        activeIds.insert(meta.id)
        let written = task.countOfBytesReceived
        let expected = task.countOfBytesExpectedToReceive
        let progress = expected > 0 ? max(0.0, min(1.0, Double(written) / Double(expected))) : 0.0
        let status: String
        var errMsg = ""
        switch task.state {
        case .running:
          status = "downloading"
        case .suspended:
          status = "paused"
        case .canceling:
          status = "paused"
        case .completed:
          let httpCode = (task.response as? HTTPURLResponse)?.statusCode ?? 200
          let destFileUrl = Self.resolveDestUrl(from: meta.dest)
          if let tErr = task.error {
            status = "error"
            errMsg = tErr.localizedDescription
          } else if !(200...299).contains(httpCode) {
            status = "error"
            errMsg = "HTTP \(httpCode) Hatası"
          } else if !FileManager.default.fileExists(atPath: destFileUrl.path) {
            status = "error"
            errMsg = "İndirilen dosya diskte bulunamadı."
          } else {
            status = "done"
          }
        @unknown default:
          status = "downloading"
        }
        result.append([
          "id": meta.id,
          "status": status,
          "bytesWritten": written,
          "totalBytesExpected": expected,
          "progress": progress,
          "localUri": Self.toFileUri(meta.dest),
          "error": errMsg
        ])
      }

      let persisted = self.peekAllPersistedEvents()
      for ev in persisted where !activeIds.contains(ev.id) {
        result.append([
          "id": ev.id,
          "status": ev.status,
          "bytesWritten": ev.bytesWritten,
          "totalBytesExpected": ev.totalBytesExpected,
          "progress": ev.progress,
          "localUri": ev.localUri,
          "error": ev.error
        ])
      }

      completion(result)
    }
  }

  // MARK: - URLSessionDownloadDelegate

  public func urlSession(
    _ session: URLSession,
    downloadTask: URLSessionDownloadTask,
    didWriteData bytesWritten: Int64,
    totalBytesWritten: Int64,
    totalBytesExpectedToWrite: Int64
  ) {
    guard let meta = decodeMeta(from: downloadTask) else { return }

    let now = Date().timeIntervalSince1970
    let progress = totalBytesExpectedToWrite > 0
      ? max(0.0, min(1.0, Double(totalBytesWritten) / Double(totalBytesExpectedToWrite)))
      : 0.0

    lock.lock()
    let last = lastProgressEmit[meta.id] ?? 0
    let shouldEmit = (now - last >= 0.25) || (totalBytesExpectedToWrite > 0 && totalBytesWritten >= totalBytesExpectedToWrite)
    if shouldEmit {
      lastProgressEmit[meta.id] = now
    }
    lock.unlock()

    if shouldEmit {
      emit("onDownloadProgress", body: [
        "id": meta.id,
        "bytesWritten": totalBytesWritten,
        "totalBytesExpected": totalBytesExpectedToWrite,
        "progress": progress
      ])
    }
  }

  public func urlSession(
    _ session: URLSession,
    downloadTask: URLSessionDownloadTask,
    didFinishDownloadingTo location: URL
  ) {
    guard let meta = decodeMeta(from: downloadTask) else { return }

    if let httpResponse = downloadTask.response as? HTTPURLResponse,
       !(200...299).contains(httpResponse.statusCode) {
      let msg = "HTTP \(httpResponse.statusCode) Hatası"
      let ev = PersistedTaskEvent(
        id: meta.id,
        status: "error",
        progress: 0,
        bytesWritten: 0,
        totalBytesExpected: 0,
        localUri: "",
        error: msg
      )
      savePersistedEvent(ev)
      emit("onDownloadError", body: [
        "id": meta.id,
        "error": msg
      ])
      return
    }

    lock.lock()
    resumeFallbackMap.removeValue(forKey: meta.id)
    lock.unlock()

    let destUrl = Self.resolveDestUrl(from: meta.dest)
    let fileManager = FileManager.default
    do {
      try fileManager.createDirectory(at: destUrl.deletingLastPathComponent(), withIntermediateDirectories: true)
      if fileManager.fileExists(atPath: destUrl.path) {
        try fileManager.removeItem(at: destUrl)
      }
      try fileManager.moveItem(at: location, to: destUrl)

      let attrs = try? fileManager.attributesOfItem(atPath: destUrl.path)
      let fileSize = (attrs?[.size] as? Int64) ?? downloadTask.countOfBytesReceived
      let fileUri = destUrl.absoluteString

      let ev = PersistedTaskEvent(
        id: meta.id,
        status: "done",
        progress: 1.0,
        bytesWritten: fileSize,
        totalBytesExpected: fileSize,
        localUri: fileUri,
        error: ""
      )
      savePersistedEvent(ev)

      emit("onDownloadComplete", body: [
        "id": meta.id,
        "localUri": fileUri,
        "bytesWritten": fileSize
      ])
    } catch {
      let msg = error.localizedDescription
      let ev = PersistedTaskEvent(
        id: meta.id,
        status: "error",
        progress: 0,
        bytesWritten: 0,
        totalBytesExpected: 0,
        localUri: "",
        error: msg
      )
      savePersistedEvent(ev)
      emit("onDownloadError", body: [
        "id": meta.id,
        "error": msg
      ])
    }
  }

  public func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    didCompleteWithError error: Error?
  ) {
    guard let meta = decodeMeta(from: task), let error = error else { return }

    lock.lock()
    let wasPaused = pauseRequestedIds.remove(meta.id) != nil
    let wasCanceled = cancelRequestedIds.remove(meta.id) != nil
    let fallbackInfo = resumeFallbackMap.removeValue(forKey: meta.id)
    lock.unlock()

    if wasPaused || wasCanceled {
      return
    }

    let nsError = error as NSError
    if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
      return
    }

    if let fb = fallbackInfo {
      _ = startDownload(id: meta.id, urlString: fb.urlString, destPath: fb.destPath, headers: fb.headers)
      return
    }

    let msg = error.localizedDescription
    let ev = PersistedTaskEvent(
      id: meta.id,
      status: "error",
      progress: 0,
      bytesWritten: task.countOfBytesReceived,
      totalBytesExpected: task.countOfBytesExpectedToReceive,
      localUri: "",
      error: msg
    )
    savePersistedEvent(ev)

    emit("onDownloadError", body: [
      "id": meta.id,
      "error": msg
    ])
  }

  public func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    lock.lock()
    let handler = self.backgroundCompletionHandler
    self.backgroundCompletionHandler = nil
    lock.unlock()

    if let handler = handler {
      DispatchQueue.main.async {
        handler()
      }
    }
  }
}
