import Foundation

/// Team competitive outlook for Dynasty `Mine` valuation (mirrors `dynasty-values.js` `DIRECTION_WEIGHTS`).
enum DynastyOutlook: String, CaseIterable, Identifiable, Codable, Sendable {
    case contending
    case neutral
    case rebuilding

    var id: String { rawValue }

    var label: String {
        switch self {
        case .contending: return "Contending"
        case .neutral: return "Neutral"
        case .rebuilding: return "Rebuilding"
        }
    }
}

// MARK: - GET /api/dynasty/board?league=<id>
struct DynastyBoardResponse: Codable, Sendable {
    let league: DynastyLeagueMeta
    let market: DynastyMarketMeta
    let production: DynastyProductionMeta
    let uncounted: [String]
    let marketShare: Double
    let shares: DynastyMineShares?
    let expert: DynastyExpertMeta?
    let adjust: [String: Int]
    let teams: [DynastyTeam]
    let players: [String: DynastyPlayer]
    let unmatched: Int

    struct DynastyMineShares: Codable, Sendable, Equatable {
        let market: Double
        let stats: Double
        let expert: Double

        init(market: Double = 0.6, stats: Double = 0.2, expert: Double = 0.2) {
            self.market = market
            self.stats = stats
            self.expert = expert
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            market = try c.decodeIfPresent(Double.self, forKey: .market) ?? 0.6
            stats = try c.decodeIfPresent(Double.self, forKey: .stats) ?? 0.2
            expert = try c.decodeIfPresent(Double.self, forKey: .expert) ?? 0.2
        }
    }

    struct DynastyExpertMeta: Codable, Sendable, Equatable {
        let source: String
        let url: String
        let date: String

        init(source: String = "DynastyProcess", url: String = "https://github.com/dynastyprocess/data", date: String = "") {
            self.source = source
            self.url = url
            self.date = date
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            source = try c.decodeIfPresent(String.self, forKey: .source) ?? "DynastyProcess"
            url = try c.decodeIfPresent(String.self, forKey: .url) ?? "https://github.com/dynastyprocess/data"
            date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        }
    }

    struct DynastyLeagueMeta: Codable, Sendable {
        let name: String
        let season: String
        let dynasty: Bool
        let settings: DynastySettingsMeta
        let passTd: Double
        let tePremium: Double
        let taxiSlots: Int
        let taxiYears: Int
        let taxiDeadline: Int
        let taxiAllowVets: Int

        init(
            name: String = "",
            season: String = "",
            dynasty: Bool = true,
            settings: DynastySettingsMeta = DynastySettingsMeta(),
            passTd: Double = 4,
            tePremium: Double = 0,
            taxiSlots: Int = 0,
            taxiYears: Int = 0,
            taxiDeadline: Int = 0,
            taxiAllowVets: Int = 0
        ) {
            self.name = name
            self.season = season
            self.dynasty = dynasty
            self.settings = settings
            self.passTd = passTd
            self.tePremium = tePremium
            self.taxiSlots = taxiSlots
            self.taxiYears = taxiYears
            self.taxiDeadline = taxiDeadline
            self.taxiAllowVets = taxiAllowVets
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
            if let s = try? c.decodeIfPresent(String.self, forKey: .season) {
                season = s
            } else if let n = try? c.decodeIfPresent(Int.self, forKey: .season) {
                season = String(n)
            } else {
                season = ""
            }
            dynasty = try c.decodeIfPresent(Bool.self, forKey: .dynasty) ?? true
            settings = try c.decodeIfPresent(DynastySettingsMeta.self, forKey: .settings) ?? DynastySettingsMeta()
            passTd = try c.decodeIfPresent(Double.self, forKey: .passTd) ?? 4
            tePremium = try c.decodeIfPresent(Double.self, forKey: .tePremium) ?? 0
            taxiSlots = try c.decodeIfPresent(Int.self, forKey: .taxiSlots) ?? 0
            taxiYears = try c.decodeIfPresent(Int.self, forKey: .taxiYears) ?? 0
            taxiDeadline = try c.decodeIfPresent(Int.self, forKey: .taxiDeadline) ?? 0
            taxiAllowVets = try c.decodeIfPresent(Int.self, forKey: .taxiAllowVets) ?? 0
        }

        var taxiRuleSummary: String? {
            let parts = [
                taxiYears > 0 ? "up to \(taxiYears) yr\(taxiYears == 1 ? "" : "s")" : nil,
                taxiDeadline > 0 ? "locks Wk \(taxiDeadline)" : nil,
                taxiAllowVets > 0 ? "vets allowed" : nil,
            ].compactMap { $0 }
            return parts.isEmpty ? nil : parts.joined(separator: " · ")
        }
    }

