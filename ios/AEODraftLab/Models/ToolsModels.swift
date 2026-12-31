import Foundation

struct ToolProvenance: Codable, Sendable {
    let snapshotAt: Double?
    let source: String?
    let readOnly: Bool?
    let assumptions: [String]?
}

// MARK: - /api/tools/league_snapshot
struct LeagueSnapshotToolResponse: Codable, Sendable {
    let tool: String
    let leagueId: String
    let provenance: ToolProvenance?
    let data: LeagueSnapshotData

    struct LeagueSnapshotData: Codable, Sendable {
        let profile: LeagueSafeProfile
        let coverage: CoverageLeagueEntry?
        let snapshot: LeagueSnapshotPayload?
        let hasRotoCurrent: Bool?
        let rotoCurrentFetchedAt: Double?
        let auctionResultsCount: Int?
    }

    struct LeagueSnapshotPayload: Codable, Sendable {
        let syncedAt: Double?
        let roster: [RosterPlayerRow]

        init(syncedAt: Double? = nil, roster: [RosterPlayerRow] = []) {
            self.syncedAt = syncedAt
            self.roster = roster
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            syncedAt = try c.decodeIfPresent(Double.self, forKey: .syncedAt)
            roster = try c.decodeIfPresent([RosterPlayerRow].self, forKey: .roster) ?? []
        }
    }

    struct LeagueSafeProfile: Codable, Sendable {
        let id: String
        let name: String
        let sport: String
        let platform: String
        let scoringMode: String?
        let leagueType: String?
        let draftType: String?
        let teams: Int?
        let irSlots: Int?
        let lineupPeriod: String?
        let seasonEndDate: String?
    }
}

struct RosterPlayerRow: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(playerKey ?? name)|\(rosterSlot)" }
    let playerKey: String?
    let name: String
    let pos: String
    let team: String
    let rosterSlot: String
    let injuryStatus: String
    let status: String
    let byeWeek: String?

    enum CodingKeys: String, CodingKey {
        case playerKey = "player_key"
        case name, pos, team, status
        case rosterSlot = "roster_slot"
        case injuryStatus = "injury_status"
        case byeWeek = "bye_week"
    }

    init(
        playerKey: String? = nil,
        name: String,
        pos: String = "",
        team: String = "",
        rosterSlot: String = "",
        injuryStatus: String = "",
        status: String = "",
        byeWeek: String? = nil
    ) {
        self.playerKey = playerKey
        self.name = name
        self.pos = pos
        self.team = team
        self.rosterSlot = rosterSlot
        self.injuryStatus = injuryStatus
        self.status = status
        self.byeWeek = byeWeek
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        playerKey = try c.decodeIfPresent(String.self, forKey: .playerKey)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
        team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
        rosterSlot = try c.decodeIfPresent(String.self, forKey: .rosterSlot) ?? ""
        injuryStatus = try c.decodeIfPresent(String.self, forKey: .injuryStatus) ?? ""
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? ""
        if let s = try? c.decodeIfPresent(String.self, forKey: .byeWeek) {
            byeWeek = s
        } else if let n = try? c.decodeIfPresent(Int.self, forKey: .byeWeek) {
            byeWeek = String(n)
        } else {
            byeWeek = nil
        }
    }

    var displayInjuryStatus: String {
        let raw = !injuryStatus.isEmpty ? injuryStatus : status
        let upper = raw.trimmingCharacters(in: .whitespaces).uppercased()
        if ["", "0", "1", "ACTIVE", "HEALTHY"].contains(upper) { return "" }
        return upper
    }

    var isBench: Bool {
        rosterSlot.uppercased() == "BN"
    }

    var isReserve: Bool {
        let upper = rosterSlot.uppercased()
        return ["IR", "IR+", "IL", "IL+", "LTIR", "NA", "TAXI"].contains(upper)
    }
}

// MARK: - /api/yahoo/pending-trades
struct PendingYahooTradesResponse: Codable, Sendable {
    let source: String?
    let verifiedLiveYahoo: Bool?
    let fetchedAt: String?
    let leagueKey: String?
    let leagueName: String?
    let keeper: KeeperAdviceSummary?
    let count: Int
    let offers: [PendingTradeOffer]
}

struct KeeperAdviceSummary: Codable, Sendable, Hashable {
    let costType: String?
    let maxKeepers: Int?
    let season: String?
    let notes: [String]

    init(costType: String? = nil, maxKeepers: Int? = nil, season: String? = nil, notes: [String] = []) {
        self.costType = costType
        self.maxKeepers = maxKeepers
        self.season = season
        self.notes = notes
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        costType = try c.decodeIfPresent(String.self, forKey: .costType)
        maxKeepers = try c.decodeIfPresent(Int.self, forKey: .maxKeepers)
        season = try c.decodeIfPresent(String.self, forKey: .season)
        notes = try c.decodeIfPresent([String].self, forKey: .notes) ?? []
    }
}

