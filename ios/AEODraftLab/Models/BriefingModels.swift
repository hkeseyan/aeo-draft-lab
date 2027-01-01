import Foundation

struct DailyBriefingResponse: Codable, Sendable {
    let generatedAt: Double?
    let coverage: BriefingCoverageOverview
    let waiverOutcomes: [BriefingWaiverOutcome]
    let newlyDropped: [BriefingDroppedPlayer]
    let actionItems: [BriefingActionItem]
    let advisories: [BriefingAdvisory]
    let opinionCatalysts: [BriefingOpinionCatalyst]
    let uncertainty: [BriefingUncertainty]
    let textSummary: String

    struct BriefingCoverageOverview: Codable, Sendable {
        let total: Int
        let counts: CoverageCounts
        let archivedCount: Int
        let archivedLeagues: [BriefingArchivedLeague]

        init(
            total: Int,
            counts: CoverageCounts,
            archivedCount: Int = 0,
            archivedLeagues: [BriefingArchivedLeague] = []
        ) {
            self.total = total
            self.counts = counts
            self.archivedCount = archivedCount
            self.archivedLeagues = archivedLeagues
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            total = try c.decodeIfPresent(Int.self, forKey: .total) ?? 0
            counts = try c.decodeIfPresent(CoverageCounts.self, forKey: .counts) ?? CoverageCounts()
            archivedCount = try c.decodeIfPresent(Int.self, forKey: .archivedCount) ?? 0
            archivedLeagues = try c.decodeIfPresent([BriefingArchivedLeague].self, forKey: .archivedLeagues) ?? []
        }
    }

    init(
        generatedAt: Double?,
        coverage: BriefingCoverageOverview,
        waiverOutcomes: [BriefingWaiverOutcome],
        newlyDropped: [BriefingDroppedPlayer],
        actionItems: [BriefingActionItem],
        advisories: [BriefingAdvisory],
        opinionCatalysts: [BriefingOpinionCatalyst] = [],
        uncertainty: [BriefingUncertainty],
        textSummary: String
    ) {
        self.generatedAt = generatedAt
        self.coverage = coverage
        self.waiverOutcomes = waiverOutcomes
        self.newlyDropped = newlyDropped
        self.actionItems = actionItems
        self.advisories = advisories
        self.opinionCatalysts = opinionCatalysts
        self.uncertainty = uncertainty
        self.textSummary = textSummary
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        generatedAt = try c.decodeIfPresent(Double.self, forKey: .generatedAt)
        coverage = try c.decodeIfPresent(BriefingCoverageOverview.self, forKey: .coverage)
            ?? BriefingCoverageOverview(total: 0, counts: CoverageCounts())
        waiverOutcomes = try c.decodeIfPresent([BriefingWaiverOutcome].self, forKey: .waiverOutcomes) ?? []
        newlyDropped = try c.decodeIfPresent([BriefingDroppedPlayer].self, forKey: .newlyDropped) ?? []
        actionItems = try c.decodeIfPresent([BriefingActionItem].self, forKey: .actionItems) ?? []
        advisories = try c.decodeIfPresent([BriefingAdvisory].self, forKey: .advisories) ?? []
        opinionCatalysts = try c.decodeIfPresent([BriefingOpinionCatalyst].self, forKey: .opinionCatalysts) ?? []
        uncertainty = try c.decodeIfPresent([BriefingUncertainty].self, forKey: .uncertainty) ?? []
        textSummary = try c.decodeIfPresent(String.self, forKey: .textSummary) ?? ""
    }
}

struct BriefingArchivedLeague: Codable, Sendable, Identifiable, Hashable {
    var id: String { leagueId }
    let leagueId: String
    let leagueName: String
}

struct BriefingOpinionCatalyst: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(sport)|\(player)|\(catalystType)|\(summary)|\(leagueName)" }
    let sport: String
    let player: String
    let stance: String
    let excluded: Bool
    let catalystType: String
    let summary: String
    let proposedAction: String
    let leagueName: String

    init(
        sport: String,
        player: String,
        stance: String = "neutral",
        excluded: Bool = false,
        catalystType: String = "usage_trend",
        summary: String,
        proposedAction: String = "review_opinion",
        leagueName: String = ""
    ) {
        self.sport = sport
        self.player = player
        self.stance = stance
        self.excluded = excluded
        self.catalystType = catalystType
        self.summary = summary
        self.proposedAction = proposedAction
        self.leagueName = leagueName
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        sport = try c.decodeIfPresent(String.self, forKey: .sport) ?? "nba"
        player = try c.decodeIfPresent(String.self, forKey: .player) ?? ""
        stance = try c.decodeIfPresent(String.self, forKey: .stance) ?? "neutral"
        excluded = try c.decodeIfPresent(Bool.self, forKey: .excluded) ?? false
        catalystType = try c.decodeIfPresent(String.self, forKey: .catalystType) ?? "usage_trend"
        summary = try c.decodeIfPresent(String.self, forKey: .summary) ?? ""
        proposedAction = try c.decodeIfPresent(String.self, forKey: .proposedAction) ?? "review_opinion"
        leagueName = try c.decodeIfPresent(String.self, forKey: .leagueName) ?? ""
    }
}

