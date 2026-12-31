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

// MARK: - POST /api/opinions/review-triggers (Catalyst Reassessment)

enum OpinionCatalystType: String, Codable, CaseIterable, Identifiable, Sendable {
    case injury
    case depthChart = "depth_chart"
    case usageTrend = "usage_trend"
    case roleChange = "role_change"
    case contract
    case marketMove = "market_move"
    case rankDivergence = "rank_divergence"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .injury: return "Injury"
        case .depthChart: return "Depth Chart"
        case .usageTrend: return "Usage Trend"
        case .roleChange: return "Role Change"
        case .contract: return "Contract"
        case .marketMove: return "Market Move"
        case .rankDivergence: return "Rank Divergence"
        }
    }

    static func displayName(for raw: String) -> String {
        OpinionCatalystType(rawValue: raw.lowercased())?.displayName
            ?? raw.replacingOccurrences(of: "_", with: " ").capitalized
    }
}

struct OpinionCatalystInput: Codable, Sendable, Hashable {
    let player: String
    let type: String
    let summary: String
    let rankDelta: Int?
    let internalVsConsensusDelta: Int?
    let scope: String?
    let source: String?
    let observedAt: Double?

    init(
        player: String,
        type: String,
        summary: String,
        rankDelta: Int? = nil,
        internalVsConsensusDelta: Int? = nil,
        scope: String? = nil,
        source: String? = "ios",
        observedAt: Double? = nil
    ) {
        self.player = player
        self.type = type
        self.summary = summary
        self.rankDelta = rankDelta
        self.internalVsConsensusDelta = internalVsConsensusDelta
        self.scope = scope
        self.source = source
        self.observedAt = observedAt
    }

    /// Converts recent injury-log status transitions for a sport into `injury` catalysts
    /// for `POST /api/opinions/review-triggers`.
    static func fromInjuryChanges(_ changes: [InjuryChangeRecord], sport: String) -> [OpinionCatalystInput] {
        let target = sport.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return changes
            .filter { $0.sport.lowercased() == target && $0.isStatusChange }
            .map { ev in
                let teamPart = ev.team.isEmpty ? "" : " (\(ev.team))"
                let notePart = (ev.toNote?.isEmpty == false) ? " — \(ev.toNote!)" : ""
                return OpinionCatalystInput(
                    player: ev.player,
                    type: OpinionCatalystType.injury.rawValue,
                    summary: "Status changed \(ev.fromDisplay) → \(ev.toDisplay)\(teamPart)\(notePart)",
                    source: "injury_log",
                    observedAt: ev.seenAt
                )
            }
    }
}

struct OpinionTriggersResponse: Codable, Sendable {
    let generatedAt: Double?
    let count: Int
    let triggers: [OpinionTriggerItem]

    init(generatedAt: Double? = nil, count: Int = 0, triggers: [OpinionTriggerItem] = []) {
        self.generatedAt = generatedAt
        self.count = count
        self.triggers = triggers
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        generatedAt = try c.decodeIfPresent(Double.self, forKey: .generatedAt)
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
        triggers = try c.decodeIfPresent([OpinionTriggerItem].self, forKey: .triggers) ?? []
    }
}

