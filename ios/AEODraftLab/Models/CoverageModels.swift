import SwiftUI

/// Canonical 5-state fail-closed coverage status from `coverage-ledger.js`.
enum CoverageStatus: String, Codable, Sendable, CaseIterable, Identifiable {
    case actionRequired = "ACTION_REQUIRED"
    case error = "ERROR"
    case unverified = "UNVERIFIED"
    case partial = "PARTIAL"
    case verifiedSafe = "VERIFIED_SAFE"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .verifiedSafe: return "Verified Safe"
        case .actionRequired: return "Action Required"
        case .partial: return "Partial"
        case .unverified: return "Unverified"
        case .error: return "Error"
        }
    }

    var shortLabel: String {
        switch self {
        case .verifiedSafe: return "Safe"
        case .actionRequired: return "Action"
        case .partial: return "Partial"
        case .unverified: return "Unverified"
        case .error: return "Error"
        }
    }

    var iconName: String {
        switch self {
        case .verifiedSafe: return "checkmark.shield.fill"
        case .actionRequired: return "exclamationmark.triangle.fill"
        case .partial: return "shield.lefthalf.filled"
        case .unverified: return "questionmark.circle.fill"
        case .error: return "xmark.octagon.fill"
        }
    }

    var sortPriority: Int {
        switch self {
        case .actionRequired: return 0
        case .error: return 1
        case .unverified: return 2
        case .partial: return 3
        case .verifiedSafe: return 4
        }
    }

    var badgeBackground: Color {
        switch self {
        case .verifiedSafe: return DLTheme.safeBg
        case .actionRequired: return DLTheme.actionBg
        case .partial: return DLTheme.partialBg
        case .unverified: return DLTheme.unverifiedBg
        case .error: return DLTheme.errorBg
        }
    }

    var badgeForeground: Color {
        switch self {
        case .verifiedSafe: return DLTheme.safeFg
        case .actionRequired: return DLTheme.actionFg
        case .partial: return DLTheme.partialFg
        case .unverified: return DLTheme.unverifiedFg
        case .error: return DLTheme.errorFg
        }
    }

    var accentColor: Color {
        switch self {
        case .verifiedSafe: return DLTheme.positive
        case .actionRequired: return DLTheme.actionOrange
        case .partial: return DLTheme.warning
        case .unverified: return DLTheme.muted
        case .error: return DLTheme.danger
        }
    }
}

struct CoverageCounts: Codable, Sendable, Equatable {
    let verifiedSafe: Int
    let actionRequired: Int
    let partial: Int
    let unverified: Int
    let error: Int

    enum CodingKeys: String, CodingKey {
        case verifiedSafe = "VERIFIED_SAFE"
        case actionRequired = "ACTION_REQUIRED"
        case partial = "PARTIAL"
        case unverified = "UNVERIFIED"
        case error = "ERROR"
    }

    init(
        verifiedSafe: Int = 0,
        actionRequired: Int = 0,
        partial: Int = 0,
        unverified: Int = 0,
        error: Int = 0
    ) {
        self.verifiedSafe = verifiedSafe
        self.actionRequired = actionRequired
        self.partial = partial
        self.unverified = unverified
        self.error = error
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        verifiedSafe = try c.decodeIfPresent(Int.self, forKey: .verifiedSafe) ?? 0
        actionRequired = try c.decodeIfPresent(Int.self, forKey: .actionRequired) ?? 0
        partial = try c.decodeIfPresent(Int.self, forKey: .partial) ?? 0
        unverified = try c.decodeIfPresent(Int.self, forKey: .unverified) ?? 0
        error = try c.decodeIfPresent(Int.self, forKey: .error) ?? 0
    }

    func count(for status: CoverageStatus) -> Int {
        switch status {
        case .verifiedSafe: return verifiedSafe
        case .actionRequired: return actionRequired
        case .partial: return partial
        case .unverified: return unverified
        case .error: return error
        }
    }
}

struct CoverageSummaryResponse: Codable, Sendable {
    let generatedAt: Double?
    let total: Int
    let pilotCount: Int
    let counts: CoverageCounts
    let actionRequiredLeagues: [String]
    let errorLeagues: [String]
    let leagues: [CoverageLeagueEntry]

