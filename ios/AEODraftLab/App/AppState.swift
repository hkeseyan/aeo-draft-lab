import Foundation
import Observation
import UserNotifications

enum MainTab: String, Hashable, CaseIterable {
    case today
    case leagues
    case opinions
}

/// Shared root application state powering Today, Leagues, League Detail, and Opinions.
@MainActor
@Observable
final class AppState {
    let auth: AuthManager
    let api: DraftLabAPI
    let pushManager = PushRegistrationManager()
    let cache: LocalCache

    var selectedTab: MainTab = .today
    var showingAccountSheet = false
    var autoOpenAlertsInAccount = false
    var pendingDeepLinkLeagueId: String?

    // MARK: - Offline Cache Freshness & Auto-Refresh
    var cachedBriefingSavedAt: Date?
    var cachedCoverageSavedAt: Date?
    var isShowingCachedBriefing = false
    var isShowingCachedCoverage = false
    var lastLiveRefreshAt: Date?

    // MARK: - Push, Registered Devices & Platform Health State
    var pushPrefs: MobilePushPrefs = .defaults
    var emailConfig: BriefingEmailConfig = BriefingEmailConfig()
    var apnsConfigured = false
    var registeredDevicesCount = 0
    var registeredDevices: [MobileDeviceRecord] = []
    var pushPreview: MobilePushPreviewResponse?
    var isLoadingPush = false
    var pushError: String?
    var yahooStatus: YahooConnectionStatus?
    var isLoadingYahooStatus = false

    // MARK: - Today / Briefing & Injury Watch State
    var briefing: DailyBriefingResponse?
    var savedBriefings: [SavedBriefingEntry] = []
    var injuryLog: InjuryLogResponse?
    var selectedBriefingDate: String = "live"
    var isLoadingBriefing = false
    var briefingError: String?

    // MARK: - Leagues / Coverage State
    var coverageSummary: CoverageSummaryResponse?
    var isLoadingCoverage = false
    var coverageError: String?
    var checkingLeagueIds: Set<String> = []
    var isBatchCheckingFlagged = false
    var batchCheckProgress: String?
    var statusFilter: CoverageStatus?
    var sportFilter: String = "all"
    var platformFilter: String = "all"
    var hideArchivedLeagues: Bool = false
    var leagueSearchText: String = ""

    // MARK: - Opinions State
    var opinionsSport: String = "nba"
    var opinions: [PlayerOpinion] = []
    var opinionSearchText: String = ""
    var isLoadingOpinions = false
    var opinionsError: String?