struct OpinionTriggerItem: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(opinionKey)|\(catalystType)|\(whatChanged)" }
    let player: String
    let opinionKey: String
    let scope: String
    let teamContext: String
    let currentStance: String
    let currentConfidence: String
    let wasExcluded: Bool
    let catalystType: String
    let whatChanged: String
    let rankDelta: Int?
    let internalVsConsensusDelta: Int?
    let source: String
    let observedAt: Double?
    let proposedAction: String
    let note: String

    init(
        player: String,
        opinionKey: String,
        scope: String,
        teamContext: String,
        currentStance: String,
        currentConfidence: String,
        wasExcluded: Bool,
        catalystType: String,
        whatChanged: String,
        rankDelta: Int? = nil,
        internalVsConsensusDelta: Int? = nil,
        source: String = "ios",
        observedAt: Double? = nil,
        proposedAction: String = "review_opinion",
        note: String = ""
    ) {
        self.player = player
        self.opinionKey = opinionKey
        self.scope = scope
        self.teamContext = teamContext
        self.currentStance = currentStance
        self.currentConfidence = currentConfidence
        self.wasExcluded = wasExcluded
        self.catalystType = catalystType
        self.whatChanged = whatChanged
        self.rankDelta = rankDelta
        self.internalVsConsensusDelta = internalVsConsensusDelta
        self.source = source
        self.observedAt = observedAt
        self.proposedAction = proposedAction
        self.note = note
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        player = try c.decodeIfPresent(String.self, forKey: .player) ?? ""
        opinionKey = try c.decodeIfPresent(String.self, forKey: .opinionKey) ?? player
        scope = try c.decodeIfPresent(String.self, forKey: .scope) ?? "redraft"
        teamContext = try c.decodeIfPresent(String.self, forKey: .teamContext) ?? "general"
        currentStance = try c.decodeIfPresent(String.self, forKey: .currentStance) ?? "neutral"
        currentConfidence = try c.decodeIfPresent(String.self, forKey: .currentConfidence) ?? "medium"
        wasExcluded = try c.decodeIfPresent(Bool.self, forKey: .wasExcluded) ?? false
        catalystType = try c.decodeIfPresent(String.self, forKey: .catalystType) ?? "role_change"
        whatChanged = try c.decodeIfPresent(String.self, forKey: .whatChanged) ?? ""
        rankDelta = try c.decodeIfPresent(Int.self, forKey: .rankDelta)
        internalVsConsensusDelta = try c.decodeIfPresent(Int.self, forKey: .internalVsConsensusDelta)
        source = try c.decodeIfPresent(String.self, forKey: .source) ?? "unspecified"
        observedAt = try c.decodeIfPresent(Double.self, forKey: .observedAt)
        proposedAction = try c.decodeIfPresent(String.self, forKey: .proposedAction) ?? "review_opinion"
        note = try c.decodeIfPresent(String.self, forKey: .note) ?? ""
    }
}

enum OpinionTriggerLocalEvaluator {
    /// Mirrors `player-opinions.js` `normPlayerKey` + `detectOpinionTriggers` for Sample Preview.
    static func normalizePlayerKey(_ name: String) -> String {
        let folded = name.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
        let strippedSuffix = folded.replacingOccurrences(
            of: #"\s+(jr|sr|ii|iii|iv)\.?$"#,
            with: "",
            options: .regularExpression
        )
        let strippedPunct = strippedSuffix.replacingOccurrences(
            of: #"[.'’`-]"#,
            with: "",
            options: .regularExpression
        )
        return strippedPunct
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func evaluate(
        opinions: [PlayerOpinion],
        catalysts: [OpinionCatalystInput],
        rankDeltaThreshold: Int = 15,
        nowMs: Double = Date().timeIntervalSince1970 * 1000.0
    ) -> OpinionTriggersResponse {
        var byPlayer: [String: [PlayerOpinion]] = [:]
        for op in opinions {
            byPlayer[normalizePlayerKey(op.player), default: []].append(op)
        }
        var items: [OpinionTriggerItem] = []
        for cat in catalysts {
            let trimmed = cat.player.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty, let matches = byPlayer[normalizePlayerKey(trimmed)] else { continue }
            let type = cat.type.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let isMaterialRankShift =
                (cat.rankDelta.map { abs($0) >= rankDeltaThreshold } ?? false) ||
                (cat.internalVsConsensusDelta.map { abs($0) >= rankDeltaThreshold } ?? false)
            if type == OpinionCatalystType.rankDivergence.rawValue && !isMaterialRankShift { continue }

            for op in matches {
                if let reqScope = cat.scope, !reqScope.isEmpty, reqScope.lowercased() != op.scope.lowercased() {
                    continue
                }
                let summary = cat.summary.trimmingCharacters(in: .whitespacesAndNewlines)
                let whatChanged: String
                if !summary.isEmpty {
                    whatChanged = summary
                } else if let delta = cat.rankDelta {
                    whatChanged = "Rank moved by \(delta > 0 ? "+\(delta)" : "\(delta)")."
                } else {
                    whatChanged = "\(type) catalyst reported."
                }
                items.append(OpinionTriggerItem(
                    player: op.player,
                    opinionKey: op.key,
                    scope: op.scope,
                    teamContext: op.teamContext,
                    currentStance: op.stance,
                    currentConfidence: op.confidence,
                    wasExcluded: op.excluded,
                    catalystType: type,
                    whatChanged: whatChanged,
                    rankDelta: cat.rankDelta,
                    internalVsConsensusDelta: cat.internalVsConsensusDelta,
                    source: cat.source ?? "ios-preview",
                    observedAt: cat.observedAt ?? nowMs,
                    proposedAction: "review_opinion",
                    note: op.excluded
                        ? "Player is marked excluded — verify whether this catalyst invalidates the exclusion."
                        : "Reassess stance/confidence based on new evidence; opinion will not auto-change."
                ))
            }
        }
        return OpinionTriggersResponse(generatedAt: nowMs, count: items.count, triggers: items)
    }
}