    init(
        generatedAt: Double?,
        total: Int,
        pilotCount: Int,
        counts: CoverageCounts,
        actionRequiredLeagues: [String],
        errorLeagues: [String],
        leagues: [CoverageLeagueEntry]
    ) {
        self.generatedAt = generatedAt
        self.total = total
        self.pilotCount = pilotCount
        self.counts = counts
        self.actionRequiredLeagues = actionRequiredLeagues
        self.errorLeagues = errorLeagues
        self.leagues = leagues
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        generatedAt = try c.decodeIfPresent(Double.self, forKey: .generatedAt)
        total = try c.decodeIfPresent(Int.self, forKey: .total) ?? 0
        pilotCount = try c.decodeIfPresent(Int.self, forKey: .pilotCount) ?? 0
        counts = try c.decodeIfPresent(CoverageCounts.self, forKey: .counts) ?? CoverageCounts()
        actionRequiredLeagues = try c.decodeIfPresent([String].self, forKey: .actionRequiredLeagues) ?? []
        errorLeagues = try c.decodeIfPresent([String].self, forKey: .errorLeagues) ?? []
        leagues = try c.decodeIfPresent([CoverageLeagueEntry].self, forKey: .leagues) ?? []
    }
}

struct CoverageLeagueEntry: Codable, Sendable, Identifiable, Hashable {
    var id: String { leagueId }

    let leagueId: String
    let leagueName: String
    let platform: String
    let sport: String
    let format: String
    let pilot: Bool
    let archiveOnly: Bool
    let monitoringMode: String?
    let status: CoverageStatus
    let lastSuccessfulReadAt: Double?
    let lastTransactionScanAt: Double?
    let lineupHorizonChecked: LineupHorizon?
    let locks: CoverageLocksSummary?
    let lineupMode: LineupModeConfig?
    let irStatus: IRStatusSummary?
    let settings: CoverageSettingsSummary?
    let transactions: CoverageTransactionsSummary?
    let issues: [CoverageIssue]
    let advisories: [CoverageAdvisory]
    let uncertainty: [String]
    let weeklyGames: [WeeklyStarterGame]
    let weeklySchedule: WeeklyScheduleSummary?
    let taxiSquad: [TaxiSquadPlayer]
    let taxiSlots: Int
    let checkedAt: Double?

