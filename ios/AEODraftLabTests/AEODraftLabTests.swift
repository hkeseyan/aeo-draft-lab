import CryptoKit
import Foundation
import Observation
import XCTest
@testable import AEODraftLab

final class AEODraftLabTests: XCTestCase {
    func testPKCES256ChallengeMatchesVerifier() {
        let a = PKCEPair.generate()
        let b = PKCEPair.generate()

        XCTAssertGreaterThanOrEqual(a.verifier.count, 43)
        XCTAssertGreaterThanOrEqual(a.state.count, 16)
        XCTAssertNotEqual(a.verifier, b.verifier)
        XCTAssertFalse(a.challenge.contains("="))
        XCTAssertFalse(a.challenge.contains("+"))
        XCTAssertFalse(a.challenge.contains("/"))

        let digest = SHA256.hash(data: Data(a.verifier.utf8))
        let expected = Data(digest)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        XCTAssertEqual(a.challenge, expected)
    }

    func testCoverageSummaryDecodesWorkerPayloadWithLineupModeAndHeterogeneousSettings() throws {
        let json = """
        {
          "generatedAt": 1798560000000,
          "total": 2,
          "pilotCount": 1,
          "counts": {
            "VERIFIED_SAFE": 1,
            "ACTION_REQUIRED": 1,
            "PARTIAL": 0,
            "UNVERIFIED": 0,
            "ERROR": 0
          },
          "actionRequiredLeagues": ["yahoo-exhibit-10"],
          "errorLeagues": [],
          "leagues": [
            {
              "leagueId": "yahoo-exhibit-10",
              "leagueName": "Exhibit 10",
              "platform": "yahoo",
              "sport": "nba",
              "format": "categories / redraft",
              "pilot": true,
              "status": "ACTION_REQUIRED",
              "lastSuccessfulReadAt": 1798559000000,
              "lineupHorizonChecked": { "days": 3, "dates": ["2026-12-30"], "complete": true },
              "lineupMode": {
                "efficiencyMode": true,
                "ignoreIdleSwaps": false,
                "intentionalBench": ["Jayson Tatum", "Stephen Curry"],
                "note": "Protecting FG%"
              },
              "settings": {
                "checkedAt": 1798559000000,
                "ilSlots": [{ "position": "IL+", "count": 2 }],
                "manualIlEligibleStatuses": "INJ, O, OFS, Q, D, P",
                "rules": {
                  "waiver_type": "FR",
                  "max_weekly_adds": 4,
                  "nested_meta": { "enabled": true }
                },
                "unacknowledgedChangeCount": 0,
                "recentChanges": []
              },
              "issues": [
                {
                  "code": "injured_starter_with_replacement",
                  "severity": "action",
                  "message": "2026-12-30: Starter (O) out while bench plays.",
                  "detail": {
                    "date": "2026-12-30",
                    "slot": "PG",
                    "starter": { "player_key": "p1", "name": "Starter", "status": "O", "team": "GSW" },
                    "replacements": [{ "player_key": "p2", "name": "Bench Guard", "pos": "PG", "team": "BOS" }]
                  }
                }
              ],
              "advisories": [],
              "uncertainty": []
            },
            {
              "leagueId": "yahoo-prize-cat-3175",
              "leagueName": "Yahoo Prize H2H-Cat 3175",
              "platform": "yahoo",
              "sport": "nhl",
              "format": "categories",
              "pilot": false,
              "status": "VERIFIED_SAFE",
              "issues": [],
              "advisories": [],
              "uncertainty": []
            }
          ]
        }
        """

        let decoded = try JSONDecoder().decode(CoverageSummaryResponse.self, from: Data(json.utf8))
        XCTAssertEqual(decoded.total, 2)
        XCTAssertEqual(decoded.counts.actionRequired, 1)
        XCTAssertEqual(decoded.leagues.count, 2)
        let ex10 = try XCTUnwrap(decoded.leagues.first)
        XCTAssertEqual(ex10.lineupMode?.efficiencyMode, true)
        XCTAssertEqual(ex10.lineupMode?.intentionalBench, ["Jayson Tatum", "Stephen Curry"])
        XCTAssertEqual(ex10.settings?.rules["max_weekly_adds"]?.displayString, "4")
        XCTAssertEqual(ex10.issues.first?.detail?.starter?.name, "Starter")
    }

    func testBriefingUrgencyAndActionUrgencyHelper() throws {
        let json = """
        {
          "generatedAt": 1798560000000,
          "coverage": { "total": 1, "counts": { "ACTION_REQUIRED": 1 } },
          "waiverOutcomes": [
            {
              "leagueId": "fantastic-auction",
              "leagueName": "Fantastic Keeper Auction",
              "sport": "nfl",
              "transaction_key": "t1",
              "faab_bid": 18,
              "mine": true,
              "added": [{ "name": "Jauan Jennings", "pos": "WR", "team": "SF" }],
              "dropped": []
            }
          ],
          "newlyDropped": [],
          "actionItems": [
            {
              "leagueId": "fantastic-auction",
              "leagueName": "Fantastic Keeper Auction",
              "sport": "nfl",
              "status": "ACTION_REQUIRED",
              "code": "empty_starter_slot",
              "date": "2026-12-30",
              "urgencyTier": 0,
              "urgencyLabel": "TODAY",
              "message": "2026-12-30: 1 empty FLEX slot."
            }
          ],
          "advisories": [],
          "uncertainty": [],
          "textSummary": "Fantasy briefing"
        }
        """

        let brief = try JSONDecoder().decode(DailyBriefingResponse.self, from: Data(json.utf8))
        XCTAssertEqual(brief.actionItems.first?.resolvedUrgency.tier, 0)
        XCTAssertEqual(brief.actionItems.first?.resolvedUrgency.label, "TODAY")
        XCTAssertEqual(brief.waiverOutcomes.first?.faabBid, 18)

        // Verify Pacific Time fallback helper when urgencyLabel is absent (legacy saved briefings).
        let refDate = ISO8601DateFormatter().date(from: "2026-12-30T17:00:00Z")! // 9am PST Dec 30
        let today = ActionUrgencyHelper.urgency(dateString: nil, message: "2026-12-30: swap", referenceDate: refDate)
        XCTAssertEqual(today.tier, 0)
        XCTAssertEqual(today.label, "TODAY")

        let tomorrow = ActionUrgencyHelper.urgency(dateString: nil, message: "2026-12-31: swap", referenceDate: refDate)
        XCTAssertEqual(tomorrow.tier, 1)
        XCTAssertEqual(tomorrow.label, "TOMORROW")

        let now = ActionUrgencyHelper.urgency(dateString: nil, message: "League setting changed", referenceDate: refDate)
        XCTAssertEqual(now.tier, 0)
        XCTAssertEqual(now.label, "NOW")
    }

    func testRosterPlayerRowHandlesCorruptedNumericStatusAndByeWeekTypes() throws {
        let json = """
        [
          { "player_key": "p1", "name": "Healthy Star", "pos": "PG", "team": "GSW", "roster_slot": "PG", "injury_status": "", "status": "1", "bye_week": 11 },
          { "player_key": "p2", "name": "Injured Wing", "pos": "SF", "team": "BOS", "roster_slot": "IL+", "injury_status": "O", "status": "0", "bye_week": "12" },
          { "player_key": "p3", "name": "Bench Big", "pos": "C", "team": "NOP", "roster_slot": "BN", "injury_status": "Q", "status": "Q" }
        ]
        """
        let rows = try JSONDecoder().decode([RosterPlayerRow].self, from: Data(json.utf8))
        XCTAssertEqual(rows.count, 3)
        // Yahoo's keeper flag sometimes writes "1" into status; displayInjuryStatus ignores it!
        XCTAssertEqual(rows[0].displayInjuryStatus, "")
        XCTAssertEqual(rows[0].byeWeek, "11")
        XCTAssertEqual(rows[1].displayInjuryStatus, "O")
        XCTAssertTrue(rows[1].isReserve)
        XCTAssertTrue(rows[2].isBench)
        XCTAssertEqual(rows[2].displayInjuryStatus, "Q")
    }

    func testPendingTradesAndPushPreviewDecoding() throws {
        let tradesJSON = """
        {
          "source": "Yahoo Fantasy Sports API",
          "verifiedLiveYahoo": true,
          "count": 1,
          "offers": [
            {
              "transactionKey": "478.l.69840.pt.1",
              "status": "proposed",
              "direction": "incoming",
              "partnerTeamName": "Sunny",
              "proposedAt": "2026-12-30T10:00:00.000Z",
              "note": "Need 3s",
              "giving": [{ "key": "p1", "name": "Player A", "position": "SG" }],
              "receiving": [{ "key": "p2", "name": "Player B", "position": "C" }],
              "containsDraftPicks": false,
              "complete": true
            }
          ]
        }
        """
        let trades = try JSONDecoder().decode(PendingYahooTradesResponse.self, from: Data(tradesJSON.utf8))
        XCTAssertEqual(trades.count, 1)
        XCTAssertEqual(trades.offers.first?.direction, "incoming")
        XCTAssertEqual(trades.offers.first?.receiving.first?.name, "Player B")

        let previewJSON = """
        {
          "ok": true,
          "dryRun": true,
          "apnsConfigured": false,
          "inQuietHours": false,
          "registeredDevices": 1,
          "readyToSend": 1,
          "alreadySentCount": 0,
          "suppressedCount": 2,
          "suppressedReasons": [{ "reason": "advisory:stuck_ir_context", "count": 2 }],
          "notifications": [
            {
              "fingerprint": "fp1",
              "leagueId": "fantastic-auction",
              "leagueName": "Fantastic Keeper Auction",
              "sport": "nfl",
              "category": "empty_slot",
              "urgencyLabel": "TODAY",
              "interruptionLevel": "time-sensitive",
              "title": "Fantastic Keeper Auction (NFL · TODAY)",
              "body": "1 empty FLEX slot",
              "deepLink": "aeodraftlab://league/fantastic-auction",
              "itemCount": 1
            }
          ]
        }
        """
        let preview = try JSONDecoder().decode(MobilePushPreviewResponse.self, from: Data(previewJSON.utf8))
        XCTAssertEqual(preview.readyToSend, 1)
        XCTAssertEqual(preview.suppressedReasons.first?.count, 2)
        XCTAssertEqual(preview.notifications.first?.deepLink, "aeodraftlab://league/fantastic-auction")
    }