    struct DynastySettingsMeta: Codable, Sendable {
        let qbs: Int
        let teams: Int
        let ppr: Double
        let tep: String

        init(qbs: Int = 2, teams: Int = 12, ppr: Double = 1.0, tep: String = "none") {
            self.qbs = qbs
            self.teams = teams
            self.ppr = ppr
            self.tep = tep
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            qbs = try c.decodeIfPresent(Int.self, forKey: .qbs) ?? 1
            teams = try c.decodeIfPresent(Int.self, forKey: .teams) ?? 12
            ppr = try c.decodeIfPresent(Double.self, forKey: .ppr) ?? 1.0
            tep = try c.decodeIfPresent(String.self, forKey: .tep) ?? "none"
        }

        var shortSummary: String {
            let qbStr = qbs >= 2 ? "SF" : "1QB"
            let pprStr = ppr == ppr.rounded() ? "\(Int(ppr)) PPR" : "\(ppr) PPR"
            let tepStr = tep == "none" ? nil : tep.uppercased()
            return [qbStr, "\(teams)T", pprStr, tepStr].compactMap { $0 }.joined(separator: " · ")
        }
    }

    struct DynastyMarketMeta: Codable, Sendable {
        let source: String
        let url: String
        let key: String
        let fetchedAt: Double?
        let error: String

        init(source: String = "FantasyCalc", url: String = "https://fantasycalc.com", key: String = "", fetchedAt: Double? = nil, error: String = "") {
            self.source = source
            self.url = url
            self.key = key
            self.fetchedAt = fetchedAt
            self.error = error
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            source = try c.decodeIfPresent(String.self, forKey: .source) ?? "FantasyCalc"
            url = try c.decodeIfPresent(String.self, forKey: .url) ?? "https://fantasycalc.com"
            key = try c.decodeIfPresent(String.self, forKey: .key) ?? ""
            fetchedAt = try c.decodeIfPresent(Double.self, forKey: .fetchedAt)
            error = try c.decodeIfPresent(String.self, forKey: .error) ?? ""
        }
    }

    struct DynastyProductionMeta: Codable, Sendable {
        let season: Int
        let maxGames: Int
        let builtAt: String?

        init(season: Int = 2025, maxGames: Int = 17, builtAt: String? = nil) {
            self.season = season
            self.maxGames = maxGames
            self.builtAt = builtAt
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            if let n = try? c.decodeIfPresent(Int.self, forKey: .season) {
                season = n
            } else if let s = try? c.decodeIfPresent(String.self, forKey: .season), let n = Int(s) {
                season = n
            } else {
                season = 2025
            }
            maxGames = try c.decodeIfPresent(Int.self, forKey: .maxGames) ?? 17
            builtAt = try c.decodeIfPresent(String.self, forKey: .builtAt)
        }
    }

    init(
        league: DynastyLeagueMeta,
        market: DynastyMarketMeta,
        production: DynastyProductionMeta,
        uncounted: [String] = [],
        marketShare: Double = 0.6,
        shares: DynastyMineShares? = nil,
        expert: DynastyExpertMeta? = nil,
        adjust: [String: Int] = [:],
        teams: [DynastyTeam] = [],
        players: [String: DynastyPlayer] = [:],
        unmatched: Int = 0
    ) {
        self.league = league
        self.market = market
        self.production = production
        self.uncounted = uncounted
        self.marketShare = shares?.market ?? marketShare
        self.shares = shares
        self.expert = expert
        self.adjust = adjust
        self.teams = teams
        self.players = players
        self.unmatched = unmatched
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        league = try c.decodeIfPresent(DynastyLeagueMeta.self, forKey: .league) ?? DynastyLeagueMeta()
        market = try c.decodeIfPresent(DynastyMarketMeta.self, forKey: .market) ?? DynastyMarketMeta()
        production = try c.decodeIfPresent(DynastyProductionMeta.self, forKey: .production) ?? DynastyProductionMeta()
        uncounted = try c.decodeIfPresent([String].self, forKey: .uncounted) ?? []
        let decodedShares = try c.decodeIfPresent(DynastyMineShares.self, forKey: .shares)
        shares = decodedShares
        marketShare = try c.decodeIfPresent(Double.self, forKey: .marketShare) ?? decodedShares?.market ?? 0.6
        expert = try c.decodeIfPresent(DynastyExpertMeta.self, forKey: .expert)
        adjust = try c.decodeIfPresent([String: Int].self, forKey: .adjust) ?? [:]
        teams = try c.decodeIfPresent([DynastyTeam].self, forKey: .teams) ?? []
        players = try c.decodeIfPresent([String: DynastyPlayer].self, forKey: .players) ?? [:]
        unmatched = try c.decodeIfPresent(Int.self, forKey: .unmatched) ?? 0
    }