    init(
        leagueId: String,
        leagueName: String,
        platform: String,
        sport: String,
        format: String,
        pilot: Bool,
        archiveOnly: Bool = false,
        monitoringMode: String? = nil,
        status: CoverageStatus,
        lastSuccessfulReadAt: Double? = nil,
        lastTransactionScanAt: Double? = nil,
        lineupHorizonChecked: LineupHorizon? = nil,
        locks: CoverageLocksSummary? = nil,
        lineupMode: LineupModeConfig? = nil,
        irStatus: IRStatusSummary? = nil,
        settings: CoverageSettingsSummary? = nil,
        transactions: CoverageTransactionsSummary? = nil,
        issues: [CoverageIssue] = [],
        advisories: [CoverageAdvisory] = [],
        uncertainty: [String] = [],
        weeklyGames: [WeeklyStarterGame] = [],
        weeklySchedule: WeeklyScheduleSummary? = nil,
        taxiSquad: [TaxiSquadPlayer] = [],
        taxiSlots: Int = 0,
        checkedAt: Double? = nil
    ) {
        self.leagueId = leagueId
        self.leagueName = leagueName
        self.platform = platform
        self.sport = sport
        self.format = format
        self.pilot = pilot
        self.archiveOnly = archiveOnly
        self.monitoringMode = monitoringMode
        self.status = status
        self.lastSuccessfulReadAt = lastSuccessfulReadAt
        self.lastTransactionScanAt = lastTransactionScanAt
        self.lineupHorizonChecked = lineupHorizonChecked
        self.locks = locks
        self.lineupMode = lineupMode
        self.irStatus = irStatus
        self.settings = settings
        self.transactions = transactions
        self.issues = issues
        self.advisories = advisories
        self.uncertainty = uncertainty
        self.weeklyGames = weeklyGames
        self.weeklySchedule = weeklySchedule
        self.taxiSquad = taxiSquad
        self.taxiSlots = taxiSlots
        self.checkedAt = checkedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        leagueId = try c.decode(String.self, forKey: .leagueId)
        leagueName = try c.decodeIfPresent(String.self, forKey: .leagueName) ?? leagueId
        platform = try c.decodeIfPresent(String.self, forKey: .platform) ?? "yahoo"
        sport = try c.decodeIfPresent(String.self, forKey: .sport) ?? "nfl"
        format = try c.decodeIfPresent(String.self, forKey: .format) ?? ""
        pilot = try c.decodeIfPresent(Bool.self, forKey: .pilot) ?? false
        archiveOnly = try c.decodeIfPresent(Bool.self, forKey: .archiveOnly) ?? false
        monitoringMode = try c.decodeIfPresent(String.self, forKey: .monitoringMode)
        status = try c.decodeIfPresent(CoverageStatus.self, forKey: .status) ?? .unverified
        lastSuccessfulReadAt = try c.decodeIfPresent(Double.self, forKey: .lastSuccessfulReadAt)
        lastTransactionScanAt = try c.decodeIfPresent(Double.self, forKey: .lastTransactionScanAt)
        lineupHorizonChecked = try c.decodeIfPresent(LineupHorizon.self, forKey: .lineupHorizonChecked)
        locks = try c.decodeIfPresent(CoverageLocksSummary.self, forKey: .locks)
        lineupMode = try c.decodeIfPresent(LineupModeConfig.self, forKey: .lineupMode)
        irStatus = try c.decodeIfPresent(IRStatusSummary.self, forKey: .irStatus)
        settings = try c.decodeIfPresent(CoverageSettingsSummary.self, forKey: .settings)
        transactions = try c.decodeIfPresent(CoverageTransactionsSummary.self, forKey: .transactions)
        issues = try c.decodeIfPresent([CoverageIssue].self, forKey: .issues) ?? []
        advisories = try c.decodeIfPresent([CoverageAdvisory].self, forKey: .advisories) ?? []
        uncertainty = try c.decodeIfPresent([String].self, forKey: .uncertainty) ?? []
        weeklyGames = try c.decodeIfPresent([WeeklyStarterGame].self, forKey: .weeklyGames) ?? []
        weeklySchedule = try c.decodeIfPresent(WeeklyScheduleSummary.self, forKey: .weeklySchedule)
        taxiSquad = try c.decodeIfPresent([TaxiSquadPlayer].self, forKey: .taxiSquad) ?? []
        taxiSlots = try c.decodeIfPresent(Int.self, forKey: .taxiSlots) ?? 0
        checkedAt = try c.decodeIfPresent(Double.self, forKey: .checkedAt)
    }

    var resolvedTaxiSlots: Int {
        if taxiSlots > 0 { return taxiSlots }
        if let raw = settings?.taxiRules["taxi_slots"], let n = Int(raw), n > 0 { return n }
        return 0
    }

    var isRoto: Bool {
        format.lowercased().contains("roto")
    }

    var isAuction: Bool {
        format.lowercased().contains("auction")
    }

    var isGuillotine: Bool {
        format.lowercased().contains("guillotine") || leagueName.lowercased().contains("guillotine")
    }

    var isArchiveOnly: Bool {
        archiveOnly || monitoringMode == "archive_only"
    }

    var oneLineSummary: String {
        if isArchiveOnly {
            return "Archive-only · daily alerts muted"
        }
        if !issues.isEmpty {
            let count = issues.count
            return "\(count) action item\(count == 1 ? "" : "s") · \(horizonShort)"
        }
        if !uncertainty.isEmpty {
            return uncertainty[0]
        }
        if !advisories.isEmpty {
            return "All clear · \(advisories.count) advisory"
        }
        return "All clear · \(horizonShort)"
    }

    var horizonShort: String {
        guard let h = lineupHorizonChecked, h.days > 0 else { return "not audited" }
        return "\(h.days)d horizon\(h.complete ? "" : " (incomplete)")"
    }
}

struct LineupHorizon: Codable, Sendable, Hashable {
    let days: Int
    let dates: [String]
    let complete: Bool

