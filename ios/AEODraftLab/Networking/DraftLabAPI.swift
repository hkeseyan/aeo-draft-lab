import Foundation

/// Typed async/await client for the read-only AEO Draft Lab Worker API.
/// Injects opaque Keychain Bearer tokens and automatically performs a single-flight
/// refresh-token rotation once on HTTP 401 before surfacing an authentication error.
@MainActor
final class DraftLabAPI {
    private let auth: AuthManager
    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

    init(auth: AuthManager, session: URLSession = .shared) {
        self.auth = auth
        self.session = session
        self.decoder = JSONDecoder()
        self.encoder = JSONEncoder()
    }

    // MARK: - In-Season Briefing & Coverage

    func fetchBriefing(date: String? = nil) async throws -> DailyBriefingResponse {
        if let date, !date.isEmpty, date != "live" {
            return try await get(
                path: "/api/inseason/briefings",
                query: [URLQueryItem(name: "date", value: date)]
            )
        }
        return try await get(path: "/api/inseason/briefing")
    }

    func fetchSavedBriefingsIndex() async throws -> SavedBriefingsIndexResponse {
        try await get(path: "/api/inseason/briefings")
    }

    func saveBriefingSnapshot() async throws -> BriefingSaveResponse {
        try await post(path: "/api/inseason/briefings/save", body: EmptyBody())
    }

    func fetchYahooStatus() async throws -> YahooConnectionStatus {
        try await get(path: "/api/yahoo/status")
    }

    func fetchInjuryLog() async throws -> InjuryLogResponse {
        try await get(path: "/api/injury-log")
    }

    func fetchCoverageSummary() async throws -> CoverageSummaryResponse {
        try await get(path: "/api/inseason/coverage")
    }

    func runLeagueLiveCheck(leagueId: String) async throws -> CoverageLeagueEntry {
        try await get(
            path: "/api/inseason/coverage",
            query: [
                URLQueryItem(name: "league", value: leagueId),
                URLQueryItem(name: "runAudit", value: "1"),
                URLQueryItem(name: "refreshSettings", value: "1"),
            ]
        )
    }

    // MARK: - Admin Coverage Controls (No Platform Writes)

    func acknowledgeSettingsChange(leagueId: String) async throws -> CoverageActionResponse {
        try await post(
            path: "/api/inseason/coverage/ack-settings",
            query: [URLQueryItem(name: "league", value: leagueId)],
            body: EmptyBody()
        )
    }

    func saveManualILRules(leagueId: String, statuses: String, note: String) async throws -> CoverageActionResponse {
        struct Payload: Encodable {
            let statuses: String
            let note: String
        }
        return try await post(
            path: "/api/inseason/coverage/il-rules",
            query: [URLQueryItem(name: "league", value: leagueId)],
            body: Payload(statuses: statuses, note: note)
        )
    }

    func saveLineupMode(
        leagueId: String,
        efficiencyMode: Bool,
        ignoreIdleSwaps: Bool,
        intentionalBench: [String],
        note: String,
        archiveOnly: Bool? = nil
    ) async throws -> LineupModeResponse {
        struct Payload: Encodable {
            let efficiencyMode: Bool
            let ignoreIdleSwaps: Bool
            let intentionalBench: [String]
            let note: String
            let archiveOnly: Bool?
        }
        return try await post(
            path: "/api/inseason/coverage/lineup-mode",
            query: [URLQueryItem(name: "league", value: leagueId)],
            body: Payload(
                efficiencyMode: efficiencyMode,
                ignoreIdleSwaps: ignoreIdleSwaps,
                intentionalBench: intentionalBench,
                note: note,
                archiveOnly: archiveOnly
            )
        )
    }

