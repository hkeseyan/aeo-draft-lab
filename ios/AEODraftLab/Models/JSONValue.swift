import Foundation

/// Heterogeneous JSON value for dynamic Yahoo/Sleeper settings maps and change diffs.
enum JSONValue: Codable, Sendable, Hashable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case array([JSONValue])
    case object([String: JSONValue])
    case null

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let b = try? container.decode(Bool.self) {
            self = .bool(b)
        } else if let n = try? container.decode(Double.self) {
            self = .number(n)
        } else if let s = try? container.decode(String.self) {
            self = .string(s)
        } else if let arr = try? container.decode([JSONValue].self) {
            self = .array(arr)
        } else if let obj = try? container.decode([String: JSONValue].self) {
            self = .object(obj)
        } else {
            self = .null
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let s): try container.encode(s)
        case .number(let n): try container.encode(n)
        case .bool(let b): try container.encode(b)
        case .array(let a): try container.encode(a)
        case .object(let o): try container.encode(o)
        case .null: try container.encodeNil()
        }
    }

    var displayString: String {
        switch self {
        case .string(let s): return s
        case .number(let n):
            if n.rounded() == n { return String(Int(n)) }
            return String(format: "%.2f", n)
        case .bool(let b): return b ? "true" : "false"
        case .array(let arr): return arr.map(\.displayString).joined(separator: ", ")
        case .object(let obj):
            return obj.keys.sorted().map { "\($0): \(obj[$0]?.displayString ?? "")" }.joined(separator: ", ")
        case .null: return "none"
        }
    }
}

enum DLTimeFormat {
    static func relativeOrShort(ms: Double?) -> String {
        guard let ms, ms > 0 else { return "Never" }
        let date = Date(timeIntervalSince1970: ms / 1000.0)
        let seconds = Date().timeIntervalSince(date)
        if seconds >= 0 && seconds < 60 { return "Just now" }
        if seconds >= 60 && seconds < 3600 {
            return "\(Int(seconds / 60))m ago"
        }
        if seconds >= 3600 && seconds < 86400 {
            return "\(Int(seconds / 3600))h ago"
        }
        return shortPT(ms: ms)
    }

    static func shortPT(ms: Double?) -> String {
        guard let ms, ms > 0 else { return "—" }
        let date = Date(timeIntervalSince1970: ms / 1000.0)
        let fmt = DateFormatter()
        fmt.timeZone = TimeZone(identifier: "America/Los_Angeles")
        fmt.dateFormat = "MMM d, h:mm a z"
        return fmt.string(from: date)
    }
}