    init(days: Int = 0, dates: [String] = [], complete: Bool = false) {
        self.days = days
        self.dates = dates
        self.complete = complete
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        days = try c.decodeIfPresent(Int.self, forKey: .days) ?? 0
        dates = try c.decodeIfPresent([String].self, forKey: .dates) ?? []
        complete = try c.decodeIfPresent(Bool.self, forKey: .complete) ?? false
    }
}

struct CoverageLocksSummary: Codable, Sendable, Hashable {
    let lineupPeriod: String
    let nextLockAt: Double?
    let nextLockLabel: String?

    init(lineupPeriod: String = "daily", nextLockAt: Double? = nil, nextLockLabel: String? = nil) {
        self.lineupPeriod = lineupPeriod
        self.nextLockAt = nextLockAt
        self.nextLockLabel = nextLockLabel
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        lineupPeriod = try c.decodeIfPresent(String.self, forKey: .lineupPeriod) ?? "daily"
        nextLockAt = try c.decodeIfPresent(Double.self, forKey: .nextLockAt)
        nextLockLabel = try c.decodeIfPresent(String.self, forKey: .nextLockLabel)
    }
}

struct IRStatusSummary: Codable, Sendable, Hashable {
    let result: String
    let openCount: Int
    let unverifiedCount: Int
    let checkedAt: Double?

    init(result: String, openCount: Int = 0, unverifiedCount: Int = 0, checkedAt: Double? = nil) {
        self.result = result
        self.openCount = openCount
        self.unverifiedCount = unverifiedCount
        self.checkedAt = checkedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        result = try c.decodeIfPresent(String.self, forKey: .result) ?? "unknown"
        openCount = try c.decodeIfPresent(Int.self, forKey: .openCount) ?? 0
        unverifiedCount = try c.decodeIfPresent(Int.self, forKey: .unverifiedCount) ?? 0
        checkedAt = try c.decodeIfPresent(Double.self, forKey: .checkedAt)
    }
}

struct CoverageSettingsSummary: Codable, Sendable, Hashable {
    let checkedAt: Double?
    let ilSlots: [ILSlot]
    let taxiRules: [String: String]
    let manualIlEligibleStatuses: String?
    let manualIlNote: String?
    let rules: [String: JSONValue]
    let unacknowledgedChangeCount: Int
    let recentChanges: [SettingChangeRecord]

    struct ILSlot: Codable, Sendable, Hashable {
        let position: String
        let count: Int
    }

    init(
        checkedAt: Double? = nil,
        ilSlots: [ILSlot] = [],
        taxiRules: [String: String] = [:],
        manualIlEligibleStatuses: String? = nil,
        manualIlNote: String? = nil,
        rules: [String: JSONValue] = [:],
        unacknowledgedChangeCount: Int = 0,
        recentChanges: [SettingChangeRecord] = []
    ) {
        self.checkedAt = checkedAt
        self.ilSlots = ilSlots
        self.taxiRules = taxiRules
        self.manualIlEligibleStatuses = manualIlEligibleStatuses
        self.manualIlNote = manualIlNote
        self.rules = rules
        self.unacknowledgedChangeCount = unacknowledgedChangeCount
        self.recentChanges = recentChanges
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        checkedAt = try c.decodeIfPresent(Double.self, forKey: .checkedAt)
        ilSlots = try c.decodeIfPresent([ILSlot].self, forKey: .ilSlots) ?? []
        taxiRules = try c.decodeIfPresent([String: String].self, forKey: .taxiRules) ?? [:]
        manualIlEligibleStatuses = try c.decodeIfPresent(String.self, forKey: .manualIlEligibleStatuses)
        manualIlNote = try c.decodeIfPresent(String.self, forKey: .manualIlNote)
        rules = try c.decodeIfPresent([String: JSONValue].self, forKey: .rules) ?? [:]
        unacknowledgedChangeCount = try c.decodeIfPresent(Int.self, forKey: .unacknowledgedChangeCount) ?? 0
        recentChanges = try c.decodeIfPresent([SettingChangeRecord].self, forKey: .recentChanges) ?? []
    }

