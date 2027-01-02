import SwiftUI

/// Screen 3: League Detail & Tools — Action items, live check, current roster preview,
/// pending Yahoo trades, admin controls (Lineup Mode + Intentional Bench Holds + IL Rules),
/// and contextual read-only tools.
struct LeagueDetailView: View {
    @Environment(AppState.self) private var appState
    let leagueId: String

    @State private var detailEntry: CoverageLeagueEntry?
    @State private var leagueProfile: LeagueSnapshotToolResponse.LeagueSafeProfile?
    @State private var rosterRows: [RosterPlayerRow] = []
    @State private var portfolioExposure: PortfolioExposureResponse?
    @State private var pendingTrades: PendingYahooTradesResponse?
    @State private var pendingTradesLoading = false
    @State private var pendingTradesNote: String?
    @State private var tradeStance: KeeperTradeEvaluator.Stance = .contending

    @State private var waiverReportsIndex: [WaiverReportSummary] = []
    @State private var selectedWaiverReportId: String?
    @State private var isLoadingWaiverReport = false
    @State private var latestWaiverReport: WaiverReportDetail?
    @State private var waiverTickets: [WaiverTicketSummary] = []
    @State private var waiverOpportunities: WaiverOpportunitiesResponse?
    @State private var waiverOpportunitiesLoading = false
    @State private var waiverOpportunitiesNote: String?

    @State private var guillotineHistory: GuillotineHistoryResponse?
    @State private var guillotineLoading = false
    @State private var guillotineNote: String?

    @State private var dynastyBoard: DynastyBoardResponse?
    @State private var dynastyLoading = false
    @State private var dynastyNote: String?

    @State private var rotoProgression: RotoProgressionSummary?
    @State private var serverRotoNote: RotoProgressionToolResponse.WeeklyNoteData?
    @State private var startWorthiness: RotoStartWorthinessResponse?
    @State private var startWorthinessLoading = false
    @State private var startWorthinessNote: String?
    @State private var categoryGaps: CategoryGapsToolResponse?
    @State private var tradePartners: TradePartnersToolResponse?
    @State private var auctionReview: AuctionReviewToolResponse?
    @State private var toolsLoading = false
    @State private var toolsNote: String?

    @State private var showWeeklyGames = true
    @State private var showTaxiSquad = true
    @State private var showRoster = false
    @State private var showWaiverReport = false
    @State private var showControls = false
    @State private var showFalseNegativeSheet = false
    @State private var isArchivingTransactions = false
    @State private var updatingTicketIds: Set<String> = []
    @State private var myPricesText = ""
    @State private var myPricesCount = 0
    @State private var rosRanksSummary: ROSRanksSummaryResponse?
    @State private var isSavingMyPrices = false
    @State private var myPricesError: String?
    @State private var actionFeedback: String?

    // Editable controls state (hydrated from entry.lineupMode & entry.settings)
    @State private var efficiencyMode = false
    @State private var ignoreIdleSwaps = false
    @State private var archiveOnly = false
    @State private var intentionalBench: [String] = []
    @State private var newBenchHoldInput = ""
    @State private var manualILStatuses: Set<String> = []
    @State private var manualILNote = ""
    @State private var isSavingControls = false

    private let ilStatusChoices = ["INJ", "O", "OFS", "Q", "D", "P"]

    private var entry: CoverageLeagueEntry? {
        detailEntry ?? appState.league(for: leagueId)
    }

    private var isGuillotineLeague: Bool {
        if leagueProfile?.leagueType?.lowercased() == "guillotine" { return true }
        return entry?.isGuillotine == true
    }

    private var isRotoLeague: Bool {
        if leagueProfile?.scoringMode?.lowercased() == "roto" { return true }
        return entry?.isRoto == true
    }

    private var isSleeperNFLDynasty: Bool {
        guard let entry else { return false }
        return entry.platform.lowercased() == "sleeper" && entry.sport.lowercased() == "nfl"
    }

