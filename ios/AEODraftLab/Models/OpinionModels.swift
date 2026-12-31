import Foundation

struct OpinionsListResponse: Codable, Sendable {
    let sport: String
    let updatedAt: Double?
    let count: Int
    let opinions: [PlayerOpinion]
}

struct OpinionUpsertResponse: Codable, Sendable {
    let ok: Bool
    let opinion: PlayerOpinion
}

struct OpinionHistoryEntry: Codable, Sendable, Hashable, Identifiable {
    var id: String { "v\(version)-\(updatedAt ?? 0)" }
    let version: Int
    let stance: String
    let confidence: String
    let reasoning: String
    let excluded: Bool?
    let updatedAt: Double?
    let source: String?
}

struct PlayerOpinion: Codable, Sendable, Identifiable, Hashable {
    var id: String { key }
    let key: String
    let player: String
    let sport: String
    let scope: String
    let teamContext: String
    let stance: String
    let confidence: String
    let reasoning: String
    let excluded: Bool
    let version: Int
    let updatedAt: Double?
    let createdAt: Double?
    let source: String?
    let history: [OpinionHistoryEntry]

    init(
        key: String,
        player: String,
        sport: String,
        scope: String,
        teamContext: String,
        stance: String,
        confidence: String,
        reasoning: String,
        excluded: Bool,
        version: Int,
        updatedAt: Double? = nil,
        createdAt: Double? = nil,
        source: String? = nil,
        history: [OpinionHistoryEntry] = []
    ) {
        self.key = key
        self.player = player
        self.sport = sport
        self.scope = scope
        self.teamContext = teamContext
        self.stance = stance
        self.confidence = confidence
        self.reasoning = reasoning
        self.excluded = excluded
        self.version = version
        self.updatedAt = updatedAt
        self.createdAt = createdAt
        self.source = source
        self.history = history
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        key = try c.decode(String.self, forKey: .key)
        player = try c.decode(String.self, forKey: .player)
        sport = try c.decode(String.self, forKey: .sport)
        scope = try c.decode(String.self, forKey: .scope)
        teamContext = try c.decode(String.self, forKey: .teamContext)
        stance = try c.decode(String.self, forKey: .stance)
        confidence = try c.decode(String.self, forKey: .confidence)
        reasoning = try c.decode(String.self, forKey: .reasoning)
        excluded = try c.decodeIfPresent(Bool.self, forKey: .excluded) ?? false
        version = try c.decodeIfPresent(Int.self, forKey: .version) ?? 1
        updatedAt = try c.decodeIfPresent(Double.self, forKey: .updatedAt)
        createdAt = try c.decodeIfPresent(Double.self, forKey: .createdAt)
        source = try c.decodeIfPresent(String.self, forKey: .source)
        history = try c.decodeIfPresent([OpinionHistoryEntry].self, forKey: .history) ?? []
    }
}

struct OpinionDraft: Sendable {
    var player: String = ""
    var sport: String = "nba"
    var scope: String = "redraft"
    var teamContext: String = "general"
    var stance: String = "like"
    var confidence: String = "medium"
    var reasoning: String = ""
    var excluded: Bool = false

    init(
        player: String = "",
        sport: String = "nba",
        scope: String = "redraft",
        teamContext: String = "general",
        stance: String = "like",
        confidence: String = "medium",
        reasoning: String = "",
        excluded: Bool = false
    ) {
        self.player = player
        self.sport = sport
        self.scope = scope
        self.teamContext = teamContext
        self.stance = stance
        self.confidence = confidence
        self.reasoning = reasoning
        self.excluded = excluded
    }

    init(from opinion: PlayerOpinion) {
        self.player = opinion.player
        self.sport = opinion.sport
        self.scope = opinion.scope
        self.teamContext = opinion.teamContext
        self.stance = opinion.stance
        self.confidence = opinion.confidence
        self.reasoning = opinion.reasoning
        self.excluded = opinion.excluded
    }
}