    var taxiRulesMeta: [String] {
        var parts: [String] = []
        if let yrs = taxiRules["taxi_years"], !yrs.isEmpty, yrs != "0" {
            parts.append("up to \(yrs) yr\(yrs == "1" ? "" : "s")")
        }
        if let deadline = taxiRules["taxi_deadline"], !deadline.isEmpty, deadline != "0" {
            parts.append("locks Wk \(deadline)")
        }
        if taxiRules["taxi_allow_vets"] == "1" {
            parts.append("vets allowed")
        }
        return parts
    }
}

struct SettingChangeRecord: Codable, Sendable, Hashable, Identifiable {
    var id: String { "\(area).\(field).\(detectedAt ?? 0)" }
    let area: String
    let field: String
    let before: JSONValue?
    let after: JSONValue?
    let detectedAt: Double?
}

struct CoverageTransactionsSummary: Codable, Sendable, Hashable {
    let scannedAt: Double?
    let lastTransactionKey: String?
    let recentMyMovesCount: Int
    let recentMyWaiverOutcomesCount: Int
    let recentDropsCount: Int
    let recentWaiverOutcomesCount: Int
    let recentCommishActionsCount: Int

    init(
        scannedAt: Double? = nil,
        lastTransactionKey: String? = nil,
        recentMyMovesCount: Int = 0,
        recentMyWaiverOutcomesCount: Int = 0,
        recentDropsCount: Int = 0,
        recentWaiverOutcomesCount: Int = 0,
        recentCommishActionsCount: Int = 0
    ) {
        self.scannedAt = scannedAt
        self.lastTransactionKey = lastTransactionKey
        self.recentMyMovesCount = recentMyMovesCount
        self.recentMyWaiverOutcomesCount = recentMyWaiverOutcomesCount
        self.recentDropsCount = recentDropsCount
        self.recentWaiverOutcomesCount = recentWaiverOutcomesCount
        self.recentCommishActionsCount = recentCommishActionsCount
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        scannedAt = try c.decodeIfPresent(Double.self, forKey: .scannedAt)
        lastTransactionKey = try c.decodeIfPresent(String.self, forKey: .lastTransactionKey)
        recentMyMovesCount = try c.decodeIfPresent(Int.self, forKey: .recentMyMovesCount) ?? 0
        recentMyWaiverOutcomesCount = try c.decodeIfPresent(Int.self, forKey: .recentMyWaiverOutcomesCount) ?? 0
        recentDropsCount = try c.decodeIfPresent(Int.self, forKey: .recentDropsCount) ?? 0
        recentWaiverOutcomesCount = try c.decodeIfPresent(Int.self, forKey: .recentWaiverOutcomesCount) ?? 0
        recentCommishActionsCount = try c.decodeIfPresent(Int.self, forKey: .recentCommishActionsCount) ?? 0
    }
}

struct IssuePlayerRef: Codable, Sendable, Hashable, Identifiable {
    var id: String { "\(playerKey ?? name)-\(slot ?? "")" }
    let playerKey: String?
    let name: String
    let pos: String?
    let team: String?
    let slot: String?
    let status: String?

    enum CodingKeys: String, CodingKey {
        case playerKey = "player_key"
        case name
        case pos
        case team
        case slot
        case status
    }

    init(playerKey: String? = nil, name: String, pos: String? = nil, team: String? = nil, slot: String? = nil, status: String? = nil) {
        self.playerKey = playerKey
        self.name = name
        self.pos = pos
        self.team = team
        self.slot = slot
        self.status = status
    }
}

struct CoverageIssueDetail: Codable, Sendable, Hashable {
    let date: String?
    let slot: String?
    let missingCount: Int?
    let starter: IssuePlayerRef?
    let player: IssuePlayerRef?
    let players: [IssuePlayerRef]?
    let replacements: [IssuePlayerRef]?
    let benchPlayers: [IssuePlayerRef]?
    let idleStarters: [IssuePlayerRef]?
    let area: String?
    let field: String?
    let before: JSONValue?
    let after: JSONValue?