    func fetchFalseNegatives(leagueId: String) async throws -> FalseNegativesListResponse {
        try await get(
            path: "/api/inseason/coverage/false-negatives",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func logFalseNegative(
        leagueId: String,
        category: String,
        player: String,
        description: String
    ) async throws -> FalseNegativeCreateResponse {
        struct Payload: Encodable {
            let category: String
            let player: String
            let description: String
        }
        return try await post(
            path: "/api/inseason/coverage/false-negatives",
            query: [URLQueryItem(name: "league", value: leagueId)],
            body: Payload(category: category, player: player, description: description)
        )
    }

    // MARK: - Read-Only Analysis Tools

    func fetchLeagueSnapshot(leagueId: String) async throws -> LeagueSnapshotToolResponse {
        try await get(
            path: "/api/tools/league_snapshot",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchCategoryGaps(leagueId: String) async throws -> CategoryGapsToolResponse {
        try await get(
            path: "/api/tools/category_gaps",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchTradePartners(leagueId: String, topN: Int = 5) async throws -> TradePartnersToolResponse {
        try await get(
            path: "/api/tools/trade_partners",
            query: [
                URLQueryItem(name: "league", value: leagueId),
                URLQueryItem(name: "topN", value: String(topN)),
            ]
        )
    }

    func fetchAuctionReview(leagueId: String, topN: Int = 5) async throws -> AuctionReviewToolResponse {
        try await get(
            path: "/api/tools/auction_review",
            query: [
                URLQueryItem(name: "league", value: leagueId),
                URLQueryItem(name: "topN", value: String(topN)),
            ]
        )
    }

    func fetchPendingYahooTrades(leagueId: String) async throws -> PendingYahooTradesResponse {
        try await get(
            path: "/api/yahoo/pending-trades",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchWaiverReportsIndex(leagueId: String) async throws -> [WaiverReportSummary] {
        try await get(
            path: "/api/inseason/reports",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchWaiverReport(leagueId: String, reportId: String) async throws -> WaiverReportDetail {
        let encodedId = reportId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? reportId
        return try await get(
            path: "/api/inseason/reports/\(encodedId)",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchWaiverTickets(leagueId: String) async throws -> [WaiverTicketSummary] {
        try await get(
            path: "/api/inseason/tickets",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func createWaiverTicket(leagueId: String, draft: WaiverTicketDraft) async throws -> WaiverTicketSummary {
        try await post(
            path: "/api/inseason/tickets",
            query: [URLQueryItem(name: "league", value: leagueId)],
            body: draft
        )
    }

    func updateWaiverTicketStatus(leagueId: String, ticketId: String, status: String) async throws -> WaiverTicketSummary {
        struct Payload: Encodable {
            let status: String
        }
        let encodedId = ticketId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? ticketId
        return try await send(
            method: "PUT",
            path: "/api/inseason/tickets/\(encodedId)",
            query: [URLQueryItem(name: "league", value: leagueId)],
            bodyData: try encoder.encode(Payload(status: status)),
            allowRefreshRetry: true
        )
    }

    func fetchMyPrices(leagueId: String) async throws -> MyPricesResponse {
        try await get(
            path: "/api/my-prices",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func saveMyPrices(leagueId: String, text: String) async throws -> MyPricesResponse {
        struct Payload: Encodable {
            let text: String
        }
        return try await send(
            method: "PUT",
            path: "/api/my-prices",
            query: [URLQueryItem(name: "league", value: leagueId)],
            bodyData: try encoder.encode(Payload(text: text)),
            allowRefreshRetry: true
        )
    }

    func fetchROSRanksSummary(leagueId: String) async throws -> ROSRanksSummaryResponse {
        try await get(
            path: "/api/ros-ranks",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchGuillotineHistory(leagueId: String, season: String? = nil) async throws -> GuillotineHistoryResponse {
        var query = [URLQueryItem(name: "league", value: leagueId)]
        if let season, !season.isEmpty {
            query.append(URLQueryItem(name: "season", value: season))
        }
        return try await get(path: "/api/inseason/guillotine-history", query: query)
    }

    func archiveLeagueTransactions(leagueId: String) async throws -> ArchiveTransactionsResponse {
        try await post(
            path: "/api/inseason/archive-transactions",
            query: [URLQueryItem(name: "league", value: leagueId)],
            body: EmptyBody()
        )
    }

    func fetchPortfolioExposure(leagueId: String) async throws -> PortfolioExposureResponse {
        try await get(
            path: "/api/exposure",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchRotoCurrent(leagueId: String) async throws -> RotoCurrentResponse {
        try await get(
            path: "/api/roto-current",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchRotoProgressionTool(leagueId: String) async throws -> RotoProgressionToolResponse {
        try await get(
            path: "/api/tools/roto_progression",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchWaiverOpportunities(leagueId: String, limit: Int = 10) async throws -> WaiverOpportunitiesResponse {
        try await get(
            path: "/api/inseason/waiver-opportunities",
            query: [
                URLQueryItem(name: "league", value: leagueId),
                URLQueryItem(name: "limit", value: String(limit)),
            ]
        )
    }

    func fetchRotoStartWorthiness(leagueId: String) async throws -> RotoStartWorthinessResponse {
        try await get(
            path: "/api/inseason/roto-start-worthiness",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func fetchDynastyBoard(leagueId: String) async throws -> DynastyBoardResponse {
        try await get(
            path: "/api/dynasty/board",
            query: [URLQueryItem(name: "league", value: leagueId)]
        )
    }

    func saveDynastyAdjustment(playerId: String, pct: Int) async throws -> [String: Int] {
        struct Payload: Encodable {
            let id: String
            let pct: Int
        }
        let res: DynastyAdjustResponse = try await send(
            method: "PUT",
            path: "/api/dynasty/adjust",
            query: [],
            bodyData: try encoder.encode(Payload(id: playerId, pct: pct)),
            allowRefreshRetry: true
        )
        return res.adjust
    }

    // MARK: - Mobile Push Preferences, Dry-Run Preview & APNs Devices

    func fetchPushPrefs() async throws -> MobilePushPrefsResponse {
        try await get(path: "/api/mobile/push/prefs")
    }

    func savePushPrefs(_ prefs: MobilePushPrefs) async throws -> MobilePushPrefsResponse {
        try await send(
            method: "PUT",
            path: "/api/mobile/push/prefs",
            query: [],
            bodyData: try encoder.encode(prefs),
            allowRefreshRetry: true
        )
    }

    func fetchPushPreview(includeSent: Bool = false) async throws -> MobilePushPreviewResponse {
        try await get(
            path: "/api/mobile/push/preview",
            query: includeSent ? [URLQueryItem(name: "includeSent", value: "1")] : []
        )
    }

    func fetchMobileDevices() async throws -> MobileDevicesListResponse {
        try await get(path: "/api/mobile/devices")
    }

    func registerDeviceToken(
        _ deviceToken: String,
        environment: String,
        deviceName: String
    ) async throws -> MobileDeviceRegisterResponse {
        struct Payload: Encodable {
            let deviceToken: String
            let environment: String
            let deviceName: String
        }
        return try await post(
            path: "/api/mobile/devices",
            body: Payload(deviceToken: deviceToken, environment: environment, deviceName: deviceName)
        )
    }

    func deleteDevice(tokenHash: String) async throws {
        struct DeleteAck: Decodable { let ok: Bool }
        let _: DeleteAck = try await send(
            method: "DELETE",
            path: "/api/mobile/devices/\(tokenHash)",
            query: [],
            bodyData: nil,
            allowRefreshRetry: true
        )
    }

    // MARK: - Temporary Daily Email Briefing Config

    func fetchBriefingEmailConfig() async throws -> BriefingEmailConfig {
        try await get(path: "/api/inseason/briefing/email-config")
    }

    func saveBriefingEmailConfig(
        enabled: Bool,
        to: String,
        hourPt: Int,
        cadence: String = "morning",
        nightHourPt: Int = 19
    ) async throws -> BriefingEmailSaveResponse {
        struct Payload: Encodable {
            let enabled: Bool
            let to: String
            let hourPt: Int
            let cadence: String
            let nightHourPt: Int
        }
        return try await post(
            path: "/api/inseason/briefing/email-config",
            body: Payload(enabled: enabled, to: to, hourPt: hourPt, cadence: cadence, nightHourPt: nightHourPt)
        )
    }

    func sendBriefingEmailNow(to: String? = nil) async throws -> BriefingEmailSendResponse {
        struct Payload: Encodable {
            let to: String?
        }
        return try await post(
            path: "/api/inseason/briefing/send-email",
            body: Payload(to: to?.isEmpty == true ? nil : to)
        )
    }

    // MARK: - P3 Player Opinions

    func fetchOpinions(sport: String) async throws -> OpinionsListResponse {
        try await get(
            path: "/api/opinions",
            query: [URLQueryItem(name: "sport", value: sport)]
        )
    }

    func saveOpinion(_ draft: OpinionDraft) async throws -> OpinionUpsertResponse {
        struct Payload: Encodable {
            let player: String
            let scope: String
            let teamContext: String
            let stance: String
            let confidence: String
            let reasoning: String
            let excluded: Bool
            let source: String
        }
        return try await post(
            path: "/api/opinions",
            query: [URLQueryItem(name: "sport", value: draft.sport)],
            body: Payload(
                player: draft.player,
                scope: draft.scope,
                teamContext: draft.teamContext,
                stance: draft.stance,
                confidence: draft.confidence,
                reasoning: draft.reasoning,
                excluded: draft.excluded,
                source: "ios"
            )
        )
    }

    func reviewOpinionTriggers(
        sport: String,
        catalysts: [OpinionCatalystInput],
        rankDeltaThreshold: Int? = nil
    ) async throws -> OpinionTriggersResponse {
        struct Payload: Encodable {
            let catalysts: [OpinionCatalystInput]
            let rankDeltaThreshold: Int?
        }
        return try await post(
            path: "/api/opinions/review-triggers",
            query: [URLQueryItem(name: "sport", value: sport)],
            body: Payload(catalysts: catalysts, rankDeltaThreshold: rankDeltaThreshold)
        )
    }

    // MARK: - Core Transport

    private struct EmptyBody: Encodable {}

    private func get<T: Decodable>(path: String, query: [URLQueryItem] = []) async throws -> T {
        try await send(method: "GET", path: path, query: query, bodyData: nil, allowRefreshRetry: true)
    }

    private func post<B: Encodable, T: Decodable>(path: String, query: [URLQueryItem] = [], body: B) async throws -> T {
        let data = try encoder.encode(body)
        return try await send(method: "POST", path: path, query: query, bodyData: data, allowRefreshRetry: true)
    }

    private func send<T: Decodable>(
        method: String,
        path: String,
        query: [URLQueryItem],
        bodyData: Data?,
        allowRefreshRetry: Bool
    ) async throws -> T {
        guard let token = auth.currentAccessToken else {
            throw DraftLabAPIError.unauthenticated
        }

        var components = URLComponents(url: auth.baseURL, resolvingAgainstBaseURL: false)
        components?.path = path
        if !query.isEmpty {
            components?.queryItems = query
        }
        guard let url = components?.url else {
            throw DraftLabAPIError.invalidURL
        }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 30
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bodyData {
            request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
            request.httpBody = bodyData
        }

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw DraftLabAPIError.network("Unexpected server response.")
        }

        if http.statusCode == 401 && allowRefreshRetry {
            if await auth.refreshAccessToken() != nil {
                return try await send(
                    method: method,
                    path: path,
                    query: query,
                    bodyData: bodyData,
                    allowRefreshRetry: false
                )
            }
            throw DraftLabAPIError.unauthenticated
        }

        guard (200..<300).contains(http.statusCode) else {
            let message = (try? decoder.decode(APIErrorBody.self, from: data))?.error
                ?? "Request failed (HTTP \(http.statusCode))."
            throw DraftLabAPIError.server(http.statusCode, message)
        }

        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw DraftLabAPIError.decoding(error.localizedDescription)
        }
    }
}

enum DraftLabAPIError: LocalizedError {
    case unauthenticated
    case invalidURL
    case network(String)
    case server(Int, String)
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case .unauthenticated:
            return "Your session expired. Sign in again to continue."
        case .invalidURL:
            return "Could not construct API request URL."
        case .network(let msg):
            return msg
        case .server(_, let msg):
            return msg
        case .decoding(let msg):
            return "Response format mismatch: \(msg)"
        }
    }
}