struct BriefingActionItem: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(leagueId)|\(code)|\(message)" }
    let leagueId: String
    let leagueName: String
    let sport: String?
    let status: CoverageStatus?
    let code: String
    let date: String?
    let urgencyTier: Int?
    let urgencyLabel: String?
    let lockLabel: String?
    let message: String
    let sourceSyncedAt: Double?

    init(
        leagueId: String,
        leagueName: String,
        sport: String? = nil,
        status: CoverageStatus? = nil,
        code: String,
        date: String? = nil,
        urgencyTier: Int? = nil,
        urgencyLabel: String? = nil,
        lockLabel: String? = nil,
        message: String,
        sourceSyncedAt: Double? = nil
    ) {
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.sport = sport
        self.status = status
        self.code = code
        self.date = date
        self.urgencyTier = urgencyTier
        self.urgencyLabel = urgencyLabel
        self.lockLabel = lockLabel
        self.message = message
        self.sourceSyncedAt = sourceSyncedAt
    }

    var badgeTitle: String {
        CoverageIssue(code: code, message: message).badgeTitle
    }

    var resolvedUrgency: (tier: Int, label: String) {
        if let tier = urgencyTier, let label = urgencyLabel, !label.isEmpty {
            return (tier, label)
        }
        let u = ActionUrgencyHelper.urgency(dateString: date, message: message)
        return (u.tier, u.label)
    }
}

struct BriefingAdvisory: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(leagueId)|\(code)|\(message)" }
    let leagueId: String
    let leagueName: String
    let sport: String?
    let code: String
    let message: String
}

struct BriefingUncertainty: Codable, Sendable, Identifiable, Hashable {
    var id: String { leagueId }
    let leagueId: String
    let leagueName: String
    let status: CoverageStatus
    let reasons: [String]
}

struct BriefingWaiverPlayer: Codable, Sendable, Hashable {
    let name: String
    let pos: String?
    let team: String?
}

struct BriefingWaiverOutcome: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(leagueId)|\(transactionKey ?? "")|\(timestamp ?? 0)|\(added.map(\.name).joined())" }
    let leagueId: String
    let leagueName: String
    let sport: String?
    let transactionKey: String?
    let timestamp: Double?
    let faabBid: Double?
    let mine: Bool
    let added: [BriefingWaiverPlayer]
    let dropped: [BriefingWaiverPlayer]

    enum CodingKeys: String, CodingKey {
        case leagueId, leagueName, sport, timestamp, mine, added, dropped
        case transactionKey = "transaction_key"
        case faabBid = "faab_bid"
    }

    init(
        leagueId: String,
        leagueName: String,
        sport: String? = nil,
        transactionKey: String? = nil,
        timestamp: Double? = nil,
        faabBid: Double? = nil,
        mine: Bool = false,
        added: [BriefingWaiverPlayer] = [],
        dropped: [BriefingWaiverPlayer] = []
    ) {
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.sport = sport
        self.transactionKey = transactionKey
        self.timestamp = timestamp
        self.faabBid = faabBid
        self.mine = mine
        self.added = added
        self.dropped = dropped
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        leagueId = try c.decodeIfPresent(String.self, forKey: .leagueId) ?? ""
        leagueName = try c.decodeIfPresent(String.self, forKey: .leagueName) ?? leagueId
        sport = try c.decodeIfPresent(String.self, forKey: .sport)
        transactionKey = try c.decodeIfPresent(String.self, forKey: .transactionKey)
        timestamp = try c.decodeIfPresent(Double.self, forKey: .timestamp)
        faabBid = try c.decodeIfPresent(Double.self, forKey: .faabBid)
        mine = try c.decodeIfPresent(Bool.self, forKey: .mine) ?? false
        added = try c.decodeIfPresent([BriefingWaiverPlayer].self, forKey: .added) ?? []
        dropped = try c.decodeIfPresent([BriefingWaiverPlayer].self, forKey: .dropped) ?? []
    }
}

struct BriefingDroppedPlayer: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(leagueId)|\(name)|\(timestamp ?? 0)" }
    let leagueId: String
    let leagueName: String
    let sport: String?
    let name: String
    let pos: String?
    let team: String?
    let timestamp: Double?
    let byMe: Bool?
    let clearDate: String?
    let waiverLocked: Bool?
    let clearLabel: String?

    init(
        leagueId: String,
        leagueName: String,
        sport: String? = nil,
        name: String,
        pos: String? = nil,
        team: String? = nil,
        timestamp: Double? = nil,
        byMe: Bool? = nil,
        clearDate: String? = nil,
        waiverLocked: Bool? = nil,
        clearLabel: String? = nil
    ) {
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.sport = sport
        self.name = name
        self.pos = pos
        self.team = team
        self.timestamp = timestamp
        self.byMe = byMe
        self.clearDate = clearDate
        self.waiverLocked = waiverLocked
        self.clearLabel = clearLabel
    }
}

