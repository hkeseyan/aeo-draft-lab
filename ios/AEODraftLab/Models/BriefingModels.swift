import Foundation

struct DailyBriefingResponse: Codable, Sendable {
    let generatedAt: Double?
    let coverage: BriefingCoverageOverview
    let waiverOutcomes: [BriefingWaiverOutcome]
    let newlyDropped: [BriefingDroppedPlayer]
    let actionItems: [BriefingActionItem]
    let advisories: [BriefingAdvisory]
    let uncertainty: [BriefingUncertainty]
    let textSummary: String

    struct BriefingCoverageOverview: Codable, Sendable {
        let total: Int
        let counts: CoverageCounts
    }

    init(
        generatedAt: Double?,
        coverage: BriefingCoverageOverview,
        waiverOutcomes: [BriefingWaiverOutcome],
        newlyDropped: [BriefingDroppedPlayer],
        actionItems: [BriefingActionItem],
        advisories: [BriefingAdvisory],
        uncertainty: [BriefingUncertainty],
        textSummary: String
    ) {
        self.generatedAt = generatedAt
        self.coverage = coverage
        self.waiverOutcomes = waiverOutcomes
        self.newlyDropped = newlyDropped
        self.actionItems = actionItems
        self.advisories = advisories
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
        uncertainty = try c.decodeIfPresent([BriefingUncertainty].self, forKey: .uncertainty) ?? []
        textSummary = try c.decodeIfPresent(String.self, forKey: .textSummary) ?? ""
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
}

struct SavedBriefingsIndexResponse: Codable, Sendable {
    let count: Int
    let entries: [SavedBriefingEntry]
}

struct SavedBriefingEntry: Codable, Sendable, Identifiable, Hashable {
    var id: String { date }
    let date: String
    let actionCount: Int?
    let savedAt: Double?
}
