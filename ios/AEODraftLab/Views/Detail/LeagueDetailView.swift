import SwiftUI

/// Screen 3: League Detail & Tools — Action items, live check, admin controls, and contextual read-only tools.
struct LeagueDetailView: View {
    @Environment(AppState.self) private var appState
    let leagueId: String

    @State private var detailEntry: CoverageLeagueEntry?
    @State private var categoryGaps: CategoryGapsToolResponse?
    @State private var tradePartners: TradePartnersToolResponse?
    @State private var auctionReview: AuctionReviewToolResponse?
    @State private var toolsLoading = false
    @State private var toolsNote: String?

    @State private var showControls = false
    @State private var showFalseNegativeSheet = false
    @State private var actionFeedback: String?

    // Editable controls state
    @State private var efficiencyMode = false
    @State private var ignoreIdleSwaps = false
    @State private var manualILStatuses: Set<String> = []
    @State private var manualILNote = ""
    @State private var isSavingControls = false

    private let ilStatusChoices = ["INJ", "O", "OFS", "Q", "D", "P"]

    private var entry: CoverageLeagueEntry? {
        detailEntry ?? appState.league(for: leagueId)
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

                        // Action Items
                        if !entry.issues.isEmpty {
                            issuesSection(entry)
                        }

                        // Advisories & Uncertainty
                        if !entry.advisories.isEmpty || !entry.uncertainty.isEmpty {
                            advisoriesAndGapsSection(entry)
                        }

                        // Read-Only Analysis Tools (contextual by league type)
                        if entry.isRoto || entry.isAuction {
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
        .sheet(isPresented: $showFalseNegativeSheet) {
            FalseNegativeSheet(leagueId: leagueId, leagueName: entry?.leagueName ?? leagueId)
        }
        .task(id: leagueId) {
            syncEditableFieldsFromEntry()
            await loadContextualToolsIfApplicable()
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

            // Quick Actions
            HStack(spacing: 10) {
                Button {
                    Task {
                        if let updated = await appState.runLiveCheck(leagueId: entry.leagueId) {
                            detailEntry = updated
                            syncEditableFieldsFromEntry()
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
        VStack(alignment: .leading, spacing: 10) {
            Label("Action Items (\(entry.issues.count))", systemImage: "exclamationmark.triangle.fill")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(DLTheme.actionOrange)

            ForEach(entry.issues) { issue in
                StructuredIssueRow(
                    code: issue.code,
                    badgeTitle: issue.badgeTitle,
                    message: issue.message,
                    detail: issue.detail
                )
            }
        }
        .dlCard(borderColor: DLTheme.actionOrange.opacity(0.55))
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
                                Text(row.label)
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
                                Text(row.label)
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

            if let toolsNote, categoryGaps == nil && tradePartners == nil && auctionReview == nil {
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
                // Lineup Mode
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
                    Button {
                        Task {
                            isSavingControls = true
                            let ok = await appState.saveLineupMode(
                                leagueId: entry.leagueId,
                                efficiencyMode: efficiencyMode,
                                ignoreIdleSwaps: ignoreIdleSwaps,
                                note: "Updated from iOS companion"
                            )
                            isSavingControls = false
                            if ok { showFeedback("Lineup mode saved.") }
                        }
                    } label: {
                        Text("Save Lineup Mode")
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
        ignoreIdleSwaps = entry.isRoto
        if let raw = entry.settings?.manualIlEligibleStatuses {
            let tokens = raw
                .uppercased()
                .split(whereSeparator: { ", /;|".contains($0) })
                .map(String.init)
            manualILStatuses = Set(tokens)
        }
        manualILNote = entry.settings?.manualIlNote ?? ""
    }

    private func refreshDetail() async {
        await appState.loadCoverage()
        detailEntry = appState.league(for: leagueId)
        syncEditableFieldsFromEntry()
        await loadContextualToolsIfApplicable()
    }

    private func loadContextualToolsIfApplicable() async {
        guard let entry else { return }
        guard entry.isRoto || entry.isAuction else { return }

        if appState.auth.isDemoMode {
            if entry.isRoto {
                categoryGaps = SampleData.sampleCategoryGaps
                tradePartners = SampleData.sampleTradePartners
            }
            return
        }

        toolsLoading = true
        toolsNote = nil
        defer { toolsLoading = false }

        if entry.isRoto && (entry.sport.lowercased() == "nba" || entry.sport.lowercased() == "nhl") {
            categoryGaps = try? await appState.api.fetchCategoryGaps(leagueId: leagueId)
            tradePartners = try? await appState.api.fetchTradePartners(leagueId: leagueId)
            if categoryGaps == nil && tradePartners == nil {
                toolsNote = "No cached Yahoo roto standings yet for this league."
            }
        }
        if entry.isAuction {
            auctionReview = try? await appState.api.fetchAuctionReview(leagueId: leagueId)
            if auctionReview == nil && categoryGaps == nil {
                toolsNote = "No cached auction review available yet."
            }
        }
    }

    private func showFeedback(_ msg: String) {
        actionFeedback = msg
        Task {
            try? await Task.sleep(for: .seconds(3))
            if actionFeedback == msg { actionFeedback = nil }
        }
    }

    private func formatNumber(_ value: Double) -> String {
        if value.rounded() == value { return String(Int(value)) }
        return String(format: "%.1f", value)
    }
}
