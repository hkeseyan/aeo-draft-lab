import Foundation

/// Representative offline preview fixtures mirroring real AEO Draft Lab league shapes
/// so Simulator testing and visual/UX review sessions work even without live credentials.
enum SampleData {
    private static let nowMs = Date().timeIntervalSince1970 * 1000.0
    private static let twelveMinAgoMs = nowMs - 12 * 60 * 1000.0

    static let coverageLeagues: [CoverageLeagueEntry] = [
        CoverageLeagueEntry(
            leagueId: "yahoo-exhibit-10",
            leagueName: "Exhibit 10",
            platform: "yahoo",
            sport: "nba",
            format: "H2H Cat / Redraft",
            pilot: true,
            status: .actionRequired,
            lastSuccessfulReadAt: twelveMinAgoMs,
            lastTransactionScanAt: twelveMinAgoMs,
            lineupHorizonChecked: LineupHorizon(days: 3, dates: ["2026-12-29", "2026-12-30", "2026-12-31"], complete: true),
            lineupMode: LineupModeConfig(ignoreIdleSwaps: false, efficiencyMode: false, intentionalBench: ["Jayson Tatum"], note: "Resting return-to-play ramp"),
            irStatus: IRStatusSummary(result: "clear", openCount: 0, unverifiedCount: 0, checkedAt: twelveMinAgoMs),
            settings: CoverageSettingsSummary(
                checkedAt: twelveMinAgoMs,
                ilSlots: [.init(position: "IL+", count: 2)],
                manualIlEligibleStatuses: "INJ, O, OFS, Q, D, P",
                manualIlNote: "Confirmed Dec 27 Yahoo screenshot",
                rules: [
                    "waiver_type": .string("FR"),
                    "uses_faab": .string("1"),
                    "max_weekly_adds": .string("4"),
                    "trade_end_date": .string("2027-03-04"),
                ],
                unacknowledgedChangeCount: 0,
                recentChanges: []
            ),
            transactions: CoverageTransactionsSummary(
                scannedAt: twelveMinAgoMs,
                lastTransactionKey: "478.l.69840.tr.297",
                recentMyMovesCount: 1,
                recentMyWaiverOutcomesCount: 1,
                recentDropsCount: 5,
                recentWaiverOutcomesCount: 2,
                recentCommishActionsCount: 0
            ),
            issues: [
                CoverageIssue(
                    code: "idle_starter_with_playing_bench",
                    severity: "action",
                    message: "2026-12-30: 2 playing bench player(s) (Jayson Tatum (BOS), Derik Queen (NOP)) can replace idle starter(s): F Cameron Johnson (DEN), C Donovan Clingan (POR).",
                    detail: CoverageIssueDetail(
                        date: "2026-12-30",
                        slot: nil,
                        missingCount: nil,
                        starter: nil,
                        player: nil,
                        replacements: nil,
                        benchPlayers: [
                            IssuePlayerRef(name: "Jayson Tatum", pos: "SF/PF", team: "BOS"),
                            IssuePlayerRef(name: "Derik Queen", pos: "PF/C", team: "NOP"),
                        ],
                        idleStarters: [
                            IssuePlayerRef(name: "Cameron Johnson", team: "DEN", slot: "F"),
                            IssuePlayerRef(name: "Donovan Clingan", team: "POR", slot: "C"),
                        ],
                        area: nil,
                        field: nil,
                        before: nil,
                        after: nil
                    )
                ),
            ],
            advisories: [],
            uncertainty: [],
            checkedAt: nowMs
        ),
        CoverageLeagueEntry(
            leagueId: "fantastic-auction",
            leagueName: "Fantastic Keeper Auction",
            platform: "yahoo",
            sport: "nfl",
            format: "Full PPR / Auction Keeper",
            pilot: true,
            status: .actionRequired,
            lastSuccessfulReadAt: twelveMinAgoMs,
            lastTransactionScanAt: twelveMinAgoMs,
            lineupHorizonChecked: LineupHorizon(days: 1, dates: ["2026-12-29"], complete: true),
            irStatus: IRStatusSummary(result: "clear", openCount: 0, unverifiedCount: 0, checkedAt: twelveMinAgoMs),
            settings: CoverageSettingsSummary(
                checkedAt: twelveMinAgoMs,
                ilSlots: [.init(position: "IR", count: 2)],
                rules: ["uses_faab": .string("1"), "trade_end_date": .string("2026-11-21")],
                unacknowledgedChangeCount: 1,
                recentChanges: [
                    SettingChangeRecord(
                        area: "rules",
                        field: "waiver_time",
                        before: .string("2"),
                        after: .string("1"),
                        detectedAt: twelveMinAgoMs
                    ),
                ]
            ),
            transactions: CoverageTransactionsSummary(
                scannedAt: twelveMinAgoMs,
                lastTransactionKey: "461.l.835427.tr.184",
                recentMyMovesCount: 1,
                recentMyWaiverOutcomesCount: 1,
                recentDropsCount: 3,
                recentWaiverOutcomesCount: 4,
                recentCommishActionsCount: 0
            ),
            issues: [
                CoverageIssue(
                    code: "injured_starter_with_replacement",
                    severity: "action",
                    message: "2026-12-29: Chris Olave (O) is starting at FLEX while healthy bench option(s) play (Tee Higgins, Jauan Jennings).",
                    detail: CoverageIssueDetail(
                        date: "2026-12-29",
                        slot: "FLEX",
                        missingCount: nil,
                        starter: IssuePlayerRef(name: "Chris Olave", team: "NO", status: "O"),
                        player: nil,
                        replacements: [
                            IssuePlayerRef(name: "Tee Higgins", pos: "WR", team: "CIN"),
                            IssuePlayerRef(name: "Jauan Jennings", pos: "WR", team: "SF"),
                        ],
                        benchPlayers: nil,
                        idleStarters: nil,
                        area: nil,
                        field: nil,
                        before: nil,
                        after: nil
                    )
                ),
                CoverageIssue(
                    code: "commissioner_settings_changed",
                    severity: "action",
                    message: "League setting changed (rules.waiver_time): \"2\" -> \"1\"",
                    detail: CoverageIssueDetail(
                        date: nil,
                        slot: nil,
                        missingCount: nil,
                        starter: nil,
                        player: nil,
                        replacements: nil,
                        benchPlayers: nil,
                        idleStarters: nil,
                        area: "rules",
                        field: "waiver_time",
                        before: .string("2"),
                        after: .string("1")
                    )
                ),
            ],
            advisories: [],
            uncertainty: [],
            checkedAt: nowMs
        ),
        CoverageLeagueEntry(
            leagueId: "yahoo-prize-cat-3175",
            leagueName: "Yahoo Prize H2H-Cat 3175",
            platform: "yahoo",
            sport: "nhl",
            format: "H2H Cat / Redraft",
            pilot: true,
            status: .verifiedSafe,
            lastSuccessfulReadAt: twelveMinAgoMs,
            lastTransactionScanAt: twelveMinAgoMs,
            lineupHorizonChecked: LineupHorizon(days: 3, dates: ["2026-12-29", "2026-12-30", "2026-12-31"], complete: true),
            lineupMode: LineupModeConfig(ignoreIdleSwaps: false, efficiencyMode: false, intentionalBench: ["Jayson Tatum"], note: "Resting return-to-play ramp"),
            irStatus: IRStatusSummary(result: "clear", openCount: 0, unverifiedCount: 0, checkedAt: twelveMinAgoMs),
            transactions: CoverageTransactionsSummary(
                scannedAt: twelveMinAgoMs,
                lastTransactionKey: "465.l.3175.tr.129",
                recentMyMovesCount: 0,
                recentMyWaiverOutcomesCount: 2,
                recentDropsCount: 2,
                recentWaiverOutcomesCount: 5,
                recentCommishActionsCount: 0
            ),
            checkedAt: nowMs
        ),
        CoverageLeagueEntry(
            leagueId: "game-of-zones-dynasty",
            leagueName: "Game of Zones",
            platform: "yahoo",
            sport: "nba",
            format: "Roto / Auction Keeper",
            pilot: false,
            status: .verifiedSafe,
            lastSuccessfulReadAt: twelveMinAgoMs,
            lastTransactionScanAt: twelveMinAgoMs,
            lineupHorizonChecked: LineupHorizon(days: 3, dates: ["2026-12-29", "2026-12-30", "2026-12-31"], complete: true),
            lineupMode: LineupModeConfig(ignoreIdleSwaps: true, efficiencyMode: false, intentionalBench: [], note: "Games-cap roto guard"),
            settings: CoverageSettingsSummary(
                checkedAt: twelveMinAgoMs,
                ilSlots: [.init(position: "IL", count: 2)],
                manualIlEligibleStatuses: "INJ, O, OFS",
                manualIlNote: "Strict roto keeper"
            ),
            advisories: [
                CoverageAdvisory(
                    code: "idle_starter_with_playing_bench",
                    message: "2026-12-29: 1 playing bench player can replace idle starter [games-cap roto]."
                ),
            ],
            checkedAt: nowMs
        ),
        CoverageLeagueEntry(
            leagueId: "peak-d23-dynasty-25",
            leagueName: "Peak D23 Dynasty",
            platform: "sleeper",
            sport: "nfl",
            format: "Dynasty / Superflex",
            pilot: false,
            status: .partial,
            lastSuccessfulReadAt: twelveMinAgoMs,
            lastTransactionScanAt: twelveMinAgoMs,
            lineupHorizonChecked: LineupHorizon(days: 1, dates: ["2026-12-29"], complete: true),
            settings: CoverageSettingsSummary(
                checkedAt: twelveMinAgoMs,
                ilSlots: [.init(position: "IR", count: 3)],
                taxiRules: [
                    "taxi_slots": "4",
                    "taxi_years": "2",
                    "taxi_deadline": "4",
                    "taxi_allow_vets": "1",
                ]
            ),
            uncertainty: ["Free-agent pool uses Sleeper trending snapshot; full wire not scanned."],
            taxiSquad: [
                TaxiSquadPlayer(playerKey: "12498", name: "Mason Taylor", pos: "TE", team: "NYJ", status: nil, yearsExp: 1),
                TaxiSquadPlayer(playerKey: "13269", name: "Fernando Mendoza", pos: "QB", team: "LV", status: nil, yearsExp: 0),
            ],
            taxiSlots: 4,
            checkedAt: nowMs
        ),
        CoverageLeagueEntry(
            leagueId: "guillotine-chop-block",
            leagueName: "Chop Block Guillotine",
            platform: "yahoo",
            sport: "nfl",
            format: "Guillotine / FAAB",
            pilot: false,
            status: .verifiedSafe,
            lastSuccessfulReadAt: twelveMinAgoMs,
            lastTransactionScanAt: twelveMinAgoMs,
            lineupHorizonChecked: LineupHorizon(days: 1, dates: ["2026-12-30"], complete: true),
            checkedAt: nowMs
        ),
        CoverageLeagueEntry(
            leagueId: "fantrax-classic-nhl",
            leagueName: "TRAX50 Classic NHL 76",
            platform: "fantrax",
            sport: "nhl",
            format: "Points / Weekly",
            pilot: false,
            status: .partial,
            lastSuccessfulReadAt: twelveMinAgoMs,
            lineupHorizonChecked: LineupHorizon(days: 7, dates: ["2026-12-29"], complete: true),
            locks: CoverageLocksSummary(
                lineupPeriod: "weekly",
                nextLockLabel: "Weekly — locks Mon before first game (PT)"
            ),
            uncertainty: ["Fantrax transactions and FA wire are not scanned; weekly pre-lock audit active."],
            weeklyGames: [
                WeeklyStarterGame(name: "Connor McDavid", slot: "F", posGroup: "F", isStarter: true, team: "EDM", status: nil, gamesInWindow: 4),
                WeeklyStarterGame(name: "Cale Makar", slot: "D", posGroup: "D", isStarter: true, team: "COL", status: nil, gamesInWindow: 3),
                WeeklyStarterGame(name: "Matthew Tkachuk", slot: "F", posGroup: "F", isStarter: true, team: "FLA", status: "Q", gamesInWindow: 2),
                WeeklyStarterGame(name: "Jake Oettinger", slot: "G", posGroup: "G", isStarter: true, team: "DAL", status: nil, gamesInWindow: 0),
            ],
            weeklySchedule: WeeklyScheduleSummary(
                label: "Next week (Mon 2027-01-04 – Sun 2027-01-10)",
                start: "2027-01-04",
                end: "2027-01-10",
                players: [
                    WeeklyStarterGame(name: "Connor McDavid", slot: "F", posGroup: "F", isStarter: true, team: "EDM", status: nil, gamesInWindow: 4),
                    WeeklyStarterGame(name: "Logan Cooley", slot: "BN", posGroup: "F", isStarter: false, team: "UTA", status: nil, gamesInWindow: 4),
                    WeeklyStarterGame(name: "Matthew Tkachuk", slot: "F", posGroup: "F", isStarter: true, team: "FLA", status: "Q", gamesInWindow: 2),
                    WeeklyStarterGame(name: "Cale Makar", slot: "D", posGroup: "D", isStarter: true, team: "COL", status: nil, gamesInWindow: 3),
                    WeeklyStarterGame(name: "Jake Oettinger", slot: "G", posGroup: "G", isStarter: true, team: "DAL", status: nil, gamesInWindow: 0),
                ]
            ),
            checkedAt: nowMs
        ),
        CoverageLeagueEntry(
            leagueId: "guillotine-archived-2026",
            leagueName: "Off With Their Heads",
            platform: "yahoo",
            sport: "nfl",
            format: "Guillotine / FAAB",
            pilot: false,
            archiveOnly: true,
            monitoringMode: "archive_only",
            status: .verifiedSafe,
            lastSuccessfulReadAt: twelveMinAgoMs,
            checkedAt: nowMs
        ),
    ]