struct SavedBriefingsIndexResponse: Codable, Sendable {
    let count: Int
    let entries: [SavedBriefingEntry]
}

struct BriefingSaveResponse: Codable, Sendable {
    let ok: Bool
    let date: String
    let written: Bool
    let briefing: DailyBriefingResponse?

    init(ok: Bool = true, date: String, written: Bool = true, briefing: DailyBriefingResponse? = nil) {
        self.ok = ok
        self.date = date
        self.written = written
        self.briefing = briefing
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? false
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        written = try c.decodeIfPresent(Bool.self, forKey: .written) ?? false
        briefing = try c.decodeIfPresent(DailyBriefingResponse.self, forKey: .briefing)
    }
}

struct SavedBriefingEntry: Codable, Sendable, Identifiable, Hashable {
    var id: String { date }
    let date: String
    let slot: String?
    let actionCount: Int?
    let savedAt: Double?

    init(date: String, slot: String? = nil, actionCount: Int? = nil, savedAt: Double? = nil) {
        self.date = date
        self.slot = slot
        self.actionCount = actionCount
        self.savedAt = savedAt
    }

    var displayLabel: String {
        if date.hasSuffix(":night") {
            return "\(date.dropLast(":night".count)) · Night"
        }
        if slot == "night" {
            return "\(date) · Night"
        }
        return date
    }
}

// MARK: - /api/injury-log (15-min Yahoo NBA/NHL injury transitions)
struct InjuryLogResponse: Codable, Sendable {
    let lastCheckAt: Double?
    let checks: Int?
    let changes: [InjuryChangeRecord]

    init(lastCheckAt: Double? = nil, checks: Int? = nil, changes: [InjuryChangeRecord] = []) {
        self.lastCheckAt = lastCheckAt
        self.checks = checks
        self.changes = changes
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        lastCheckAt = try c.decodeIfPresent(Double.self, forKey: .lastCheckAt)
        checks = try c.decodeIfPresent(Int.self, forKey: .checks)
        changes = try c.decodeIfPresent([InjuryChangeRecord].self, forKey: .changes) ?? []
    }

    func recentChanges(withinHours hours: Double = 24, nowMs: Double = Date().timeIntervalSince1970 * 1000.0) -> [InjuryChangeRecord] {
        let cutoff = nowMs - hours * 3600 * 1000.0
        return changes
            .filter { ($0.seenAt ?? 0) >= cutoff && $0.isStatusChange }
            .sorted { ($0.seenAt ?? 0) > ($1.seenAt ?? 0) }
    }
}

struct InjuryChangeRecord: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(sport)|\(player)|\(from)|\(to)|\(seenAt ?? 0)" }
    let sport: String
    let player: String
    let team: String
    let from: String
    let to: String
    let toNote: String?
    let seenAt: Double?

    private static let outStatuses: Set<String> = ["O", "OUT", "INJ", "IR", "IL", "IL+", "IR+", "OFS", "SUSP"]

    init(
        sport: String,
        player: String,
        team: String = "",
        from: String = "",
        to: String = "",
        toNote: String? = nil,
        seenAt: Double? = nil
    ) {
        self.sport = sport
        self.player = player
        self.team = team
        self.from = from
        self.to = to
        self.toNote = toNote
        self.seenAt = seenAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        sport = try c.decodeIfPresent(String.self, forKey: .sport) ?? ""
        player = try c.decodeIfPresent(String.self, forKey: .player) ?? ""
        team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
        from = try c.decodeIfPresent(String.self, forKey: .from) ?? ""
        to = try c.decodeIfPresent(String.self, forKey: .to) ?? ""
        toNote = try c.decodeIfPresent(String.self, forKey: .toNote)
        seenAt = try c.decodeIfPresent(Double.self, forKey: .seenAt)
    }

    var isStatusChange: Bool {
        from.trimmingCharacters(in: .whitespaces).uppercased() != to.trimmingCharacters(in: .whitespaces).uppercased()
    }

    var fromDisplay: String {
        let cleaned = from.trimmingCharacters(in: .whitespaces).uppercased()
        return cleaned.isEmpty ? "Healthy" : cleaned
    }

    var toDisplay: String {
        let cleaned = to.trimmingCharacters(in: .whitespaces).uppercased()
        return cleaned.isEmpty ? "Healthy" : cleaned
    }

    enum Severity: Sendable {
        case ruledOut
        case questionable
        case cleared
    }

    var severity: Severity {
        let toUpper = to.trimmingCharacters(in: .whitespaces).uppercased()
        if toUpper.isEmpty { return .cleared }
        if Self.outStatuses.contains(toUpper) { return .ruledOut }
        return .questionable
    }
}