    var body: some View {
        ZStack {
            DLTheme.canvas.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let entry {
                        statusHeaderCard(entry)

                        if let actionFeedback {
                            HStack(spacing: 8) {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(DLTheme.positive)
                                Text(actionFeedback)
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(DLTheme.safeFg)
                                Spacer()
                            }
                            .padding(10)
                            .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.safeBg.opacity(0.4)))
                        }

                        // Action Items (sorted by urgency TODAY / NOW / TOMORROW)
                        if !entry.issues.isEmpty {
                            issuesSection(entry)
                        }

                        // Weekly Roster Games Breakdown (Fantrax weekly-lock leagues, Mon-Sun grouped by position)
                        if !(entry.weeklySchedule?.players.isEmpty ?? true) || !entry.weeklyGames.isEmpty {
                            weeklyStarterGamesSection(entry)
                        }

                        // Dedicated Taxi Squad Section (Sleeper dynasty leagues)
                        if !entry.taxiSquad.isEmpty || entry.resolvedTaxiSlots > 0 {
                            taxiSquadSection(entry)
                        }

                        // Pending Yahoo Trade Offers (Yahoo leagues only, strictly read-only)
                        if entry.platform.lowercased() == "yahoo" {
                            pendingTradesSection(entry)
                        }

                        // Live Read-Only Waiver Opportunities Intelligence
                        if !entry.isArchiveOnly {
                            WaiverOpportunitiesCard(
                                data: waiverOpportunities,
                                isLoading: waiverOpportunitiesLoading,
                                note: waiverOpportunitiesNote,
                                onScan: { Task { await loadWaiverOpportunities() } },
                                onDraftTicket: { cand in
                                    Task { await draftWaiverTicket(candidate: cand, entry: entry) }
                                }
                            )
                        }

                        // Latest Waiver Lab Report & Active Waiver Tickets (read-only)
                        if latestWaiverReport != nil || !waiverTickets.isEmpty {
                            waiverLabSection
                        }

                        // Games-Cap Start Worthiness (NBA/NHL roto leagues, read-only)
                        if isRotoLeague && (entry.sport.lowercased() == "nba" || entry.sport.lowercased() == "nhl") {
                            StartWorthinessCard(
                                data: startWorthiness,
                                isLoading: startWorthinessLoading,
                                note: startWorthinessNote
                            ) {
                                Task { await loadStartWorthiness() }
                            }
                        }

                        // Guillotine FAAB Historical Market (guillotine leagues only, read-only)
                        if isGuillotineLeague {
                            GuillotineMarketCard(
                                history: guillotineHistory,
                                isLoading: guillotineLoading,
                                note: guillotineNote,
                                isArchiving: isArchivingTransactions,
                                onArchive: entry.platform.lowercased() == "yahoo"
                                    ? { Task { await archiveLeagueTransactions(entry: entry) } }
                                    : nil
                            )
                        }

                        // NFL Dynasty Values & Trade Check (Sleeper NFL leagues)
                        if isSleeperNFLDynasty {
                            DynastyBoardCard(
                                leagueId: entry.leagueId,
                                leagueName: entry.leagueName,
                                board: dynastyBoard,
                                isLoading: dynastyLoading,
                                note: dynastyNote,
                                onLoad: { Task { await loadDynastyBoard() } },
                                onAdjustSaved: { updatedAdjust in
                                    if let current = dynastyBoard {
                                        dynastyBoard = DynastyBoardResponse(
                                            league: current.league,
                                            market: current.market,
                                            production: current.production,
                                            uncounted: current.uncounted,
                                            marketShare: current.marketShare,
                                            shares: current.shares,
                                            expert: current.expert,
                                            adjust: updatedAdjust,
                                            teams: current.teams,
                                            players: current.players,
                                            unmatched: current.unmatched
                                        )
                                    }
                                }
                            )
                        }

                        // Current Roster Preview (with 1-tap Intentional Bench Hold toggle)
                        if !rosterRows.isEmpty {
                            rosterPreviewSection(entry)
                        }

                        // Advisories & Uncertainty
                        if !entry.advisories.isEmpty || !entry.uncertainty.isEmpty {
                            advisoriesAndGapsSection(entry)
                        }

                        // Read-Only Analysis Tools (contextual by league type)
                        if isRotoLeague || entry.isAuction {
                            toolsSection(entry)
                        }

                        // League Controls & Settings Baseline (Admin, Read-only toward platforms)
                        controlsSection(entry)
                    } else {
                        ProgressView("Loading league details…")
                            .tint(DLTheme.accent)
                            .foregroundStyle(DLTheme.muted)
                            .frame(maxWidth: .infinity, minHeight: 200)
                    }
                }
                .padding(16)
            }
            .refreshable {
                await refreshDetail()
            }
        }
        .navigationTitle(entry?.leagueName ?? leagueId)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let webURL = webLeagueURL {
                    Link(destination: webURL) {
                        Image(systemName: "safari")
                            .foregroundStyle(DLTheme.muted)
                    }
                    .accessibilityLabel("Open league in AEO Draft Lab web")
                }
            }
        }
        .sheet(isPresented: $showFalseNegativeSheet) {
            FalseNegativeSheet(leagueId: leagueId, leagueName: entry?.leagueName ?? leagueId)
        }
        .task(id: leagueId) {
            syncEditableFieldsFromEntry()
            await loadSupplementaryData()
        }
    }

    // MARK: - Header & Quick Actions

    private func statusHeaderCard(_ entry: CoverageLeagueEntry) -> some View {
        let isChecking = appState.checkingLeagueIds.contains(entry.leagueId)

        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 8) {
                CoverageStatusPill(status: entry.status)
                SportBadge(sport: entry.sport)
                MetaTagPill(text: entry.platform.capitalized)
                Spacer()
            }

            if !entry.format.isEmpty {
                Text(entry.format)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(DLTheme.muted)
            }

            let lm = entry.lineupMode
            if entry.isArchiveOnly || lm?.efficiencyMode == true || lm?.ignoreIdleSwaps == true || !(lm?.intentionalBench.isEmpty ?? true) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        if entry.isArchiveOnly {
                            MetaTagPill(text: "Archive-only", tint: DLTheme.muted)
                        }
                        if lm?.efficiencyMode == true {
                            MetaTagPill(text: "Efficiency Mode", tint: DLTheme.accent)
                        }
                        if lm?.ignoreIdleSwaps == true {
                            MetaTagPill(text: "Games-Cap Guard", tint: DLTheme.warning)
                        }
                        if let holds = lm?.intentionalBench, !holds.isEmpty {
                            MetaTagPill(
                                text: "Bench Holds (\(holds.count))",
                                tint: DLTheme.positive
                            )
                        }
                    }
                }
            }

            // Key Telemetry Grid
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 10) {
                telemetryItem("Roster Sync", value: DLTimeFormat.relativeOrShort(ms: entry.lastSuccessfulReadAt))
                telemetryItem("Lineup Horizon", value: entry.horizonShort)
                telemetryItem(
                    "Transactions",
                    value: entry.transactions.map { "\($0.recentMyMovesCount) mine · \($0.recentDropsCount) drops" } ?? "Not scanned"
                )
                telemetryItem(
                    "IR Check",
                    value: entry.irStatus.map { $0.openCount > 0 ? "\($0.result) (\($0.openCount) open)" : $0.result } ?? "Not checked"
                )
            }

            if let lockLabel = entry.locks?.nextLockLabel, !lockLabel.isEmpty {
                HStack(spacing: 6) {
                    Image(systemName: "clock.badge.checkmark")
                        .font(.caption2)
                        .foregroundStyle(DLTheme.accent)
                    Text(lockLabel)
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            // Quick Actions
            HStack(spacing: 10) {
                Button {
                    Task {
                        if let updated = await appState.runLiveCheck(leagueId: entry.leagueId) {
                            detailEntry = updated
                            syncEditableFieldsFromEntry()
                            await loadSupplementaryData()
                            DLHaptics.success()
                            showFeedback("Live check completed.")
                        }
                    }
                } label: {
                    HStack(spacing: 6) {
                        if isChecking {
                            ProgressView().controlSize(.small).tint(.white)
                        } else {
                            Image(systemName: "bolt.shield.fill")
                        }
                        Text(isChecking ? "Checking…" : "Run Live Check")
                            .font(.subheadline.weight(.semibold))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.accent))
                    .foregroundStyle(.white)
                }
                .disabled(isChecking)

                Button {
                    showFalseNegativeSheet = true
                } label: {
                    Image(systemName: "flag.fill")
                        .font(.subheadline)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(DLTheme.border, lineWidth: 1))
                        .foregroundStyle(DLTheme.muted)
                }
                .accessibilityLabel("Log missed issue")
            }

            if let unacked = entry.settings?.unacknowledgedChangeCount, unacked > 0 {
                Button {
                    Task {
                        if await appState.acknowledgeSettings(leagueId: entry.leagueId) {
                            detailEntry = appState.league(for: entry.leagueId)
                            DLHaptics.success()
                            showFeedback("Acknowledged \(unacked) commissioner setting change(s).")
                        }
                    }
                } label: {
                    Label("Acknowledge Setting Change (\(unacked))", systemImage: "checkmark.seal.fill")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.actionBg))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(DLTheme.actionOrange, lineWidth: 1))
                        .foregroundStyle(DLTheme.actionFg)
                }
            }
        }
        .dlCard()
    }

    private func telemetryItem(_ label: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label.uppercased())
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(DLTheme.muted)
            Text(value)
                .font(.caption.weight(.semibold))
                .foregroundStyle(DLTheme.ink)
                .lineLimit(1)
        }
    }

    // MARK: - Action Items

    private func issuesSection(_ entry: CoverageLeagueEntry) -> some View {
        let sorted = entry.issues
            .map { issue -> (CoverageIssue, Int, String) in
                let u = ActionUrgencyHelper.urgency(dateString: issue.detail?.date, message: issue.message)
                return (issue, u.tier, u.label)
            }
            .sorted { $0.1 < $1.1 }

        return VStack(alignment: .leading, spacing: 10) {
            Label("Action Items (\(entry.issues.count))", systemImage: "exclamationmark.triangle.fill")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(DLTheme.actionOrange)

            ForEach(sorted, id: \.0.id) { item in
                StructuredIssueRow(
                    code: item.0.code,
                    badgeTitle: item.0.badgeTitle,
                    message: item.0.message,
                    detail: item.0.detail,
                    urgencyTier: item.1,
                    urgencyLabel: item.2
                )
            }
        }
        .dlCard(borderColor: DLTheme.actionOrange.opacity(0.55))
    }

    // MARK: - Weekly Roster Games (Fantrax Weekly Lock, Mon–Sun Grouped by Position)

    private func weeklyStarterGamesSection(_ entry: CoverageLeagueEntry) -> some View {
        let schedule = entry.weeklySchedule
        let allPlayers: [WeeklyStarterGame] = {
            if let sched = schedule, !sched.players.isEmpty {
                return sched.players
            }
            return entry.weeklyGames
        }()
        let startersOnly = allPlayers.filter { $0.isStarter ?? true }
        let benchCount = allPlayers.count - startersOnly.count
        let zeroStarterCount = startersOnly.filter { $0.gamesInWindow == 0 }.count
        let starterTotalGames = startersOnly.compactMap(\.gamesInWindow).reduce(0, +)

        let posOrder: [String] = entry.sport.lowercased() == "nhl"
            ? ["F", "D", "G", "OTHER"]
            : ["G", "F", "C", "UTIL", "OTHER"]
        let groupedDict = Dictionary(grouping: allPlayers) { row -> String in
            let raw = (row.posGroup?.isEmpty == false ? row.posGroup! : row.slot).uppercased()
            return raw.isEmpty ? "OTHER" : raw
        }
        let orderedGroups = groupedDict.keys.sorted { a, b in
            let ia = posOrder.firstIndex(of: a) ?? 99
            let ib = posOrder.firstIndex(of: b) ?? 99
            if ia != ib { return ia < ib }
            return a < b
        }

        return DisclosureGroup(isExpanded: $showWeeklyGames) {
            VStack(alignment: .leading, spacing: 10) {
                if let label = schedule?.label, !label.isEmpty {
                    HStack(spacing: 6) {
                        Text(label)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DLTheme.accent)
                        Spacer()
                        Text(benchCount > 0 ? "\(startersOnly.count) start · \(benchCount) bench" : "\(startersOnly.count) starters")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                    }
                }

                ForEach(orderedGroups, id: \.self) { groupKey in
                    let groupRows = (groupedDict[groupKey] ?? []).sorted { lhs, rhs in
                        let lg = lhs.gamesInWindow ?? -1
                        let rg = rhs.gamesInWindow ?? -1
                        if lg != rg { return lg > rg }
                        let ls = lhs.isStarter ?? true
                        let rs = rhs.isStarter ?? true
                        if ls != rs { return ls && !rs }
                        return lhs.name.localizedCaseInsensitiveCompare(rhs.name) == .orderedAscending
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        Text(groupKey)
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(DLTheme.muted)

                        ForEach(groupRows) { row in
                            let isStart = row.isStarter ?? true
                            let roleLabel = isStart ? "START" : (row.slot.isEmpty ? "BN" : row.slot.uppercased())
                            HStack(spacing: 8) {
                                Text(roleLabel)
                                    .font(.system(size: 9, weight: .bold, design: .monospaced))
                                    .frame(width: 42, alignment: .center)
                                    .padding(.vertical, 3)
                                    .background(
                                        RoundedRectangle(cornerRadius: 5)
                                            .fill(isStart ? DLTheme.accent.opacity(0.18) : DLTheme.surface)
                                    )
                                    .foregroundStyle(isStart ? DLTheme.accent : DLTheme.muted)

                                VStack(alignment: .leading, spacing: 1) {
                                    HStack(spacing: 5) {
                                        Text(row.name)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(isStart ? DLTheme.ink : DLTheme.ink.opacity(0.82))
                                            .lineLimit(1)
                                        if let st = row.status?.uppercased(), !st.isEmpty {
                                            Text(st)
                                                .font(.system(size: 9, weight: .heavy))
                                                .padding(.horizontal, 5)
                                                .padding(.vertical, 1)
                                                .background(Capsule().fill(injuryColor(st).opacity(0.22)))
                                                .foregroundStyle(injuryColor(st))
                                        }
                                    }
                                    if !row.team.isEmpty {
                                        Text(row.team)
                                            .font(.caption2)
                                            .foregroundStyle(DLTheme.muted)
                                    }
                                }

                                Spacer(minLength: 4)

                                let tint = weeklyGamesTint(row.gamesInWindow)
                                Text(row.gamesInWindow.map { "\($0)g" } ?? "—")
                                    .font(.caption2.weight(.heavy))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(Capsule().fill(tint.opacity(0.2)))
                                    .foregroundStyle(tint)
                            }
                            .padding(.horizontal, 8)
                            .padding(.vertical, 6)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        }
                    }
                }
            }
            .padding(.top, 8)
        } label: {
            HStack(spacing: 6) {
                Label("Weekly Games", systemImage: "calendar.badge.clock")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                if zeroStarterCount > 0 {
                    MetaTagPill(text: "\(zeroStarterCount) start w/ 0g", tint: DLTheme.danger)
                }
                MetaTagPill(text: "\(starterTotalGames)g · \(allPlayers.count) plyrs", tint: DLTheme.accent)
            }
        }
        .tint(DLTheme.muted)
        .dlCard(borderColor: zeroStarterCount > 0 ? DLTheme.danger.opacity(0.45) : DLTheme.border)
    }

    private func weeklyGamesTint(_ games: Int?) -> Color {
        guard let games else { return DLTheme.muted }
        if games == 0 { return DLTheme.danger }
        if games <= 2 { return DLTheme.warning }
        return DLTheme.positive
    }

    // MARK: - Dedicated Taxi Squad Section (Sleeper Dynasty)

    private func taxiSquadSection(_ entry: CoverageLeagueEntry) -> some View {
        let slots = entry.resolvedTaxiSlots
        let countText = slots > 0 ? "\(entry.taxiSquad.count)/\(slots)" : "\(entry.taxiSquad.count)"
        let ruleMeta = entry.settings?.taxiRulesMeta ?? []

        return DisclosureGroup(isExpanded: $showTaxiSquad) {
            VStack(alignment: .leading, spacing: 8) {
                if !ruleMeta.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(ruleMeta, id: \.self) { tag in
                                MetaTagPill(text: tag, tint: DLTheme.muted)
                            }
                        }
                    }
                }

                if entry.taxiSquad.isEmpty {
                    Text("No players currently stashed on Taxi.")
                        .font(.caption)
                        .foregroundStyle(DLTheme.muted)
                } else {
                    ForEach(entry.taxiSquad) { player in
                        let otherLeagues = portfolioExposure?.otherLeagueCount(forPlayerName: player.name) ?? 0
                        HStack(spacing: 8) {
                            Text("TAXI")
                                .font(.system(size: 9, weight: .bold, design: .monospaced))
                                .frame(width: 40, alignment: .center)
                                .padding(.vertical, 3)
                                .background(RoundedRectangle(cornerRadius: 5).fill(DLTheme.accent.opacity(0.16)))
                                .foregroundStyle(DLTheme.accent)

                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 5) {
                                    Text(player.name)
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(DLTheme.ink)
                                        .lineLimit(1)
                                    if let st = player.status?.uppercased(), !st.isEmpty {
                                        Text(st)
                                            .font(.system(size: 9, weight: .heavy))
                                            .padding(.horizontal, 5)
                                            .padding(.vertical, 1)
                                            .background(Capsule().fill(injuryColor(st).opacity(0.22)))
                                            .foregroundStyle(injuryColor(st))
                                    }
                                }
                                HStack(spacing: 6) {
                                    Text([player.pos, player.team].filter { !$0.isEmpty }.joined(separator: " · "))
                                        .font(.caption2)
                                        .foregroundStyle(DLTheme.muted)
                                    if let yr = player.yearsExp {
                                        Text("Yr \(yr)")
                                            .font(.system(size: 9, weight: .bold))
                                            .padding(.horizontal, 5)
                                            .padding(.vertical, 1)
                                            .background(Capsule().fill(DLTheme.surface))
                                            .foregroundStyle(DLTheme.muted)
                                    }
                                    if otherLeagues > 0 {
                                        Text("+\(otherLeagues) lg\(otherLeagues == 1 ? "" : "s")")
                                            .font(.system(size: 9, weight: .bold))
                                            .padding(.horizontal, 5)
                                            .padding(.vertical, 1)
                                            .background(Capsule().fill(DLTheme.accent.opacity(0.18)))
                                            .foregroundStyle(DLTheme.accent)
                                    }
                                }
                            }

                            Spacer(minLength: 4)
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 6)
                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        .contextMenu {
                            Button {
                                DLHaptics.selection()
                                appState.openOpinionReview(sport: entry.sport, player: player.name)
                            } label: {
                                Label("Add / Review Opinion (P3)", systemImage: "text.bubble.fill")
                            }
                        }
                    }
                }

                Text("In-season Taxi promotions are typically irreversible (league-dependent) and require an active roster spot.")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.top, 8)
        } label: {
            HStack(spacing: 6) {
                Label("Taxi Squad", systemImage: "tray.full.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                MetaTagPill(text: countText, tint: DLTheme.accent)
            }
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    // MARK: - Pending Yahoo Trades (Read-Only)

    private func pendingTradesSection(_ entry: CoverageLeagueEntry) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Pending Yahoo Trades", systemImage: "arrow.triangle.2.circlepath")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                Spacer()
                if pendingTradesLoading {
                    ProgressView().controlSize(.small).tint(DLTheme.accent)
                } else if let trades = pendingTrades {
                    MetaTagPill(
                        text: trades.count > 0 ? "\(trades.count) open" : "None",
                        tint: trades.count > 0 ? DLTheme.accent : DLTheme.muted
                    )
                } else {
                    Button("Check Live") {
                        Task { await loadPendingYahooTrades() }
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(DLTheme.accent)
                }
            }

            if let trades = pendingTrades {
                if trades.offers.isEmpty {
                    Text("No open Yahoo trade offers right now.")
                        .font(.caption)
                        .foregroundStyle(DLTheme.muted)
                } else {
                    if trades.keeper?.thisSeason == true {
                        HStack(spacing: 8) {
                            Text("MY SEASON")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(DLTheme.muted)
                            Picker("Trade Stance", selection: $tradeStance) {
                                ForEach(KeeperTradeEvaluator.Stance.allCases) { s in
                                    Text(s.label).tag(s)
                                }
                            }
                            .pickerStyle(.segmented)
                        }
                    }

                    ForEach(trades.offers) { offer in
                        let verdict = KeeperTradeEvaluator.evaluate(
                            info: trades.keeper,
                            offer: offer,
                            stance: tradeStance
                        )
                        let totalsLine = KeeperTradeEvaluator.auctionTotals(
                            info: trades.keeper,
                            offer: offer
                        )

                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 6) {
                                MetaTagPill(
                                    text: offer.direction.uppercased(),
                                    tint: offer.direction == "incoming" ? DLTheme.positive : DLTheme.accent
                                )
                                Text(offer.partnerTeamName)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                    .lineLimit(1)
                                Spacer()
                                if let pill = verdict?.compactPill, let delta = verdict?.netDelta {
                                    MetaTagPill(
                                        text: pill,
                                        tint: delta > 0 ? DLTheme.positive : (delta < 0 ? DLTheme.danger : DLTheme.muted)
                                    )
                                } else {
                                    Text(offer.status.capitalized)
                                        .font(.caption2)
                                        .foregroundStyle(DLTheme.muted)
                                }
                            }
                            if !offer.receiving.isEmpty {
                                tradeSideRows(prefix: "GET", tint: DLTheme.positive, players: offer.receiving)
                            }
                            if !offer.giving.isEmpty {
                                tradeSideRows(prefix: "GIVE", tint: DLTheme.muted, players: offer.giving)
                            }
                            if let totalsLine {
                                Text(totalsLine)
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            if let verdict {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(verdict.headline)
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(
                                            (verdict.netDelta ?? 0) > 0
                                                ? DLTheme.safeFg
                                                : ((verdict.netDelta ?? 0) < 0 ? DLTheme.errorFg : DLTheme.ink)
                                        )
                                        .fixedSize(horizontal: false, vertical: true)
                                    if !verdict.notes.isEmpty {
                                        Text(verdict.notes.joined(separator: " "))
                                            .font(.caption2)
                                            .foregroundStyle(DLTheme.muted)
                                            .fixedSize(horizontal: false, vertical: true)
                                    }
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(8)
                                .background(
                                    RoundedRectangle(cornerRadius: 8)
                                        .fill(
                                            (verdict.netDelta ?? 0) > 0
                                                ? DLTheme.safeBg.opacity(0.32)
                                                : ((verdict.netDelta ?? 0) < 0 ? DLTheme.errorBg.opacity(0.32) : DLTheme.surface)
                                        )
                                )
                            }
                            if offer.containsDraftPicks {
                                Text("Includes draft picks — inspect full terms on Yahoo.")
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.warning)
                            }
                            if !offer.note.isEmpty {
                                Text("“\(offer.note)”")
                                    .font(.caption2.italic())
                                    .foregroundStyle(DLTheme.muted)
                            }
                        }
                        .padding(10)
                        .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.surfaceElevated))
                    }
                    if let notes = trades.keeper?.notes, !notes.isEmpty {
                        ForEach(notes, id: \.self) { note in
                            Text("Keeper note: \(note)")
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                    }
                }
            } else if let pendingTradesNote {
                Text(pendingTradesNote)
                    .font(.caption)
                    .foregroundStyle(DLTheme.muted)
            }
        }
        .dlCard()
    }

    // MARK: - Latest Waiver Lab Report & Active Tickets (Read-Only)

    private var waiverLabSection: some View {
        let activeTickets = waiverTickets.filter(\.isActive)
        let recCount = latestWaiverReport?.recommendations.count ?? 0

        return DisclosureGroup(isExpanded: $showWaiverReport) {
            VStack(alignment: .leading, spacing: 10) {
                if !activeTickets.isEmpty {
                    Text("ACTIVE WAIVER TICKETS (\(activeTickets.count))")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.accent)
                    ForEach(activeTickets.prefix(5)) { ticket in
                        let isUpdating = updatingTicketIds.contains(ticket.id)
                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 6) {
                                MetaTagPill(text: ticket.status.uppercased(), tint: DLTheme.accent)
                                Text(ticket.player)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                    .lineLimit(1)
                                Spacer()
                                if let bid = ticket.recommendedBid, bid > 0 {
                                    MetaTagPill(text: "$\(Int(bid))", tint: DLTheme.warning)
                                }
                            }
                            if !ticket.suggestedDrop.isEmpty {
                                Text("Drop: \(ticket.suggestedDrop)")
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                            }
                            if !ticket.nextChecklistActions.isEmpty {
                                HStack(spacing: 6) {
                                    if isUpdating {
                                        ProgressView().controlSize(.mini).tint(DLTheme.accent)
                                    } else {
                                        ForEach(ticket.nextChecklistActions) { step in
                                            Button {
                                                Task { await advanceTicket(ticket: ticket, toStatus: step.targetStatus) }
                                            } label: {
                                                Text(step.label)
                                                    .font(.system(size: 10, weight: .bold))
                                                    .padding(.horizontal, 8)
                                                    .padding(.vertical, 4)
                                                    .background(
                                                        Capsule().fill(
                                                            step.isDestructive
                                                                ? DLTheme.surface
                                                                : DLTheme.accent.opacity(0.2)
                                                        )
                                                    )
                                                    .overlay(
                                                        Capsule().strokeBorder(
                                                            step.isDestructive ? DLTheme.border : DLTheme.accent.opacity(0.55),
                                                            lineWidth: 1
                                                        )
                                                    )
                                                    .foregroundStyle(step.isDestructive ? DLTheme.muted : DLTheme.accent)
                                            }
                                            .buttonStyle(.plain)
                                        }
                                    }
                                    Spacer()
                                }
                            }
                        }
                        .padding(9)
                        .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
                    }
                }

                if let report = latestWaiverReport, !report.recommendations.isEmpty {
                    HStack(spacing: 8) {
                        Text(report.planner == "schedule" ? "TOP STREAM / SCHEDULE ADDS" : "TOP WAIVER RECOMMENDATIONS")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(DLTheme.muted)
                        Spacer()
                        if isLoadingWaiverReport {
                            ProgressView().controlSize(.mini).tint(DLTheme.accent)
                        } else if waiverReportsIndex.count > 1 {
                            Menu {
                                ForEach(waiverReportsIndex.prefix(12)) { summary in
                                    Button {
                                        Task { await selectWaiverReport(summary.id) }
                                    } label: {
                                        Label(
                                            waiverReportLabel(summary),
                                            systemImage: selectedWaiverReportId == summary.id ? "checkmark" : "doc.text"
                                        )
                                    }
                                }
                            } label: {
                                HStack(spacing: 3) {
                                    Text(
                                        waiverReportsIndex
                                            .first(where: { $0.id == selectedWaiverReportId })
                                            .map(waiverReportLabel) ?? "History"
                                    )
                                    .font(.caption2.weight(.semibold))
                                    Image(systemName: "chevron.up.chevron.down")
                                        .font(.system(size: 8, weight: .bold))
                                }
                                .foregroundStyle(DLTheme.accent)
                            }
                        } else if let ts = report.createdAt {
                            Text(DLTimeFormat.relativeOrShort(ms: ts))
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                    }

                    ForEach(report.recommendations.prefix(5)) { rec in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack(spacing: 6) {
                                Text(rec.name)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                    .lineLimit(1)
                                if !rec.pos.isEmpty {
                                    MetaTagPill(text: rec.pos)
                                }
                                if let k = rec.keeper, !k.label.isEmpty {
                                    keeperChip(k)
                                }
                                Spacer()
                                if let bid = rec.recommendedBid {
                                    MetaTagPill(text: "$\(Int(bid))", tint: DLTheme.warning)
                                } else if let usable = rec.usableGames {
                                    let netText = rec.netGames.map { " (\($0 >= 0 ? "+\($0)" : "\($0)") net)" } ?? ""
                                    MetaTagPill(text: "\(usable)g\(netText)", tint: DLTheme.positive)
                                }
                            }
                            if let drop = rec.suggestedDrop, !drop.isEmpty {
                                HStack(spacing: 5) {
                                    Text("Drop: \(drop)")
                                        .font(.caption2)
                                        .foregroundStyle(DLTheme.muted)
                                    if let dk = rec.dropKeeper, !dk.label.isEmpty {
                                        keeperChip(dk)
                                    }
                                }
                            }
                            if let reason = rec.reason ?? rec.verdict, !reason.isEmpty {
                                Text(reason)
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                                    .lineLimit(2)
                            }
                        }
                        .padding(9)
                        .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
                    }
                }
            }
            .padding(.top, 8)
        } label: {
            HStack(spacing: 8) {
                Label("Waiver Lab", systemImage: "list.bullet.clipboard.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                if !activeTickets.isEmpty {
                    MetaTagPill(text: "\(activeTickets.count) ticket\(activeTickets.count == 1 ? "" : "s")", tint: DLTheme.accent)
                } else if recCount > 0 {
                    MetaTagPill(text: "\(recCount) rec\(recCount == 1 ? "" : "s")")
                }
            }
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private func keeperChip(_ keeper: PlayerKeeperInfo) -> some View {
        Text(keeper.label)
            .font(.system(size: 9, weight: .bold))
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(Capsule().fill((keeper.canKeep ? DLTheme.safeBg : DLTheme.errorBg).opacity(0.8)))
            .foregroundStyle(keeper.canKeep ? DLTheme.safeFg : DLTheme.errorFg)
            .lineLimit(1)
    }

    // MARK: - Current Roster Preview

    private func rosterPreviewSection(_ entry: CoverageLeagueEntry) -> some View {
        let starters = rosterRows.filter { !$0.isBench && !$0.isReserve && !$0.isTaxi }
        let bench = rosterRows.filter(\.isBench)
        let reserve = rosterRows.filter(\.isReserve)
        let taxi = rosterRows.filter(\.isTaxi)
        let taxiCap = entry.resolvedTaxiSlots

        return DisclosureGroup(isExpanded: $showRoster) {
            VStack(alignment: .leading, spacing: 12) {
                if let exp = portfolioExposure, exp.denominator > 0 {
                    HStack(spacing: 5) {
                        Image(systemName: "square.stack.3d.up.fill")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.accent)
                        Text("Portfolio exposure across \(exp.denominator) other official \(entry.sport.uppercased()) league\(exp.denominator == 1 ? "" : "s")")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                    }
                }
                if !starters.isEmpty {
                    rosterGroup(title: "STARTERS (\(starters.count))", players: starters, allowBenchHold: false, entry: entry)
                }
                if !bench.isEmpty {
                    rosterGroup(title: "BENCH (\(bench.count))", players: bench, allowBenchHold: true, entry: entry)
                }
                if !reserve.isEmpty {
                    rosterGroup(title: "IR / IL (\(reserve.count))", players: reserve, allowBenchHold: false, entry: entry)
                }
                if !taxi.isEmpty {
                    let taxiTitle = taxiCap > 0 ? "TAXI SQUAD (\(taxi.count)/\(taxiCap))" : "TAXI SQUAD (\(taxi.count))"
                    rosterGroup(title: taxiTitle, players: taxi, allowBenchHold: false, entry: entry)
                }
            }
            .padding(.top, 8)
        } label: {
            Label("Current Roster (\(rosterRows.count))", systemImage: "person.3.fill")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DLTheme.ink)
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private func rosterGroup(title: String, players: [RosterPlayerRow], allowBenchHold: Bool, entry: CoverageLeagueEntry) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption2.weight(.bold))
                .foregroundStyle(DLTheme.muted)

            ForEach(players) { player in
                let isHeld = intentionalBench.contains { $0.caseInsensitiveCompare(player.name) == .orderedSame }
                let otherLeagues = portfolioExposure?.otherLeagueCount(forPlayerName: player.name) ?? 0
                HStack(spacing: 8) {
                    Text(player.rosterSlot.isEmpty ? "—" : player.rosterSlot)
                        .font(.system(size: 10, weight: .bold, design: .monospaced))
                        .frame(width: 40, alignment: .center)
                        .padding(.vertical, 3)
                        .background(RoundedRectangle(cornerRadius: 5).fill(DLTheme.surface))
                        .foregroundStyle(DLTheme.muted)

                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 5) {
                            Text(player.name)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DLTheme.ink)
                                .lineLimit(1)
                            if !player.displayInjuryStatus.isEmpty {
                                Text(player.displayInjuryStatus)
                                    .font(.system(size: 9, weight: .heavy))
                                    .padding(.horizontal, 5)
                                    .padding(.vertical, 1)
                                    .background(Capsule().fill(injuryColor(player.displayInjuryStatus).opacity(0.22)))
                                    .foregroundStyle(injuryColor(player.displayInjuryStatus))
                            }
                        }
                        HStack(spacing: 6) {
                            Text([player.pos, player.team].filter { !$0.isEmpty }.joined(separator: " · "))
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                            if otherLeagues > 0 {
                                Text("+\(otherLeagues) lg\(otherLeagues == 1 ? "" : "s")")
                                    .font(.system(size: 9, weight: .bold))
                                    .padding(.horizontal, 5)
                                    .padding(.vertical, 1)
                                    .background(Capsule().fill(DLTheme.accent.opacity(0.18)))
                                    .foregroundStyle(DLTheme.accent)
                            }
                        }
                    }

                    Spacer(minLength: 4)

                    if allowBenchHold {
                        Button {
                            toggleBenchHold(playerName: player.name, leagueId: entry.leagueId)
                        } label: {
                            Text(isHeld ? "Held" : "Hold")
                                .font(.caption2.weight(.bold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(Capsule().fill(isHeld ? DLTheme.safeBg : DLTheme.surface))
                                .overlay(Capsule().strokeBorder(isHeld ? DLTheme.positive : DLTheme.border, lineWidth: 1))
                                .foregroundStyle(isHeld ? DLTheme.safeFg : DLTheme.muted)
                        }
                        .buttonStyle(.plain)
                        .disabled(isSavingControls)
                    }
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 6)
                .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                .contextMenu {
                    Button {
                        DLHaptics.selection()
                        appState.openOpinionReview(sport: entry.sport, player: player.name)
                    } label: {
                        Label("Add / Review Opinion (P3)", systemImage: "text.bubble.fill")
                    }
                    if allowBenchHold {
                        Button {
                            toggleBenchHold(playerName: player.name, leagueId: entry.leagueId)
                        } label: {
                            Label(isHeld ? "Release Bench Hold" : "Hold on Bench", systemImage: isHeld ? "lock.open" : "lock.fill")
                        }
                    }
                }
            }
        }
    }

    private func injuryColor(_ code: String) -> Color {
        switch code {
        case "O", "OUT", "INJ", "IR", "IL", "OFS", "SUSP": return DLTheme.danger
        case "Q", "GTD", "DTD", "D": return DLTheme.warning
        default: return DLTheme.muted
        }
    }

    // MARK: - Advisories & Coverage Gaps

    private func advisoriesAndGapsSection(_ entry: CoverageLeagueEntry) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if !entry.advisories.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Text("ADVISORIES")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.warning)
                    ForEach(entry.advisories) { adv in
                        Text("• \(adv.message)")
                            .font(.caption)
                            .foregroundStyle(DLTheme.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            if !entry.uncertainty.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Text("GAPS / UNCERTAINTY")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.muted)
                    ForEach(entry.uncertainty, id: \.self) { note in
                        Text("• \(note)")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .dlCard()
    }

    // MARK: - Contextual Read-Only Tools

    private func toolsSection(_ entry: CoverageLeagueEntry) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("Read-Only Analysis Tools", systemImage: "chart.bar.xaxis")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                Spacer()
                if toolsLoading {
                    ProgressView().controlSize(.small).tint(DLTheme.accent)
                }
            }

            if let rotoProgression {
                RotoProgressionCard(summary: rotoProgression, serverNote: serverRotoNote)
                if categoryGaps != nil || tradePartners != nil || auctionReview != nil {
                    Divider().overlay(DLTheme.border)
                }
            }

            if let gaps = categoryGaps?.data {
                VStack(alignment: .leading, spacing: 8) {
                    Text("CATEGORY GAPS (\(gaps.teamName))")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.muted)

                    if !gaps.closestOpportunities.isEmpty {
                        Text("Closest Gains")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DLTheme.positive)
                        ForEach(gaps.closestOpportunities) { row in
                            HStack {
                                Text(row.key.isEmpty ? row.label : row.key)
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(DLTheme.ink)
                                    .frame(width: 46, alignment: .leading)
                                if let gap = row.gapToAhead, let ahead = row.aheadTeam {
                                    Text("-\(formatNumber(gap)) behind \(ahead.name)")
                                        .font(.caption)
                                        .foregroundStyle(DLTheme.muted)
                                }
                                Spacer()
                                if let pts = row.pointsIfPassAhead {
                                    Text("+\(formatNumber(pts)) pt")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(DLTheme.positive)
                                }
                            }
                            .padding(8)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        }
                    }

                    if !gaps.mostAtRisk.isEmpty {
                        Text("Most At Risk")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DLTheme.danger)
                            .padding(.top, 4)
                        ForEach(gaps.mostAtRisk) { row in
                            HStack {
                                Text(row.key.isEmpty ? row.label : row.key)
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(DLTheme.ink)
                                    .frame(width: 46, alignment: .leading)
                                if let cushion = row.cushionToBehind, let behind = row.behindTeam {
                                    Text("+\(formatNumber(cushion)) over \(behind.name)")
                                        .font(.caption)
                                        .foregroundStyle(DLTheme.muted)
                                }
                                Spacer()
                                if let risk = row.pointsAtRiskFromBehind {
                                    Text("-\(formatNumber(risk)) pt")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(DLTheme.danger)
                                }
                            }
                            .padding(8)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        }
                    }
                }
            }

            if let partners = tradePartners?.data, !partners.partners.isEmpty {
                Divider().overlay(DLTheme.border)
                VStack(alignment: .leading, spacing: 8) {
                    Text("TOP COMPLEMENTARY TRADE PARTNERS")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.muted)

                    ForEach(partners.partners.prefix(3)) { partner in
                        VStack(alignment: .leading, spacing: 5) {
                            HStack {
                                Text(partner.teamName)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                Spacer()
                                MetaTagPill(text: "Fit \(formatNumber(partner.score))", tint: DLTheme.accent)
                            }
                            if !partner.iGive.isEmpty {
                                Text("Give: " + partner.iGive.prefix(3).map(\.label).joined(separator: ", "))
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                            }
                            if !partner.iNeed.isEmpty {
                                Text("Target: " + partner.iNeed.prefix(3).map(\.label).joined(separator: ", "))
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.positive)
                            }
                        }
                        .padding(10)
                        .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.surfaceElevated))
                    }
                }
            }

            if let auction = auctionReview?.data, (!auction.bargains.isEmpty || !auction.overpays.isEmpty) {
                Divider().overlay(DLTheme.border)
                VStack(alignment: .leading, spacing: 8) {
                    Text("AUCTION REVIEW (\(auction.totals.players) PURCHASES)")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.muted)
                    ForEach(auction.bargains.prefix(3)) { row in
                        HStack {
                            Text(row.player)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DLTheme.ink)
                            Spacer()
                            Text("$\(Int(row.cost))")
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                            if let surplus = row.surplus {
                                Text(surplus >= 0 ? "+$\(Int(surplus))" : "-$\(Int(abs(surplus)))")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(surplus >= 0 ? DLTheme.positive : DLTheme.danger)
                            }
                        }
                    }
                }
            }

            if let toolsNote, rotoProgression == nil && categoryGaps == nil && tradePartners == nil && auctionReview == nil {
                Text(toolsNote)
                    .font(.caption)
                    .foregroundStyle(DLTheme.muted)
            }
        }
        .dlCard()
    }

    // MARK: - Admin Controls & Settings Baseline

    private func controlsSection(_ entry: CoverageLeagueEntry) -> some View {
        DisclosureGroup(isExpanded: $showControls) {
            VStack(alignment: .leading, spacing: 14) {
                // Lineup Mode + Intentional Bench Holds
                VStack(alignment: .leading, spacing: 8) {
                    Text("LINEUP AUDIT MODE")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.muted)
                    Toggle("Efficiency Mode (protect FG%, FT%, TO)", isOn: $efficiencyMode)
                        .font(.caption)
                        .foregroundStyle(DLTheme.ink)
                        .tint(DLTheme.accent)
                    Toggle("Ignore Idle Swaps (games-cap roto)", isOn: $ignoreIdleSwaps)
                        .font(.caption)
                        .foregroundStyle(DLTheme.ink)
                        .tint(DLTheme.accent)
                    Toggle("Archive-only (mute daily alerts)", isOn: $archiveOnly)
                        .font(.caption)
                        .foregroundStyle(DLTheme.ink)
                        .tint(DLTheme.muted)

                    Text("INTENTIONAL BENCH HOLDS")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.muted)
                        .padding(.top, 4)

                    if !intentionalBench.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) {
                                ForEach(intentionalBench, id: \.self) { name in
                                    HStack(spacing: 4) {
                                        Text(name)
                                            .font(.caption2.weight(.semibold))
                                        Button {
                                            intentionalBench.removeAll { $0 == name }
                                        } label: {
                                            Image(systemName: "xmark.circle.fill")
                                                .font(.caption2)
                                        }
                                    }
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 4)
                                    .background(Capsule().fill(DLTheme.safeBg.opacity(0.65)))
                                    .foregroundStyle(DLTheme.safeFg)
                                }
                            }
                        }
                    } else {
                        Text("None set. Players listed here won't trigger idle bench swap alerts.")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                    }

                    HStack(spacing: 6) {
                        TextField("Add player name to hold on BN", text: $newBenchHoldInput)
                            .font(.caption)
                            .padding(8)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            .foregroundStyle(DLTheme.ink)
                        Button("Add") {
                            let clean = newBenchHoldInput.trimmingCharacters(in: .whitespacesAndNewlines)
                            if !clean.isEmpty,
                               !intentionalBench.contains(where: { $0.caseInsensitiveCompare(clean) == .orderedSame }) {
                                intentionalBench.append(clean)
                            }
                            newBenchHoldInput = ""
                        }
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        .foregroundStyle(DLTheme.accent)
                    }

                    Button {
                        Task { await persistLineupMode(leagueId: entry.leagueId) }
                    } label: {
                        Text("Save Lineup Mode & Holds")
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.border, lineWidth: 1))
                            .foregroundStyle(DLTheme.accent)
                    }
                    .disabled(isSavingControls)
                }

                Divider().overlay(DLTheme.border)

                // Manual Flexible IL Rules
                VStack(alignment: .leading, spacing: 8) {
                    Text("MANUAL FLEXIBLE-IL ELIGIBILITY")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(DLTheme.muted)

                    HStack(spacing: 6) {
                        ForEach(ilStatusChoices, id: \.self) { code in
                            let on = manualILStatuses.contains(code)
                            Button {
                                if on { manualILStatuses.remove(code) } else { manualILStatuses.insert(code) }
                            } label: {
                                Text(code)
                                    .font(.caption2.weight(.bold))
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 5)
                                    .background(Capsule().fill(on ? DLTheme.accent : DLTheme.surfaceElevated))
                                    .foregroundStyle(on ? .white : DLTheme.muted)
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    TextField("Optional note (e.g. confirmed Yahoo settings)", text: $manualILNote)
                        .font(.caption)
                        .padding(8)
                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        .foregroundStyle(DLTheme.ink)

                    Button {
                        Task {
                            isSavingControls = true
                            let ordered = ilStatusChoices.filter { manualILStatuses.contains($0) }.joined(separator: ", ")
                            let ok = await appState.saveILRules(
                                leagueId: entry.leagueId,
                                statuses: ordered,
                                note: manualILNote
                            )
                            isSavingControls = false
                            if ok {
                                detailEntry = appState.league(for: entry.leagueId)
                                showFeedback("Saved IL eligibility: \(ordered.isEmpty ? "cleared" : ordered).")
                            }
                        }
                    } label: {
                        Text("Save IL Rules")
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.border, lineWidth: 1))
                            .foregroundStyle(DLTheme.accent)
                    }
                    .disabled(isSavingControls)
                }

                // Private Keeper Price / Round Calls & ROS Ranks Freshness
                if entry.format.lowercased().contains("keeper") || entry.isAuction {
                    Divider().overlay(DLTheme.border)
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("KEEPER PRICE / ROUND CALLS")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(DLTheme.muted)
                            Spacer()
                            if myPricesCount > 0 {
                                MetaTagPill(text: "\(myPricesCount) saved", tint: DLTheme.positive)
                            }
                        }

                        if let ros = rosRanksSummary, ros.count > 0 {
                            Text("Valuation basis: \(ros.source ?? "ROS ranks") · \(ros.count) ranked")
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }

                        Text("One player per line with your own next-season dollar price or round range (e.g. Josh Allen 48-55). Private to Draft Lab KV.")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                            .fixedSize(horizontal: false, vertical: true)

                        TextField("Player 25-32 (one per line)", text: $myPricesText, axis: .vertical)
                            .lineLimit(3...6)
                            .font(.caption.monospaced())
                            .padding(8)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            .foregroundStyle(DLTheme.ink)

                        if let myPricesError {
                            Text(myPricesError)
                                .font(.caption2)
                                .foregroundStyle(DLTheme.danger)
                                .fixedSize(horizontal: false, vertical: true)
                        }

                        Button {
                            Task { await saveMyPriceCalls(leagueId: entry.leagueId) }
                        } label: {
                            HStack(spacing: 6) {
                                if isSavingMyPrices {
                                    ProgressView().controlSize(.mini).tint(DLTheme.accent)
                                }
                                Text(isSavingMyPrices ? "Saving…" : "Save Price Calls")
                                    .font(.caption.weight(.semibold))
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.border, lineWidth: 1))
                            .foregroundStyle(DLTheme.accent)
                        }
                        .disabled(isSavingMyPrices)
                    }
                }

                // Yahoo Full-Season Transaction & FAAB Archive (Read-Only toward Yahoo)
                if entry.platform.lowercased() == "yahoo" {
                    Divider().overlay(DLTheme.border)
                    VStack(alignment: .leading, spacing: 8) {
                        Text("TRANSACTION & FAAB ARCHIVE")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(DLTheme.muted)
                        Text("Snapshot full-season Yahoo transactions and FAAB bids into Worker KV for historical analysis (read-only toward Yahoo).")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                            .fixedSize(horizontal: false, vertical: true)

                        Button {
                            Task { await archiveLeagueTransactions(entry: entry) }
                        } label: {
                            HStack(spacing: 6) {
                                if isArchivingTransactions {
                                    ProgressView().controlSize(.mini).tint(DLTheme.accent)
                                } else {
                                    Image(systemName: "archivebox.fill")
                                }
                                Text(isArchivingTransactions ? "Archiving Transactions…" : "Archive Waiver History")
                                    .font(.caption.weight(.semibold))
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.border, lineWidth: 1))
                            .foregroundStyle(DLTheme.accent)
                        }
                        .disabled(isArchivingTransactions)
                    }
                }

                // Commissioner Settings History
                if let changes = entry.settings?.recentChanges, !changes.isEmpty {
                    Divider().overlay(DLTheme.border)
                    VStack(alignment: .leading, spacing: 6) {
                        Text("RECENT COMMISSIONER CHANGES")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(DLTheme.muted)
                        ForEach(changes.prefix(5)) { ch in
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(ch.area).\(ch.field)")
                                    .font(.caption.monospaced())
                                    .foregroundStyle(DLTheme.ink)
                                Text("\(ch.before?.displayString ?? "—") → \(ch.after?.displayString ?? "—") · \(DLTimeFormat.relativeOrShort(ms: ch.detectedAt))")
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.warning)
                            }
                        }
                    }
                }
            }
            .padding(.top, 10)
        } label: {
            Label("League Controls & IL Rules", systemImage: "slider.horizontal.3")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DLTheme.ink)
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    // MARK: - Helpers

    private func syncEditableFieldsFromEntry() {
        guard let entry else { return }
        if let lm = entry.lineupMode {
            efficiencyMode = lm.efficiencyMode
            ignoreIdleSwaps = lm.ignoreIdleSwaps
            intentionalBench = lm.intentionalBench
        } else {
            efficiencyMode = false
            ignoreIdleSwaps = entry.isRoto
            intentionalBench = []
        }
        archiveOnly = entry.isArchiveOnly
        if let raw = entry.settings?.manualIlEligibleStatuses {
            let tokens = raw
                .uppercased()
                .split(whereSeparator: { ", /;|".contains($0) })
                .map(String.init)
            manualILStatuses = Set(tokens)
        }
        manualILNote = entry.settings?.manualIlNote ?? ""
    }

    private func toggleBenchHold(playerName: String, leagueId: String) {
        if let idx = intentionalBench.firstIndex(where: { $0.caseInsensitiveCompare(playerName) == .orderedSame }) {
            intentionalBench.remove(at: idx)
        } else {
            intentionalBench.append(playerName)
        }
        Task { await persistLineupMode(leagueId: leagueId) }
    }

    private func persistLineupMode(leagueId: String) async {
        isSavingControls = true
        let updated = await appState.saveLineupMode(
            leagueId: leagueId,
            efficiencyMode: efficiencyMode,
            ignoreIdleSwaps: ignoreIdleSwaps,
            intentionalBench: intentionalBench,
            note: "Updated from iOS companion",
            archiveOnly: archiveOnly
        )
        isSavingControls = false
        if let updated {
            detailEntry = updated
            syncEditableFieldsFromEntry()
            DLHaptics.success()
            showFeedback("Saved lineup mode & bench holds.")
        }
    }

    private func refreshDetail() async {
        await appState.loadCoverage()
        detailEntry = appState.league(for: leagueId)
        syncEditableFieldsFromEntry()
        await loadSupplementaryData()
    }

    private func loadSupplementaryData() async {
        guard let entry else { return }

        if appState.auth.isDemoMode {
            rosterRows = SampleData.sampleRoster(for: leagueId)
            portfolioExposure = SampleData.samplePortfolioExposure(for: leagueId)
            if entry.platform.lowercased() == "yahoo" {
                pendingTrades = SampleData.samplePendingTrades(for: leagueId)
            }
            waiverReportsIndex = SampleData.sampleWaiverReportsIndex(for: leagueId)
            selectedWaiverReportId = waiverReportsIndex.first?.id
            latestWaiverReport = SampleData.sampleWaiverReport(for: leagueId)
            waiverTickets = SampleData.sampleWaiverTickets(for: leagueId)
            waiverOpportunities = SampleData.sampleWaiverOpportunities(for: leagueId)
            let samplePrices = SampleData.sampleMyPrices(for: leagueId)
            myPricesText = samplePrices.text
            myPricesCount = samplePrices.prices.count
            rosRanksSummary = SampleData.sampleROSRanks(for: leagueId)
            if entry.isGuillotine {
                guillotineHistory = SampleData.sampleGuillotineHistory(for: leagueId)
                guillotineNote = guillotineHistory == nil ? "No transaction archive yet for this league." : nil
            }
            if isSleeperNFLDynasty {
                dynastyBoard = SampleData.sampleDynastyBoard
            }
            if entry.isRoto {
                categoryGaps = SampleData.sampleCategoryGaps
                tradePartners = SampleData.sampleTradePartners
                serverRotoNote = SampleData.sampleServerRotoNote
                startWorthiness = SampleData.sampleStartWorthiness
                rotoProgression = RotoProgressionSummary.compute(
                    rotoCurrent: SampleData.sampleRotoCurrent,
                    categoryGaps: categoryGaps,
                    seasonEndDate: "2027-04-12",
                    ignoreIdleSwaps: entry.lineupMode?.ignoreIdleSwaps ?? true
                )
            }
            return
        }

        // Load cached snapshot roster & safe profile (zero Yahoo API calls, read-only KV).
        async let snapReq = try? appState.api.fetchLeagueSnapshot(leagueId: leagueId)
        async let exposureReq = try? appState.api.fetchPortfolioExposure(leagueId: leagueId)
        if let snap = await snapReq {
            leagueProfile = snap.data.profile
            rosterRows = snap.data.snapshot?.roster ?? []
            if let cov = snap.data.coverage {
                detailEntry = cov
                syncEditableFieldsFromEntry()
            }
        }
        portfolioExposure = await exposureReq

        // Load saved Waiver Lab reports index & newest report + tickets (read-only KV).
        if let reports = try? await appState.api.fetchWaiverReportsIndex(leagueId: leagueId) {
            waiverReportsIndex = reports
            if let newest = reports.first {
                selectedWaiverReportId = newest.id
                latestWaiverReport = try? await appState.api.fetchWaiverReport(leagueId: leagueId, reportId: newest.id)
            }
        }
        if let tickets = try? await appState.api.fetchWaiverTickets(leagueId: leagueId) {
            waiverTickets = tickets
        }

        // Load private keeper price/round calls & ROS rank freshness for keeper/auction leagues.
        if entry.format.lowercased().contains("keeper") || entry.isAuction {
            async let pricesReq = try? appState.api.fetchMyPrices(leagueId: leagueId)
            async let rosReq = try? appState.api.fetchROSRanksSummary(leagueId: leagueId)
            if let mp = await pricesReq {
                myPricesText = mp.text
                myPricesCount = mp.prices.count
            }
            rosRanksSummary = await rosReq
        }

        // Load Guillotine FAAB historical market (read-only KV archive).
        if isGuillotineLeague {
            guillotineLoading = true
            guillotineNote = nil
            do {
                guillotineHistory = try await appState.api.fetchGuillotineHistory(leagueId: leagueId)
            } catch DraftLabAPIError.server(404, _) {
                guillotineHistory = nil
                guillotineNote = "No transaction archive yet for this league — tap Archive Waiver History below to snapshot full-season Yahoo FAAB bids."
            } catch {
                guillotineHistory = nil
                guillotineNote = error.localizedDescription
            }
            guillotineLoading = false
        }

        // Load contextual roto/auction analysis tools.
        if isRotoLeague || entry.isAuction {
            toolsLoading = true
            toolsNote = nil
            defer { toolsLoading = false }

            if isRotoLeague && (entry.sport.lowercased() == "nba" || entry.sport.lowercased() == "nhl") {
                async let gapsReq = try? appState.api.fetchCategoryGaps(leagueId: leagueId)
                async let partnersReq = try? appState.api.fetchTradePartners(leagueId: leagueId)
                async let rotoCurrentReq = try? appState.api.fetchRotoCurrent(leagueId: leagueId)
                async let progressionReq = try? appState.api.fetchRotoProgressionTool(leagueId: leagueId)

                categoryGaps = await gapsReq
                tradePartners = await partnersReq
                serverRotoNote = await progressionReq?.data
                if let rotoCurrent = await rotoCurrentReq {
                    rotoProgression = RotoProgressionSummary.compute(
                        rotoCurrent: rotoCurrent,
                        categoryGaps: categoryGaps,
                        seasonEndDate: leagueProfile?.seasonEndDate,
                        ignoreIdleSwaps: detailEntry?.lineupMode?.ignoreIdleSwaps ?? entry.lineupMode?.ignoreIdleSwaps ?? false
                    )
                }
                if rotoProgression == nil && categoryGaps == nil && tradePartners == nil {
                    toolsNote = "No cached Yahoo roto standings yet for this league."
                }
            }
            if entry.isAuction {
                auctionReview = try? await appState.api.fetchAuctionReview(leagueId: leagueId)
                if auctionReview == nil && categoryGaps == nil && rotoProgression == nil {
                    toolsNote = "No cached auction review available yet."
                }
            }
        }
    }

    private func loadPendingYahooTrades() async {
        if appState.auth.isDemoMode {
            pendingTrades = SampleData.samplePendingTrades(for: leagueId)
            return
        }
        pendingTradesLoading = true
        pendingTradesNote = nil
        defer { pendingTradesLoading = false }
        do {
            pendingTrades = try await appState.api.fetchPendingYahooTrades(leagueId: leagueId)
        } catch {
            pendingTradesNote = error.localizedDescription
        }
    }

    private func loadWaiverOpportunities() async {
        if appState.auth.isDemoMode {
            waiverOpportunities = SampleData.sampleWaiverOpportunities(for: leagueId)
            return
        }
        waiverOpportunitiesLoading = true
        waiverOpportunitiesNote = nil
        defer { waiverOpportunitiesLoading = false }
        do {
            waiverOpportunities = try await appState.api.fetchWaiverOpportunities(leagueId: leagueId, limit: 10)
        } catch {
            waiverOpportunitiesNote = error.localizedDescription
        }
    }

    private func loadStartWorthiness() async {
        if appState.auth.isDemoMode {
            startWorthiness = SampleData.sampleStartWorthiness
            return
        }
        startWorthinessLoading = true
        startWorthinessNote = nil
        defer { startWorthinessLoading = false }
        do {
            startWorthiness = try await appState.api.fetchRotoStartWorthiness(leagueId: leagueId)
        } catch {
            startWorthinessNote = error.localizedDescription
        }
    }

    private func draftWaiverTicket(candidate: WaiverOpportunitiesResponse.WaiverCandidateRow, entry: CoverageLeagueEntry) async {
        let suggestedDrop = waiverOpportunities?.pairings
            .first(where: { $0.addPlayer.caseInsensitiveCompare(candidate.name) == .orderedSame })?
            .suggestedDrops.first
            ?? waiverOpportunities?.suggestedDrops.first?.name
            ?? ""
        let rationale = candidate.reasons.prefix(3).joined(separator: "; ")

        if appState.auth.isDemoMode {
            let demoTicket = WaiverTicketSummary(
                id: "demo-\(UUID().uuidString.prefix(6))",
                status: "draft",
                action: "add",
                player: candidate.name,
                pos: candidate.pos,
                team: candidate.team,
                suggestedDrop: suggestedDrop,
                recommendedBid: nil,
                deadline: candidate.clearLabel
            )
            waiverTickets.insert(demoTicket, at: 0)
            showWaiverReport = true
            DLHaptics.success()
            showFeedback("Drafted private ticket for \(candidate.name) (Sample Preview).")
            return
        }

        let draft = WaiverTicketDraft(
            status: "draft",
            action: "add",
            player: candidate.name,
            pos: candidate.pos,
            team: candidate.team,
            suggestedDrop: suggestedDrop,
            recommendedBid: nil,
            rationale: rationale
        )
        do {
            let created = try await appState.api.createWaiverTicket(leagueId: entry.leagueId, draft: draft)
            waiverTickets.insert(created, at: 0)
            showWaiverReport = true
            DLHaptics.success()
            showFeedback("Drafted private ticket for \(created.player).")
        } catch {
            DLHaptics.warning()
            showFeedback("Could not draft ticket: \(error.localizedDescription)")
        }
    }

    private func advanceTicket(ticket: WaiverTicketSummary, toStatus: String) async {
        if appState.auth.isDemoMode {
            let updated = WaiverTicketSummary(
                id: ticket.id,
                status: toStatus,
                action: ticket.action,
                player: ticket.player,
                pos: ticket.pos,
                team: ticket.team,
                suggestedDrop: ticket.suggestedDrop,
                recommendedBid: ticket.recommendedBid,
                deadline: ticket.deadline
            )
            if let idx = waiverTickets.firstIndex(where: { $0.id == ticket.id }) {
                waiverTickets[idx] = updated
            }
            DLHaptics.success()
            showFeedback("Marked \(ticket.player) ticket as \(toStatus.replacingOccurrences(of: "_", with: " ")).")
            return
        }
        updatingTicketIds.insert(ticket.id)
        defer { updatingTicketIds.remove(ticket.id) }
        do {
            let updated = try await appState.api.updateWaiverTicketStatus(
                leagueId: leagueId,
                ticketId: ticket.id,
                status: toStatus
            )
            if let idx = waiverTickets.firstIndex(where: { $0.id == ticket.id }) {
                waiverTickets[idx] = updated
            }
            DLHaptics.success()
            showFeedback("Updated \(ticket.player) ticket to \(toStatus.replacingOccurrences(of: "_", with: " ")).")
        } catch {
            DLHaptics.warning()
            showFeedback("Ticket update failed: \(error.localizedDescription)")
        }
    }

    private func saveMyPriceCalls(leagueId: String) async {
        myPricesError = nil
        if appState.auth.isDemoMode {
            let lines = myPricesText.split(whereSeparator: \.isNewline).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
            myPricesCount = lines.count
            DLHaptics.success()
            showFeedback("Saved \(lines.count) price call(s) (Sample Preview).")
            return
        }
        isSavingMyPrices = true
        defer { isSavingMyPrices = false }
        do {
            let saved = try await appState.api.saveMyPrices(leagueId: leagueId, text: myPricesText)
            myPricesText = saved.text
            myPricesCount = saved.prices.count
            DLHaptics.success()
            showFeedback(saved.prices.isEmpty ? "Cleared private keeper price calls." : "Saved \(saved.prices.count) private keeper price call(s).")
        } catch {
            DLHaptics.warning()
            myPricesError = error.localizedDescription
        }
    }

    private func selectWaiverReport(_ reportId: String) async {
        selectedWaiverReportId = reportId
        if appState.auth.isDemoMode {
            latestWaiverReport = SampleData.sampleWaiverReport(for: leagueId)
            return
        }
        isLoadingWaiverReport = true
        defer { isLoadingWaiverReport = false }
        if let detail = try? await appState.api.fetchWaiverReport(leagueId: leagueId, reportId: reportId) {
            latestWaiverReport = detail
        }
    }

    private func waiverReportLabel(_ summary: WaiverReportSummary) -> String {
        if let wk = summary.week {
            return "Wk \(wk) · \(summary.count) rec\(summary.count == 1 ? "" : "s")"
        }
        if let win = summary.window, !win.isEmpty {
            return "\(win) · \(summary.count)"
        }
        return "\(DLTimeFormat.relativeOrShort(ms: summary.createdAt)) · \(summary.count)"
    }

    private func archiveLeagueTransactions(entry: CoverageLeagueEntry) async {
        if appState.auth.isDemoMode {
            DLHaptics.success()
            showFeedback("Sample Preview — live archiving snapshots Yahoo transactions to Worker KV.")
            return
        }
        isArchivingTransactions = true
        defer { isArchivingTransactions = false }
        do {
            let res = try await appState.api.archiveLeagueTransactions(leagueId: entry.leagueId)
            DLHaptics.success()
            showFeedback("Archived \(res.count) transaction\(res.count == 1 ? "" : "s") (\(res.faabBidsCount) FAAB bid\(res.faabBidsCount == 1 ? "" : "s")).")
            if isGuillotineLeague {
                guillotineLoading = true
                guillotineNote = nil
                guillotineHistory = try? await appState.api.fetchGuillotineHistory(leagueId: entry.leagueId)
                guillotineLoading = false
            }
        } catch {
            DLHaptics.warning()
            showFeedback("Archive failed: \(error.localizedDescription)")
        }
    }

    private func loadDynastyBoard() async {
        if appState.auth.isDemoMode {
            dynastyBoard = SampleData.sampleDynastyBoard
            return
        }
        dynastyLoading = true
        dynastyNote = nil
        defer { dynastyLoading = false }
        do {
            dynastyBoard = try await appState.api.fetchDynastyBoard(leagueId: leagueId)
        } catch {
            dynastyNote = error.localizedDescription
        }
    }

    private func showFeedback(_ msg: String) {
        actionFeedback = msg
        Task {
            try? await Task.sleep(for: .seconds(3))
            if actionFeedback == msg { actionFeedback = nil }
        }
    }

    private var webLeagueURL: URL? {
        let hash = (entry?.isRoto == true) ? "inseason/roto" : "inseason/coverage"
        var comps = URLComponents(url: appState.auth.baseURL, resolvingAgainstBaseURL: false)
        comps?.queryItems = [URLQueryItem(name: "league", value: leagueId)]
        comps?.fragment = hash
        return comps?.url
    }

    private func tradeSideRows(prefix: String, tint: Color, players: [PendingTradePlayer]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(players) { player in
                HStack(spacing: 6) {
                    Text(prefix)
                        .font(.system(size: 9, weight: .heavy, design: .rounded))
                        .foregroundStyle(tint)
                        .frame(width: 28, alignment: .leading)
                    Text(player.name)
                        .font(.caption.weight(prefix == "GET" ? .semibold : .regular))
                        .foregroundStyle(prefix == "GET" ? DLTheme.ink : DLTheme.muted)
                        .lineLimit(1)
                    if let keeper = player.keeper, !keeper.label.isEmpty {
                        Text(keeper.label)
                            .font(.system(size: 9, weight: .bold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Capsule().fill((keeper.canKeep ? DLTheme.safeBg : DLTheme.errorBg).opacity(0.8)))
                            .foregroundStyle(keeper.canKeep ? DLTheme.safeFg : DLTheme.errorFg)
                            .lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
            }
        }
    }

    private func formatNumber(_ value: Double) -> String {
        if value.rounded() == value { return String(Int(value)) }
        return String(format: "%.1f", value)
    }
}