    static var coverageSummary: CoverageSummaryResponse {
        CoverageSummaryResponse(
            generatedAt: nowMs,
            total: coverageLeagues.count,
            pilotCount: coverageLeagues.filter(\.pilot).count,
            counts: CoverageCounts(verifiedSafe: 4, actionRequired: 2, partial: 2, unverified: 0, error: 0),
            actionRequiredLeagues: ["yahoo-exhibit-10", "fantastic-auction"],
            errorLeagues: [],
            leagues: coverageLeagues
        )
    }

    static var dailyBriefing: DailyBriefingResponse {
        DailyBriefingResponse(
            generatedAt: nowMs,
            coverage: .init(
                total: 7,
                counts: CoverageCounts(verifiedSafe: 3, actionRequired: 2, partial: 2, unverified: 0, error: 0),
                archivedCount: 1,
                archivedLeagues: [.init(leagueId: "guillotine-archived-2026", leagueName: "Off With Their Heads")]
            ),
            waiverOutcomes: [
                BriefingWaiverOutcome(
                    leagueId: "fantastic-auction",
                    leagueName: "Fantastic Keeper Auction",
                    sport: "nfl",
                    transactionKey: "461.l.835427.tr.184",
                    timestamp: nowMs / 1000.0 - 7200,
                    faabBid: 18,
                    mine: true,
                    added: [.init(name: "Jauan Jennings", pos: "WR", team: "SF")],
                    dropped: [.init(name: "Romeo Doubs", pos: "WR", team: "GB")]
                ),
                BriefingWaiverOutcome(
                    leagueId: "yahoo-prize-cat-3175",
                    leagueName: "Yahoo Prize H2H-Cat 3175",
                    sport: "nhl",
                    transactionKey: "465.l.3175.tr.129",
                    timestamp: nowMs / 1000.0 - 18000,
                    faabBid: nil,
                    mine: true,
                    added: [.init(name: "Logan Cooley", pos: "C", team: "UTA")],
                    dropped: [.init(name: "Mason McTavish", pos: "C", team: "ANA")]
                ),
            ],
            newlyDropped: [
                BriefingDroppedPlayer(
                    leagueId: "yahoo-exhibit-10",
                    leagueName: "Exhibit 10",
                    sport: "nba",
                    name: "Tari Eason",
                    pos: "SF/PF",
                    team: "HOU",
                    timestamp: nowMs / 1000.0 - 3600,
                    byMe: false,
                    clearDate: "2027-01-01",
                    waiverLocked: true,
                    clearLabel: "Clears Jan 1"
                ),
                BriefingDroppedPlayer(
                    leagueId: "yahoo-prize-cat-3175",
                    leagueName: "Yahoo Prize H2H-Cat 3175",
                    sport: "nhl",
                    name: "Pyotr Kochetkov",
                    pos: "G",
                    team: "CAR",
                    timestamp: nowMs / 1000.0 - 14400,
                    byMe: false,
                    clearDate: nil,
                    waiverLocked: false,
                    clearLabel: "FA now"
                ),
            ],
            actionItems: [
                BriefingActionItem(
                    leagueId: "fantastic-auction",
                    leagueName: "Fantastic Keeper Auction",
                    sport: "nfl",
                    status: .actionRequired,
                    code: "injured_starter_with_replacement",
                    date: "2026-12-29",
                    urgencyTier: 0,
                    urgencyLabel: "TODAY",
                    message: "2026-12-29: Chris Olave (O) is starting at FLEX while healthy bench option(s) play (Tee Higgins, Jauan Jennings).",
                    sourceSyncedAt: twelveMinAgoMs
                ),
                BriefingActionItem(
                    leagueId: "fantastic-auction",
                    leagueName: "Fantastic Keeper Auction",
                    sport: "nfl",
                    status: .actionRequired,
                    code: "commissioner_settings_changed",
                    date: nil,
                    urgencyTier: 0,
                    urgencyLabel: "NOW",
                    message: "League setting changed (rules.waiver_time): \"2\" -> \"1\"",
                    sourceSyncedAt: twelveMinAgoMs
                ),
                BriefingActionItem(
                    leagueId: "yahoo-exhibit-10",
                    leagueName: "Exhibit 10",
                    sport: "nba",
                    status: .actionRequired,
                    code: "idle_starter_with_playing_bench",
                    date: "2026-12-30",
                    urgencyTier: 1,
                    urgencyLabel: "TOMORROW",
                    message: "2026-12-30: 2 playing bench player(s) (Jayson Tatum (BOS), Derik Queen (NOP)) can replace idle starter(s): F Cameron Johnson (DEN), C Donovan Clingan (POR).",
                    sourceSyncedAt: twelveMinAgoMs
                ),
            ],
            advisories: [
                BriefingAdvisory(
                    leagueId: "game-of-zones-dynasty",
                    leagueName: "Game of Zones",
                    sport: "nba",
                    code: "idle_starter_with_playing_bench",
                    message: "2026-12-29: 1 playing bench player can replace idle starter [games-cap roto]."
                ),
            ],
            opinionCatalysts: [
                BriefingOpinionCatalyst(
                    sport: "nba",
                    player: "Zion Williamson",
                    stance: "exclude",
                    excluded: true,
                    catalystType: "usage_trend",
                    summary: "Scoring breakout in Game of Zones (28.2 vs 20.4 pts/g)",
                    leagueName: "Game of Zones"
                ),
                BriefingOpinionCatalyst(
                    sport: "nba",
                    player: "Tari Eason",
                    stance: "target",
                    excluded: false,
                    catalystType: "market_move",
                    summary: "Dropped in Exhibit 10",
                    leagueName: "Exhibit 10"
                ),
            ],
            uncertainty: [
                BriefingUncertainty(
                    leagueId: "peak-d23-dynasty-25",
                    leagueName: "Peak D23 Dynasty",
                    status: .partial,
                    reasons: ["Free-agent pool uses Sleeper trending snapshot; full wire not scanned."]
                ),
            ],
            textSummary: """
            Fantasy briefing — Sample Preview
            Coverage (5 leagues): 2 verified safe, 2 action required, 1 partial, 0 unverified, 0 error.

            Action required (3):
            - Exhibit 10: 2026-12-29: 2 playing bench player(s) (Jayson Tatum, Derik Queen) can replace idle starters.
            - Fantastic Keeper Auction: Chris Olave (O) starting at FLEX while Tee Higgins plays on bench.
            - Fantastic Keeper Auction: League setting changed (rules.waiver_time): 2 -> 1.
            """
        )
    }