    @MainActor
    func testAppStateUrgencySortingFiltersAndDeepLinks() {
        let state = AppState()
        state.coverageSummary = SampleData.coverageSummary

        // Action Required always sorts before Partial and Verified Safe.
        let ordered = state.sortedLeagues
        XCTAssertEqual(ordered.first?.status, .actionRequired)
        XCTAssertEqual(ordered.last?.status, .verifiedSafe)

        // Filter by sport + status.
        state.sportFilter = "nba"
        XCTAssertTrue(state.sortedLeagues.allSatisfy { $0.sport == "nba" })
        state.statusFilter = .verifiedSafe
        XCTAssertEqual(state.sortedLeagues.map(\.leagueId), ["game-of-zones-dynasty"])

        // Deep-link handling.
        state.handleIncomingURL(URL(string: "aeodraftlab://league/yahoo-exhibit-10")!)
        XCTAssertEqual(state.selectedTab, .leagues)
        XCTAssertEqual(state.pendingDeepLinkLeagueId, "yahoo-exhibit-10")

        state.handleIncomingURL(URL(string: "aeodraftlab://today")!)
        XCTAssertEqual(state.selectedTab, .today)

        // Search filtering across 50+ leagues.
        state.statusFilter = nil
        state.sportFilter = "all"
        state.leagueSearchText = "sleeper"
        XCTAssertEqual(state.sortedLeagues.map(\.leagueId), ["peak-d23-dynasty-25"])
        state.leagueSearchText = "3175"
        XCTAssertEqual(state.sortedLeagues.map(\.leagueId), ["yahoo-prize-cat-3175"])
    }

