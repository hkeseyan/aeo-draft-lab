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
    let yearsExp: Int?

    enum CodingKeys: String, CodingKey {
        case playerKey = "player_key"
        case name, pos, team, status
        case rosterSlot = "roster_slot"
        case injuryStatus = "injury_status"
        case byeWeek = "bye_week"
        case yearsExp = "years_exp"
    }

    init(
        playerKey: String? = nil,
        name: String,
        pos: String = "",
        team: String = "",
        rosterSlot: String = "",
        injuryStatus: String = "",
        status: String = "",
        byeWeek: String? = nil,
        yearsExp: Int? = nil
    ) {
        self.playerKey = playerKey
        self.name = name
        self.pos = pos
        self.team = team
        self.rosterSlot = rosterSlot
        self.injuryStatus = injuryStatus
        self.status = status
        self.byeWeek = byeWeek
        self.yearsExp = yearsExp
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
        yearsExp = try c.decodeIfPresent(Int.self, forKey: .yearsExp)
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

    var isTaxi: Bool {
        rosterSlot.uppercased() == "TAXI"
    }

    var isReserve: Bool {
        let upper = rosterSlot.uppercased()
        return ["IR", "IR+", "IL", "IL+", "LTIR", "NA"].contains(upper)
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
    let roster: [KeeperRosterPlayer]?
    let valueFrom: ValueSource?
    let valueNote: String?
    let thisSeason: Bool

    struct ValueSource: Codable, Sendable, Hashable {
        let source: String
        let date: String
    }

    struct KeeperRosterPlayer: Codable, Sendable, Identifiable, Hashable {
        var id: String { "\(key)|\(name)" }
        let key: String
        let name: String
        let pos: String
        let keeper: PlayerKeeperInfo?

        init(key: String, name: String, pos: String = "", keeper: PlayerKeeperInfo? = nil) {
            self.key = key
            self.name = name
            self.pos = pos
            self.keeper = keeper
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            key = try c.decodeIfPresent(String.self, forKey: .key) ?? ""
            name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
            pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
            keeper = try c.decodeIfPresent(PlayerKeeperInfo.self, forKey: .keeper)
        }
    }

    init(
        costType: String? = nil,
        maxKeepers: Int? = nil,
        season: String? = nil,
        notes: [String] = [],
        roster: [KeeperRosterPlayer]? = nil,
        valueFrom: ValueSource? = nil,
        valueNote: String? = nil,
        thisSeason: Bool = false
    ) {
        self.costType = costType
        self.maxKeepers = maxKeepers
        self.season = season
        self.notes = notes
        self.roster = roster
        self.valueFrom = valueFrom
        self.valueNote = valueNote
        self.thisSeason = thisSeason
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        costType = try c.decodeIfPresent(String.self, forKey: .costType)
        maxKeepers = try c.decodeIfPresent(Int.self, forKey: .maxKeepers)
        season = try c.decodeIfPresent(String.self, forKey: .season)
        notes = try c.decodeIfPresent([String].self, forKey: .notes) ?? []
        roster = try c.decodeIfPresent([KeeperRosterPlayer].self, forKey: .roster)
        valueFrom = try c.decodeIfPresent(ValueSource.self, forKey: .valueFrom)
        valueNote = try c.decodeIfPresent(String.self, forKey: .valueNote)
        thisSeason = try c.decodeIfPresent(Bool.self, forKey: .thisSeason) ?? false
    }
}

struct PlayerKeeperInfo: Codable, Sendable, Hashable {
    let cost: Double?
    let canKeep: Bool
    let yearsKept: Int?
    let why: String?
    let label: String
    let value: Double?
    let next: Double?
    let later: Double?

    init(
        cost: Double? = nil,
        canKeep: Bool,
        yearsKept: Int? = nil,
        why: String? = nil,
        label: String,
        value: Double? = nil,
        next: Double? = nil,
        later: Double? = nil
    ) {
        self.cost = cost
        self.canKeep = canKeep
        self.yearsKept = yearsKept
        self.why = why
        self.label = label
        self.value = value
        self.next = next
        self.later = later
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        cost = try c.decodeIfPresent(Double.self, forKey: .cost)
        canKeep = try c.decodeIfPresent(Bool.self, forKey: .canKeep) ?? false
        yearsKept = try c.decodeIfPresent(Int.self, forKey: .yearsKept)
        why = try c.decodeIfPresent(String.self, forKey: .why)
        label = try c.decodeIfPresent(String.self, forKey: .label) ?? ""
        value = try c.decodeIfPresent(Double.self, forKey: .value)
        next = try c.decodeIfPresent(Double.self, forKey: .next)
        later = try c.decodeIfPresent(Double.self, forKey: .later)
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
    let now: Double?

    init(key: String, name: String, position: String, keeper: PlayerKeeperInfo? = nil, now: Double? = nil) {
        self.key = key
        self.name = name
        self.position = position
        self.keeper = keeper
        self.now = now
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        key = try c.decodeIfPresent(String.self, forKey: .key) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        position = try c.decodeIfPresent(String.self, forKey: .position) ?? ""
        keeper = try c.decodeIfPresent(PlayerKeeperInfo.self, forKey: .keeper)
        now = try c.decodeIfPresent(Double.self, forKey: .now)
    }
}

/// Pure deterministic keeper trade verdict & auction cost total calculator mirroring
/// `public/index.html` (`keeperTotals`, `keeperVerdict`, `keeperVerdictLine`) and `public/keeper-rules.js`.
enum KeeperTradeEvaluator {
    enum Stance: String, CaseIterable, Identifiable, Sendable {
        case contending
        case out
        var id: String { rawValue }
        var label: String { self == .contending ? "Contending" : "Out of it" }
        var nowWeight: Double { self == .contending ? 1.0 : 0.25 }
        var keepWeight: Double { 0.5 }
    }

    struct Verdict: Sendable, Equatable {
        let headline: String
        let compactPill: String?
        let netDelta: Double?
        let notes: [String]
        let usesThisSeason: Bool
    }

    /// Auction keeper cost totals per side (`Receive $14 (1/1 keepable) · Send $9 (1/1 keepable)`).
    /// Snake leagues return `nil` because rounds do not add up.
    static func auctionTotals(info: KeeperAdviceSummary?, offer: PendingTradeOffer) -> String? {
        guard info?.costType == "dollar" else { return nil }
        func sideText(_ list: [PendingTradePlayer]) -> String? {
            guard !list.isEmpty, list.allSatisfy({ $0.keeper != nil }) else { return nil }
            let keepable = list.filter { $0.keeper?.canKeep == true }
            let total = keepable.reduce(0.0) { $0 + ($1.keeper?.cost ?? 0) }
            return "$\(Int(total.rounded())) (\(keepable.count)/\(list.count) keepable)"
        }
        guard let rec = sideText(offer.receiving), let give = sideText(offer.giving) else { return nil }
        return "Keep all next season: receive \(rec) · send \(give)"
    }

    static func evaluate(info: KeeperAdviceSummary?, offer: PendingTradeOffer, stance: Stance = .contending) -> Verdict? {
        guard let info else { return nil }
        let dollars = info.costType == "dollar"

        if let valueNote = info.valueNote, !valueNote.isEmpty {
            return Verdict(
                headline: "Next season: can’t judge. \(valueNote)",
                compactPill: nil,
                netDelta: nil,
                notes: [],
                usesThisSeason: false
            )
        }
        guard let roster = info.roster, !roster.isEmpty, offer.complete else {
            return nil
        }

        func size(_ n: Double) -> String {
            let mag = Int(abs(n).rounded())
            if dollars { return "$\(mag)" }
            return "\(mag) round\(mag == 1 ? "" : "s")"
        }
        func signed(_ n: Double) -> String {
            let rounded = Int(n.rounded())
            if rounded > 0 { return "+\(size(Double(rounded)))" }
            if rounded < 0 { return "−\(size(Double(rounded)))" }
            return size(0)
        }
        func better(_ n: Double) -> String {
            let rounded = Int(n.rounded())
            if rounded > 0 { return "better for you by \(size(Double(rounded)))" }
            if rounded < 0 { return "worse for you by \(size(Double(rounded)))" }
            return "no change"
        }

        func bestSum(_ values: [Double], maxKeepers: Int?) -> Double {
            let positive = values.filter { $0 > 0 }.sorted(by: >)
            if let limit = maxKeepers, limit > 0 {
                return positive.prefix(limit).reduce(0, +)
            }
            return positive.reduce(0, +)
        }

        func keeperDelta(useNextOnly: Bool) -> (delta: Double?, unknown: [String]) {
            func worth(_ k: PlayerKeeperInfo?) -> Double? {
                guard let k else { return nil }
                if !k.canKeep { return 0 }
                if useNextOnly, let nextVal = k.next { return nextVal }
                return k.value
            }
            let unknown = (offer.giving + offer.receiving).compactMap { p -> String? in
                worth(p.keeper) == nil ? p.name : nil
            }
            if !unknown.isEmpty { return (nil, unknown) }
            let before = bestSum(roster.map { worth($0.keeper) ?? 0 }, maxKeepers: info.maxKeepers)
            let goneKeys = Set(offer.giving.map(\.key))
            let afterValues = roster.filter { !goneKeys.contains($0.key) }.map { worth($0.keeper) ?? 0 }
                + offer.receiving.map { worth($0.keeper) ?? 0 }
            let after = bestSum(afterValues, maxKeepers: info.maxKeepers)
            return (after - before, [])
        }

        var notes: [String] = []
        let main = keeperDelta(useNextOnly: false)
        guard let keepDelta = main.delta else {
            return Verdict(
                headline: "Next season: can’t judge, no value for \(main.unknown.joined(separator: ", ")).",
                compactPill: nil,
                netDelta: nil,
                notes: info.valueFrom.map { ["From \($0.source) (\($0.date))."] } ?? [],
                usesThisSeason: false
            )
        }

        let headline: String
        let compactPill: String
        let netDelta: Double
        var usesThisSeason = false

        if info.thisSeason {
            let missingNow = (offer.giving + offer.receiving).filter { $0.now == nil }.map(\.name)
            if missingNow.isEmpty {
                usesThisSeason = true
                let seasonGain = offer.receiving.compactMap(\.now).reduce(0, +) - offer.giving.compactMap(\.now).reduce(0, +)
                let weighted = (stance.nowWeight * seasonGain + stance.keepWeight * keepDelta).rounded()
                let nowShare = stance == .contending ? "" : " (quarter)"
                headline = "Overall: \(better(weighted)). This season \(signed(seasonGain))\(nowShare), keeping \(signed(keepDelta)) (half)."
                compactPill = "\(signed(weighted)) overall"
                netDelta = weighted
            } else {
                headline = "Next season: \(better(keepDelta)) of keeper value."
                compactPill = "\(signed(keepDelta)) keeper"
                netDelta = keepDelta
                notes.append("This season isn’t counted: no rank for \(missingNow.joined(separator: ", ")).")
            }
        } else {
            headline = "Next season: \(better(keepDelta)) of keeper value."
            compactPill = "\(signed(keepDelta)) keeper"
            netDelta = keepDelta
        }

        // Flag if the keeping verdict flips when considering only next season vs. year-after-next.
        let firstYear = keeperDelta(useNextOnly: true)
        if let firstDelta = firstYear.delta {
            let s1 = firstDelta > 0 ? 1 : (firstDelta < 0 ? -1 : 0)
            let s2 = keepDelta > 0 ? 1 : (keepDelta < 0 ? -1 : 0)
            if s1 != s2 {
                notes.append("The keeping side turns on the season after next.")
            }
        }
        if (offer.giving + offer.receiving).contains(where: { $0.keeper?.later != nil }) {
            notes.append("Keeping includes the season after, at a small weight.")
        }
        if let vf = info.valueFrom {
            notes.append("From \(vf.source) (\(vf.date)).")
        }

        return Verdict(
            headline: headline,
            compactPill: compactPill,
            netDelta: netDelta,
            notes: notes,
            usesThisSeason: usesThisSeason
        )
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

    struct ChecklistTransition: Sendable, Equatable, Identifiable {
        var id: String { targetStatus }
        let label: String
        let targetStatus: String
        let isDestructive: Bool
    }

    /// Private Draft Lab ticket workflow transitions (never writes to Yahoo/Sleeper/Fantrax).
    var nextChecklistActions: [ChecklistTransition] {
        switch status.lowercased() {
        case "draft":
            return [
                ChecklistTransition(label: "Approve", targetStatus: "approved", isDestructive: false),
                ChecklistTransition(label: "Cancel", targetStatus: "cancelled", isDestructive: true),
            ]
        case "approved":
            return [
                ChecklistTransition(label: "Mark Submitted", targetStatus: "submitted", isDestructive: false),
                ChecklistTransition(label: "Cancel", targetStatus: "cancelled", isDestructive: true),
            ]
        case "submitted":
            return [
                ChecklistTransition(label: "Won / Verified", targetStatus: "verified", isDestructive: false),
                ChecklistTransition(label: "Not Won", targetStatus: "not_won", isDestructive: true),
            ]
        default:
            return []
        }
    }
}

struct WaiverTicketDraft: Encodable, Sendable {
    let status: String
    let action: String
    let player: String
    let pos: String
    let team: String
    let suggestedDrop: String
    let recommendedBid: Double?
    let rationale: String
}

// MARK: - /api/my-prices & /api/ros-ranks (Private Keeper Valuation Inputs)
struct MyPricesResponse: Codable, Sendable {
    let updatedAt: String?
    let text: String
    let prices: [String: [Double]]

    init(updatedAt: String? = nil, text: String = "", prices: [String: [Double]] = [:]) {
        self.updatedAt = updatedAt
        self.text = text
        self.prices = prices
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt)
        text = try c.decodeIfPresent(String.self, forKey: .text) ?? ""
        prices = try c.decodeIfPresent([String: [Double]].self, forKey: .prices) ?? [:]
    }
}

struct ROSRanksSummaryResponse: Codable, Sendable {
    let source: String?
    let scope: String?
    let updatedAt: String?
    let count: Int
    let top: [String]

    init(source: String? = nil, scope: String? = nil, updatedAt: String? = nil, count: Int = 0, top: [String] = []) {
        self.source = source
        self.scope = scope
        self.updatedAt = updatedAt
        self.count = count
        self.top = top
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        source = try c.decodeIfPresent(String.self, forKey: .source)
        scope = try c.decodeIfPresent(String.self, forKey: .scope)
        updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt)
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
        top = try c.decodeIfPresent([String].self, forKey: .top) ?? []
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

// MARK: - /api/inseason/guillotine-history (Guillotine FAAB Market Reconstruction)
struct GuillotineHistoryResponse: Codable, Sendable {
    let leagueId: String
    let leagueName: String
    let leagueKey: String
    let season: String
    let startingBudget: Double
    let initialTeams: Int
    let startingMarketCash: Double
    let eliminationsDetected: Int
    let teamsRemaining: Int
    let totalFaabBids: Int
    let totalFaabSpent: Double
    let cumulativeDeadBudget: Double
    let survivingMarketCashFinal: Double
    let byPhase: [String: GuillotineGroupSummary]
    let byPosition: [String: GuillotineGroupSummary]
    let waves: [GuillotineWaveEntry]
    let teamBudgets: [GuillotineTeamBudget]
    let bids: [GuillotineContextualBid]

    init(
        leagueId: String = "",
        leagueName: String = "",
        leagueKey: String = "",
        season: String = "",
        startingBudget: Double = 1000,
        initialTeams: Int = 0,
        startingMarketCash: Double = 0,
        eliminationsDetected: Int = 0,
        teamsRemaining: Int = 0,
        totalFaabBids: Int = 0,
        totalFaabSpent: Double = 0,
        cumulativeDeadBudget: Double = 0,
        survivingMarketCashFinal: Double = 0,
        byPhase: [String: GuillotineGroupSummary] = [:],
        byPosition: [String: GuillotineGroupSummary] = [:],
        waves: [GuillotineWaveEntry] = [],
        teamBudgets: [GuillotineTeamBudget] = [],
        bids: [GuillotineContextualBid] = []
    ) {
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.leagueKey = leagueKey
        self.season = season
        self.startingBudget = startingBudget
        self.initialTeams = initialTeams
        self.startingMarketCash = startingMarketCash
        self.eliminationsDetected = eliminationsDetected
        self.teamsRemaining = teamsRemaining
        self.totalFaabBids = totalFaabBids
        self.totalFaabSpent = totalFaabSpent
        self.cumulativeDeadBudget = cumulativeDeadBudget
        self.survivingMarketCashFinal = survivingMarketCashFinal
        self.byPhase = byPhase
        self.byPosition = byPosition
        self.waves = waves
        self.teamBudgets = teamBudgets
        self.bids = bids
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        leagueId = try c.decodeIfPresent(String.self, forKey: .leagueId) ?? ""
        leagueName = try c.decodeIfPresent(String.self, forKey: .leagueName) ?? ""
        leagueKey = try c.decodeIfPresent(String.self, forKey: .leagueKey) ?? ""
        season = try c.decodeIfPresent(String.self, forKey: .season) ?? ""
        startingBudget = try c.decodeIfPresent(Double.self, forKey: .startingBudget) ?? 1000
        initialTeams = try c.decodeIfPresent(Int.self, forKey: .initialTeams) ?? 0
        startingMarketCash = try c.decodeIfPresent(Double.self, forKey: .startingMarketCash) ?? 0
        eliminationsDetected = try c.decodeIfPresent(Int.self, forKey: .eliminationsDetected) ?? 0
        teamsRemaining = try c.decodeIfPresent(Int.self, forKey: .teamsRemaining) ?? 0
        totalFaabBids = try c.decodeIfPresent(Int.self, forKey: .totalFaabBids) ?? 0
        totalFaabSpent = try c.decodeIfPresent(Double.self, forKey: .totalFaabSpent) ?? 0
        cumulativeDeadBudget = try c.decodeIfPresent(Double.self, forKey: .cumulativeDeadBudget) ?? 0
        survivingMarketCashFinal = try c.decodeIfPresent(Double.self, forKey: .survivingMarketCashFinal) ?? 0
        byPhase = try c.decodeIfPresent([String: GuillotineGroupSummary].self, forKey: .byPhase) ?? [:]
        byPosition = try c.decodeIfPresent([String: GuillotineGroupSummary].self, forKey: .byPosition) ?? [:]
        waves = try c.decodeIfPresent([GuillotineWaveEntry].self, forKey: .waves) ?? []
        teamBudgets = try c.decodeIfPresent([GuillotineTeamBudget].self, forKey: .teamBudgets) ?? []
        bids = try c.decodeIfPresent([GuillotineContextualBid].self, forKey: .bids) ?? []
    }

    var orderedPhases: [(key: String, label: String, summary: GuillotineGroupSummary)] {
        [("early", "Early"), ("middle", "Middle"), ("late", "Late")].compactMap { pair in
            guard let summary = byPhase[pair.0], summary.count > 0 else { return nil }
            return (pair.0, pair.1, summary)
        }
    }

    var orderedPositions: [(pos: String, summary: GuillotineGroupSummary)] {
        byPosition
            .filter { $0.value.count > 0 }
            .sorted { lhs, rhs in
                if lhs.value.count != rhs.value.count { return lhs.value.count > rhs.value.count }
                return lhs.value.medianBid > rhs.value.medianBid
            }
            .map { ($0.key, $0.value) }
    }
}

struct GuillotineGroupSummary: Codable, Sendable, Hashable {
    let count: Int
    let medianBid: Double
    let meanBid: Double
    let maxBid: Double
    let medianPctWinnerBudget: Double
    let medianPctMarketCash: Double
    let avgTeamsAlive: Double
    let avgMarketCash: Double

    init(
        count: Int = 0,
        medianBid: Double = 0,
        meanBid: Double = 0,
        maxBid: Double = 0,
        medianPctWinnerBudget: Double = 0,
        medianPctMarketCash: Double = 0,
        avgTeamsAlive: Double = 0,
        avgMarketCash: Double = 0
    ) {
        self.count = count
        self.medianBid = medianBid
        self.meanBid = meanBid
        self.maxBid = maxBid
        self.medianPctWinnerBudget = medianPctWinnerBudget
        self.medianPctMarketCash = medianPctMarketCash
        self.avgTeamsAlive = avgTeamsAlive
        self.avgMarketCash = avgMarketCash
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
        medianBid = try c.decodeIfPresent(Double.self, forKey: .medianBid) ?? 0
        meanBid = try c.decodeIfPresent(Double.self, forKey: .meanBid) ?? 0
        maxBid = try c.decodeIfPresent(Double.self, forKey: .maxBid) ?? 0
        medianPctWinnerBudget = try c.decodeIfPresent(Double.self, forKey: .medianPctWinnerBudget) ?? 0
        medianPctMarketCash = try c.decodeIfPresent(Double.self, forKey: .medianPctMarketCash) ?? 0
        avgTeamsAlive = try c.decodeIfPresent(Double.self, forKey: .avgTeamsAlive) ?? 0
        avgMarketCash = try c.decodeIfPresent(Double.self, forKey: .avgMarketCash) ?? 0
    }
}

struct GuillotineWaveEntry: Codable, Sendable, Identifiable, Hashable {
    var id: String { "\(wave)|\(eliminatedTeam)" }
    let wave: Int
    let date: String
    let eliminatedTeam: String
    let droppedCount: Int
    let deadBudgetRemoved: Double
    let teamsAliveAfter: Int
    let survivingMarketCashAfter: Double

    init(
        wave: Int,
        date: String,
        eliminatedTeam: String,
        droppedCount: Int,
        deadBudgetRemoved: Double,
        teamsAliveAfter: Int,
        survivingMarketCashAfter: Double
    ) {
        self.wave = wave
        self.date = date
        self.eliminatedTeam = eliminatedTeam
        self.droppedCount = droppedCount
        self.deadBudgetRemoved = deadBudgetRemoved
        self.teamsAliveAfter = teamsAliveAfter
        self.survivingMarketCashAfter = survivingMarketCashAfter
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        wave = try c.decodeIfPresent(Int.self, forKey: .wave) ?? 0
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        eliminatedTeam = try c.decodeIfPresent(String.self, forKey: .eliminatedTeam) ?? ""
        droppedCount = try c.decodeIfPresent(Int.self, forKey: .droppedCount) ?? 0
        deadBudgetRemoved = try c.decodeIfPresent(Double.self, forKey: .deadBudgetRemoved) ?? 0
        teamsAliveAfter = try c.decodeIfPresent(Int.self, forKey: .teamsAliveAfter) ?? 0
        survivingMarketCashAfter = try c.decodeIfPresent(Double.self, forKey: .survivingMarketCashAfter) ?? 0
    }
}

struct GuillotineTeamBudget: Codable, Sendable, Identifiable, Hashable {
    var id: String { teamKey }
    let teamKey: String
    let startingBudget: Double
    let totalSpent: Double
    let remainingBudget: Double
    let status: String
    let eliminatedDate: String?
    let deadBudgetLost: Double

    init(
        teamKey: String,
        startingBudget: Double = 1000,
        totalSpent: Double = 0,
        remainingBudget: Double = 0,
        status: String = "alive",
        eliminatedDate: String? = nil,
        deadBudgetLost: Double = 0
    ) {
        self.teamKey = teamKey
        self.startingBudget = startingBudget
        self.totalSpent = totalSpent
        self.remainingBudget = remainingBudget
        self.status = status
        self.eliminatedDate = eliminatedDate
        self.deadBudgetLost = deadBudgetLost
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        teamKey = try c.decodeIfPresent(String.self, forKey: .teamKey) ?? ""
        startingBudget = try c.decodeIfPresent(Double.self, forKey: .startingBudget) ?? 1000
        totalSpent = try c.decodeIfPresent(Double.self, forKey: .totalSpent) ?? 0
        remainingBudget = try c.decodeIfPresent(Double.self, forKey: .remainingBudget) ?? 0
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "alive"
        eliminatedDate = try c.decodeIfPresent(String.self, forKey: .eliminatedDate)
        deadBudgetLost = try c.decodeIfPresent(Double.self, forKey: .deadBudgetLost) ?? 0
    }
}

struct GuillotineContextualBid: Codable, Sendable, Identifiable, Hashable {
    var id: String {
        if !transactionKey.isEmpty { return transactionKey }
        return "\(date)|\(player)|\(faabBid)|\(timestamp)"
    }
    let transactionKey: String
    let date: String
    let timestamp: Double
    let waveIndex: Int
    let seasonPhase: String
    let teamsAlive: Int
    let player: String
    let pos: String
    let nflTeam: String
    let winnerTeamKey: String
    let faabBid: Double
    let winnerBudgetBefore: Double?
    let winnerBudgetAfter: Double?
    let pctOfWinnerBudget: Double?
    let totalMarketCashBefore: Double
    let avgSurvivingBudget: Double
    let medianSurvivingBudget: Double
    let maxSurvivingBudget: Double
    let pctOfMarketCash: Double?
    let cumulativeDeadBudget: Double
    let dropped: [String]

    enum CodingKeys: String, CodingKey {
        case transactionKey = "transaction_key"
        case date, timestamp, waveIndex, seasonPhase, teamsAlive, player, pos, nflTeam
        case winnerTeamKey, faabBid, winnerBudgetBefore, winnerBudgetAfter
        case pctOfWinnerBudget, totalMarketCashBefore, avgSurvivingBudget
        case medianSurvivingBudget, maxSurvivingBudget, pctOfMarketCash
        case cumulativeDeadBudget, dropped
    }

    init(
        transactionKey: String = "",
        date: String = "",
        timestamp: Double = 0,
        waveIndex: Int = 0,
        seasonPhase: String = "early",
        teamsAlive: Int = 0,
        player: String,
        pos: String = "",
        nflTeam: String = "",
        winnerTeamKey: String = "",
        faabBid: Double,
        winnerBudgetBefore: Double? = nil,
        winnerBudgetAfter: Double? = nil,
        pctOfWinnerBudget: Double? = nil,
        totalMarketCashBefore: Double = 0,
        avgSurvivingBudget: Double = 0,
        medianSurvivingBudget: Double = 0,
        maxSurvivingBudget: Double = 0,
        pctOfMarketCash: Double? = nil,
        cumulativeDeadBudget: Double = 0,
        dropped: [String] = []
    ) {
        self.transactionKey = transactionKey
        self.date = date
        self.timestamp = timestamp
        self.waveIndex = waveIndex
        self.seasonPhase = seasonPhase
        self.teamsAlive = teamsAlive
        self.player = player
        self.pos = pos
        self.nflTeam = nflTeam
        self.winnerTeamKey = winnerTeamKey
        self.faabBid = faabBid
        self.winnerBudgetBefore = winnerBudgetBefore
        self.winnerBudgetAfter = winnerBudgetAfter
        self.pctOfWinnerBudget = pctOfWinnerBudget
        self.totalMarketCashBefore = totalMarketCashBefore
        self.avgSurvivingBudget = avgSurvivingBudget
        self.medianSurvivingBudget = medianSurvivingBudget
        self.maxSurvivingBudget = maxSurvivingBudget
        self.pctOfMarketCash = pctOfMarketCash
        self.cumulativeDeadBudget = cumulativeDeadBudget
        self.dropped = dropped
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        transactionKey = try c.decodeIfPresent(String.self, forKey: .transactionKey) ?? ""
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        timestamp = try c.decodeIfPresent(Double.self, forKey: .timestamp) ?? 0
        waveIndex = try c.decodeIfPresent(Int.self, forKey: .waveIndex) ?? 0
        seasonPhase = try c.decodeIfPresent(String.self, forKey: .seasonPhase) ?? "early"
        teamsAlive = try c.decodeIfPresent(Int.self, forKey: .teamsAlive) ?? 0
        player = try c.decodeIfPresent(String.self, forKey: .player) ?? ""
        pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
        nflTeam = try c.decodeIfPresent(String.self, forKey: .nflTeam) ?? ""
        winnerTeamKey = try c.decodeIfPresent(String.self, forKey: .winnerTeamKey) ?? ""
        faabBid = try c.decodeIfPresent(Double.self, forKey: .faabBid) ?? 0
        winnerBudgetBefore = try c.decodeIfPresent(Double.self, forKey: .winnerBudgetBefore)
        winnerBudgetAfter = try c.decodeIfPresent(Double.self, forKey: .winnerBudgetAfter)
        pctOfWinnerBudget = try c.decodeIfPresent(Double.self, forKey: .pctOfWinnerBudget)
        totalMarketCashBefore = try c.decodeIfPresent(Double.self, forKey: .totalMarketCashBefore) ?? 0
        avgSurvivingBudget = try c.decodeIfPresent(Double.self, forKey: .avgSurvivingBudget) ?? 0
        medianSurvivingBudget = try c.decodeIfPresent(Double.self, forKey: .medianSurvivingBudget) ?? 0
        maxSurvivingBudget = try c.decodeIfPresent(Double.self, forKey: .maxSurvivingBudget) ?? 0
        pctOfMarketCash = try c.decodeIfPresent(Double.self, forKey: .pctOfMarketCash)
        cumulativeDeadBudget = try c.decodeIfPresent(Double.self, forKey: .cumulativeDeadBudget) ?? 0
        dropped = try c.decodeIfPresent([String].self, forKey: .dropped) ?? []
    }
}

// MARK: - /api/roto-current & Deterministic Roto Progression ("Normalized on Me")
struct RotoCurrentResponse: Codable, Sendable {
    let key: String?
    let source: String?
    let fetchedAt: String?
    let teams: [RotoCurrentTeam]

    init(key: String? = nil, source: String? = nil, fetchedAt: String? = nil, teams: [RotoCurrentTeam] = []) {
        self.key = key
        self.source = source
        self.fetchedAt = fetchedAt
        self.teams = teams
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        key = try c.decodeIfPresent(String.self, forKey: .key)
        source = try c.decodeIfPresent(String.self, forKey: .source)
        fetchedAt = try c.decodeIfPresent(String.self, forKey: .fetchedAt)
        teams = try c.decodeIfPresent([RotoCurrentTeam].self, forKey: .teams) ?? []
    }
}

struct RotoCurrentTeam: Codable, Sendable, Identifiable, Hashable {
    let id: String
    let name: String
    let mine: Bool
    let values: [String: Double]

    init(id: String, name: String, mine: Bool = false, values: [String: Double] = [:]) {
        self.id = id
        self.name = name
        self.mine = mine
        self.values = values
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        mine = try c.decodeIfPresent(Bool.self, forKey: .mine) ?? false
        let rawMap = try c.decodeIfPresent([String: Double?].self, forKey: .values) ?? [:]
        var clean: [String: Double] = [:]
        for (k, v) in rawMap {
            if let num = v, num.isFinite {
                clean[k] = num
            }
        }
        values = clean
    }

    func value(forKey key: String) -> Double? {
        if let exact = values[key] { return exact }
        let target = key.uppercased()
        return values.first(where: { $0.key.uppercased() == target })?.value
    }
}

struct RotoStandingRow: Sendable, Identifiable, Hashable {
    let id: String
    let name: String
    let mine: Bool
    let rank: Int
    let points: Double
}

struct RotoNormalizedCategoryRow: Sendable, Identifiable, Hashable {
    enum Tier: Sendable, Hashable {
        case contested
        case strong
        case lagging
        case neutral
    }

    var id: String { key }
    let key: String
    let label: String
    let lowerBetter: Bool
    let isRatio: Bool
    let myValue: Double?
    let myRank: Int?
    let myPoints: Double?
    let leagueAvg: Double?
    let deltaVsAvg: Double?
    let gapToAhead: Double?
    let aheadTeamName: String?
    let pointsIfPassAhead: Double?
    let cushionToBehind: Double?
    let behindTeamName: String?
    let pointsAtRiskFromBehind: Double?
    let tier: Tier

    var formattedMyValue: String { Self.formatStat(key: key, isRatio: isRatio, value: myValue) }
    var formattedLeagueAvg: String { Self.formatStat(key: key, isRatio: isRatio, value: leagueAvg) }

    var formattedDeltaVsAvg: String {
        guard let d = deltaVsAvg else { return "—" }
        let sign = d > 0 ? "+" : ""
        if isRatio {
            if key.uppercased() == "GAA" { return String(format: "%@%.2f", sign, d) }
            return String(format: "%@%.3f", sign, d)
        }
        if abs(d) >= 100 { return String(format: "%@%.0f", sign, d) }
        return String(format: "%@%.1f", sign, d)
    }

    static func isRateCategory(_ key: String) -> Bool {
        let u = key.uppercased()
        return u.contains("%") || u == "GAA"
    }

    static func formatStat(key: String, isRatio: Bool, value: Double?) -> String {
        guard let v = value else { return "—" }
        let u = key.uppercased()
        if u == "GAA" { return String(format: "%.2f", v) }
        if isRatio || u.contains("%") { return String(format: "%.3f", v) }
        if v.rounded() == v { return String(Int(v)) }
        return String(format: "%.1f", v)
    }
}

struct RotoProgressionSummary: Sendable {
    let teamId: String
    let teamName: String
    let rank: Int
    let totalTeams: Int
    let points: Double
    let leagueAvgPoints: Double
    let pointsDeltaVsAvg: Double
    let teamAhead: RotoStandingRow?
    let pointsBehindAhead: Double?
    let teamBehind: RotoStandingRow?
    let pointsAheadOfBehind: Double?
    let standings: [RotoStandingRow]
    let categories: [RotoNormalizedCategoryRow]
    let daysRemaining: Int?
    let pacingLabel: String?
    let fetchedAt: String?

    /// Pure, deterministic standings + "Normalized on Me" computation mirroring
    /// `public/roto-forecast.js` (`standings`) and `public/roto-progression.js` (`normalizeToTeam`).
    static func compute(
        rotoCurrent: RotoCurrentResponse,
        categoryGaps: CategoryGapsToolResponse?,
        seasonEndDate: String? = nil,
        ignoreIdleSwaps: Bool = false,
        referenceDate: Date = Date()
    ) -> RotoProgressionSummary? {
        let teams = rotoCurrent.teams
        guard !teams.isEmpty else { return nil }

        let gapRows = categoryGaps?.data.gaps ?? []
        let categorySpecs: [(key: String, label: String, lowerBetter: Bool)]
        if !gapRows.isEmpty {
            categorySpecs = gapRows.map { ($0.key, $0.label, $0.lowerBetter) }
        } else {
            let discoveredKeys = Array(Set(teams.flatMap { $0.values.keys })).sorted()
            guard !discoveredKeys.isEmpty else { return nil }
            categorySpecs = discoveredKeys.map { k in
                let lower = ["TO", "TOV", "GAA"].contains(k.uppercased())
                return (k, k, lower)
            }
        }

        let eps = 1e-8
        var catPointsByTeam: [String: [String: Double]] = [:]
        var catRanksByTeam: [String: [String: Int]] = [:]

        for spec in categorySpecs {
            let valid: [(team: RotoCurrentTeam, val: Double)] = teams.compactMap { t in
                guard let v = t.value(forKey: spec.key) else { return nil }
                return (t, v)
            }
            for item in valid {
                let better = valid.filter { other in
                    spec.lowerBetter ? (other.val < item.val - eps) : (other.val > item.val + eps)
                }.count
                let tied = valid.filter { abs($0.val - item.val) < eps }.count
                catRanksByTeam[item.team.id, default: [:]][spec.key] = better + 1
                catPointsByTeam[item.team.id, default: [:]][spec.key] =
                    Double(valid.count - better) - Double(tied - 1) / 2.0
            }
        }

        var scored: [(team: RotoCurrentTeam, points: Double)] = teams.map { t in
            let pts = categorySpecs.compactMap { catPointsByTeam[t.id]?[$0.key] }.reduce(0, +)
            return (t, pts)
        }
        scored.sort { lhs, rhs in
            if abs(lhs.points - rhs.points) > eps { return lhs.points > rhs.points }
            return lhs.team.name.localizedCaseInsensitiveCompare(rhs.team.name) == .orderedAscending
        }

        let standings: [RotoStandingRow] = scored.map { item in
            let rank = 1 + scored.filter { $0.points > item.points + eps }.count
            return RotoStandingRow(
                id: item.team.id,
                name: item.team.name,
                mine: item.team.mine,
                rank: rank,
                points: item.points
            )
        }

        let targetTeamId = categoryGaps?.data.teamId
        guard let myIndex = standings.firstIndex(where: { row in
            if let targetTeamId, !targetTeamId.isEmpty {
                return row.id == targetTeamId || row.mine
            }
            return row.mine
        }) else { return nil }

        let myRow = standings[myIndex]
        let myTeam = teams.first(where: { $0.id == myRow.id }) ?? teams[0]
        let avgPts = standings.map(\.points).reduce(0, +) / Double(standings.count)

        let ahead = myIndex > 0 ? standings[myIndex - 1] : nil
        let behind = myIndex + 1 < standings.count ? standings[myIndex + 1] : nil

        let gapByKey = Dictionary(uniqueKeysWithValues: gapRows.map { ($0.key.uppercased(), $0) })
        let oppKeys = Set((categoryGaps?.data.closestOpportunities ?? []).map { $0.key.uppercased() })
        let riskKeys = Set((categoryGaps?.data.mostAtRisk ?? []).map { $0.key.uppercased() })

        let normalizedRows: [RotoNormalizedCategoryRow] = categorySpecs.map { spec in
            let vals = teams.compactMap { $0.value(forKey: spec.key) }
            let avg = vals.isEmpty ? nil : vals.reduce(0, +) / Double(vals.count)
            let gap = gapByKey[spec.key.uppercased()]
            let myVal = gap?.myValue ?? myTeam.value(forKey: spec.key)
            let dir: Double = spec.lowerBetter ? -1.0 : 1.0
            let delta = (myVal != nil && avg != nil) ? dir * (myVal! - avg!) : nil
            let isRatio = RotoNormalizedCategoryRow.isRateCategory(spec.key)
            let isContested = oppKeys.contains(spec.key.uppercased()) || riskKeys.contains(spec.key.uppercased())

            let tier: RotoNormalizedCategoryRow.Tier
            if isContested {
                tier = .contested
            } else if let d = delta, d > eps {
                tier = .strong
            } else if let d = delta, d < -eps {
                tier = .lagging
            } else {
                tier = .neutral
            }

            return RotoNormalizedCategoryRow(
                key: spec.key,
                label: spec.label,
                lowerBetter: spec.lowerBetter,
                isRatio: isRatio,
                myValue: myVal,
                myRank: gap?.myRank ?? catRanksByTeam[myTeam.id]?[spec.key],
                myPoints: gap?.myPoints ?? catPointsByTeam[myTeam.id]?[spec.key],
                leagueAvg: avg,
                deltaVsAvg: delta,
                gapToAhead: gap?.gapToAhead,
                aheadTeamName: gap?.aheadTeam?.name,
                pointsIfPassAhead: gap?.pointsIfPassAhead,
                cushionToBehind: gap?.cushionToBehind,
                behindTeamName: gap?.behindTeam?.name,
                pointsAtRiskFromBehind: gap?.pointsAtRiskFromBehind,
                tier: tier
            )
        }

        let daysLeft: Int? = {
            guard let endStr = seasonEndDate, !endStr.isEmpty else { return nil }
            let fmt = DateFormatter()
            fmt.locale = Locale(identifier: "en_US_POSIX")
            fmt.timeZone = TimeZone(secondsFromGMT: 0)
            fmt.dateFormat = "yyyy-MM-dd"
            guard let endDate = fmt.date(from: endStr) else { return nil }
            let diff = endDate.timeIntervalSince(referenceDate) / 86400.0
            return max(0, Int(diff.rounded()))
        }()

        let pacing: String? = {
            if let d = daysLeft {
                if d <= 35 { return "Final Push · \(d)d left" }
                if ignoreIdleSwaps { return "Games-Cap Guard · \(d)d left" }
                return "Season Ramp · \(d)d left"
            }
            return ignoreIdleSwaps ? "Games-Cap Guard" : nil
        }()

        return RotoProgressionSummary(
            teamId: myRow.id,
            teamName: myRow.name,
            rank: myRow.rank,
            totalTeams: standings.count,
            points: myRow.points,
            leagueAvgPoints: avgPts,
            pointsDeltaVsAvg: myRow.points - avgPts,
            teamAhead: ahead,
            pointsBehindAhead: ahead.map { max(0, $0.points - myRow.points) },
            teamBehind: behind,
            pointsAheadOfBehind: behind.map { max(0, myRow.points - $0.points) },
            standings: standings,
            categories: normalizedRows,
            daysRemaining: daysLeft,
            pacingLabel: pacing,
            fetchedAt: rotoCurrent.fetchedAt
        )
    }
}

// MARK: - /api/tools/roto_progression (Server-Enriched Pacing, Buckets, Filler Targets & Weekly Note)
struct RotoProgressionToolResponse: Codable, Sendable {
    let tool: String
    let leagueId: String
    let provenance: ToolProvenance?
    let data: WeeklyNoteData

    struct WeeklyNoteData: Codable, Sendable {
        let asOfDate: String?
        let seasonEndDate: String?
        let pacing: PacingData?
        let buckets: PlayerBuckets?
        let fillerTarget: FillerTargetData?
        let summaryText: String?
    }

    struct PacingData: Codable, Sendable {
        let weekly: Bool
        let totalCapacity: Double
        let used: Double
        let unfilled: Double
        let plannedTotal: Double
        let overUnder: Double
        let daysRemaining: Int?
        let phase: String
        let phaseNote: String
        let tightSlots: [String]
        let openSlots: [OpenSlot]

        struct OpenSlot: Codable, Sendable, Identifiable, Hashable {
            var id: String { key }
            let key: String
            let unfilled: Double
        }

        init(
            weekly: Bool = false,
            totalCapacity: Double = 0,
            used: Double = 0,
            unfilled: Double = 0,
            plannedTotal: Double = 0,
            overUnder: Double = 0,
            daysRemaining: Int? = nil,
            phase: String = "balanced",
            phaseNote: String = "",
            tightSlots: [String] = [],
            openSlots: [OpenSlot] = []
        ) {
            self.weekly = weekly
            self.totalCapacity = totalCapacity
            self.used = used
            self.unfilled = unfilled
            self.plannedTotal = plannedTotal
            self.overUnder = overUnder
            self.daysRemaining = daysRemaining
            self.phase = phase
            self.phaseNote = phaseNote
            self.tightSlots = tightSlots
            self.openSlots = openSlots
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            weekly = try c.decodeIfPresent(Bool.self, forKey: .weekly) ?? false
            totalCapacity = try c.decodeIfPresent(Double.self, forKey: .totalCapacity) ?? 0
            used = try c.decodeIfPresent(Double.self, forKey: .used) ?? 0
            unfilled = try c.decodeIfPresent(Double.self, forKey: .unfilled) ?? 0
            plannedTotal = try c.decodeIfPresent(Double.self, forKey: .plannedTotal) ?? 0
            overUnder = try c.decodeIfPresent(Double.self, forKey: .overUnder) ?? 0
            daysRemaining = try c.decodeIfPresent(Int.self, forKey: .daysRemaining)
            phase = try c.decodeIfPresent(String.self, forKey: .phase) ?? "balanced"
            phaseNote = try c.decodeIfPresent(String.self, forKey: .phaseNote) ?? ""
            tightSlots = try c.decodeIfPresent([String].self, forKey: .tightSlots) ?? []
            openSlots = try c.decodeIfPresent([OpenSlot].self, forKey: .openSlots) ?? []
        }
    }

    struct BucketPlayer: Codable, Sendable, Identifiable, Hashable {
        var id: String { "\(name)|\(status ?? "")" }
        let name: String
        let status: String?
        let gamesRemaining: Double?
        let gamesLikelyMissed: Double?

        init(name: String, status: String? = nil, gamesRemaining: Double? = nil, gamesLikelyMissed: Double? = nil) {
            self.name = name
            self.status = status
            self.gamesRemaining = gamesRemaining
            self.gamesLikelyMissed = gamesLikelyMissed
        }
    }

    struct PlayerBuckets: Codable, Sendable {
        let sureStarts: [BucketPlayer]
        let selective: [BucketPlayer]
        let avoidOverstarting: [BucketPlayer]
        let injured: [BucketPlayer]

        init(
            sureStarts: [BucketPlayer] = [],
            selective: [BucketPlayer] = [],
            avoidOverstarting: [BucketPlayer] = [],
            injured: [BucketPlayer] = []
        ) {
            self.sureStarts = sureStarts
            self.selective = selective
            self.avoidOverstarting = avoidOverstarting
            self.injured = injured
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            sureStarts = try c.decodeIfPresent([BucketPlayer].self, forKey: .sureStarts) ?? []
            selective = try c.decodeIfPresent([BucketPlayer].self, forKey: .selective) ?? []
            avoidOverstarting = try c.decodeIfPresent([BucketPlayer].self, forKey: .avoidOverstarting) ?? []
            injured = try c.decodeIfPresent([BucketPlayer].self, forKey: .injured) ?? []
        }
    }

    struct FillerTargetData: Codable, Sendable {
        let fillerGames: Double
        let categories: [FillerCategoryRow]

        struct FillerCategoryRow: Codable, Sendable, Identifiable, Hashable {
            var id: String { key }
            let key: String
            let isContested: Bool
            let isRatio: Bool
            let lowerBetter: Bool
            let target: Double?
            let direction: String
            let note: String

            init(
                key: String,
                isContested: Bool = false,
                isRatio: Bool = false,
                lowerBetter: Bool = false,
                target: Double? = nil,
                direction: String = "at least",
                note: String = ""
            ) {
                self.key = key
                self.isContested = isContested
                self.isRatio = isRatio
                self.lowerBetter = lowerBetter
                self.target = target
                self.direction = direction
                self.note = note
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                key = try c.decodeIfPresent(String.self, forKey: .key) ?? ""
                isContested = try c.decodeIfPresent(Bool.self, forKey: .isContested) ?? false
                isRatio = try c.decodeIfPresent(Bool.self, forKey: .isRatio) ?? false
                lowerBetter = try c.decodeIfPresent(Bool.self, forKey: .lowerBetter) ?? false
                target = try c.decodeIfPresent(Double.self, forKey: .target)
                direction = try c.decodeIfPresent(String.self, forKey: .direction) ?? "at least"
                note = try c.decodeIfPresent(String.self, forKey: .note) ?? ""
            }

            var compactTargetLabel: String? {
                guard let t = target else { return nil }
                let sym = direction == "at most" ? "≤" : "≥"
                if isRatio {
                    if t <= 1.0 && !lowerBetter {
                        return "\(key) \(sym)\(String(format: "%.1f%%", t * 100))"
                    }
                    return "\(key) \(sym)\(String(format: "%.2f", t))"
                }
                return "\(key) \(sym)\(String(format: "%.1f", t))"
            }
        }

        init(fillerGames: Double = 0, categories: [FillerCategoryRow] = []) {
            self.fillerGames = fillerGames
            self.categories = categories
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            fillerGames = try c.decodeIfPresent(Double.self, forKey: .fillerGames) ?? 0
            categories = try c.decodeIfPresent([FillerCategoryRow].self, forKey: .categories) ?? []
        }
    }
}

// MARK: - /api/inseason/waiver-opportunities (Live Read-Only Waiver Target Intelligence)
struct WaiverOpportunitiesResponse: Codable, Sendable {
    let leagueId: String
    let leagueName: String
    let sport: String
    let format: String
    let dropCost: DropCostSummary
    let suggestedDrops: [SuggestedDropRow]
    let keeperHolds: [String]
    let pairings: [AddDropPairing]
    let candidates: [WaiverCandidateRow]
    let recommendation: String
    let recommendationReason: String
    let voiceSummary: String?
    let evaluatedAt: Double?

    struct DropCostSummary: Codable, Sendable {
        let activeRosterCount: Int
        let activeCapacity: Int?
        let openRosterSpots: Int
        let stuckIrCount: Int
        let requiredDropsForOneAdd: Int
        let warning: String?

        init(
            activeRosterCount: Int = 0,
            activeCapacity: Int? = nil,
            openRosterSpots: Int = 0,
            stuckIrCount: Int = 0,
            requiredDropsForOneAdd: Int = 1,
            warning: String? = nil
        ) {
            self.activeRosterCount = activeRosterCount
            self.activeCapacity = activeCapacity
            self.openRosterSpots = openRosterSpots
            self.stuckIrCount = stuckIrCount
            self.requiredDropsForOneAdd = requiredDropsForOneAdd
            self.warning = warning
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            activeRosterCount = try c.decodeIfPresent(Int.self, forKey: .activeRosterCount) ?? 0
            activeCapacity = try c.decodeIfPresent(Int.self, forKey: .activeCapacity)
            openRosterSpots = try c.decodeIfPresent(Int.self, forKey: .openRosterSpots) ?? 0
            stuckIrCount = try c.decodeIfPresent(Int.self, forKey: .stuckIrCount) ?? 0
            requiredDropsForOneAdd = try c.decodeIfPresent(Int.self, forKey: .requiredDropsForOneAdd) ?? 1
            warning = try c.decodeIfPresent(String.self, forKey: .warning)
        }
    }

    struct LiveStatsBrief: Codable, Sendable, Hashable {
        let gp: Int?
        let mpg: Double?
        let recentGp: Int?
        let recentMpg: Double?
    }

    struct SuggestedDropRow: Codable, Sendable, Identifiable, Hashable {
        var id: String { "\(name)|\(rosterSlot)" }
        let name: String
        let pos: String
        let team: String
        let rosterSlot: String
        let tier: String
        let stuckIr: Bool
        let dropScore: Double
        let liveStats: LiveStatsBrief?
        let reasons: [String]

        init(
            name: String,
            pos: String = "",
            team: String = "",
            rosterSlot: String = "BN",
            tier: String = "conditional",
            stuckIr: Bool = false,
            dropScore: Double = 0,
            liveStats: LiveStatsBrief? = nil,
            reasons: [String] = []
        ) {
            self.name = name
            self.pos = pos
            self.team = team
            self.rosterSlot = rosterSlot
            self.tier = tier
            self.stuckIr = stuckIr
            self.dropScore = dropScore
            self.liveStats = liveStats
            self.reasons = reasons
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
            pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
            team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
            rosterSlot = try c.decodeIfPresent(String.self, forKey: .rosterSlot) ?? "BN"
            tier = try c.decodeIfPresent(String.self, forKey: .tier) ?? "conditional"
            stuckIr = try c.decodeIfPresent(Bool.self, forKey: .stuckIr) ?? false
            dropScore = try c.decodeIfPresent(Double.self, forKey: .dropScore) ?? 0
            liveStats = try c.decodeIfPresent(LiveStatsBrief.self, forKey: .liveStats)
            reasons = try c.decodeIfPresent([String].self, forKey: .reasons) ?? []
        }
    }

    struct AddDropPairing: Codable, Sendable, Identifiable, Hashable {
        var id: String { "\(addPlayer)|\(suggestedDrops.joined(separator: ","))" }
        let addPlayer: String
        let clearLabel: String?
        let requiredDrops: Int
        let suggestedDrops: [String]
        let usableGames7d: Int?
        let helpsCategories: [String]

        init(
            addPlayer: String,
            clearLabel: String? = nil,
            requiredDrops: Int = 1,
            suggestedDrops: [String] = [],
            usableGames7d: Int? = nil,
            helpsCategories: [String] = []
        ) {
            self.addPlayer = addPlayer
            self.clearLabel = clearLabel
            self.requiredDrops = requiredDrops
            self.suggestedDrops = suggestedDrops
            self.usableGames7d = usableGames7d
            self.helpsCategories = helpsCategories
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            addPlayer = try c.decodeIfPresent(String.self, forKey: .addPlayer) ?? ""
            clearLabel = try c.decodeIfPresent(String.self, forKey: .clearLabel)
            requiredDrops = try c.decodeIfPresent(Int.self, forKey: .requiredDrops) ?? 1
            suggestedDrops = try c.decodeIfPresent([String].self, forKey: .suggestedDrops) ?? []
            usableGames7d = try c.decodeIfPresent(Int.self, forKey: .usableGames7d)
            helpsCategories = try c.decodeIfPresent([String].self, forKey: .helpsCategories) ?? []
        }
    }

    struct WaiverCandidateRow: Codable, Sendable, Identifiable, Hashable {
        var id: String { "\(name)|\(pos)|\(team)" }
        let name: String
        let pos: String
        let team: String
        let availabilityStatus: String
        let newlyDropped: Bool
        let clearDate: String?
        let clearLabel: String
        let rosterPct: Double?
        let usableGames7d: Int?
        let injuryStatus: String?
        let injuredLongTerm: Bool
        let helpsCategories: [String]
        let score: Double
        let reasons: [String]

        init(
            name: String,
            pos: String = "",
            team: String = "",
            availabilityStatus: String = "FA",
            newlyDropped: Bool = false,
            clearDate: String? = nil,
            clearLabel: String = "free agent",
            rosterPct: Double? = nil,
            usableGames7d: Int? = nil,
            injuryStatus: String? = nil,
            injuredLongTerm: Bool = false,
            helpsCategories: [String] = [],
            score: Double = 0,
            reasons: [String] = []
        ) {
            self.name = name
            self.pos = pos
            self.team = team
            self.availabilityStatus = availabilityStatus
            self.newlyDropped = newlyDropped
            self.clearDate = clearDate
            self.clearLabel = clearLabel
            self.rosterPct = rosterPct
            self.usableGames7d = usableGames7d
            self.injuryStatus = injuryStatus
            self.injuredLongTerm = injuredLongTerm
            self.helpsCategories = helpsCategories
            self.score = score
            self.reasons = reasons
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
            pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
            team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
            availabilityStatus = try c.decodeIfPresent(String.self, forKey: .availabilityStatus) ?? "FA"
            newlyDropped = try c.decodeIfPresent(Bool.self, forKey: .newlyDropped) ?? false
            clearDate = try c.decodeIfPresent(String.self, forKey: .clearDate)
            clearLabel = try c.decodeIfPresent(String.self, forKey: .clearLabel) ?? availabilityStatus
            rosterPct = try c.decodeIfPresent(Double.self, forKey: .rosterPct)
            usableGames7d = try c.decodeIfPresent(Int.self, forKey: .usableGames7d)
            injuryStatus = try c.decodeIfPresent(String.self, forKey: .injuryStatus)
            injuredLongTerm = try c.decodeIfPresent(Bool.self, forKey: .injuredLongTerm) ?? false
            helpsCategories = try c.decodeIfPresent([String].self, forKey: .helpsCategories) ?? []
            score = try c.decodeIfPresent(Double.self, forKey: .score) ?? 0
            reasons = try c.decodeIfPresent([String].self, forKey: .reasons) ?? []
        }
    }

    init(
        leagueId: String,
        leagueName: String,
        sport: String,
        format: String = "",
        dropCost: DropCostSummary = DropCostSummary(),
        suggestedDrops: [SuggestedDropRow] = [],
        keeperHolds: [String] = [],
        pairings: [AddDropPairing] = [],
        candidates: [WaiverCandidateRow] = [],
        recommendation: String = "CANDIDATES_FOUND",
        recommendationReason: String = "",
        voiceSummary: String? = nil,
        evaluatedAt: Double? = nil
    ) {
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.sport = sport
        self.format = format
        self.dropCost = dropCost
        self.suggestedDrops = suggestedDrops
        self.keeperHolds = keeperHolds
        self.pairings = pairings
        self.candidates = candidates
        self.recommendation = recommendation
        self.recommendationReason = recommendationReason
        self.voiceSummary = voiceSummary
        self.evaluatedAt = evaluatedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        leagueId = try c.decodeIfPresent(String.self, forKey: .leagueId) ?? ""
        leagueName = try c.decodeIfPresent(String.self, forKey: .leagueName) ?? leagueId
        sport = try c.decodeIfPresent(String.self, forKey: .sport) ?? "nfl"
        format = try c.decodeIfPresent(String.self, forKey: .format) ?? ""
        dropCost = try c.decodeIfPresent(DropCostSummary.self, forKey: .dropCost) ?? DropCostSummary()
        suggestedDrops = try c.decodeIfPresent([SuggestedDropRow].self, forKey: .suggestedDrops) ?? []
        keeperHolds = try c.decodeIfPresent([String].self, forKey: .keeperHolds) ?? []
        pairings = try c.decodeIfPresent([AddDropPairing].self, forKey: .pairings) ?? []
        candidates = try c.decodeIfPresent([WaiverCandidateRow].self, forKey: .candidates) ?? []
        recommendation = try c.decodeIfPresent(String.self, forKey: .recommendation) ?? "CANDIDATES_FOUND"
        recommendationReason = try c.decodeIfPresent(String.self, forKey: .recommendationReason) ?? ""
        voiceSummary = try c.decodeIfPresent(String.self, forKey: .voiceSummary)
        evaluatedAt = try c.decodeIfPresent(Double.self, forKey: .evaluatedAt)
    }

    var isNoMoveRecommended: Bool {
        recommendation == "NO_MOVE_RECOMMENDED"
    }
}

// MARK: - /api/inseason/roto-start-worthiness (Games-Cap Start Worthiness)
struct RotoStartWorthinessResponse: Codable, Sendable {
    let leagueId: String
    let leagueName: String
    let sport: String
    let capSummary: CapSummary?
    let contestedCategories: [ContestedCategoryTag]
    let evaluations: [PlayerWorthinessEvaluation]

    struct CapSummary: Codable, Sendable {
        let capPressure: String
        let capFillRatio: Double?
        let totalSlots: Int?

        init(capPressure: String = "unknown", capFillRatio: Double? = nil, totalSlots: Int? = nil) {
            self.capPressure = capPressure
            self.capFillRatio = capFillRatio
            self.totalSlots = totalSlots
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            capPressure = try c.decodeIfPresent(String.self, forKey: .capPressure) ?? "unknown"
            capFillRatio = try c.decodeIfPresent(Double.self, forKey: .capFillRatio)
            totalSlots = try c.decodeIfPresent(Int.self, forKey: .totalSlots)
        }
    }

    struct ContestedCategoryTag: Codable, Sendable, Identifiable, Hashable {
        var id: String { key }
        let key: String
        let opportunity: Bool
        let atRisk: Bool

        init(key: String, opportunity: Bool = false, atRisk: Bool = false) {
            self.key = key
            self.opportunity = opportunity
            self.atRisk = atRisk
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            key = try c.decodeIfPresent(String.self, forKey: .key) ?? ""
            opportunity = try c.decodeIfPresent(Bool.self, forKey: .opportunity) ?? false
            atRisk = try c.decodeIfPresent(Bool.self, forKey: .atRisk) ?? false
        }
    }

    struct PlayerWorthinessEvaluation: Codable, Sendable, Identifiable, Hashable {
        var id: String { "\(playerKey)|\(name)" }
        let playerKey: String
        let name: String
        let verdict: String
        let score: Double?
        let threshold: Double?
        let tier: String?
        let helpsCategories: [String]
        let hurtsCategories: [String]
        let reasons: [String]

        init(
            playerKey: String = "",
            name: String,
            verdict: String = "UNCERTAIN",
            score: Double? = nil,
            threshold: Double? = nil,
            tier: String? = nil,
            helpsCategories: [String] = [],
            hurtsCategories: [String] = [],
            reasons: [String] = []
        ) {
            self.playerKey = playerKey
            self.name = name
            self.verdict = verdict
            self.score = score
            self.threshold = threshold
            self.tier = tier
            self.helpsCategories = helpsCategories
            self.hurtsCategories = hurtsCategories
            self.reasons = reasons
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            playerKey = try c.decodeIfPresent(String.self, forKey: .playerKey) ?? ""
            name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
            verdict = try c.decodeIfPresent(String.self, forKey: .verdict) ?? "UNCERTAIN"
            score = try c.decodeIfPresent(Double.self, forKey: .score)
            threshold = try c.decodeIfPresent(Double.self, forKey: .threshold)
            tier = try c.decodeIfPresent(String.self, forKey: .tier)
            helpsCategories = try c.decodeIfPresent([String].self, forKey: .helpsCategories) ?? []
            hurtsCategories = try c.decodeIfPresent([String].self, forKey: .hurtsCategories) ?? []
            reasons = try c.decodeIfPresent([String].self, forKey: .reasons) ?? []
        }

        var sortPriority: Int {
            switch verdict {
            case "SKIP_CAP_PRESERVE": return 0
            case "START_WORTHY": return 1
            default: return 2
            }
        }
    }

    init(
        leagueId: String,
        leagueName: String,
        sport: String,
        capSummary: CapSummary? = nil,
        contestedCategories: [ContestedCategoryTag] = [],
        evaluations: [PlayerWorthinessEvaluation] = []
    ) {
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.sport = sport
        self.capSummary = capSummary
        self.contestedCategories = contestedCategories
        self.evaluations = evaluations
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        leagueId = try c.decodeIfPresent(String.self, forKey: .leagueId) ?? ""
        leagueName = try c.decodeIfPresent(String.self, forKey: .leagueName) ?? leagueId
        sport = try c.decodeIfPresent(String.self, forKey: .sport) ?? "nba"
        capSummary = try c.decodeIfPresent(CapSummary.self, forKey: .capSummary)
        contestedCategories = try c.decodeIfPresent([ContestedCategoryTag].self, forKey: .contestedCategories) ?? []
        evaluations = try c.decodeIfPresent([PlayerWorthinessEvaluation].self, forKey: .evaluations) ?? []
    }
}

// MARK: - /api/exposure (Cross-League Portfolio Exposure)
struct PortfolioExposureResponse: Codable, Sendable {
    let denominator: Int
    let counts: [String: Int]
    let leagues: [ExposureLeagueRef]

    struct ExposureLeagueRef: Codable, Sendable, Identifiable, Hashable {
        let id: String
        let name: String
        let rostered: Int
    }

    init(denominator: Int = 0, counts: [String: Int] = [:], leagues: [ExposureLeagueRef] = []) {
        self.denominator = denominator
        self.counts = counts
        self.leagues = leagues
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        denominator = try c.decodeIfPresent(Int.self, forKey: .denominator) ?? 0
        counts = try c.decodeIfPresent([String: Int].self, forKey: .counts) ?? [:]
        leagues = try c.decodeIfPresent([ExposureLeagueRef].self, forKey: .leagues) ?? []
    }

    /// Number of OTHER official leagues in the same sport where this player is rostered.
    func otherLeagueCount(forPlayerName name: String) -> Int {
        let key = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return counts[key] ?? 0
    }
}

// MARK: - POST /api/inseason/archive-transactions
struct ArchiveTransactionsResponse: Codable, Sendable {
    let ok: Bool
    let leagueId: String
    let leagueName: String?
    let season: String?
    let count: Int
    let faabBidsCount: Int
    let archivedAt: Double?

    init(
        ok: Bool = true,
        leagueId: String = "",
        leagueName: String? = nil,
        season: String? = nil,
        count: Int = 0,
        faabBidsCount: Int = 0,
        archivedAt: Double? = nil
    ) {
        self.ok = ok
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.season = season
        self.count = count
        self.faabBidsCount = faabBidsCount
        self.archivedAt = archivedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? false
        leagueId = try c.decodeIfPresent(String.self, forKey: .leagueId) ?? ""
        leagueName = try c.decodeIfPresent(String.self, forKey: .leagueName)
        season = try c.decodeIfPresent(String.self, forKey: .season)
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
        faabBidsCount = try c.decodeIfPresent(Int.self, forKey: .faabBidsCount) ?? 0
        archivedAt = try c.decodeIfPresent(Double.self, forKey: .archivedAt)
    }
}