    static let savedBriefings: [SavedBriefingEntry] = [
        SavedBriefingEntry(date: "2026-12-28", actionCount: 1, savedAt: nowMs - 86400 * 1000),
        SavedBriefingEntry(date: "2026-12-27", actionCount: 2, savedAt: nowMs - 2 * 86400 * 1000),
    ]

    static let sampleCategoryGaps = CategoryGapsToolResponse(
        tool: "category_gaps",
        leagueId: "game-of-zones-dynasty",
        provenance: ToolProvenance(snapshotAt: twelveMinAgoMs, source: "yahoo_roto_current", readOnly: true, assumptions: ["Sample preview data"]),
        data: .init(
            teamId: "mine",
            teamName: "Hovo",
            gaps: [
                .init(key: "FG%", label: "Field-goal percentage", lowerBetter: false, myValue: 0.484, myRank: 2, myPoints: 5, aheadTeam: .init(id: "t2", name: "Sunny", value: 0.491), gapToAhead: 0.007, pointsIfPassAhead: 1, behindTeam: .init(id: "t3", name: "Mher", value: 0.476), cushionToBehind: 0.008, pointsAtRiskFromBehind: 1),
                .init(key: "FT%", label: "Free-throw percentage", lowerBetter: false, myValue: 0.812, myRank: 2, myPoints: 5, aheadTeam: .init(id: "t4", name: "Sako", value: 0.821), gapToAhead: 0.009, pointsIfPassAhead: 1, behindTeam: .init(id: "t2", name: "Sunny", value: 0.801), cushionToBehind: 0.011, pointsAtRiskFromBehind: 1),
                .init(key: "3PM", label: "3-pointers made", lowerBetter: false, myValue: 612, myRank: 1, myPoints: 6, aheadTeam: nil, gapToAhead: nil, pointsIfPassAhead: nil, behindTeam: .init(id: "t2", name: "Sunny", value: 579), cushionToBehind: 33, pointsAtRiskFromBehind: 1),
                .init(key: "PTS", label: "Points", lowerBetter: false, myValue: 5410, myRank: 2, myPoints: 5, aheadTeam: .init(id: "t2", name: "Sunny", value: 5525), gapToAhead: 115, pointsIfPassAhead: 1, behindTeam: .init(id: "t3", name: "Mher", value: 5280), cushionToBehind: 130, pointsAtRiskFromBehind: 1),
                .init(key: "REB", label: "Rebounds", lowerBetter: false, myValue: 1842, myRank: 4, myPoints: 3, aheadTeam: .init(id: "t3", name: "Mher", value: 1879), gapToAhead: 37, pointsIfPassAhead: 1, behindTeam: .init(id: "t5", name: "Vartan", value: 1790), cushionToBehind: 52, pointsAtRiskFromBehind: 1),
                .init(key: "AST", label: "Assists", lowerBetter: false, myValue: 1215, myRank: 2, myPoints: 5, aheadTeam: .init(id: "t3", name: "Mher", value: 1260), gapToAhead: 45, pointsIfPassAhead: 1, behindTeam: .init(id: "t2", name: "Sunny", value: 1180), cushionToBehind: 35, pointsAtRiskFromBehind: 1),
                .init(key: "STL", label: "Steals", lowerBetter: false, myValue: 311, myRank: 2, myPoints: 5, aheadTeam: .init(id: "t2", name: "Sunny", value: 329), gapToAhead: 18, pointsIfPassAhead: 1, behindTeam: .init(id: "t4", name: "Sako", value: 304), cushionToBehind: 7, pointsAtRiskFromBehind: 1),
                .init(key: "BLK", label: "Blocks", lowerBetter: false, myValue: 218, myRank: 3, myPoints: 4, aheadTeam: .init(id: "t2", name: "Sunny", value: 231), gapToAhead: 13, pointsIfPassAhead: 1, behindTeam: .init(id: "t4", name: "Sako", value: 201), cushionToBehind: 17, pointsAtRiskFromBehind: 1),
                .init(key: "TO", label: "Turnovers", lowerBetter: true, myValue: 598, myRank: 4, myPoints: 3, aheadTeam: .init(id: "t5", name: "Vartan", value: 584), gapToAhead: 14, pointsIfPassAhead: 1, behindTeam: .init(id: "t2", name: "Sunny", value: 622), cushionToBehind: 24, pointsAtRiskFromBehind: 1),
            ],
            closestOpportunities: [
                .init(key: "BLK", label: "BLK", lowerBetter: false, myValue: 218, myRank: 3, myPoints: 4, aheadTeam: .init(id: "t2", name: "Sunny", value: 231), gapToAhead: 13, pointsIfPassAhead: 1, behindTeam: nil, cushionToBehind: nil, pointsAtRiskFromBehind: nil),
                .init(key: "REB", label: "REB", lowerBetter: false, myValue: 1842, myRank: 4, myPoints: 3, aheadTeam: .init(id: "t3", name: "Mher", value: 1879), gapToAhead: 37, pointsIfPassAhead: 1, behindTeam: nil, cushionToBehind: nil, pointsAtRiskFromBehind: nil),
            ],
            mostAtRisk: [
                .init(key: "STL", label: "STL", lowerBetter: false, myValue: 311, myRank: 2, myPoints: 5, aheadTeam: nil, gapToAhead: nil, pointsIfPassAhead: nil, behindTeam: .init(id: "t4", name: "Sako", value: 304), cushionToBehind: 7, pointsAtRiskFromBehind: 1),
            ]
        )
    )