    var resolvedShares: DynastyMineShares {
        shares ?? DynastyMineShares(market: marketShare, stats: max(0, 1 - marketShare), expert: 0)
    }
}

struct DynastyTeam: Codable, Sendable, Identifiable, Hashable {
    var id: Int { rosterId }
    let rosterId: Int
    let name: String
    let players: [String]
    let taxi: [String]
    let picks: [DynastyPick]

    init(rosterId: Int, name: String, players: [String] = [], taxi: [String] = [], picks: [DynastyPick] = []) {
        self.rosterId = rosterId
        self.name = name
        self.players = players
        self.taxi = taxi
        self.picks = picks
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        rosterId = try c.decodeIfPresent(Int.self, forKey: .rosterId) ?? 0
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? "Team \(rosterId)"
        players = try c.decodeIfPresent([String].self, forKey: .players) ?? []
        taxi = try c.decodeIfPresent([String].self, forKey: .taxi) ?? []
        picks = try c.decodeIfPresent([DynastyPick].self, forKey: .picks) ?? []
    }

    func isTaxi(_ playerId: String) -> Bool {
        taxi.contains(playerId)
    }
}

struct DynastyPick: Codable, Sendable, Identifiable, Hashable {
    let id: String
    let name: String
    let from: Int
    let market: Double?
    let mine: [String: Double]?

    init(id: String, name: String, from: Int, market: Double? = nil, mine: [String: Double]? = nil) {
        self.id = id
        self.name = name
        self.from = from
        self.market = market
        self.mine = mine
    }

    func mineValue(outlook: DynastyOutlook) -> Double? {
        mine?[outlook.rawValue]
    }
}

struct DynastyPlayer: Codable, Sendable, Hashable {
    let name: String
    let pos: String
    let age: Int?
    let expert: Double?
    let market: Double?
    let trend: Double?
    let redraft: Double?
    let ppg: Double?
    let mine: [String: Double]?

    init(
        name: String,
        pos: String = "",
        age: Int? = nil,
        expert: Double? = nil,
        market: Double? = nil,
        trend: Double? = nil,
        redraft: Double? = nil,
        ppg: Double? = nil,
        mine: [String: Double]? = nil
    ) {
        self.name = name
        self.pos = pos
        self.age = age
        self.expert = expert
        self.market = market
        self.trend = trend
        self.redraft = redraft
        self.ppg = ppg
        self.mine = mine
    }
}

struct DynastyAdjustResponse: Codable, Sendable {
    let adjust: [String: Int]
}

// MARK: - Pure Dynasty Trade & Valuation Math (mirrors public/dynasty-ui.js)
enum DynastyTradeMath {
    /// Each extra piece on the larger side of an uneven trade counts only above the
    /// roster-spot threshold (`SPOT_VALUE = 800`, fitted in PR #229).
    static let spotValue: Double = 800

    static func mineValue(
        player: DynastyPlayer,
        playerId: String,
        outlook: DynastyOutlook,
        adjust: [String: Int]
    ) -> Double? {
        guard let base = player.mine?[outlook.rawValue] else { return nil }
        let factor = 1.0 + Double(adjust[playerId] ?? 0) / 100.0
        return (base * factor).rounded()
    }

    /// Gap = Mine minus Market (positive means Mine values the player higher than Market).
    static func gap(
        player: DynastyPlayer,
        playerId: String,
        outlook: DynastyOutlook,
        adjust: [String: Int]
    ) -> Double? {
        guard let market = player.market,
              let mine = mineValue(player: player, playerId: playerId, outlook: outlook, adjust: adjust)
        else { return nil }
        return mine - market
    }

    static func packageValue(_ values: [Double], otherCount: Int) -> Double {
        let sorted = values.sorted(by: >)
        var total = 0.0
        for (idx, val) in sorted.enumerated() {
            if idx < otherCount {
                total += val
            } else {
                total += max(0, val - spotValue)
            }
        }
        return total
    }

    static func netTrade(incoming: [Double], outgoing: [Double]) -> (adjusted: Double, plain: Double) {
        let adjusted = packageValue(incoming, otherCount: outgoing.count)
            - packageValue(outgoing, otherCount: incoming.count)
        let plain = incoming.reduce(0, +) - outgoing.reduce(0, +)
        return (adjusted, plain)
    }
}