    func testLocalCacheRoundTripAndClear() throws {
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("AEODraftLabCacheTest-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: tempDir) }

        let cache = LocalCache(directory: tempDir)
        let savedTime = Date(timeIntervalSince1970: 1_798_560_000)
        cache.save(SampleData.coverageSummary, key: "coverage_summary", now: savedTime)

        let loaded = try XCTUnwrap(cache.load(CoverageSummaryResponse.self, key: "coverage_summary"))
        XCTAssertEqual(loaded.payload.total, SampleData.coverageSummary.total)
        XCTAssertEqual(loaded.savedAt.timeIntervalSince1970, savedTime.timeIntervalSince1970, accuracy: 0.01)

        cache.clearAll()
        XCTAssertNil(cache.load(CoverageSummaryResponse.self, key: "coverage_summary"))
    }

    func testAPNsDeepLinkExtractionAndEmailConfigDecoding() throws {
        let url1 = PushRegistrationManager.deepLinkURL(from: ["deepLink": "aeodraftlab://league/fantastic-auction"])
        XCTAssertEqual(url1?.absoluteString, "aeodraftlab://league/fantastic-auction")

        let url2 = PushRegistrationManager.deepLinkURL(from: ["leagueId": "yahoo-exhibit-10"])
        XCTAssertEqual(url2?.absoluteString, "aeodraftlab://league/yahoo-exhibit-10")

        // Untrusted scheme in deepLink must fall back / be rejected.
        let bad = PushRegistrationManager.deepLinkURL(from: ["deepLink": "https://evil.example/phish"])
        XCTAssertNil(bad)

        let emailJSON = """
        {
          "enabled": true,
          "to": "hovo@example.com",
          "hourPt": 8,
          "lastSentDate": "2026-12-30",
          "emailConfigured": true
        }
        """
        let cfg = try JSONDecoder().decode(BriefingEmailConfig.self, from: Data(emailJSON.utf8))
        XCTAssertTrue(cfg.enabled)
        XCTAssertEqual(cfg.to, "hovo@example.com")
        XCTAssertEqual(cfg.hourPt, 8)
        XCTAssertEqual(cfg.emailConfigured, true)
    }

    func testKeeperCostsOnPendingTradesDecoding() throws {
        let json = """
        {
          "source": "Yahoo Fantasy Sports API",
          "verifiedLiveYahoo": true,
          "keeper": {
            "costType": "dollar",
            "maxKeepers": 4,
            "season": "2026",
            "notes": ["Check 3-season keeper limit by hand."]
          },
          "count": 1,
          "offers": [
            {
              "transactionKey": "478.l.69840.pt.99",
              "status": "proposed",
              "direction": "incoming",
              "partnerTeamName": "Sunny",
              "proposedAt": "2026-12-30T10:00:00.000Z",
              "note": "",
              "giving": [
                {
                  "key": "478.p.100",
                  "name": "Player A",
                  "position": "SG",
                  "keeper": { "cost": 12, "canKeep": true, "yearsKept": 1, "why": "drafted $11", "label": "keep $12" }
                }
              ],
              "receiving": [
                {
                  "key": "478.p.200",
                  "name": "Player B",
                  "position": "C",
                  "keeper": { "cost": null, "canKeep": false, "yearsKept": 3, "why": "max keeper years", "label": "can't keep: max keeper years" }
                }
              ],
              "containsDraftPicks": false,
              "complete": true
            }
          ]
        }
        """
        let decoded = try JSONDecoder().decode(PendingYahooTradesResponse.self, from: Data(json.utf8))
        XCTAssertEqual(decoded.keeper?.costType, "dollar")
        XCTAssertEqual(decoded.keeper?.notes.first, "Check 3-season keeper limit by hand.")
        let givingKeeper = try XCTUnwrap(decoded.offers.first?.giving.first?.keeper)
        XCTAssertTrue(givingKeeper.canKeep)
        XCTAssertEqual(givingKeeper.label, "keep $12")
        let recKeeper = try XCTUnwrap(decoded.offers.first?.receiving.first?.keeper)
        XCTAssertFalse(recKeeper.canKeep)
        XCTAssertEqual(recKeeper.label, "can't keep: max keeper years")
    }

    func testInjuryLogFilteringAndSeverityClassification() throws {
        let nowMs = 1_798_600_000_000.0
        let json = """
        {
          "lastCheckAt": \(nowMs),
          "checks": 20,
          "changes": [
            { "sport": "nba", "player": "Stephen Curry", "team": "GSW", "from": "Q", "to": "O", "toNote": "Knee", "seenAt": \(nowMs - 1_000_000) },
            { "sport": "nba", "player": "Tari Eason", "team": "HOU", "from": "O", "to": "", "seenAt": \(nowMs - 2_000_000) },
            { "sport": "nba", "player": "Note Only", "team": "BOS", "from": "Q", "to": "Q", "toNote": "Updated note", "seenAt": \(nowMs - 500_000) },
            { "sport": "nhl", "player": "Old Change", "team": "TOR", "from": "", "to": "IR", "seenAt": \(nowMs - 30 * 3_600_000) }
          ]
        }
        """
        let log = try JSONDecoder().decode(InjuryLogResponse.self, from: Data(json.utf8))
        let recent = log.recentChanges(withinHours: 24, nowMs: nowMs)
        // Filters out note-only (Q -> Q) and stale (>24h) entries.
        XCTAssertEqual(recent.map(\.player), ["Stephen Curry", "Tari Eason"])
        XCTAssertEqual(recent[0].severity, .ruledOut)
        XCTAssertEqual(recent[0].fromDisplay, "Q")
        XCTAssertEqual(recent[0].toDisplay, "O")
        XCTAssertEqual(recent[1].severity, .cleared)
        XCTAssertEqual(recent[1].toDisplay, "Healthy")
    }

    func testOpinionVersionHistoryDecoding() throws {
        let json = """
        {
          "key": "stephen curry::redraft::general",
          "player": "Stephen Curry",
          "sport": "nba",
          "scope": "redraft",
          "teamContext": "general",
          "stance": "like",
          "confidence": "high",
          "reasoning": "Updated reasoning",
          "excluded": false,
          "version": 2,
          "updatedAt": 1798600000000,
          "history": [
            { "version": 1, "stance": "neutral", "confidence": "medium", "reasoning": "Initial take", "updatedAt": 1798500000000 }
          ]
        }
        """
        let op = try JSONDecoder().decode(PlayerOpinion.self, from: Data(json.utf8))
        XCTAssertEqual(op.version, 2)
        XCTAssertEqual(op.history.count, 1)
        XCTAssertEqual(op.history.first?.version, 1)
        XCTAssertEqual(op.history.first?.reasoning, "Initial take")
    }

    func testWaiverReportAndTicketsDecodingWithKeeperCosts() throws {
        let reportJSON = """
        {
          "id": "rep-17",
          "createdAt": 1798600000000,
          "week": 17,
          "planner": "faab",
          "keeper": { "costType": "dollar", "maxKeepers": 8, "season": "2026", "notes": [] },
          "recommendations": [
            {
              "name": "Jauan Jennings",
              "pos": "WR",
              "team": "SF",
              "recommendedBid": 16,
              "suggestedDrop": "Romeo Doubs",
              "verdict": "Strong FLEX upgrade",
              "keeper": { "cost": 2, "canKeep": true, "label": "keep $2" },
              "dropKeeper": { "cost": 5, "canKeep": true, "label": "keep $5" }
            }
          ]
        }
        """
        let report = try JSONDecoder().decode(WaiverReportDetail.self, from: Data(reportJSON.utf8))
        XCTAssertEqual(report.recommendations.count, 1)
        XCTAssertEqual(report.recommendations.first?.recommendedBid, 16)
        XCTAssertEqual(report.recommendations.first?.keeper?.label, "keep $2")
        XCTAssertEqual(report.recommendations.first?.dropKeeper?.label, "keep $5")

        let schedJSON = """
        {
          "id": "rep-nba",
          "planner": "schedule",
          "recommendations": [
            { "name": "Tari Eason", "pos": "SF/PF", "team": "HOU", "usableGames": 4, "netGames": 2, "suggestedDrop": "Caleb Martin" }
          ]
        }
        """
        let sched = try JSONDecoder().decode(WaiverReportDetail.self, from: Data(schedJSON.utf8))
        XCTAssertEqual(sched.recommendations.first?.usableGames, 4)
        XCTAssertEqual(sched.recommendations.first?.netGames, 2)

        let ticketsJSON = """
        [
          { "id": "t1", "status": "approved", "action": "add", "player": "Jauan Jennings", "pos": "WR", "team": "SF", "suggestedDrop": "Romeo Doubs", "recommendedBid": 16, "deadline": "Tue 11:59 PM PT" },
          { "id": "t2", "status": "cancelled", "action": "add", "player": "Old Claim", "pos": "RB", "team": "NYJ", "suggestedDrop": "", "recommendedBid": 0, "deadline": "" }
        ]
        """
        let tickets = try JSONDecoder().decode([WaiverTicketSummary].self, from: Data(ticketsJSON.utf8))
        XCTAssertEqual(tickets.filter(\.isActive).map(\.id), ["t1"])
    }

    @MainActor
    func testFlaggedLeagueIdsSelectsActionRequiredAndErrorOnly() {
        let state = AppState()
        state.coverageSummary = SampleData.coverageSummary
        XCTAssertEqual(state.flaggedLeagueIds, ["yahoo-exhibit-10", "fantastic-auction"])
    }

    func testGuillotineHistoryDecodingAndOrdering() throws {
        let json = """
        {
          "leagueId": "guillotine-chop-block",
          "leagueName": "Chop Block Guillotine",
          "leagueKey": "461.l.991042",
          "season": "2026",
          "startingBudget": 1000,
          "initialTeams": 18,
          "startingMarketCash": 18000,
          "eliminationsDetected": 11,
          "teamsRemaining": 7,
          "totalFaabBids": 2,
          "totalFaabSpent": 590,
          "cumulativeDeadBudget": 4120,
          "survivingMarketCashFinal": 4040,
          "byPhase": {
            "late": { "count": 1, "medianBid": 265, "meanBid": 265, "maxBid": 265, "medianPctWinnerBudget": 43.4, "medianPctMarketCash": 6.6, "avgTeamsAlive": 7, "avgMarketCash": 4040 },
            "early": { "count": 1, "medianBid": 325, "meanBid": 325, "maxBid": 325, "medianPctWinnerBudget": 45.1, "medianPctMarketCash": 6.9, "avgTeamsAlive": 16, "avgMarketCash": 14800 }
          },
          "byPosition": {
            "RB": { "count": 1, "medianBid": 265, "meanBid": 265, "maxBid": 265, "medianPctWinnerBudget": 43.4, "medianPctMarketCash": 6.6, "avgTeamsAlive": 7, "avgMarketCash": 4040 },
            "WR": { "count": 3, "medianBid": 180, "meanBid": 195, "maxBid": 325, "medianPctWinnerBudget": 28.0, "medianPctMarketCash": 2.4, "avgTeamsAlive": 12, "avgMarketCash": 9200 }
          },
          "waves": [
            { "wave": 11, "date": "2026-11-18", "eliminatedTeam": "t.4", "droppedCount": 14, "deadBudgetRemoved": 245, "teamsAliveAfter": 7, "survivingMarketCashAfter": 4040 }
          ],
          "teamBudgets": [
            { "teamKey": "t.1", "startingBudget": 1000, "totalSpent": 605, "remainingBudget": 395, "status": "alive", "eliminatedDate": null, "deadBudgetLost": 0 }
          ],
          "bids": [
            {
              "transaction_key": "tr-1",
              "date": "2026-11-19",
              "timestamp": 1795046400,
              "waveIndex": 11,
              "seasonPhase": "late",
              "teamsAlive": 7,
              "player": "Bijan Robinson",
              "pos": "RB",
              "nflTeam": "ATL",
              "winnerTeamKey": "t.2",
              "faabBid": 265,
              "winnerBudgetBefore": 610,
              "winnerBudgetAfter": 345,
              "pctOfWinnerBudget": 43.4,
              "totalMarketCashBefore": 4040,
              "avgSurvivingBudget": 577,
              "medianSurvivingBudget": 540,
              "maxSurvivingBudget": 740,
              "pctOfMarketCash": 6.6,
              "cumulativeDeadBudget": 4120,
              "dropped": ["Rhamondre Stevenson"]
            }
          ]
        }
        """
        let history = try JSONDecoder().decode(GuillotineHistoryResponse.self, from: Data(json.utf8))
        XCTAssertEqual(history.teamsRemaining, 7)
        XCTAssertEqual(history.cumulativeDeadBudget, 4120)
        // Phases sort early -> middle -> late regardless of JSON key order.
        XCTAssertEqual(history.orderedPhases.map(\.key), ["early", "late"])
        // Positions sort by count descending.
        XCTAssertEqual(history.orderedPositions.map(\.pos), ["WR", "RB"])
        XCTAssertEqual(history.bids.first?.player, "Bijan Robinson")
        XCTAssertEqual(history.bids.first?.pctOfWinnerBudget, 43.4)
        XCTAssertEqual(history.waves.first?.deadBudgetRemoved, 245)
    }

    func testRotoProgressionDeterministicStandingsAndLowerBetterSign() throws {
        // 3-team mini roto league with a tie in PTS and a lowerBetter TO category.
        let rotoJSON = """
        {
          "key": "478.l.51902",
          "source": "Yahoo live season-to-date stats",
          "fetchedAt": "2026-12-30T19:00:00Z",
          "teams": [
            { "id": "t1", "name": "Hovo", "mine": true, "values": { "PTS": 1000, "FG%": 0.480, "TO": 100 } },
            { "id": "t2", "name": "Sunny", "mine": false, "values": { "PTS": 1000, "FG%": 0.500, "TO": 150 } },
            { "id": "t3", "name": "Mher", "mine": false, "values": { "PTS": 800, "FG%": 0.440, "TO": 140 } }
          ]
        }
        """
        let current = try JSONDecoder().decode(RotoCurrentResponse.self, from: Data(rotoJSON.utf8))
        let refDate = ISO8601DateFormatter().date(from: "2026-12-30T00:00:00Z")!
        let summary = try XCTUnwrap(RotoProgressionSummary.compute(
            rotoCurrent: current,
            categoryGaps: nil,
            seasonEndDate: "2027-01-29",
            ignoreIdleSwaps: true,
            referenceDate: refDate
        ))

        // PTS: t1 & t2 tie for 1st (2.5 pts each), t3 = 1 pt.
        // FG%: t2 = 3, t1 = 2, t3 = 1.
        // TO (lowerBetter): t1 (100) = 3, t3 (140) = 2, t2 (150) = 1.
        // Totals: t1 = 7.5 (#1), t2 = 6.5 (#2), t3 = 4.0 (#3).
        XCTAssertEqual(summary.rank, 1)
        XCTAssertEqual(summary.totalTeams, 3)
        XCTAssertEqual(summary.points, 7.5, accuracy: 0.001)
        XCTAssertNil(summary.teamAhead)
        XCTAssertEqual(summary.teamBehind?.name, "Sunny")
        XCTAssertEqual(summary.pointsAheadOfBehind ?? -1, 1.0, accuracy: 0.001)
        XCTAssertEqual(summary.daysRemaining, 30)
        XCTAssertEqual(summary.pacingLabel, "Final Push · 30d left")

        // Verify lowerBetter sign flip: Hovo has 100 TO vs league avg 130 TO -> +30.0 (better than avg!).
        let toRow = try XCTUnwrap(summary.categories.first(where: { $0.key == "TO" }))
        XCTAssertTrue(toRow.lowerBetter)
        XCTAssertEqual(toRow.deltaVsAvg ?? 0, 30.0, accuracy: 0.01)
        XCTAssertEqual(toRow.tier, .strong)
    }

    func testOpinionTriggerDecodingInjuryConversionAndExcludedException() throws {
        let injuryChanges = [
            InjuryChangeRecord(sport: "nba", player: "Stephen Curry", team: "GSW", from: "Q", to: "O", toNote: "Knee", seenAt: 1_798_600_000_000),
            InjuryChangeRecord(sport: "nhl", player: "Auston Matthews", team: "TOR", from: "DTD", to: "IR", toNote: "Lower-body", seenAt: 1_798_600_000_000),
        ]
        let nbaCatalysts = OpinionCatalystInput.fromInjuryChanges(injuryChanges, sport: "nba")
        XCTAssertEqual(nbaCatalysts.count, 1)
        XCTAssertEqual(nbaCatalysts.first?.player, "Stephen Curry")
        XCTAssertEqual(nbaCatalysts.first?.type, "injury")

        // Local evaluator must surface excluded player exceptions AND enforce rank_divergence threshold.
        let smallShift = OpinionCatalystInput(player: "Zion Williamson", type: "rank_divergence", summary: "Minor drift", rankDelta: 8)
        let bigShift = OpinionCatalystInput(player: "Zion Williamson", type: "rank_divergence", summary: "Jumped 22 spots after return", rankDelta: 22)
        let result = OpinionTriggerLocalEvaluator.evaluate(
            opinions: SampleData.sampleOpinions,
            catalysts: nbaCatalysts + [smallShift, bigShift],
            rankDeltaThreshold: 15
        )
        XCTAssertEqual(result.count, 2)
        XCTAssertTrue(result.triggers.contains(where: { $0.player == "Stephen Curry" && !$0.wasExcluded }))
        XCTAssertTrue(result.triggers.contains(where: { $0.player == "Zion Williamson" && $0.wasExcluded }))

        // Decode live Worker POST /api/opinions/review-triggers JSON payload.
        let apiJSON = """
        {
          "generatedAt": 1798600000000,
          "count": 1,
          "triggers": [
            {
              "player": "Zion Williamson",
              "opinionKey": "zion williamson::redraft::general",
              "scope": "redraft",
              "teamContext": "general",
              "currentStance": "exclude",
              "currentConfidence": "high",
              "wasExcluded": true,
              "catalystType": "role_change",
              "whatChanged": "Cleared for full minutes without B2B restrictions.",
              "rankDelta": 20,
              "source": "ios-manual",
              "observedAt": 1798600000000,
              "proposedAction": "review_opinion",
              "note": "Player is marked excluded — verify whether this catalyst invalidates the exclusion."
            }
          ]
        }
        """
        let decoded = try JSONDecoder().decode(OpinionTriggersResponse.self, from: Data(apiJSON.utf8))
        XCTAssertEqual(decoded.count, 1)
        XCTAssertEqual(decoded.triggers.first?.wasExcluded, true)
        XCTAssertEqual(decoded.triggers.first?.catalystType, "role_change")
    }

    @MainActor
    func testAuthManagerSignInAndSignOutNotifyObservationTracking() async throws {
        final class MemoryStore: SecretStore, @unchecked Sendable {
            private var storage: [String: String] = [:]
            func save(_ value: String, account: String) throws { storage[account] = value }
            func read(account: String) -> String? { storage[account] }
            func delete(account: String) { storage.removeValue(forKey: account) }
        }

        let store = MemoryStore()
        let auth = AuthManager(baseURL: URL(string: "http://127.0.0.1:1")!, keychain: store)
        XCTAssertFalse(auth.isAuthenticated)

        let signInNotified = expectation(description: "isAuthenticated change observed on sign-in")
        withObservationTracking {
            _ = auth.isAuthenticated
        } onChange: {
            signInNotified.fulfill()
        }

        let token = MobileTokenResponse(
            accessToken: "dlm_" + String(repeating: "a", count: 64),
            refreshToken: "dlr_" + String(repeating: "b", count: 64),
            tokenType: "Bearer",
            expiresIn: 604_800,
            refreshExpiresIn: 7_776_000,
            user: AuthUser(id: "u1", email: "admin@example.com", name: "Admin", picture: "", admin: true)
        )
        try auth.persist(tokenResponse: token)
        await fulfillment(of: [signInNotified], timeout: 1.0)
        XCTAssertTrue(auth.isAuthenticated)
        XCTAssertEqual(auth.currentAccessToken, token.accessToken)

        let signOutNotified = expectation(description: "isAuthenticated change observed on sign-out")
        withObservationTracking {
            _ = auth.isAuthenticated
        } onChange: {
            signOutNotified.fulfill()
        }

        await auth.signOut()
        await fulfillment(of: [signOutNotified], timeout: 1.0)
        XCTAssertFalse(auth.isAuthenticated)
        XCTAssertNil(auth.currentAccessToken)
    }

    @MainActor
    func testBriefingOpinionCatalystsClearLabelsAndArchiveOnlySorting() throws {
        let json = """
        {
          "generatedAt": 1798650000000,
          "coverage": {
            "total": 13,
            "counts": { "VERIFIED_SAFE": 11, "ACTION_REQUIRED": 2 },
            "archivedCount": 2,
            "archivedLeagues": [{ "leagueId": "old-guil", "leagueName": "Chopped 2026" }]
          },
          "waiverOutcomes": [],
          "newlyDropped": [
            {
              "leagueId": "yahoo-exhibit-10",
              "leagueName": "Exhibit 10",
              "sport": "nba",
              "name": "Tari Eason",
              "pos": "SF/PF",
              "team": "HOU",
              "clearDate": "2027-01-02",
              "waiverLocked": true,
              "clearLabel": "Clears Jan 2"
            }
          ],
          "actionItems": [],
          "advisories": [],
          "opinionCatalysts": [
            {
              "sport": "nba",
              "player": "Zion Williamson",
              "stance": "exclude",
              "excluded": true,
              "catalystType": "usage_trend",
              "summary": "Scoring breakout in Game of Zones (28.2 vs 20.4 pts/g)",
              "proposedAction": "review_opinion",
              "leagueName": "Game of Zones"
            }
          ],
          "uncertainty": [],
          "textSummary": "Fantasy briefing"
        }
        """
        let brief = try JSONDecoder().decode(DailyBriefingResponse.self, from: Data(json.utf8))
        XCTAssertEqual(brief.coverage.archivedCount, 2)
        XCTAssertEqual(brief.newlyDropped.first?.clearLabel, "Clears Jan 2")
        XCTAssertEqual(brief.newlyDropped.first?.waiverLocked, true)
        XCTAssertEqual(brief.opinionCatalysts.count, 1)
        XCTAssertTrue(brief.opinionCatalysts.first?.excluded == true)

        // Archive-only leagues sort after active leagues and are skipped by Re-check Flagged.
        let archivedFlagged = CoverageLeagueEntry(
            leagueId: "archived-flagged",
            leagueName: "Eliminated Guillotine",
            platform: "yahoo",
            sport: "nfl",
            format: "Guillotine",
            pilot: false,
            archiveOnly: true,
            monitoringMode: "archive_only",
            status: .actionRequired
        )
        let activeSafe = CoverageLeagueEntry(
            leagueId: "active-safe",
            leagueName: "Active League",
            platform: "yahoo",
            sport: "nba",
            format: "Roto",
            pilot: false,
            status: .verifiedSafe
        )
        let state = AppState()
        state.coverageSummary = CoverageSummaryResponse(
            generatedAt: nil,
            total: 2,
            pilotCount: 0,
            counts: CoverageCounts(verifiedSafe: 1, actionRequired: 1),
            actionRequiredLeagues: ["archived-flagged"],
            errorLeagues: [],
            leagues: [archivedFlagged, activeSafe]
        )
        XCTAssertEqual(state.sortedLeagues.map(\.leagueId), ["active-safe", "archived-flagged"])
        XCTAssertEqual(state.flaggedLeagueIds, [])
    }

    func testWaiverOpportunitiesDecodingWithKeeperHoldsAndPairings() throws {
        let json = """
        {
          "leagueId": "yahoo-exhibit-10",
          "leagueName": "Exhibit 10",
          "sport": "nba",
          "format": "H2H Cat",
          "dropCost": {
            "activeRosterCount": 13,
            "activeCapacity": 13,
            "openRosterSpots": 0,
            "stuckIrCount": 1,
            "requiredDropsForOneAdd": 2,
            "warning": "1 player in IR may no longer qualify: adding 1 requires 2 drops."
          },
          "suggestedDrops": [
            {
              "name": "Cameron Johnson",
              "pos": "SF",
              "team": "DEN",
              "rosterSlot": "BN",
              "tier": "replaceable",
              "stuckIr": false,
              "dropScore": 24.5,
              "liveStats": { "gp": 28, "mpg": 24.5, "recentGp": 6, "recentMpg": 17.8 },
              "reasons": ["low minutes (17.8 mpg)"]
            }
          ],
          "keeperHolds": ["Jayson Tatum", "Stephen Curry"],
          "pairings": [
            {
              "addPlayer": "Tari Eason",
              "clearLabel": "Clears Jan 2",
              "requiredDrops": 2,
              "suggestedDrops": ["Cameron Johnson", "Donovan Clingan"],
              "usableGames7d": 4,
              "helpsCategories": ["STL", "BLK"]
            }
          ],
          "candidates": [
            {
              "name": "Tari Eason",
              "pos": "SF/PF",
              "team": "HOU",
              "availabilityStatus": "W",
              "newlyDropped": true,
              "clearDate": "2027-01-02",
              "clearLabel": "Clears Jan 2",
              "rosterPct": 58,
              "usableGames7d": 4,
              "injuredLongTerm": false,
              "helpsCategories": ["STL", "BLK"],
              "score": 74.2,
              "reasons": ["newly dropped (Clears Jan 2)"]
            }
          ],
          "recommendation": "CANDIDATES_FOUND",
          "recommendationReason": "1 candidate ranked; top target is Tari Eason."
        }
        """
        let decoded = try JSONDecoder().decode(WaiverOpportunitiesResponse.self, from: Data(json.utf8))
        XCTAssertFalse(decoded.isNoMoveRecommended)
        XCTAssertEqual(decoded.dropCost.requiredDropsForOneAdd, 2)
        XCTAssertEqual(decoded.keeperHolds, ["Jayson Tatum", "Stephen Curry"])
        XCTAssertEqual(decoded.suggestedDrops.first?.liveStats?.recentMpg, 17.8)
        XCTAssertEqual(decoded.pairings.first?.suggestedDrops.count, 2)
        XCTAssertEqual(decoded.candidates.first?.usableGames7d, 4)
    }

    func testServerRotoProgressionAndStartWorthinessDecoding() throws {
        let progJSON = """
        {
          "tool": "roto_progression",
          "leagueId": "game-of-zones-dynasty",
          "data": {
            "asOfDate": "2026-12-31",
            "seasonEndDate": "2027-04-12",
            "pacing": {
              "weekly": false,
              "totalCapacity": 820,
              "used": 774,
              "unfilled": 46,
              "plannedTotal": 782,
              "overUnder": -38,
              "daysRemaining": 102,
              "phase": "ramp",
              "phaseNote": "Mid-season ramp",
              "tightSlots": ["PG"],
              "openSlots": [{ "key": "UTIL", "unfilled": 24 }]
            },
            "buckets": {
              "sureStarts": [{ "name": "Stephen Curry", "gamesRemaining": 48 }],
              "selective": [{ "name": "Cameron Johnson" }],
              "avoidOverstarting": [{ "name": "Donovan Clingan" }],
              "injured": []
            },
            "fillerTarget": {
              "fillerGames": 46,
              "categories": [
                { "key": "FG%", "isContested": true, "isRatio": true, "lowerBetter": false, "target": 0.484, "direction": "at least", "note": "Contested ratio" },
                { "key": "BLK", "isContested": true, "isRatio": false, "lowerBetter": false, "target": 1.2, "direction": "at least", "note": "Contested" }
              ]
            },
            "summaryText": "Hovo — Rank 2/6"
          }
        }
        """
        let prog = try JSONDecoder().decode(RotoProgressionToolResponse.self, from: Data(progJSON.utf8))
        XCTAssertEqual(prog.data.pacing?.phase, "ramp")
        XCTAssertEqual(prog.data.buckets?.sureStarts.first?.name, "Stephen Curry")
        XCTAssertEqual(prog.data.fillerTarget?.categories.first?.compactTargetLabel, "FG% ≥48.4%")

        let worthJSON = """
        {
          "leagueId": "game-of-zones-dynasty",
          "leagueName": "Game of Zones",
          "sport": "nba",
          "capSummary": { "capPressure": "tight", "capFillRatio": 0.96, "totalSlots": 10 },
          "contestedCategories": [{ "key": "BLK", "opportunity": true, "atRisk": false }],
          "evaluations": [
            { "playerKey": "p1", "name": "Curry", "verdict": "START_WORTHY", "score": 88, "threshold": 52, "tier": "Core", "reasons": ["Elite"] },
            { "playerKey": "p2", "name": "Clingan", "verdict": "SKIP_CAP_PRESERVE", "score": 41, "threshold": 52, "tier": "Streamer", "reasons": ["Tight cap"] }
          ]
        }
        """
        let worth = try JSONDecoder().decode(RotoStartWorthinessResponse.self, from: Data(worthJSON.utf8))
        XCTAssertEqual(worth.capSummary?.capPressure, "tight")
        let sorted = worth.evaluations.sorted { $0.sortPriority < $1.sortPriority }
        XCTAssertEqual(sorted.first?.name, "Clingan")
        XCTAssertEqual(sorted.first?.verdict, "SKIP_CAP_PRESERVE")
    }

    func testDynastyBoardDecodingAndMineGapAdjustments() throws {
        let json = """
        {
          "league": {
            "name": "Peak D23",
            "season": "2026",
            "dynasty": true,
            "settings": { "qbs": 2, "teams": 12, "ppr": 1, "tep": "te+" },
            "passTd": 6,
            "tePremium": 0.5
          },
          "market": { "source": "FantasyCalc", "url": "https://fantasycalc.com", "key": "q2-t12-p1-te+", "fetchedAt": 1798650000000, "error": "" },
          "production": { "season": 2025, "maxGames": 17 },
          "uncounted": ["pass_cmp"],
          "marketShare": 0.7,
          "adjust": { "4046": 10 },
          "teams": [
            {
              "rosterId": 1,
              "name": "kyos",
              "players": ["4046"],
              "picks": [
                { "id": "2027-1-1", "name": "2027 1st", "from": 1, "market": 4800, "mine": { "contending": 3360, "neutral": 4800, "rebuilding": 6240 } }
              ]
            }
          ],
          "players": {
            "4046": {
              "name": "Josh Allen",
              "pos": "QB",
              "age": 29,
              "market": 9000,
              "trend": 100,
              "redraft": 8800,
              "ppg": 24.8,
              "mine": { "contending": 9500, "neutral": 9200, "rebuilding": 8700 }
            }
          },
          "unmatched": 0
        }
        """
        let board = try JSONDecoder().decode(DynastyBoardResponse.self, from: Data(json.utf8))
        XCTAssertEqual(board.league.settings.shortSummary, "SF · 12T · 1 PPR · TE+")
        XCTAssertEqual(board.uncounted, ["pass_cmp"])
        let allen = try XCTUnwrap(board.players["4046"])
        // Neutral base 9200 * 1.10 personal adjustment = 10120; Gap = 10120 - 9000 = +1120.
        let mineNeutral = try XCTUnwrap(DynastyTradeMath.mineValue(player: allen, playerId: "4046", outlook: .neutral, adjust: board.adjust))
        XCTAssertEqual(mineNeutral, 10120, accuracy: 0.01)
        let gapNeutral = try XCTUnwrap(DynastyTradeMath.gap(player: allen, playerId: "4046", outlook: .neutral, adjust: board.adjust))
        XCTAssertEqual(gapNeutral, 1120, accuracy: 0.01)
    }

    func testDynastyPackageValueAndUnevenTradeMath() {
        // 2-for-1 trade: incoming [5000, 1200] vs outgoing [5600].
        // Second incoming piece counts only above SPOT_VALUE (800): 5000 + (1200 - 800) = 5400.
        // Adjusted net = 5400 - 5600 = -200, whereas plain net = 6200 - 5600 = +600.
        let net = DynastyTradeMath.netTrade(incoming: [5000, 1200], outgoing: [5600])
        XCTAssertEqual(net.adjusted, -200, accuracy: 0.01)
        XCTAssertEqual(net.plain, 600, accuracy: 0.01)

        // Small throw-in below SPOT_VALUE (500) adds 0 to package value.
        XCTAssertEqual(DynastyTradeMath.packageValue([5000, 500], otherCount: 1), 5000, accuracy: 0.01)

        // Even 2-for-2 trade has zero package penalty.
        let even = DynastyTradeMath.netTrade(incoming: [4000, 2000], outgoing: [3500, 2100])
        XCTAssertEqual(even.adjusted, even.plain, accuracy: 0.01)
        XCTAssertEqual(even.adjusted, 400, accuracy: 0.01)
    }

    func testFantraxSleeperIRLockLabelsAndNightlyBriefingCadenceDecoding() throws {
        let covJSON = """
        {
          "leagueId": "fantrax-nhl-classic",
          "leagueName": "Fantrax Classic NHL",
          "platform": "fantrax",
          "sport": "nhl",
          "format": "Points / Weekly",
          "pilot": false,
          "status": "ACTION_REQUIRED",
          "locks": {
            "lineupPeriod": "weekly",
            "nextLockLabel": "Weekly — locks before first game of scoring period (PT)"
          },
          "issues": [
            { "code": "injured_starter_weekly", "message": "Weekly OUT starter." },
            { "code": "zero_game_starter_weekly", "message": "0-game starter." },
            {
              "code": "sleeper_stuck_ir_blocks_lineup",
              "message": "1 ineligible player in Sleeper IR.",
              "detail": { "players": [{ "name": "Rashee Rice", "slot": "IR", "status": "" }] }
            }
          ],
          "advisories": [],
          "uncertainty": []
        }
        """
        let entry = try JSONDecoder().decode(CoverageLeagueEntry.self, from: Data(covJSON.utf8))
        XCTAssertEqual(entry.platform, "fantrax")
        XCTAssertEqual(entry.locks?.lineupPeriod, "weekly")
        XCTAssertEqual(entry.locks?.nextLockLabel, "Weekly — locks before first game of scoring period (PT)")
        XCTAssertEqual(entry.issues.map(\.badgeTitle), ["Weekly OUT", "0-Game Starter", "Sleeper IR Block"])
        XCTAssertEqual(entry.issues.last?.detail?.players?.first?.name, "Rashee Rice")

        let nightEntry = SavedBriefingEntry(date: "2026-12-31:night", slot: "night", actionCount: 2)
        XCTAssertEqual(nightEntry.displayLabel, "2026-12-31 · Night")

        let emailJSON = """
        {
          "enabled": true,
          "to": "hovo@example.com",
          "cadence": "morning_and_night",
          "hourPt": 8,
          "nightHourPt": 19,
          "lastSentMorningDate": "2026-12-31",
          "lastSentNightDate": "2026-12-30",
          "emailConfigured": true
        }
        """
        let cfg = try JSONDecoder().decode(BriefingEmailConfig.self, from: Data(emailJSON.utf8))
        XCTAssertEqual(cfg.cadence, "morning_and_night")
        XCTAssertEqual(cfg.nightHourPt, 19)
        XCTAssertEqual(cfg.lastSentNightDate, "2026-12-30")
    }

    func testWeeklyStarterGamesAndPortfolioExposureDecoding() throws {
        let covJSON = """
        {
          "leagueId": "fantrax-classic-nhl",
          "leagueName": "TRAX50 Classic NHL 76",
          "platform": "fantrax",
          "sport": "nhl",
          "format": "Points / Weekly",
          "pilot": false,
          "status": "PARTIAL",
          "weeklyGames": [
            { "name": "Connor McDavid", "slot": "F", "team": "EDM", "status": null, "gamesInWindow": 4 },
            { "name": "Jake Oettinger", "slot": "G", "team": "DAL", "status": "O", "gamesInWindow": 0 },
            { "name": "Unknown Player", "slot": "D", "team": "UTA" }
          ]
        }
        """
        let entry = try JSONDecoder().decode(CoverageLeagueEntry.self, from: Data(covJSON.utf8))
        XCTAssertEqual(entry.weeklyGames.count, 3)
        XCTAssertEqual(entry.weeklyGames[0].gamesInWindow, 4)
        XCTAssertEqual(entry.weeklyGames[1].gamesInWindow, 0)
        XCTAssertEqual(entry.weeklyGames[1].status, "O")
        XCTAssertNil(entry.weeklyGames[2].gamesInWindow)

        let expJSON = """
        {
          "denominator": 3,
          "counts": { "stephen curry": 2, "jayson tatum": 1 },
          "leagues": [
            { "id": "game-of-zones-dynasty", "name": "Game of Zones", "rostered": 14 }
          ]
        }
        """
        let exposure = try JSONDecoder().decode(PortfolioExposureResponse.self, from: Data(expJSON.utf8))
        XCTAssertEqual(exposure.denominator, 3)
        XCTAssertEqual(exposure.otherLeagueCount(forPlayerName: "Stephen Curry"), 2)
        XCTAssertEqual(exposure.otherLeagueCount(forPlayerName: "  JAYSON TATUM "), 1)
        XCTAssertEqual(exposure.otherLeagueCount(forPlayerName: "Not Rostered Elsewhere"), 0)
        XCTAssertEqual(exposure.leagues.first?.id, "game-of-zones-dynasty")
    }

    @MainActor
    func testAppStatePlatformAndHideArchivedFilters() {
        let state = AppState()
        state.coverageSummary = SampleData.coverageSummary

        XCTAssertEqual(state.availablePlatforms, ["yahoo", "sleeper", "fantrax"])
        XCTAssertTrue(state.hasArchivedLeagues)

        let totalCount = state.sortedLeagues.count
        XCTAssertEqual(state.sortedLeagues.last?.leagueId, "guillotine-archived-2026")

        state.hideArchivedLeagues = true
        XCTAssertEqual(state.sortedLeagues.count, totalCount - 1)
        XCTAssertFalse(state.sortedLeagues.contains(where: \.isArchiveOnly))

        state.platformFilter = "fantrax"
        XCTAssertEqual(state.sortedLeagues.map(\.leagueId), ["fantrax-classic-nhl"])

        state.platformFilter = "sleeper"
        XCTAssertEqual(state.sortedLeagues.map(\.leagueId), ["peak-d23-dynasty-25"])

        state.platformFilter = "all"
        state.hideArchivedLeagues = false
        XCTAssertEqual(state.sortedLeagues.count, totalCount)
    }

    func testArchiveTransactionsAndBriefingSendEmailDecoding() throws {
        let archJSON = """
        {
          "ok": true,
          "leagueId": "guillotine-chop-block",
          "leagueName": "Chop Block Guillotine",
          "season": "2026",
          "count": 343,
          "faabBidsCount": 76,
          "archivedAt": 1798660000000
        }
        """
        let arch = try JSONDecoder().decode(ArchiveTransactionsResponse.self, from: Data(archJSON.utf8))
        XCTAssertTrue(arch.ok)
        XCTAssertEqual(arch.count, 343)
        XCTAssertEqual(arch.faabBidsCount, 76)

        let okEmailJSON = """
        {
          "ok": true,
          "date": "2026-12-31",
          "subject": "AEO Draft Lab — Daily Briefing",
          "actionCount": 2
        }
        """
        let okRes = try JSONDecoder().decode(BriefingEmailSendResponse.self, from: Data(okEmailJSON.utf8))
        XCTAssertTrue(okRes.ok)
        XCTAssertEqual(okRes.actionCount, 2)

        let errEmailJSON = """
        {
          "ok": false,
          "reason": "RESEND_API_KEY not configured"
        }
        """
        let errRes = try JSONDecoder().decode(BriefingEmailSendResponse.self, from: Data(errEmailJSON.utf8))
        XCTAssertFalse(errRes.ok)
        XCTAssertEqual(errRes.reason, "RESEND_API_KEY not configured")
    }

    func testKeeperTradeVerdictAuctionTotalsAndContendingVsOutWeights() throws {
        // Test auction totals, Contending (1.0/0.5) vs Out-of-it (0.25/0.5) weights,
        // and season-after-next flip detection.
        let json = """
        {
          "source": "Yahoo Fantasy Sports API",
          "verifiedLiveYahoo": true,
          "keeper": {
            "costType": "dollar",
            "maxKeepers": 2,
            "season": "2027",
            "thisSeason": true,
            "valueFrom": { "source": "2027 price estimate", "date": "2027-01-01" },
            "roster": [
              { "key": "p1", "name": "Star A", "pos": "WR", "keeper": { "cost": 20, "canKeep": true, "label": "keep $20", "value": 25, "next": 25, "later": 0 } },
              { "key": "p2", "name": "Vet B", "pos": "RB", "keeper": { "cost": 15, "canKeep": true, "label": "keep $15", "value": 10, "next": 10, "later": 0 } }
            ],
            "notes": []
          },
          "count": 1,
          "offers": [
            {
              "transactionKey": "tr-100",
              "status": "proposed",
              "direction": "incoming",
              "partnerTeamName": "Rival",
              "note": "",
              "giving": [
                { "key": "p2", "name": "Vet B", "position": "RB", "now": 24, "keeper": { "cost": 15, "canKeep": true, "label": "keep $15", "value": 10, "next": 10, "later": 0 } }
              ],
              "receiving": [
                { "key": "p9", "name": "Young C", "position": "WR", "now": 12, "keeper": { "cost": 14, "canKeep": true, "label": "keep $14", "value": 14, "next": 8, "later": 20 } }
              ],
              "containsDraftPicks": false,
              "complete": true
            }
          ]
        }
        """
        let resp = try JSONDecoder().decode(PendingYahooTradesResponse.self, from: Data(json.utf8))
        let offer = try XCTUnwrap(resp.offers.first)

        // Auction keeper cost totals.
        let totals = KeeperTradeEvaluator.auctionTotals(info: resp.keeper, offer: offer)
        XCTAssertEqual(totals, "Keep all next season: receive $14 (1/1 keepable) · send $15 (1/1 keepable)")

        // Season gain = 12 - 24 = -12; Keeper gain = (25 + 14) - (25 + 10) = +4.
        // Contending: 1.0 * (-12) + 0.5 * 4 = -10.
        let contending = try XCTUnwrap(KeeperTradeEvaluator.evaluate(info: resp.keeper, offer: offer, stance: .contending))
        XCTAssertTrue(contending.usesThisSeason)
        XCTAssertEqual(contending.netDelta, -10)
        XCTAssertEqual(contending.compactPill, "−$10 overall")
        // Next-year-only delta = (25 + 8) - (25 + 10) = -2 (negative) vs keepDelta = +4 (positive) -> flips!
        XCTAssertTrue(contending.notes.contains(where: { $0.contains("turns on the season after next") }))
        XCTAssertTrue(contending.notes.contains(where: { $0.contains("2027 price estimate (2027-01-01)") }))

        // Out of it: 0.25 * (-12) + 0.5 * 4 = -3 + 2 = -1.
        let out = try XCTUnwrap(KeeperTradeEvaluator.evaluate(info: resp.keeper, offer: offer, stance: .out))
        XCTAssertEqual(out.netDelta, -1)
        XCTAssertEqual(out.compactPill, "−$1 overall")
    }

    func testKeeperTradeVerdictSnakeRoundsAndUnknownPlayerHandling() throws {
        let snakeInfo = KeeperAdviceSummary(
            costType: "round",
            maxKeepers: 2,
            season: "2027",
            roster: [
                .init(key: "k1", name: "Anchor", pos: "WR", keeper: PlayerKeeperInfo(cost: 10, canKeep: true, label: "keep R10", value: 6)),
                .init(key: "k2", name: "GiveMe", pos: "RB", keeper: PlayerKeeperInfo(cost: 8, canKeep: true, label: "keep R8", value: 2)),
            ],
            thisSeason: false
        )
        let offer = PendingTradeOffer(
            transactionKey: "sn-1",
            status: "proposed",
            direction: "incoming",
            partnerTeamName: "Partner",
            proposedAt: nil,
            note: "",
            giving: [PendingTradePlayer(key: "k2", name: "GiveMe", position: "RB", keeper: PlayerKeeperInfo(cost: 8, canKeep: true, label: "keep R8", value: 2))],
            receiving: [PendingTradePlayer(key: "k9", name: "GetMe", position: "WR", keeper: PlayerKeeperInfo(cost: 12, canKeep: true, label: "keep R12", value: 5))],
            containsDraftPicks: false,
            complete: true
        )
        // Snake leagues never produce auction dollar totals.
        XCTAssertNil(KeeperTradeEvaluator.auctionTotals(info: snakeInfo, offer: offer))
        let verdict = try XCTUnwrap(KeeperTradeEvaluator.evaluate(info: snakeInfo, offer: offer))
        XCTAssertEqual(verdict.netDelta, 3)
        XCTAssertEqual(verdict.compactPill, "+3 rounds keeper")
        XCTAssertTrue(verdict.headline.contains("better for you by 3 rounds"))

        // Fail-closed when a traded keepable player has no value.
        let unknownOffer = PendingTradeOffer(
            transactionKey: "sn-2",
            status: "proposed",
            direction: "incoming",
            partnerTeamName: "Partner",
            proposedAt: nil,
            note: "",
            giving: offer.giving,
            receiving: [PendingTradePlayer(key: "k10", name: "Mystery Rookie", position: "WR", keeper: PlayerKeeperInfo(cost: 14, canKeep: true, label: "keep R14", value: nil))],
            containsDraftPicks: false,
            complete: true
        )
        let unknownVerdict = try XCTUnwrap(KeeperTradeEvaluator.evaluate(info: snakeInfo, offer: unknownOffer))
        XCTAssertNil(unknownVerdict.netDelta)
        XCTAssertTrue(unknownVerdict.headline.contains("Mystery Rookie"))
    }

    func testMobileDevicesListAndYahooConnectionStatusDecoding() throws {
        let devJSON = """
        {
          "apnsConfigured": false,
          "count": 1,
          "devices": [
            {
              "tokenHash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
              "tokenHint": "a1b2c3…d4e5f6",
              "environment": "sandbox",
              "deviceName": "Glacier",
              "bundleId": "com.hkeseyan.aeodraftlab",
              "registeredAt": 1798600000000,
              "updatedAt": 1798650000000
            }
          ]
        }
        """
        let list = try JSONDecoder().decode(MobileDevicesListResponse.self, from: Data(devJSON.utf8))
        XCTAssertEqual(list.count, 1)
        XCTAssertEqual(list.devices.first?.deviceName, "Glacier")
        XCTAssertEqual(list.devices.first?.environment, "sandbox")

        let yahooJSON = """
        {
          "connected": false,
          "stale_grant": true,
          "connected_at": 1798500000000,
          "expires_at": 1798503600000
        }
        """
        let status = try JSONDecoder().decode(YahooConnectionStatus.self, from: Data(yahooJSON.utf8))
        XCTAssertFalse(status.connected)
        XCTAssertTrue(status.staleGrant)
        XCTAssertEqual(status.connectedAt, 1798500000000)
    }

    func testFalseNegativesListAndBriefingSaveResponseDecoding() throws {
        let fnJSON = """
        {
          "leagueId": "fantastic-auction",
          "count": 1,
          "entries": [
            {
              "id": "fn-123",
              "loggedAt": 1798600000000,
              "date": "2026-12-30",
              "category": "lineup",
              "player": "Chris Olave",
              "expectedStatus": "ACTION_REQUIRED",
              "actualStatus": "VERIFIED_SAFE",
              "description": "Missed late scratch before kickoff."
            }
          ]
        }
        """
        let fnList = try JSONDecoder().decode(FalseNegativesListResponse.self, from: Data(fnJSON.utf8))
        XCTAssertEqual(fnList.count, 1)
        XCTAssertEqual(fnList.entries.first?.player, "Chris Olave")

        let saveJSON = """
        {
          "ok": true,
          "date": "2027-01-01",
          "written": true
        }
        """
        let saved = try JSONDecoder().decode(BriefingSaveResponse.self, from: Data(saveJSON.utf8))
        XCTAssertTrue(saved.ok)
        XCTAssertEqual(saved.date, "2027-01-01")
        XCTAssertTrue(saved.written)
    }

    func testWaiverTicketChecklistTransitionsAndDraftEncoding() throws {
        let draft = WaiverTicketSummary(id: "t1", status: "draft", player: "Tari Eason")
        XCTAssertEqual(draft.nextChecklistActions.map(\.targetStatus), ["approved", "cancelled"])

        let approved = WaiverTicketSummary(id: "t2", status: "approved", player: "Jauan Jennings")
        XCTAssertEqual(approved.nextChecklistActions.map(\.targetStatus), ["submitted", "cancelled"])

        let submitted = WaiverTicketSummary(id: "t3", status: "submitted", player: "Walker Kessler")
        XCTAssertEqual(submitted.nextChecklistActions.map(\.targetStatus), ["verified", "not_won"])

        let closed = WaiverTicketSummary(id: "t4", status: "verified", player: "Done Player")
        XCTAssertTrue(closed.nextChecklistActions.isEmpty)
        XCTAssertFalse(closed.isActive)

        let payload = WaiverTicketDraft(
            status: "draft",
            action: "add",
            player: "Tari Eason",
            pos: "SF/PF",
            team: "HOU",
            suggestedDrop: "Cameron Johnson",
            recommendedBid: nil,
            rationale: "4 usable games in 7d"
        )
        let encoded = try JSONEncoder().encode(payload)
        let dict = try XCTUnwrap(JSONSerialization.jsonObject(with: encoded) as? [String: Any])
        XCTAssertEqual(dict["player"] as? String, "Tari Eason")
        XCTAssertEqual(dict["suggestedDrop"] as? String, "Cameron Johnson")
    }

    func testMyPricesAndROSRanksSummaryDecoding() throws {
        let pricesJSON = """
        {
          "updatedAt": "2027-01-01T12:00:00Z",
          "text": "Josh Allen 48-55\\nChris Olave 18-24",
          "prices": {
            "josh allen": [48, 55],
            "chris olave": [18, 24]
          }
        }
        """
        let mp = try JSONDecoder().decode(MyPricesResponse.self, from: Data(pricesJSON.utf8))
        XCTAssertEqual(mp.prices["josh allen"], [48, 55])
        XCTAssertEqual(mp.prices.count, 2)

        let rosJSON = """
        {
          "source": "Hashtag Basketball ROS",
          "scope": "sport",
          "updatedAt": "2027-01-01T10:00:00Z",
          "count": 412,
          "top": ["Nikola Jokic", "Shai Gilgeous-Alexander"]
        }
        """
        let ros = try JSONDecoder().decode(ROSRanksSummaryResponse.self, from: Data(rosJSON.utf8))
        XCTAssertEqual(ros.count, 412)
        XCTAssertEqual(ros.source, "Hashtag Basketball ROS")
        XCTAssertEqual(ros.top.first, "Nikola Jokic")
    }

    @MainActor
    func testForegroundAutoRefreshStalenessThreshold() throws {
        final class MemoryStore: SecretStore, @unchecked Sendable {
            private var storage: [String: String] = [:]
            func save(_ value: String, account: String) throws { storage[account] = value }
            func read(account: String) -> String? { storage[account] }
            func delete(account: String) { storage.removeValue(forKey: account) }
        }

        let auth = AuthManager(baseURL: URL(string: "http://127.0.0.1:1")!, keychain: MemoryStore())
        let state = AppState(auth: auth)

        // Signed out -> never auto-refresh.
        XCTAssertFalse(state.shouldAutoRefreshOnForeground())

        // Signed in with no prior refresh -> should refresh.
        try auth.persist(tokenResponse: MobileTokenResponse(
            accessToken: "dlm_" + String(repeating: "a", count: 64),
            refreshToken: "dlr_" + String(repeating: "b", count: 64),
            tokenType: "Bearer",
            expiresIn: 604_800,
            refreshExpiresIn: 7_776_000,
            user: AuthUser(id: "u1", email: "admin@example.com", name: "Admin", picture: "", admin: true)
        ))
        let t0 = Date(timeIntervalSince1970: 1_800_000_000)
        XCTAssertTrue(state.shouldAutoRefreshOnForeground(now: t0))

        // Recently refreshed (60s ago < 180s threshold) -> skip.
        state.lastLiveRefreshAt = t0
        XCTAssertFalse(state.shouldAutoRefreshOnForeground(now: t0.addingTimeInterval(60), threshold: 180))

        // Stale (200s ago >= 180s threshold) -> refresh!
        XCTAssertTrue(state.shouldAutoRefreshOnForeground(now: t0.addingTimeInterval(200), threshold: 180))
    }

    func testBriefingSpeechFormatterAllClearAndUrgencyPriority() {
        let clearBriefing = DailyBriefingResponse(
            generatedAt: nil,
            coverage: .init(total: 15, counts: CoverageCounts(verifiedSafe: 15)),
            waiverOutcomes: [],
            newlyDropped: [],
            actionItems: [],
            advisories: [],
            opinionCatalysts: [],
            uncertainty: [],
            textSummary: ""
        )
        let clearSpoken = BriefingSpeechFormatter.spokenSummary(for: clearBriefing)
        XCTAssertTrue(clearSpoken.contains("All clear across 15 active fantasy leagues"))

        // Action items sort TODAY/NOW ahead of TOMORROW and cap at maxItems with overflow summary.
        let busyBriefing = DailyBriefingResponse(
            generatedAt: nil,
            coverage: .init(total: 15, counts: CoverageCounts(verifiedSafe: 13, actionRequired: 2)),
            waiverOutcomes: [],
            newlyDropped: [],
            actionItems: [
                BriefingActionItem(leagueId: "l1", leagueName: "Exhibit 10", sport: "nba", status: .actionRequired, code: "idle_starter_with_playing_bench", urgencyTier: 1, urgencyLabel: "TOMORROW", message: "Bench swap tomorrow"),
                BriefingActionItem(leagueId: "l2", leagueName: "Fantastic", sport: "nfl", status: .actionRequired, code: "injured_starter_with_replacement", urgencyTier: 0, urgencyLabel: "TODAY", message: "Chris Olave OUT at FLEX"),
                BriefingActionItem(leagueId: "l2", leagueName: "Fantastic", sport: "nfl", status: .actionRequired, code: "commissioner_settings_changed", urgencyTier: 0, urgencyLabel: "NOW", message: "waiver_time changed"),
            ],
            advisories: [],
            opinionCatalysts: [],
            uncertainty: [],
            textSummary: ""
        )
        let busySpoken = BriefingSpeechFormatter.spokenSummary(for: busyBriefing, maxItems: 2)
        XCTAssertTrue(busySpoken.contains("You have 3 action items across 2 leagues."))
        // TODAY/NOW items from Fantastic must appear before TOMORROW item from Exhibit 10.
        XCTAssertTrue(busySpoken.contains("Fantastic (TODAY): Chris Olave OUT at FLEX"))
        XCTAssertTrue(busySpoken.contains("Plus 1 more in AEO Draft Lab."))
        XCTAssertFalse(busySpoken.contains("Bench swap tomorrow"))
    }

    @MainActor
    func testOpenOpinionReviewSelectsSportTabAndPrefillsSearch() {
        let state = AppState()
        state.auth.enterDemoMode()
        state.selectedTab = .today
        state.opinionsSport = "nba"

        state.openOpinionReview(sport: "NHL", player: "Auston Matthews")
        XCTAssertEqual(state.selectedTab, .opinions)
        XCTAssertEqual(state.opinionSearchText, "Auston Matthews")
    }

    func testInjuryLogRecentChangesOrderAndSportSplit() {
        let nowMs = 1_800_000_000_000.0
        let log = InjuryLogResponse(
            lastCheckAt: nowMs,
            checks: 10,
            changes: [
                InjuryChangeRecord(sport: "nba", player: "Player A", team: "GSW", from: "Q", to: "O", seenAt: nowMs - 600_000),
                InjuryChangeRecord(sport: "nhl", player: "Player B", team: "EDM", from: "DTD", to: "IR", seenAt: nowMs - 300_000),
                InjuryChangeRecord(sport: "nba", player: "Old C", team: "BOS", from: "Q", to: "O", seenAt: nowMs - 30 * 3_600_000),
            ]
        )
        let recent = log.recentChanges(withinHours: 24, nowMs: nowMs)
        XCTAssertEqual(recent.map(\.player), ["Player B", "Player A"])
        XCTAssertEqual(recent.filter { $0.sport == "nhl" }.map(\.player), ["Player B"])
        XCTAssertEqual(recent.filter { $0.sport == "nba" }.map(\.player), ["Player A"])
    }

    func testTaxiSquadCoverageAndRosterSlotSeparation() throws {
        let covJSON = """
        {
          "leagueId": "peak-d24-dynasty-25",
          "leagueName": "Peak D24 Dynasty",
          "platform": "sleeper",
          "sport": "nfl",
          "format": "Dynasty / Superflex",
          "pilot": false,
          "status": "VERIFIED_SAFE",
          "settings": {
            "taxiRules": {
              "taxi_slots": "4",
              "taxi_years": "2",
              "taxi_deadline": "4",
              "taxi_allow_vets": "1"
            }
          },
          "taxiSlots": 4,
          "taxiSquad": [
            { "playerKey": "12498", "name": "Mason Taylor", "pos": "TE", "team": "NYJ", "status": null, "yearsExp": 1 },
            { "playerKey": "13269", "name": "Fernando Mendoza", "pos": "QB", "team": "LV", "status": "Q", "yearsExp": 0 }
          ]
        }
        """
        let entry = try JSONDecoder().decode(CoverageLeagueEntry.self, from: Data(covJSON.utf8))
        XCTAssertEqual(entry.resolvedTaxiSlots, 4)
        XCTAssertEqual(entry.taxiSquad.count, 2)
        XCTAssertEqual(entry.taxiSquad[0].name, "Mason Taylor")
        XCTAssertEqual(entry.taxiSquad[0].yearsExp, 1)
        XCTAssertEqual(entry.taxiSquad[1].status, "Q")
        XCTAssertEqual(entry.settings?.taxiRulesMeta, ["up to 2 yrs", "locks Wk 4", "vets allowed"])

        // Verify RosterPlayerRow keeps TAXI distinct from IR/IL reserve slots.
        let taxiRow = RosterPlayerRow(playerKey: "12498", name: "Mason Taylor", pos: "TE", team: "NYJ", rosterSlot: "TAXI", yearsExp: 1)
        let irRow = RosterPlayerRow(playerKey: "4983", name: "DJ Moore", pos: "WR", team: "CHI", rosterSlot: "IR", injuryStatus: "Out")
        XCTAssertTrue(taxiRow.isTaxi)
        XCTAssertFalse(taxiRow.isReserve)
        XCTAssertFalse(taxiRow.isBench)
        XCTAssertTrue(irRow.isReserve)
        XCTAssertFalse(irRow.isTaxi)
    }

    func testFantraxWeeklyScheduleGroupedByPositionAndBenchDecoding() throws {
        let covJSON = """
        {
          "leagueId": "trax50-classic-draft-76",
          "leagueName": "TRAX50 Classic Draft (76)",
          "platform": "fantrax",
          "sport": "nhl",
          "format": "Points / Weekly",
          "pilot": false,
          "status": "PARTIAL",
          "weeklySchedule": {
            "label": "Next week (Mon 2027-01-04 – Sun 2027-01-10)",
            "start": "2027-01-04",
            "end": "2027-01-10",
            "players": [
              { "name": "Connor McDavid", "slot": "F", "posGroup": "F", "isStarter": true, "team": "EDM", "status": null, "gamesInWindow": 4 },
              { "name": "Logan Cooley", "slot": "BN", "posGroup": "F", "isStarter": false, "team": "UTA", "status": null, "gamesInWindow": 4 },
              { "name": "Cale Makar", "slot": "D", "posGroup": "D", "isStarter": true, "team": "COL", "status": null, "gamesInWindow": 3 }
            ]
          }
        }
        """
        let entry = try JSONDecoder().decode(CoverageLeagueEntry.self, from: Data(covJSON.utf8))
        let sched = try XCTUnwrap(entry.weeklySchedule)
        XCTAssertEqual(sched.label, "Next week (Mon 2027-01-04 – Sun 2027-01-10)")
        XCTAssertEqual(sched.players.count, 3)
        XCTAssertEqual(sched.players[1].posGroup, "F")
        XCTAssertEqual(sched.players[1].isStarter, false)
        XCTAssertEqual(sched.players[1].slot, "BN")
    }

    func testDynastyBoardTaxiAndDynastyProcessSharesDecoding() throws {
        let json = """
        {
          "league": {
            "name": "Peak D24",
            "season": "2026",
            "dynasty": true,
            "settings": { "qbs": 2, "teams": 12, "ppr": 1, "tep": "te+" },
            "passTd": 6,
            "tePremium": 0.5,
            "taxiSlots": 4,
            "taxiYears": 2,
            "taxiDeadline": 4,
            "taxiAllowVets": 1
          },
          "market": { "source": "FantasyCalc", "url": "https://fantasycalc.com", "key": "q2-t12-p1-te+", "fetchedAt": 1798650000000, "error": "" },
          "production": { "season": 2026, "maxGames": 17 },
          "uncounted": [],
          "shares": { "market": 0.6, "stats": 0.2, "expert": 0.2 },
          "expert": { "source": "DynastyProcess", "url": "https://github.com/dynastyprocess/data", "date": "2027-01-01" },
          "adjust": {},
          "teams": [
            { "rosterId": 1, "name": "kyos", "players": ["4046", "12498"], "taxi": ["12498"], "picks": [] }
          ],
          "players": {
            "4046": { "name": "Josh Allen", "pos": "QB", "age": 30, "expert": 9500, "market": 9000, "mine": { "contending": 9400, "neutral": 9200, "rebuilding": 8800 } },
            "12498": { "name": "Mason Taylor", "pos": "TE", "age": 22, "expert": null, "market": 2350, "mine": { "contending": 1950, "neutral": 2400, "rebuilding": 2950 } }
          },
          "unmatched": 0
        }
        """
        let board = try JSONDecoder().decode(DynastyBoardResponse.self, from: Data(json.utf8))
        XCTAssertEqual(board.resolvedShares, .init(market: 0.6, stats: 0.2, expert: 0.2))
        XCTAssertEqual(board.expert?.source, "DynastyProcess")
        XCTAssertEqual(board.expert?.date, "2027-01-01")
        XCTAssertEqual(board.league.taxiSlots, 4)
        XCTAssertEqual(board.league.taxiRuleSummary, "up to 2 yrs · locks Wk 4 · vets allowed")
        XCTAssertTrue(board.teams[0].isTaxi("12498"))
        XCTAssertFalse(board.teams[0].isTaxi("4046"))
        XCTAssertEqual(board.players["4046"]?.expert, 9500)
        XCTAssertNil(board.players["12498"]?.expert)
    }
}