    static let sampleRotoCurrent = RotoCurrentResponse(
        key: "478.l.51902",
        source: "Sample Preview",
        fetchedAt: "2026-12-30T19:00:00Z",
        teams: [
            RotoCurrentTeam(id: "t2", name: "Sunny", mine: false, values: ["FG%": 0.491, "FT%": 0.801, "3PM": 579, "PTS": 5525, "REB": 1920, "AST": 1180, "STL": 329, "BLK": 231, "TO": 622]),
            RotoCurrentTeam(id: "mine", name: "Hovo", mine: true, values: ["FG%": 0.484, "FT%": 0.812, "3PM": 612, "PTS": 5410, "REB": 1842, "AST": 1215, "STL": 311, "BLK": 218, "TO": 598]),
            RotoCurrentTeam(id: "t3", name: "Mher", mine: false, values: ["FG%": 0.476, "FT%": 0.794, "3PM": 540, "PTS": 5280, "REB": 1879, "AST": 1260, "STL": 292, "BLK": 244, "TO": 641]),
            RotoCurrentTeam(id: "t4", name: "Sako", mine: false, values: ["FG%": 0.469, "FT%": 0.821, "3PM": 556, "PTS": 5110, "REB": 1940, "AST": 1110, "STL": 304, "BLK": 201, "TO": 570]),
            RotoCurrentTeam(id: "t5", name: "Vartan", mine: false, values: ["FG%": 0.462, "FT%": 0.788, "3PM": 502, "PTS": 4950, "REB": 1790, "AST": 1090, "STL": 284, "BLK": 188, "TO": 584]),
            RotoCurrentTeam(id: "t6", name: "Aram", mine: false, values: ["FG%": 0.455, "FT%": 0.779, "3PM": 471, "PTS": 4720, "REB": 1715, "AST": 1020, "STL": 265, "BLK": 174, "TO": 559]),
        ]
    )

