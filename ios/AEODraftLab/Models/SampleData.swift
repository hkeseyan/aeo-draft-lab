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
            uncertainty: ["Free-agent pool uses Sleeper trending snapshot; full wire not scanned."],
            checkedAt: nowMs
        ),
    ]

    static var coverageSummary: CoverageSummaryResponse {
        CoverageSummaryResponse(
            generatedAt: nowMs,
            total: coverageLeagues.count,
            pilotCount: coverageLeagues.filter(\.pilot).count,
            counts: CoverageCounts(verifiedSafe: 2, actionRequired: 2, partial: 1, unverified: 0, error: 0),
            actionRequiredLeagues: ["yahoo-exhibit-10", "fantastic-auction"],
            errorLeagues: [],
            leagues: coverageLeagues
        )
    }

    static var dailyBriefing: DailyBriefingResponse {
        DailyBriefingResponse(
            generatedAt: nowMs,
            coverage: .init(total: 5, counts: coverageSummary.counts),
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
                    byMe: false
                ),
                BriefingDroppedPlayer(
                    leagueId: "yahoo-prize-cat-3175",
                    leagueName: "Yahoo Prize H2H-Cat 3175",
                    sport: "nhl",
                    name: "Pyotr Kochetkov",
                    pos: "G",
                    team: "CAR",
                    timestamp: nowMs / 1000.0 - 14400,
                    byMe: false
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
            gaps: [],
            closestOpportunities: [
                .init(key: "blk", label: "BLK", lowerBetter: false, myValue: 218, myRank: 3, myPoints: 4, aheadTeam: .init(id: "t2", name: "Sunny", value: 231), gapToAhead: 13, pointsIfPassAhead: 1, behindTeam: nil, cushionToBehind: nil, pointsAtRiskFromBehind: nil),
                .init(key: "reb", label: "REB", lowerBetter: false, myValue: 1842, myRank: 4, myPoints: 3, aheadTeam: .init(id: "t3", name: "Mher", value: 1879), gapToAhead: 37, pointsIfPassAhead: 1, behindTeam: nil, cushionToBehind: nil, pointsAtRiskFromBehind: nil),
            ],
            mostAtRisk: [
                .init(key: "stl", label: "STL", lowerBetter: false, myValue: 311, myRank: 2, myPoints: 5, aheadTeam: nil, gapToAhead: nil, pointsIfPassAhead: nil, behindTeam: .init(id: "t4", name: "Sako", value: 304), cushionToBehind: 7, pointsAtRiskFromBehind: 1),
            ]
        )
    )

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

    static func samplePendingTrades(for leagueId: String) -> PendingYahooTradesResponse {
        if leagueId == "yahoo-exhibit-10" {
            return PendingYahooTradesResponse(
                source: "Sample Preview",
                verifiedLiveYahoo: false,
                fetchedAt: ISO8601DateFormatter().string(from: Date()),
                leagueKey: "478.l.69840",
                leagueName: "Exhibit 10",
                keeper: KeeperAdviceSummary(costType: "dollar", maxKeepers: 4, season: "2026", notes: []),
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
                                keeper: PlayerKeeperInfo(cost: 9, canKeep: true, yearsKept: 0, why: "drafted $8", label: "keep $9")
                            ),
                        ],
                        receiving: [
                            PendingTradePlayer(
                                key: "p2",
                                name: "Walker Kessler",
                                position: "C",
                                keeper: PlayerKeeperInfo(cost: 14, canKeep: true, yearsKept: 1, why: "drafted $13", label: "keep $14")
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