struct PlayerKeeperInfo: Codable, Sendable, Hashable {
    let cost: Double?
    let canKeep: Bool
    let yearsKept: Int?
    let why: String?
    let label: String

    init(cost: Double? = nil, canKeep: Bool, yearsKept: Int? = nil, why: String? = nil, label: String) {
        self.cost = cost
        self.canKeep = canKeep
        self.yearsKept = yearsKept
        self.why = why
        self.label = label
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        cost = try c.decodeIfPresent(Double.self, forKey: .cost)
        canKeep = try c.decodeIfPresent(Bool.self, forKey: .canKeep) ?? false
        yearsKept = try c.decodeIfPresent(Int.self, forKey: .yearsKept)
        why = try c.decodeIfPresent(String.self, forKey: .why)
        label = try c.decodeIfPresent(String.self, forKey: .label) ?? ""
    }
}

struct PendingTradeOffer: Codable, Sendable, Identifiable, Hashable {
    var id: String { transactionKey }
    let transactionKey: String
    let status: String
    let direction: String
    let partnerTeamName: String
    let proposedAt: String?
    let note: String
    let giving: [PendingTradePlayer]
    let receiving: [PendingTradePlayer]
    let containsDraftPicks: Bool
    let complete: Bool
}

struct PendingTradePlayer: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(key)|\(name)" }
    let key: String
    let name: String
    let position: String
    let keeper: PlayerKeeperInfo?

    init(key: String, name: String, position: String, keeper: PlayerKeeperInfo? = nil) {
        self.key = key
        self.name = name
        self.position = position
        self.keeper = keeper
    }
}

// MARK: - /api/inseason/reports & /api/inseason/tickets
struct WaiverReportSummary: Codable, Sendable, Identifiable, Hashable {
    let id: String
    let createdAt: Double?
    let week: Int?
    let window: String?
    let count: Int
    let top: String?

    init(id: String, createdAt: Double? = nil, week: Int? = nil, window: String? = nil, count: Int = 0, top: String? = nil) {
        self.id = id
        self.createdAt = createdAt
        self.week = week
        self.window = window
        self.count = count
        self.top = top
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        createdAt = try c.decodeIfPresent(Double.self, forKey: .createdAt)
        week = try c.decodeIfPresent(Int.self, forKey: .week)
        window = try c.decodeIfPresent(String.self, forKey: .window)
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
        top = try c.decodeIfPresent(String.self, forKey: .top)
    }
}

struct WaiverReportDetail: Codable, Sendable {
    let id: String
    let createdAt: Double?
    let week: Int?
    let planner: String?
    let keeper: KeeperAdviceSummary?
    let recommendations: [WaiverRecommendationRow]

    init(
        id: String,
        createdAt: Double? = nil,
        week: Int? = nil,
        planner: String? = nil,
        keeper: KeeperAdviceSummary? = nil,
        recommendations: [WaiverRecommendationRow] = []
    ) {
        self.id = id
        self.createdAt = createdAt
        self.week = week
        self.planner = planner
        self.keeper = keeper
        self.recommendations = recommendations
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? "latest"
        createdAt = try c.decodeIfPresent(Double.self, forKey: .createdAt)
        week = try c.decodeIfPresent(Int.self, forKey: .week)
        planner = try c.decodeIfPresent(String.self, forKey: .planner)
        keeper = try c.decodeIfPresent(KeeperAdviceSummary.self, forKey: .keeper)
        recommendations = try c.decodeIfPresent([WaiverRecommendationRow].self, forKey: .recommendations) ?? []
    }
}

struct WaiverRecommendationRow: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(name)|\(pos)|\(suggestedDrop ?? "")" }
    let name: String
    let pos: String
    let team: String
    let recommendedBid: Double?
    let usableGames: Int?
    let netGames: Int?
    let suggestedDrop: String?
    let verdict: String?
    let reason: String?
    let keeper: PlayerKeeperInfo?
    let dropKeeper: PlayerKeeperInfo?

    init(
        name: String,
        pos: String = "",
        team: String = "",
        recommendedBid: Double? = nil,
        usableGames: Int? = nil,
        netGames: Int? = nil,
        suggestedDrop: String? = nil,
        verdict: String? = nil,
        reason: String? = nil,
        keeper: PlayerKeeperInfo? = nil,
        dropKeeper: PlayerKeeperInfo? = nil
    ) {
        self.name = name
        self.pos = pos
        self.team = team
        self.recommendedBid = recommendedBid
        self.usableGames = usableGames
        self.netGames = netGames
        self.suggestedDrop = suggestedDrop
        self.verdict = verdict
        self.reason = reason
        self.keeper = keeper
        self.dropKeeper = dropKeeper
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
        team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
        recommendedBid = try c.decodeIfPresent(Double.self, forKey: .recommendedBid)
        usableGames = try c.decodeIfPresent(Int.self, forKey: .usableGames)
        netGames = try c.decodeIfPresent(Int.self, forKey: .netGames)
        suggestedDrop = try c.decodeIfPresent(String.self, forKey: .suggestedDrop)
        verdict = try c.decodeIfPresent(String.self, forKey: .verdict)
        reason = try c.decodeIfPresent(String.self, forKey: .reason)
        keeper = try c.decodeIfPresent(PlayerKeeperInfo.self, forKey: .keeper)
        dropKeeper = try c.decodeIfPresent(PlayerKeeperInfo.self, forKey: .dropKeeper)
    }
}