    static func sampleGuillotineHistory(for leagueId: String) -> GuillotineHistoryResponse? {
        guard leagueId == "guillotine-chop-block" else { return nil }
        return GuillotineHistoryResponse(
            leagueId: "guillotine-chop-block",
            leagueName: "Chop Block Guillotine",
            leagueKey: "461.l.991042",
            season: "2026",
            startingBudget: 1000,
            initialTeams: 18,
            startingMarketCash: 18000,
            eliminationsDetected: 11,
            teamsRemaining: 7,
            totalFaabBids: 64,
            totalFaabSpent: 9840,
            cumulativeDeadBudget: 4120,
            survivingMarketCashFinal: 4040,
            byPhase: [
                "early": GuillotineGroupSummary(count: 26, medianBid: 115, meanBid: 142, maxBid: 410, medianPctWinnerBudget: 14.5, medianPctMarketCash: 0.9, avgTeamsAlive: 16.0, avgMarketCash: 14800),
                "middle": GuillotineGroupSummary(count: 24, medianBid: 168, meanBid: 194, maxBid: 465, medianPctWinnerBudget: 24.0, medianPctMarketCash: 2.1, avgTeamsAlive: 11.2, avgMarketCash: 8400),
                "late": GuillotineGroupSummary(count: 14, medianBid: 142, meanBid: 161, maxBid: 325, medianPctWinnerBudget: 31.5, medianPctMarketCash: 3.4, avgTeamsAlive: 7.5, avgMarketCash: 4600),
            ],
            byPosition: [
                "WR": GuillotineGroupSummary(count: 24, medianBid: 155, meanBid: 182, maxBid: 465, medianPctWinnerBudget: 22.0, medianPctMarketCash: 1.9, avgTeamsAlive: 12.1, avgMarketCash: 9200),
                "RB": GuillotineGroupSummary(count: 22, medianBid: 172, meanBid: 201, maxBid: 410, medianPctWinnerBudget: 25.5, medianPctMarketCash: 2.2, avgTeamsAlive: 11.8, avgMarketCash: 8900),
                "QB": GuillotineGroupSummary(count: 10, medianBid: 88, meanBid: 104, maxBid: 240, medianPctWinnerBudget: 13.0, medianPctMarketCash: 1.1, avgTeamsAlive: 11.0, avgMarketCash: 8200),
                "TE": GuillotineGroupSummary(count: 8, medianBid: 95, meanBid: 112, maxBid: 215, medianPctWinnerBudget: 15.0, medianPctMarketCash: 1.3, avgTeamsAlive: 10.4, avgMarketCash: 7600),
            ],
            waves: [
                GuillotineWaveEntry(wave: 10, date: "2026-11-11", eliminatedTeam: "461.l.991042.t.12", droppedCount: 14, deadBudgetRemoved: 310, teamsAliveAfter: 8, survivingMarketCashAfter: 4680),
                GuillotineWaveEntry(wave: 11, date: "2026-11-18", eliminatedTeam: "461.l.991042.t.4", droppedCount: 14, deadBudgetRemoved: 245, teamsAliveAfter: 7, survivingMarketCashAfter: 4040),
            ],
            bids: [
                GuillotineContextualBid(transactionKey: "tr-901", date: "2026-11-12", timestamp: 1794441600, waveIndex: 10, seasonPhase: "middle", teamsAlive: 8, player: "Ja'Marr Chase", pos: "WR", nflTeam: "CIN", winnerTeamKey: "t.1", faabBid: 325, winnerBudgetBefore: 720, winnerBudgetAfter: 395, pctOfWinnerBudget: 45.1, totalMarketCashBefore: 4680, avgSurvivingBudget: 585, medianSurvivingBudget: 560, maxSurvivingBudget: 790, pctOfMarketCash: 6.9, cumulativeDeadBudget: 3875, dropped: ["Rome Odunze"]),
                GuillotineContextualBid(transactionKey: "tr-902", date: "2026-11-19", timestamp: 1795046400, waveIndex: 11, seasonPhase: "late", teamsAlive: 7, player: "Bijan Robinson", pos: "RB", nflTeam: "ATL", winnerTeamKey: "t.2", faabBid: 265, winnerBudgetBefore: 610, winnerBudgetAfter: 345, pctOfWinnerBudget: 43.4, totalMarketCashBefore: 4040, avgSurvivingBudget: 577, medianSurvivingBudget: 540, maxSurvivingBudget: 740, pctOfMarketCash: 6.6, cumulativeDeadBudget: 4120, dropped: ["Rhamondre Stevenson"]),
                GuillotineContextualBid(transactionKey: "tr-903", date: "2026-11-19", timestamp: 1795046500, waveIndex: 11, seasonPhase: "late", teamsAlive: 7, player: "Trey McBride", pos: "TE", nflTeam: "ARI", winnerTeamKey: "t.5", faabBid: 145, winnerBudgetBefore: 490, winnerBudgetAfter: 345, pctOfWinnerBudget: 29.6, totalMarketCashBefore: 3775, avgSurvivingBudget: 539, medianSurvivingBudget: 510, maxSurvivingBudget: 740, pctOfMarketCash: 3.8, cumulativeDeadBudget: 4120, dropped: ["Dallas Goedert"]),
            ]
        )
    }

    static let sampleTradePartners = TradePartnersToolResponse(
        tool: "trade_partners",
        leagueId: "game-of-zones-dynasty",
        provenance: ToolProvenance(snapshotAt: twelveMinAgoMs, source: "yahoo_roto_current", readOnly: true, assumptions: ["Sample preview data"]),
        data: .init(
            teamId: "mine",
            teamName: "Hovo",
            partners: [
                .init(
                    teamId: "t2",
                    teamName: "Sunny",
                    score: 9.25,
                    iGive: [.init(key: "tpm", label: "3PM", myEdge: 2.0, theirEdge: -2.5, magnitude: 5.0)],
                    iNeed: [.init(key: "blk", label: "BLK", myEdge: -1.5, theirEdge: 2.5, magnitude: 3.75)]
                ),
            ]
        )
    )

    static let sampleOpinions: [PlayerOpinion] = [
        PlayerOpinion(
            key: "stephen curry::redraft::general",
            player: "Stephen Curry",
            sport: "nba",
            scope: "redraft",
            teamContext: "general",
            stance: "like",
            confidence: "high",
            reasoning: "Keep in starting lineup when Q; only swap if ruled OUT pre-lock with a worthy games-cap replacement.",
            excluded: false,
            version: 2,
            updatedAt: twelveMinAgoMs,
            createdAt: twelveMinAgoMs - 86400 * 1000,
            source: "user",
            history: [
                OpinionHistoryEntry(
                    version: 1,
                    stance: "like",
                    confidence: "medium",
                    reasoning: "Core elite 3PM anchor; watch back-to-back rest nights.",
                    excluded: false,
                    updatedAt: twelveMinAgoMs - 86400 * 1000,
                    source: "user"
                ),
            ]
        ),
        PlayerOpinion(
            key: "tari eason::redraft::contender",
            player: "Tari Eason",
            sport: "nba",
            scope: "redraft",
            teamContext: "contender",
            stance: "target",
            confidence: "medium",
            reasoning: "Elite per-minute stocks (STL+BLK) for roto/cat builds when healthy.",
            excluded: false,
            version: 1,
            updatedAt: twelveMinAgoMs,
            createdAt: twelveMinAgoMs,
            source: "user"
        ),
        PlayerOpinion(
            key: "zion williamson::redraft::general",
            player: "Zion Williamson",
            sport: "nba",
            scope: "redraft",
            teamContext: "general",
            stance: "exclude",
            confidence: "high",
            reasoning: "Availability risk + FT% drag in 9-cat roto; revisit only on sustained health + role shift.",
            excluded: true,
            version: 1,
            updatedAt: twelveMinAgoMs - 3600 * 1000,
            createdAt: twelveMinAgoMs - 3600 * 1000,
            source: "user"
        ),
    ]

    static func sampleRoster(for leagueId: String) -> [RosterPlayerRow] {
        switch leagueId {
        case "fantastic-auction":
            return [
                RosterPlayerRow(playerKey: "p1", name: "Josh Allen", pos: "QB", team: "BUF", rosterSlot: "QB"),
                RosterPlayerRow(playerKey: "p2", name: "Saquon Barkley", pos: "RB", team: "PHI", rosterSlot: "RB"),
                RosterPlayerRow(playerKey: "p3", name: "Chris Olave", pos: "WR", team: "NO", rosterSlot: "FLEX", injuryStatus: "O"),
                RosterPlayerRow(playerKey: "p4", name: "Tee Higgins", pos: "WR", team: "CIN", rosterSlot: "BN"),
                RosterPlayerRow(playerKey: "p5", name: "Jauan Jennings", pos: "WR", team: "SF", rosterSlot: "BN"),
                RosterPlayerRow(playerKey: "p6", name: "Rashee Rice", pos: "WR", team: "KC", rosterSlot: "IR", injuryStatus: "IR"),
            ]
        case "peak-d23-dynasty-25":
            return [
                RosterPlayerRow(playerKey: "4046", name: "Josh Allen", pos: "QB", team: "BUF", rosterSlot: "QB"),
                RosterPlayerRow(playerKey: "7564", name: "Ja'Marr Chase", pos: "WR", team: "CIN", rosterSlot: "WR"),
                RosterPlayerRow(playerKey: "8138", name: "James Cook", pos: "RB", team: "BUF", rosterSlot: "RB"),
                RosterPlayerRow(playerKey: "4983", name: "DJ Moore", pos: "WR", team: "CHI", rosterSlot: "IR", injuryStatus: "Out"),
                RosterPlayerRow(playerKey: "12498", name: "Mason Taylor", pos: "TE", team: "NYJ", rosterSlot: "TAXI", yearsExp: 1),
                RosterPlayerRow(playerKey: "13269", name: "Fernando Mendoza", pos: "QB", team: "LV", rosterSlot: "TAXI", yearsExp: 0),
            ]
        case "fantrax-classic-nhl":
            return [
                RosterPlayerRow(playerKey: "n1", name: "Connor McDavid", pos: "C", team: "EDM", rosterSlot: "F"),
                RosterPlayerRow(playerKey: "n2", name: "Matthew Tkachuk", pos: "LW/RW", team: "FLA", rosterSlot: "F", injuryStatus: "Q"),
                RosterPlayerRow(playerKey: "n3", name: "Cale Makar", pos: "D", team: "COL", rosterSlot: "D"),
                RosterPlayerRow(playerKey: "n4", name: "Jake Oettinger", pos: "G", team: "DAL", rosterSlot: "G"),
                RosterPlayerRow(playerKey: "n5", name: "Logan Cooley", pos: "C", team: "UTA", rosterSlot: "BN"),
            ]
        default:
            return [
                RosterPlayerRow(playerKey: "b1", name: "Stephen Curry", pos: "PG", team: "GSW", rosterSlot: "PG", injuryStatus: "Q"),
                RosterPlayerRow(playerKey: "b2", name: "Cameron Johnson", pos: "SF/PF", team: "DEN", rosterSlot: "F"),
                RosterPlayerRow(playerKey: "b3", name: "Donovan Clingan", pos: "C", team: "POR", rosterSlot: "C"),
                RosterPlayerRow(playerKey: "b4", name: "Jayson Tatum", pos: "SF/PF", team: "BOS", rosterSlot: "BN"),
                RosterPlayerRow(playerKey: "b5", name: "Derik Queen", pos: "PF/C", team: "NOP", rosterSlot: "BN"),
                RosterPlayerRow(playerKey: "b6", name: "Tari Eason", pos: "SF/PF", team: "HOU", rosterSlot: "IL+", injuryStatus: "O"),
            ]
        }
    }