    var filteredOpinions: [PlayerOpinion] {
        let q = opinionSearchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return opinions }
        return opinions.filter {
            $0.player.lowercased().contains(q)
                || $0.reasoning.lowercased().contains(q)
                || $0.stance.lowercased().contains(q)
        }
    }

    init(auth: AuthManager = AuthManager(), cache: LocalCache = LocalCache()) {
        self.auth = auth
        self.api = DraftLabAPI(auth: auth)
        self.cache = cache
    }

    var hasArchivedLeagues: Bool {
        (coverageSummary?.leagues ?? []).contains(where: \.isArchiveOnly)
    }

    var availablePlatforms: [String] {
        let seen = Set((coverageSummary?.leagues ?? []).map { $0.platform.lowercased() }.filter { !$0.isEmpty })
        let preferred = ["yahoo", "sleeper", "fantrax"]
        let ordered = preferred.filter { seen.contains($0) }
        let extras = seen.subtracting(preferred).sorted()
        return ordered + extras
    }

    var sortedLeagues: [CoverageLeagueEntry] {
        let all = coverageSummary?.leagues ?? []
        let query = leagueSearchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return all
            .filter { entry in
                if hideArchivedLeagues && entry.isArchiveOnly { return false }
                if let statusFilter, entry.status != statusFilter { return false }
                if sportFilter != "all" && entry.sport.lowercased() != sportFilter { return false }
                if platformFilter != "all" && entry.platform.lowercased() != platformFilter { return false }
                if !query.isEmpty {
                    let haystack = "\(entry.leagueName) \(entry.leagueId) \(entry.sport) \(entry.platform) \(entry.format)".lowercased()
                    if !haystack.contains(query) { return false }
                }
                return true
            }
            .sorted { lhs, rhs in
                if lhs.isArchiveOnly != rhs.isArchiveOnly {
                    return !lhs.isArchiveOnly && rhs.isArchiveOnly
                }
                if lhs.status.sortPriority != rhs.status.sortPriority {
                    return lhs.status.sortPriority < rhs.status.sortPriority
                }
                if lhs.pilot != rhs.pilot {
                    return lhs.pilot && !rhs.pilot
                }
                return lhs.leagueName.localizedCaseInsensitiveCompare(rhs.leagueName) == .orderedAscending
            }
    }

    func league(for id: String) -> CoverageLeagueEntry? {
        coverageSummary?.leagues.first(where: { $0.leagueId == id })
    }

    func loadInitialIfNeeded() async {
        if !auth.isDemoMode {
            hydrateFromCacheIfEmpty()
        }
        if briefing == nil || coverageSummary == nil || isShowingCachedBriefing || isShowingCachedCoverage {
            await refreshAll()
        }
    }

    private func hydrateFromCacheIfEmpty() {
        if briefing == nil, let env = cache.load(DailyBriefingResponse.self, key: "briefing_live") {
            briefing = env.payload
            cachedBriefingSavedAt = env.savedAt
            isShowingCachedBriefing = true
        }
        if coverageSummary == nil, let env = cache.load(CoverageSummaryResponse.self, key: "coverage_summary") {
            coverageSummary = env.payload
            cachedCoverageSavedAt = env.savedAt
            isShowingCachedCoverage = true
        }
    }

    func refreshAll() async {
        if auth.isDemoMode {
            briefing = SampleData.dailyBriefing
            savedBriefings = SampleData.savedBriefings
            injuryLog = SampleData.sampleInjuryLog
            coverageSummary = SampleData.coverageSummary
            opinions = SampleData.sampleOpinions.filter { $0.sport == opinionsSport }
            briefingError = nil
            coverageError = nil
            opinionsError = nil
            return
        }

        await withTaskGroup(of: Void.self) { group in
            group.addTask { await self.loadBriefing(date: self.selectedBriefingDate) }
            group.addTask { await self.loadCoverage() }
            group.addTask { await self.loadSavedBriefingsIndex() }
            group.addTask { await self.loadInjuryLog() }
        }
        lastLiveRefreshAt = Date()
        await syncAppIconBadge()
    }

    func shouldAutoRefreshOnForeground(now: Date = Date(), threshold: TimeInterval = 180) -> Bool {
        guard auth.isAuthenticated, !auth.isDemoMode else { return false }
        guard !isLoadingBriefing && !isLoadingCoverage else { return false }
        guard let last = lastLiveRefreshAt else { return true }
        return now.timeIntervalSince(last) >= threshold
    }

    func refreshIfStaleOnForeground() async {
        guard shouldAutoRefreshOnForeground() else { return }
        await refreshAll()
    }

    func syncAppIconBadge() async {
        guard !auth.isDemoMode else { return }
        let authorized = pushManager.authorizationStatus == .authorized || pushManager.authorizationStatus == .provisional
        guard authorized else { return }
        let count = auth.isAuthenticated ? (briefing?.actionItems.count ?? 0) : 0
        try? await UNUserNotificationCenter.current().setBadgeCount(count)
    }

    func loadBriefing(date: String = "live") async {
        selectedBriefingDate = date
        if auth.isDemoMode {
            briefing = SampleData.dailyBriefing
            briefingError = nil
            return
        }
        isLoadingBriefing = true
        briefingError = nil
        defer { isLoadingBriefing = false }

        do {
            let loaded = try await api.fetchBriefing(date: date)
            briefing = loaded
            isShowingCachedBriefing = false
            cachedBriefingSavedAt = nil
            if date == "live" {
                cache.save(loaded, key: "briefing_live")
            }
        } catch {
            briefingError = error.localizedDescription
        }
    }

    func loadSavedBriefingsIndex() async {
        if auth.isDemoMode {
            savedBriefings = SampleData.savedBriefings
            return
        }
        if let res = try? await api.fetchSavedBriefingsIndex() {
            savedBriefings = res.entries
        }
    }

    func loadInjuryLog() async {
        if auth.isDemoMode {
            injuryLog = SampleData.sampleInjuryLog
            return
        }
        if let res = try? await api.fetchInjuryLog() {
            injuryLog = res
            cache.save(res, key: "injury_log")
        } else if injuryLog == nil, let cached = cache.load(InjuryLogResponse.self, key: "injury_log") {
            injuryLog = cached.payload
        }
    }

    func loadCoverage() async {
        if auth.isDemoMode {
            coverageSummary = SampleData.coverageSummary
            coverageError = nil
            return
        }
        isLoadingCoverage = true
        coverageError = nil
        defer { isLoadingCoverage = false }

        do {
            let loaded = try await api.fetchCoverageSummary()
            coverageSummary = loaded
            isShowingCachedCoverage = false
            cachedCoverageSavedAt = nil
            cache.save(loaded, key: "coverage_summary")
        } catch {
            coverageError = error.localizedDescription
        }
    }

    var flaggedLeagueIds: [String] {
        (coverageSummary?.leagues ?? [])
            .filter { !$0.isArchiveOnly && ($0.status == .actionRequired || $0.status == .error) }
            .map(\.leagueId)
    }

    func recheckAllFlaggedLeagues() async {
        let targets = flaggedLeagueIds
        guard !targets.isEmpty, !isBatchCheckingFlagged else { return }
        if auth.isDemoMode {
            DLHaptics.success()
            return
        }
        isBatchCheckingFlagged = true
        defer {
            isBatchCheckingFlagged = false
            batchCheckProgress = nil
        }

        // Sequential to respect Yahoo/Sleeper/Fantrax rate limits and Worker CPU limits.
        for (idx, id) in targets.enumerated() {
            batchCheckProgress = "Checking \(idx + 1)/\(targets.count)…"
            checkingLeagueIds.insert(id)
            _ = try? await api.runLeagueLiveCheck(leagueId: id)
            checkingLeagueIds.remove(id)
        }
        await loadCoverage()
        await loadBriefing(date: selectedBriefingDate)
        DLHaptics.success()
    }

    @discardableResult
    func runLiveCheck(leagueId: String) async -> CoverageLeagueEntry? {
        if auth.isDemoMode {
            return league(for: leagueId)
        }
        checkingLeagueIds.insert(leagueId)
        defer { checkingLeagueIds.remove(leagueId) }

        do {
            let updated = try await api.runLeagueLiveCheck(leagueId: leagueId)
            await loadCoverage()
            await loadBriefing(date: selectedBriefingDate)
            return updated
        } catch {
            coverageError = "Live check failed for \(leagueId): \(error.localizedDescription)"
            return nil
        }
    }

    func acknowledgeSettings(leagueId: String) async -> Bool {
        if auth.isDemoMode { return true }
        do {
            _ = try await api.acknowledgeSettingsChange(leagueId: leagueId)
            await loadCoverage()
            await loadBriefing(date: selectedBriefingDate)
            return true
        } catch {
            coverageError = error.localizedDescription
            return false
        }
    }

    func saveILRules(leagueId: String, statuses: String, note: String) async -> Bool {
        if auth.isDemoMode { return true }
        do {
            _ = try await api.saveManualILRules(leagueId: leagueId, statuses: statuses, note: note)
            await loadCoverage()
            return true
        } catch {
            coverageError = error.localizedDescription
            return false
        }
    }

    func saveLineupMode(
        leagueId: String,
        efficiencyMode: Bool,
        ignoreIdleSwaps: Bool,
        intentionalBench: [String],
        note: String,
        archiveOnly: Bool? = nil
    ) async -> CoverageLeagueEntry? {
        if auth.isDemoMode {
            return league(for: leagueId)
        }
        do {
            let res = try await api.saveLineupMode(
                leagueId: leagueId,
                efficiencyMode: efficiencyMode,
                ignoreIdleSwaps: ignoreIdleSwaps,
                intentionalBench: intentionalBench,
                note: note,
                archiveOnly: archiveOnly
            )
            await loadCoverage()
            await loadBriefing(date: selectedBriefingDate)
            return res.coverage ?? league(for: leagueId)
        } catch {
            coverageError = error.localizedDescription
            return nil
        }
    }

    func openOpinionReview(sport: String, player: String) {
        let normalized = sport.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let targetSport = ["nba", "nhl", "nfl"].contains(normalized) ? normalized : opinionsSport
        opinionSearchText = player
        selectedTab = .opinions
        Task { await loadOpinions(sport: targetSport) }
    }

    func loadPushPrefs() async {
        if auth.isDemoMode {
            pushPrefs = .defaults
            emailConfig = BriefingEmailConfig(enabled: false, to: "", hourPt: 8, emailConfigured: true)
            apnsConfigured = false
            registeredDevices = SampleData.sampleMobileDevices
            registeredDevicesCount = registeredDevices.count
            pushError = nil
            return
        }
        isLoadingPush = true
        pushError = nil
        defer { isLoadingPush = false }
        do {
            let res = try await api.fetchPushPrefs()
            pushPrefs = res.prefs
            apnsConfigured = res.apnsConfigured
            registeredDevicesCount = res.registeredDevices
        } catch {
            pushError = error.localizedDescription
        }
        if let devicesRes = try? await api.fetchMobileDevices() {
            registeredDevices = devicesRes.devices
            registeredDevicesCount = devicesRes.count
            apnsConfigured = devicesRes.apnsConfigured
        }
        if let email = try? await api.fetchBriefingEmailConfig() {
            emailConfig = email
        }
    }

    func removeMobileDevice(tokenHash: String) async -> Bool {
        if auth.isDemoMode {
            registeredDevices.removeAll { $0.tokenHash == tokenHash }
            registeredDevicesCount = registeredDevices.count
            return true
        }
        isLoadingPush = true
        pushError = nil
        defer { isLoadingPush = false }
        do {
            try await api.deleteDevice(tokenHash: tokenHash)
            registeredDevices.removeAll { $0.tokenHash == tokenHash }
            registeredDevicesCount = registeredDevices.count
            return true
        } catch {
            pushError = error.localizedDescription
            return false
        }
    }

    func loadYahooStatus() async {
        if auth.isDemoMode {
            yahooStatus = SampleData.sampleYahooStatus
            return
        }
        isLoadingYahooStatus = true
        defer { isLoadingYahooStatus = false }
        yahooStatus = try? await api.fetchYahooStatus()
    }

    func saveBriefingSnapshotNow() async -> (ok: Bool, message: String) {
        if auth.isDemoMode {
            return (true, "Sample Preview — snapshot saved locally.")
        }
        do {
            let res = try await api.saveBriefingSnapshot()
            if let index = try? await api.fetchSavedBriefingsIndex() {
                savedBriefings = index.entries
            }
            if res.ok {
                return (true, res.written ? "Saved briefing snapshot (\(res.date))." : "Briefing \(res.date) already up to date.")
            }
            return (false, "Could not save briefing snapshot.")
        } catch {
            return (false, error.localizedDescription)
        }
    }

    func saveEmailConfig(
        enabled: Bool,
        to: String,
        hourPt: Int,
        cadence: String = "morning",
        nightHourPt: Int = 19
    ) async -> Bool {
        if auth.isDemoMode {
            emailConfig = BriefingEmailConfig(
                enabled: enabled,
                to: to,
                cadence: cadence,
                hourPt: hourPt,
                nightHourPt: nightHourPt,
                emailConfigured: true
            )
            return true
        }
        isLoadingPush = true
        pushError = nil
        defer { isLoadingPush = false }
        do {
            let res = try await api.saveBriefingEmailConfig(
                enabled: enabled,
                to: to,
                hourPt: hourPt,
                cadence: cadence,
                nightHourPt: nightHourPt
            )
            var updated = res.config
            updated.emailConfigured = res.emailConfigured ?? emailConfig.emailConfigured
            emailConfig = updated
            return true
        } catch {
            pushError = error.localizedDescription
            return false
        }
    }

    func sendBriefingEmailNow(to: String? = nil) async -> (ok: Bool, message: String) {
        if auth.isDemoMode {
            return (true, "Sample Preview — no live email sent.")
        }
        isLoadingPush = true
        pushError = nil
        defer { isLoadingPush = false }
        do {
            let res = try await api.sendBriefingEmailNow(to: to)
            if res.ok {
                return (true, "Sent briefing email (\(res.actionCount ?? 0) action item(s)).")
            }
            return (false, res.reason ?? "Email send failed.")
        } catch {
            pushError = error.localizedDescription
            return (false, error.localizedDescription)
        }
    }

    func savePushPrefs(_ updated: MobilePushPrefs) async -> Bool {
        if auth.isDemoMode {
            pushPrefs = updated
            return true
        }
        isLoadingPush = true
        pushError = nil
        defer { isLoadingPush = false }
        do {
            let res = try await api.savePushPrefs(updated)
            pushPrefs = res.prefs
            apnsConfigured = res.apnsConfigured
            registeredDevicesCount = res.registeredDevices
            return true
        } catch {
            pushError = error.localizedDescription
            return false
        }
    }

    func loadPushPreview(includeSent: Bool = false) async {
        if auth.isDemoMode {
            pushPreview = SampleData.samplePushPreview
            pushError = nil
            return
        }
        isLoadingPush = true
        pushError = nil
        defer { isLoadingPush = false }
        do {
            pushPreview = try await api.fetchPushPreview(includeSent: includeSent)
            if let preview = pushPreview {
                apnsConfigured = preview.apnsConfigured
                registeredDevicesCount = preview.registeredDevices
            }
        } catch {
            pushError = error.localizedDescription
        }
    }

    func loadOpinions(sport: String? = nil) async {
        let targetSport = sport ?? opinionsSport
        opinionsSport = targetSport
        if auth.isDemoMode {
            opinions = SampleData.sampleOpinions.filter { $0.sport == targetSport }
            opinionsError = nil
            return
        }
        isLoadingOpinions = true
        opinionsError = nil
        defer { isLoadingOpinions = false }
        do {
            let res = try await api.fetchOpinions(sport: targetSport)
            opinions = res.opinions.sorted { ($0.updatedAt ?? 0) > ($1.updatedAt ?? 0) }
        } catch {
            opinionsError = error.localizedDescription
        }
    }

    func addOpinion(_ draft: OpinionDraft) async throws {
        if auth.isDemoMode {
            let key = "\(draft.player.lowercased())::\(draft.scope)::\(draft.teamContext)"
            let prev = opinions.first(where: { $0.key == key })
            let historyEntry: [OpinionHistoryEntry] = prev.map {
                [OpinionHistoryEntry(
                    version: $0.version,
                    stance: $0.stance,
                    confidence: $0.confidence,
                    reasoning: $0.reasoning,
                    excluded: $0.excluded,
                    updatedAt: $0.updatedAt,
                    source: $0.source
                )] + $0.history
            } ?? []
            let created = PlayerOpinion(
                key: key,
                player: draft.player,
                sport: draft.sport,
                scope: draft.scope,
                teamContext: draft.teamContext,
                stance: draft.stance,
                confidence: draft.confidence,
                reasoning: draft.reasoning,
                excluded: draft.excluded || draft.stance == "exclude",
                version: (prev?.version ?? 0) + 1,
                updatedAt: Date().timeIntervalSince1970 * 1000.0,
                createdAt: prev?.createdAt ?? Date().timeIntervalSince1970 * 1000.0,
                source: "ios-preview",
                history: historyEntry
            )
            opinions.removeAll { $0.key == key }
            opinions.insert(created, at: 0)
            return
        }
        _ = try await api.saveOpinion(draft)
        await loadOpinions(sport: draft.sport)
    }

    func reviewOpinionTriggers(
        sport: String,
        catalysts: [OpinionCatalystInput],
        rankDeltaThreshold: Int? = nil
    ) async throws -> OpinionTriggersResponse {
        if auth.isDemoMode {
            let target = opinions.filter { $0.sport.lowercased() == sport.lowercased() }
            return OpinionTriggerLocalEvaluator.evaluate(
                opinions: target,
                catalysts: catalysts,
                rankDeltaThreshold: rankDeltaThreshold ?? 15
            )
        }
        return try await api.reviewOpinionTriggers(
            sport: sport,
            catalysts: catalysts,
            rankDeltaThreshold: rankDeltaThreshold
        )
    }

    func handleIncomingURL(_ url: URL) {
        // Supports future APNs / Universal deep links such as aeodraftlab://league/<leagueId> or aeodraftlab://today
        guard url.scheme == AuthManager.callbackScheme else { return }
        if url.host == "today" {
            selectedTab = .today
            return
        }
        if url.host == "league" {
            let id = url.pathComponents.dropFirst().first
            if let id, !id.isEmpty {
                selectedTab = .leagues
                pendingDeepLinkLeagueId = id
            }
        }
    }

    func clearSessionState() {
        cache.clearAll()
        briefing = nil
        savedBriefings = []
        injuryLog = nil
        coverageSummary = nil
        opinions = []
        opinionSearchText = ""
        pushPreview = nil
        registeredDevices = []
        registeredDevicesCount = 0
        yahooStatus = nil
        cachedBriefingSavedAt = nil
        cachedCoverageSavedAt = nil
        isShowingCachedBriefing = false
        isShowingCachedCoverage = false
        lastLiveRefreshAt = nil
        Task { try? await UNUserNotificationCenter.current().setBadgeCount(0) }
        briefingError = nil
        coverageError = nil
        opinionsError = nil
        pushError = nil
        selectedBriefingDate = "live"
        statusFilter = nil
        sportFilter = "all"
        platformFilter = "all"
        hideArchivedLeagues = false
        leagueSearchText = ""
    }
}