struct WaiverTicketSummary: Codable, Sendable, Identifiable, Hashable {
    let id: String
    let status: String
    let action: String
    let player: String
    let pos: String
    let team: String
    let suggestedDrop: String
    let recommendedBid: Double?
    let deadline: String

    init(
        id: String,
        status: String = "draft",
        action: String = "add",
        player: String,
        pos: String = "",
        team: String = "",
        suggestedDrop: String = "",
        recommendedBid: Double? = nil,
        deadline: String = ""
    ) {
        self.id = id
        self.status = status
        self.action = action
        self.player = player
        self.pos = pos
        self.team = team
        self.suggestedDrop = suggestedDrop
        self.recommendedBid = recommendedBid
        self.deadline = deadline
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "draft"
        action = try c.decodeIfPresent(String.self, forKey: .action) ?? "add"
        player = try c.decodeIfPresent(String.self, forKey: .player) ?? ""
        pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
        team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
        suggestedDrop = try c.decodeIfPresent(String.self, forKey: .suggestedDrop) ?? ""
        recommendedBid = try c.decodeIfPresent(Double.self, forKey: .recommendedBid)
        deadline = try c.decodeIfPresent(String.self, forKey: .deadline) ?? ""
    }

    var isActive: Bool {
        ["draft", "approved", "submitted"].contains(status.lowercased())
    }
}

// MARK: - /api/tools/category_gaps
struct CategoryGapsToolResponse: Codable, Sendable {
    let tool: String
    let leagueId: String
    let provenance: ToolProvenance?
    let data: CategoryGapsData

    struct CategoryGapsData: Codable, Sendable {
        let teamId: String
        let teamName: String
        let gaps: [CategoryGapRow]
        let closestOpportunities: [CategoryGapRow]
        let mostAtRisk: [CategoryGapRow]
    }

    struct CategoryGapRow: Codable, Sendable, Identifiable, Hashable {
        var id: String { key }
        let key: String
        let label: String
        let lowerBetter: Bool
        let myValue: Double?
        let myRank: Int?
        let myPoints: Double?
        let aheadTeam: TeamValueRef?
        let gapToAhead: Double?
        let pointsIfPassAhead: Double?
        let behindTeam: TeamValueRef?
        let cushionToBehind: Double?
        let pointsAtRiskFromBehind: Double?
    }

    struct TeamValueRef: Codable, Sendable, Hashable {
        let id: String
        let name: String
        let value: Double
    }
}

// MARK: - /api/tools/trade_partners
struct TradePartnersToolResponse: Codable, Sendable {
    let tool: String
    let leagueId: String
    let provenance: ToolProvenance?
    let data: TradePartnersData

    struct TradePartnersData: Codable, Sendable {
        let teamId: String
        let teamName: String
        let partners: [TradePartnerCandidate]
    }

    struct TradePartnerCandidate: Codable, Sendable, Identifiable, Hashable {
        var id: String { teamId }
        let teamId: String
        let teamName: String
        let score: Double
        let iGive: [CategoryEdge]
        let iNeed: [CategoryEdge]
    }

    struct CategoryEdge: Codable, Sendable, Identifiable, Hashable {
        var id: String { key }
        let key: String
        let label: String
        let myEdge: Double
        let theirEdge: Double
        let magnitude: Double
    }
}

// MARK: - /api/tools/auction_review
struct AuctionReviewToolResponse: Codable, Sendable {
    let tool: String
    let leagueId: String
    let provenance: ToolProvenance?
    let data: AuctionReviewData

    struct AuctionReviewData: Codable, Sendable {
        let teams: [AuctionTeamSummary]
        let bargains: [AuctionRow]
        let overpays: [AuctionRow]
        let totals: AuctionTotals
    }

    struct AuctionTeamSummary: Codable, Sendable, Identifiable, Hashable {
        var id: String { team }
        let team: String
        let players: Int
        let spent: Double
        let value: Double
        let surplus: Double
        let unvalued: Int
    }

    struct AuctionRow: Codable, Sendable, Identifiable, Hashable {
        var id: String { "\(team)|\(player)|\(cost)" }
        let team: String
        let player: String
        let cost: Double
        let value: Double?
        let surplus: Double?
    }

    struct AuctionTotals: Codable, Sendable {
        let players: Int
        let spent: Double
        let value: Double
        let unvalued: Int
    }
}