    static func samplePortfolioExposure(for leagueId: String) -> PortfolioExposureResponse {
        if leagueId == "fantastic-auction" || leagueId.contains("dynasty") || leagueId.contains("guillotine") {
            return PortfolioExposureResponse(
                denominator: 4,
                counts: [
                    "josh allen": 2,
                    "saquon barkley": 1,
                    "jauan jennings": 2,
                ],
                leagues: [
                    .init(id: "aeok-auction", name: "AEOK Auction", rostered: 18),
                    .init(id: "peak-d23-dynasty-25", name: "Peak D23 Dynasty", rostered: 26),
                ]
            )
        }
        if leagueId.contains("nhl") || leagueId.contains("3175") {
            return PortfolioExposureResponse(
                denominator: 2,
                counts: [
                    "connor mcdavid": 1,
                    "logan cooley": 1,
                ],
                leagues: [
                    .init(id: "yahoo-prize-cat-3175", name: "Yahoo Prize H2H-Cat 3175", rostered: 16),
                ]
            )
        }
        return PortfolioExposureResponse(
            denominator: 3,
            counts: [
                "stephen curry": 2,
                "jayson tatum": 1,
                "tari eason": 2,
            ],
            leagues: [
                .init(id: "game-of-zones-dynasty", name: "Game of Zones", rostered: 14),
                .init(id: "yahoo-showtime-league", name: "Showtime League", rostered: 13),
            ]
        )
    }

    static func samplePendingTrades(for leagueId: String) -> PendingYahooTradesResponse {
        if leagueId == "yahoo-exhibit-10" {
            return PendingYahooTradesResponse(
                source: "Sample Preview",
                verifiedLiveYahoo: false,
                fetchedAt: ISO8601DateFormatter().string(from: Date()),
                leagueKey: "478.l.69840",
                leagueName: "Exhibit 10",
                keeper: KeeperAdviceSummary(
                    costType: "dollar",
                    maxKeepers: 4,
                    season: "2027",
                    notes: [],
                    roster: [
                        .init(key: "p0", name: "Stephen Curry", pos: "PG", keeper: PlayerKeeperInfo(cost: 34, canKeep: true, label: "keep $34", value: 18, next: 16, later: 7)),
                        .init(key: "p1", name: "Cameron Johnson", pos: "SF,PF", keeper: PlayerKeeperInfo(cost: 9, canKeep: true, label: "keep $9", value: 6, next: 6, later: 0)),
                        .init(key: "p3", name: "Jayson Tatum", pos: "SF,PF", keeper: PlayerKeeperInfo(cost: 42, canKeep: true, label: "keep $42", value: 22, next: 20, later: 7)),
                        .init(key: "p4", name: "Donovan Clingan", pos: "C", keeper: PlayerKeeperInfo(cost: 5, canKeep: true, label: "keep $5", value: 10, next: 8, later: 7)),
                    ],
                    valueFrom: .init(source: "Hashtag ROS ranks", date: "2026-12-31"),
                    thisSeason: true
                ),
                count: 1,
                offers: [
                    PendingTradeOffer(
                        transactionKey: "478.l.69840.pt.12",
                        status: "proposed",
                        direction: "incoming",
                        partnerTeamName: "Sunny's Squad",
                        proposedAt: ISO8601DateFormatter().string(from: Date().addingTimeInterval(-3600)),
                        note: "Need 3PM, offering big-man stocks.",
                        giving: [
                            PendingTradePlayer(
                                key: "p1",
                                name: "Cameron Johnson",
                                position: "SF,PF",
                                keeper: PlayerKeeperInfo(cost: 9, canKeep: true, yearsKept: 0, why: "drafted $8", label: "keep $9", value: 6, next: 6, later: 0),
                                now: 12
                            ),
                        ],
                        receiving: [
                            PendingTradePlayer(
                                key: "p2",
                                name: "Walker Kessler",
                                position: "C",
                                keeper: PlayerKeeperInfo(cost: 14, canKeep: true, yearsKept: 1, why: "drafted $13", label: "keep $14", value: 18, next: 15, later: 10),
                                now: 16
                            ),
                        ],
                        containsDraftPicks: false,
                        complete: true
                    ),
                ]
            )
        }
        return PendingYahooTradesResponse(
            source: "Sample Preview",
            verifiedLiveYahoo: false,
            fetchedAt: ISO8601DateFormatter().string(from: Date()),
            leagueKey: nil,
            leagueName: leagueId,
            keeper: nil,
            count: 0,
            offers: []
        )
    }

    static var sampleInjuryLog: InjuryLogResponse {
        InjuryLogResponse(
            lastCheckAt: twelveMinAgoMs,
            checks: 48,
            changes: [
                InjuryChangeRecord(sport: "nba", player: "Stephen Curry", team: "GSW", from: "Q", to: "O", toNote: "Right knee management", seenAt: nowMs - 25 * 60 * 1000.0),
                InjuryChangeRecord(sport: "nhl", player: "Auston Matthews", team: "TOR", from: "DTD", to: "IR", toNote: "Lower-body", seenAt: nowMs - 95 * 60 * 1000.0),
                InjuryChangeRecord(sport: "nba", player: "Tari Eason", team: "HOU", from: "O", to: "", toNote: "Cleared to play", seenAt: nowMs - 3 * 3600 * 1000.0),
            ]
        )
    }

