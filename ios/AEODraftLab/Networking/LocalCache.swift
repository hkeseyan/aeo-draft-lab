import Foundation

/// Lightweight, non-secret disk cache in `Caches/` for instant stale-while-revalidate
/// launches and honest offline viewing. Cleared completely on sign-out.
struct LocalCache: Sendable {
    struct Envelope<T: Codable & Sendable>: Codable, Sendable {
        let savedAt: Date
        let payload: T
    }

    private let directory: URL

    init(directory: URL? = nil) {
        if let directory {
            self.directory = directory
        } else {
            let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
                ?? FileManager.default.temporaryDirectory
            self.directory = base.appendingPathComponent("AEODraftLabCache", isDirectory: true)
        }
    }

    func save<T: Codable & Sendable>(_ payload: T, key: String, now: Date = Date()) {
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let envelope = Envelope(savedAt: now, payload: payload)
            let data = try JSONEncoder().encode(envelope)
            let url = fileURL(for: key)
            try data.write(to: url, options: [.atomic])
        } catch {
            // Cache writes are best-effort; never block live UX.
        }
    }

    func load<T: Codable & Sendable>(_ type: T.Type, key: String) -> Envelope<T>? {
        let url = fileURL(for: key)
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Envelope<T>.self, from: data)
    }

    func clearAll() {
        try? FileManager.default.removeItem(at: directory)
    }

    private func fileURL(for key: String) -> URL {
        let safe = key.replacingOccurrences(of: "[^a-zA-Z0-9_-]", with: "_", options: .regularExpression)
        return directory.appendingPathComponent("\(safe).json")
    }
}
