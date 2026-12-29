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
        let hasRotoCurrent: Bool?
        let rotoCurrentFetchedAt: Double?
        let auctionResultsCount: Int?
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