    static func sampleWaiverReportsIndex(for leagueId: String) -> [WaiverReportSummary] {
        if leagueId == "fantastic-auction" {
            return [
                WaiverReportSummary(id: "rep-wk17", createdAt: twelveMinAgoMs, week: 17, count: 1, top: "Jauan Jennings"),
                WaiverReportSummary(id: "rep-wk16", createdAt: twelveMinAgoMs - 7 * 86400 * 1000, week: 16, count: 3, top: "Tee Higgins"),
            ]
        }
        if leagueId == "yahoo-exhibit-10" {
            return [
                WaiverReportSummary(id: "rep-nba-1", createdAt: twelveMinAgoMs, window: "7d stream", count: 1, top: "Tari Eason"),
            ]
        }
        return []
    }

    static func sampleFalseNegatives(for leagueId: String) -> [FalseNegativeRecord] {
        guard leagueId == "fantastic-auction" else { return [] }
        return [
            FalseNegativeRecord(
                id: "fn-sample-1",
                loggedAt: twelveMinAgoMs - 2 * 86400 * 1000,
                date: "2026-12-27",
                category: "lineup",
                player: "Chris Olave",
                expectedStatus: "ACTION_REQUIRED",
                actualStatus: "VERIFIED_SAFE",
                description: "FLEX slot alias W/R/T initially flagged false empty slot before normalization fix."
            ),
        ]
    }

    static var sampleMobileDevices: [MobileDeviceRecord] {
        [
            MobileDeviceRecord(
                tokenHash: String(repeating: "a", count: 64),
                tokenHint: "a1b2c3…d4e5f6",
                environment: "sandbox",
                deviceName: "Glacier",
                bundleId: "com.hkeseyan.aeodraftlab",
                registeredAt: twelveMinAgoMs - 86400 * 1000,
                updatedAt: twelveMinAgoMs
            ),
        ]
    }

    static var sampleYahooStatus: YahooConnectionStatus {
        YahooConnectionStatus(
            connected: true,
            staleGrant: false,
            connectedAt: twelveMinAgoMs - 3 * 86400 * 1000,
            expiresAt: nowMs + 3600 * 1000
        )
    }

    static func sampleMyPrices(for leagueId: String) -> MyPricesResponse {
        if leagueId == "fantastic-auction" {
            return MyPricesResponse(
                updatedAt: "2026-12-31T18:00:00Z",
                text: "Josh Allen 48-55\nSaquon Barkley 52-60",
                prices: ["josh allen": [48, 55], "saquon barkley": [52, 60]]
            )
        }
        return MyPricesResponse()
    }

    static func sampleROSRanks(for leagueId: String) -> ROSRanksSummaryResponse {
        if leagueId == "fantastic-auction" {
            return ROSRanksSummaryResponse(
                source: "2027 early price estimate",
                scope: "league",
                updatedAt: "2026-12-31T12:00:00Z",
                count: 185,
                top: ["Ja'Marr Chase", "Bijan Robinson", "Justin Jefferson"]
            )
        }
        if leagueId == "game-of-zones-dynasty" || leagueId == "yahoo-exhibit-10" {
            return ROSRanksSummaryResponse(
                source: "Hashtag Basketball ROS",
                scope: "sport",
                updatedAt: "2026-12-31T16:00:00Z",
                count: 412,
                top: ["Nikola Jokic", "Shai Gilgeous-Alexander", "Victor Wembanyama"]
            )
        }
        return ROSRanksSummaryResponse()
    }

    static func sampleWaiverReport(for leagueId: String) -> WaiverReportDetail? {
        if leagueId == "fantastic-auction" {
            return WaiverReportDetail(
                id: "rep-wk17",
                createdAt: twelveMinAgoMs,
                week: 17,
                planner: "faab",
                recommendations: [
                    WaiverRecommendationRow(
                        name: "Jauan Jennings",
                        pos: "WR",
                        team: "SF",
                        recommendedBid: 16,
                        suggestedDrop: "Romeo Doubs",
                        verdict: "Strong FLEX upgrade for championship week.",
                        keeper: PlayerKeeperInfo(cost: 2, canKeep: true, label: "keep $2"),
                        dropKeeper: PlayerKeeperInfo(cost: 5, canKeep: true, label: "keep $5")
                    ),
                ]
            )
        }
        if leagueId == "yahoo-exhibit-10" {
            return WaiverReportDetail(
                id: "rep-nba-1",
                createdAt: twelveMinAgoMs,
                week: nil,
                planner: "schedule",
                recommendations: [
                    WaiverRecommendationRow(
                        name: "Tari Eason",
                        pos: "SF/PF",
                        team: "HOU",
                        usableGames: 4,
                        netGames: 2,
                        suggestedDrop: "Caleb Martin",
                        reason: "4 usable off-night games this week."
                    ),
                ]
            )
        }
        return nil
    }

    static func sampleWaiverTickets(for leagueId: String) -> [WaiverTicketSummary] {
        guard leagueId == "fantastic-auction" else { return [] }
        return [
            WaiverTicketSummary(
                id: "tkt-1",
                status: "approved",
                action: "add",
                player: "Jauan Jennings",
                pos: "WR",
                team: "SF",
                suggestedDrop: "Romeo Doubs",
                recommendedBid: 16,
                deadline: "Tue 11:59 PM PT"
            ),
        ]
    }

    static func sampleWaiverOpportunities(for leagueId: String) -> WaiverOpportunitiesResponse {
        WaiverOpportunitiesResponse(
            leagueId: leagueId,
            leagueName: leagueId,
            sport: leagueId.contains("exhibit") || leagueId.contains("zones") ? "nba" : "nfl",
            format: "Standard",
            dropCost: .init(activeRosterCount: 13, activeCapacity: 13, openRosterSpots: 0, stuckIrCount: 0, requiredDropsForOneAdd: 1, warning: nil),
            suggestedDrops: [
                .init(name: "Cameron Johnson", pos: "SF/PF", team: "DEN", rosterSlot: "BN", tier: "replaceable", stuckIr: false, dropScore: 22, liveStats: .init(gp: 28, mpg: 24.5, recentGp: 6, recentMpg: 19.2), reasons: ["minutes down (19.2 vs 24.5 mpg)"]),
            ],
            keeperHolds: ["Jayson Tatum"],
            pairings: [
                .init(addPlayer: "Tari Eason", clearLabel: "Clears Jan 1", requiredDrops: 1, suggestedDrops: ["Cameron Johnson"], usableGames7d: 4, helpsCategories: ["STL", "BLK"]),
            ],
            candidates: [
                .init(name: "Tari Eason", pos: "SF/PF", team: "HOU", availabilityStatus: "W", newlyDropped: true, clearDate: "2027-01-01", clearLabel: "Clears Jan 1", rosterPct: 58, usableGames7d: 4, helpsCategories: ["STL", "BLK"], score: 74, reasons: ["newly dropped (Clears Jan 1)", "helps contested STL/BLK", "4 usable games in 7d"]),
            ],
            recommendation: "CANDIDATES_FOUND",
            recommendationReason: "1 candidate ranked; top healthy target is Tari Eason (Clears Jan 1)."
        )
    }

