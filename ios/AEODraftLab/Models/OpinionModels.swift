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
}