    init(
        date: String? = nil,
        slot: String? = nil,
        missingCount: Int? = nil,
        starter: IssuePlayerRef? = nil,
        player: IssuePlayerRef? = nil,
        players: [IssuePlayerRef]? = nil,
        replacements: [IssuePlayerRef]? = nil,
        benchPlayers: [IssuePlayerRef]? = nil,
        idleStarters: [IssuePlayerRef]? = nil,
        area: String? = nil,
        field: String? = nil,
        before: JSONValue? = nil,
        after: JSONValue? = nil
    ) {
        self.date = date
        self.slot = slot
        self.missingCount = missingCount
        self.starter = starter
        self.player = player
        self.players = players
        self.replacements = replacements
        self.benchPlayers = benchPlayers
        self.idleStarters = idleStarters
        self.area = area
        self.field = field
        self.before = before
        self.after = after
    }
}

struct CoverageIssue: Codable, Sendable, Hashable, Identifiable {
    var id: String { "\(code)|\(message)" }
    let code: String
    let severity: String?
    let message: String
    let detail: CoverageIssueDetail?

    init(code: String, severity: String? = "action", message: String, detail: CoverageIssueDetail? = nil) {
        self.code = code
        self.severity = severity
        self.message = message
        self.detail = detail
    }

    var badgeTitle: String {
        switch code {
        case "empty_starter_slot", "empty_starter_slot_no_bench_fit": return "Empty Slot"
        case "injured_starter_with_replacement": return "OUT Starter"
        case "injured_starter_weekly": return "Weekly OUT"
        case "idle_starter_with_playing_bench": return "Bench Swap"
        case "zero_game_starter_weekly": return "0-Game Starter"
        case "bye_starter_with_replacement": return "Bye Starter"
        case "post_acquisition_benched": return "New Add on BN"
        case "post_transaction_lineup_reset": return "Lineup Reset"
        case "sleeper_stuck_ir_blocks_lineup": return "Sleeper IR Block"
        case "dropped_player_in_lineup": return "Dropped in Slot"
        case "commissioner_settings_changed": return "Setting Changed"
        case "sync_error": return "Sync Error"
        default: return code.replacingOccurrences(of: "_", with: " ").capitalized
        }
    }
}

struct CoverageAdvisory: Codable, Sendable, Hashable, Identifiable {
    var id: String { "\(code)|\(message)" }
    let code: String
    let message: String
}

struct WeeklyStarterGame: Codable, Sendable, Hashable, Identifiable {
    var id: String { "\(slot)|\(posGroup ?? "")|\(name)|\(team)" }
    let name: String
    let slot: String
    let posGroup: String?
    let isStarter: Bool?
    let team: String
    let status: String?
    let gamesInWindow: Int?

    init(
        name: String,
        slot: String,
        posGroup: String? = nil,
        isStarter: Bool? = nil,
        team: String = "",
        status: String? = nil,
        gamesInWindow: Int? = nil
    ) {
        self.name = name
        self.slot = slot
        self.posGroup = posGroup
        self.isStarter = isStarter
        self.team = team
        self.status = status
        self.gamesInWindow = gamesInWindow
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        slot = try c.decodeIfPresent(String.self, forKey: .slot) ?? ""
        posGroup = try c.decodeIfPresent(String.self, forKey: .posGroup)
        isStarter = try c.decodeIfPresent(Bool.self, forKey: .isStarter)
        team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
        status = try c.decodeIfPresent(String.self, forKey: .status)
        gamesInWindow = try c.decodeIfPresent(Int.self, forKey: .gamesInWindow)
    }
}

struct WeeklyScheduleSummary: Codable, Sendable, Hashable {
    let label: String
    let start: String
    let end: String
    let players: [WeeklyStarterGame]

    init(label: String = "", start: String = "", end: String = "", players: [WeeklyStarterGame] = []) {
        self.label = label
        self.start = start
        self.end = end
        self.players = players
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        label = try c.decodeIfPresent(String.self, forKey: .label) ?? ""
        start = try c.decodeIfPresent(String.self, forKey: .start) ?? ""
        end = try c.decodeIfPresent(String.self, forKey: .end) ?? ""
        players = try c.decodeIfPresent([WeeklyStarterGame].self, forKey: .players) ?? []
    }
}

struct TaxiSquadPlayer: Codable, Sendable, Hashable, Identifiable {
    var id: String { playerKey }
    let playerKey: String
    let name: String
    let pos: String
    let team: String
    let status: String?
    let yearsExp: Int?