    static let sampleServerRotoNote = RotoProgressionToolResponse.WeeklyNoteData(
        asOfDate: "2026-12-31",
        seasonEndDate: "2027-04-12",
        pacing: .init(
            weekly: false,
            totalCapacity: 820,
            used: 774,
            unfilled: 46,
            plannedTotal: 782,
            overUnder: -38,
            daysRemaining: 102,
            phase: "ramp",
            phaseNote: "Mid-season ramp — selectively fill open slot cap targeting contested categories.",
            tightSlots: ["PG", "C"],
            openSlots: [.init(key: "UTIL", unfilled: 24)]
        ),
        buckets: .init(
            sureStarts: [.init(name: "Stephen Curry", gamesRemaining: 48), .init(name: "Jayson Tatum", gamesRemaining: 50)],
            selective: [.init(name: "Cameron Johnson", gamesRemaining: 42)],
            avoidOverstarting: [.init(name: "Donovan Clingan", gamesRemaining: 38)],
            injured: [.init(name: "Tari Eason", status: "O", gamesLikelyMissed: 2)]
        ),
        fillerTarget: .init(
            fillerGames: 46,
            categories: [
                .init(key: "BLK", isContested: true, isRatio: false, lowerBetter: false, target: 1.2, direction: "at least"),
                .init(key: "STL", isContested: true, isRatio: false, lowerBetter: false, target: 1.1, direction: "at least"),
                .init(key: "FG%", isContested: true, isRatio: true, lowerBetter: false, target: 0.484, direction: "at least"),
            ]
        ),
        summaryText: "Hovo — Rank 2/6, 41.0 pts (+9.5 vs avg)\nGames budget: 774.0 / 820 used (46.0 filler games open) · 102d left."
    )

    static let sampleStartWorthiness = RotoStartWorthinessResponse(
        leagueId: "game-of-zones-dynasty",
        leagueName: "Game of Zones",
        sport: "nba",
        capSummary: .init(capPressure: "tight", capFillRatio: 0.96, totalSlots: 10),
        contestedCategories: [
            .init(key: "BLK", opportunity: true, atRisk: false),
            .init(key: "STL", opportunity: false, atRisk: true),
        ],
        evaluations: [
            .init(playerKey: "p1", name: "Stephen Curry", verdict: "START_WORTHY", score: 88, threshold: 52, tier: "Core", helpsCategories: ["3PM", "PTS", "FT%"], reasons: ["Elite per-game 3PM/PTS impact"]),
            .init(playerKey: "p2", name: "Donovan Clingan", verdict: "SKIP_CAP_PRESERVE", score: 41, threshold: 52, tier: "Streamer", hurtsCategories: ["FT%"], reasons: ["Tight games-cap pace (96% covered)", "Low 18.5 mpg role"]),
        ]
    )

    static let sampleDynastyBoard = DynastyBoardResponse(
        league: .init(
            name: "Peak D23 Dynasty",
            season: "2026",
            dynasty: true,
            settings: .init(qbs: 2, teams: 12, ppr: 1.0, tep: "te+"),
            passTd: 6,
            tePremium: 0.5,
            taxiSlots: 4,
            taxiYears: 2,
            taxiDeadline: 4,
            taxiAllowVets: 1
        ),
        market: .init(source: "FantasyCalc", url: "https://fantasycalc.com", key: "q2-t12-p1-te+", fetchedAt: twelveMinAgoMs, error: ""),
        production: .init(season: 2025, maxGames: 17),
        uncounted: [],
        marketShare: 0.6,
        shares: .init(market: 0.6, stats: 0.2, expert: 0.2),
        expert: .init(source: "DynastyProcess", url: "https://github.com/dynastyprocess/data", date: "2027-01-01"),
        adjust: ["4046": 10],
        teams: [
            DynastyTeam(
                rosterId: 1,
                name: "kyos",
                players: ["4046", "7564", "8138", "12498", "13269"],
                taxi: ["12498", "13269"],
                picks: [
                    DynastyPick(id: "2027-1-1", name: "2027 1st", from: 1, market: 4800, mine: ["contending": 3360, "neutral": 4800, "rebuilding": 6240]),
                    DynastyPick(id: "2027-2-1", name: "2027 2nd", from: 1, market: 2200, mine: ["contending": 1540, "neutral": 2200, "rebuilding": 2860]),
                ]
            ),
            DynastyTeam(
                rosterId: 2,
                name: "Contender FC",
                players: ["4984", "6794"],
                taxi: [],
                picks: [
                    DynastyPick(id: "2027-1-2", name: "2027 1st", from: 2, market: 4800, mine: ["contending": 3360, "neutral": 4800, "rebuilding": 6240]),
                ]
            ),
        ],
        players: [
            "4046": DynastyPlayer(name: "Josh Allen", pos: "QB", age: 29, market: 9400, trend: 120, redraft: 8900, ppg: 24.8, mine: ["contending": 9800, "neutral": 9600, "rebuilding": 9100]),
            "7564": DynastyPlayer(name: "Ja'Marr Chase", pos: "WR", age: 26, market: 9850, trend: 240, redraft: 9200, ppg: 22.1, mine: ["contending": 9700, "neutral": 9950, "rebuilding": 10300]),
            "8138": DynastyPlayer(name: "James Cook", pos: "RB", age: 26, market: 4950, trend: -80, redraft: 5200, ppg: 16.4, mine: ["contending": 5250, "neutral": 4850, "rebuilding": 4350]),
            "12498": DynastyPlayer(name: "Mason Taylor", pos: "TE", age: 22, market: 2350, trend: 90, redraft: 1100, ppg: 8.4, mine: ["contending": 1950, "neutral": 2400, "rebuilding": 2950]),
            "13269": DynastyPlayer(name: "Fernando Mendoza", pos: "QB", age: 22, market: 2600, trend: 180, redraft: 650, ppg: nil, mine: ["contending": 1900, "neutral": 2600, "rebuilding": 3380]),
            "4984": DynastyPlayer(name: "Jayden Daniels", pos: "QB", age: 25, market: 9100, trend: 310, redraft: 7800, ppg: 21.4, mine: ["contending": 8450, "neutral": 9250, "rebuilding": 10150]),
            "6794": DynastyPlayer(name: "Justin Jefferson", pos: "WR", age: 27, market: 9600, trend: -50, redraft: 9100, ppg: 21.5, mine: ["contending": 9500, "neutral": 9750, "rebuilding": 9900]),
        ],
        unmatched: 0
    )

    static var samplePushPreview: MobilePushPreviewResponse {
        MobilePushPreviewResponse(
            ok: true,
            dryRun: true,
            apnsConfigured: false,
            inQuietHours: false,
            deferredForQuietHours: false,
            registeredDevices: 0,
            readyToSend: 2,
            sentCount: 0,
            alreadySentCount: 0,
            suppressedCount: 2,
            suppressedReasons: [
                SuppressedReasonCount(reason: "advisory:idle_starter_with_playing_bench", count: 1),
                SuppressedReasonCount(reason: "advisory:stuck_ir_context", count: 1),
            ],
            notifications: [
                MobilePushNotificationPreview(
                    fingerprint: "demo-fp-1",
                    leagueId: "fantastic-auction",
                    leagueName: "Fantastic Keeper Auction",
                    sport: "nfl",
                    category: "out_starter",
                    urgencyLabel: "TODAY",
                    interruptionLevel: "time-sensitive",
                    title: "Fantastic Keeper Auction (NFL · TODAY)",
                    body: "[TODAY] Chris Olave (O) is starting at FLEX while Tee Higgins plays (+1 more)",
                    deepLink: "aeodraftlab://league/fantastic-auction",
                    itemCount: 2
                ),
                MobilePushNotificationPreview(
                    fingerprint: "demo-fp-2",
                    leagueId: "yahoo-exhibit-10",
                    leagueName: "Exhibit 10",
                    sport: "nba",
                    category: "idle_swap",
                    urgencyLabel: "TOMORROW",
                    interruptionLevel: "active",
                    title: "Exhibit 10 (NBA · TOMORROW)",
                    body: "[TOMORROW] 2 playing bench player(s) (Jayson Tatum, Derik Queen) can replace idle starters.",
                    deepLink: "aeodraftlab://league/yahoo-exhibit-10",
                    itemCount: 1
                ),
            ]
        )
    }
}