    init(
        playerKey: String,
        name: String,
        pos: String = "",
        team: String = "",
        status: String? = nil,
        yearsExp: Int? = nil
    ) {
        self.playerKey = playerKey
        self.name = name
        self.pos = pos
        self.team = team
        self.status = status
        self.yearsExp = yearsExp
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        playerKey = try c.decodeIfPresent(String.self, forKey: .playerKey) ?? name
        pos = try c.decodeIfPresent(String.self, forKey: .pos) ?? ""
        team = try c.decodeIfPresent(String.self, forKey: .team) ?? ""
        status = try c.decodeIfPresent(String.self, forKey: .status)
        yearsExp = try c.decodeIfPresent(Int.self, forKey: .yearsExp)
    }
}

struct CoverageActionResponse: Codable, Sendable {
    let ok: Bool
    let coverage: CoverageLeagueEntry?
}

struct LineupModeResponse: Codable, Sendable {
    let ok: Bool
    let leagueId: String
    let lineupMode: LineupModeConfig
    let archiveOnly: Bool?
    let coverage: CoverageLeagueEntry?
}

struct LineupModeConfig: Codable, Sendable, Equatable, Hashable {
    var ignoreIdleSwaps: Bool
    var efficiencyMode: Bool
    var intentionalBench: [String]
    var note: String
    var updatedAt: Double?

    init(
        ignoreIdleSwaps: Bool = false,
        efficiencyMode: Bool = false,
        intentionalBench: [String] = [],
        note: String = "",
        updatedAt: Double? = nil
    ) {
        self.ignoreIdleSwaps = ignoreIdleSwaps
        self.efficiencyMode = efficiencyMode
        self.intentionalBench = intentionalBench
        self.note = note
        self.updatedAt = updatedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ignoreIdleSwaps = try c.decodeIfPresent(Bool.self, forKey: .ignoreIdleSwaps) ?? false
        efficiencyMode = try c.decodeIfPresent(Bool.self, forKey: .efficiencyMode) ?? false
        intentionalBench = try c.decodeIfPresent([String].self, forKey: .intentionalBench) ?? []
        note = try c.decodeIfPresent(String.self, forKey: .note) ?? ""
        updatedAt = try c.decodeIfPresent(Double.self, forKey: .updatedAt)
    }
}

enum ActionUrgencyHelper {
    /// Mirrors `daily-briefing.js` `actionUrgency()` in Pacific Time (`America/Los_Angeles`).
    static func urgency(dateString: String?, message: String, referenceDate: Date = Date()) -> (tier: Int, label: String, date: String?) {
        let extractedDate: String? = {
            if let d = dateString, !d.isEmpty { return d }
            let trimmed = message.trimmingCharacters(in: .whitespaces)
            if trimmed.count >= 11 {
                let prefix = String(trimmed.prefix(10))
                let sep = trimmed[trimmed.index(trimmed.startIndex, offsetBy: 10)]
                if sep == ":", prefix.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil {
                    return prefix
                }
            }
            return nil
        }()

        guard let date = extractedDate else {
            return (0, "NOW", nil)
        }

        let fmt = DateFormatter()
        fmt.timeZone = TimeZone(identifier: "America/Los_Angeles")
        fmt.locale = Locale(identifier: "en_US_POSIX")
        fmt.dateFormat = "yyyy-MM-dd"
        let today = fmt.string(from: referenceDate)
        let tomorrowDate = Calendar(identifier: .gregorian).date(byAdding: .day, value: 1, to: referenceDate) ?? referenceDate
        let tomorrow = fmt.string(from: tomorrowDate)

        if date <= today { return (0, "TODAY", date) }
        if date == tomorrow { return (1, "TOMORROW", date) }
        return (2, date, date)
    }
}

struct FalseNegativeRecord: Codable, Sendable, Identifiable {
    let id: String
    let loggedAt: Double?
    let date: String
    let category: String
    let player: String
    let expectedStatus: String
    let actualStatus: String
    let description: String
}

struct FalseNegativesListResponse: Codable, Sendable {
    let leagueId: String
    let count: Int
    let entries: [FalseNegativeRecord]
}

struct FalseNegativeCreateResponse: Codable, Sendable {
    let ok: Bool
    let record: FalseNegativeRecord
    let count: Int
}
