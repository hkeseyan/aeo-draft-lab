import SwiftUI
import UIKit

/// Screen 1: Today — 5-minute consolidated briefing & Action Required queue.
struct TodayView: View {
    @Environment(AppState.self) private var appState
    @State private var path = NavigationPath()
    @State private var copiedToast = false
    @State private var snapshotToast: String?
    @State private var showWaivers = true
    @State private var showDropped = true
    @State private var showCatalysts = true
    @State private var showInjuryWatch = false
    @State private var injurySportFilter = "all"
    @State private var showAdvisories = false
    @State private var showUncertainty = false

    var body: some View {
        NavigationStack(path: $path) {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if appState.auth.isDemoMode {
                            DemoPreviewBanner {
                                Task {
                                    await appState.auth.signOut()
                                    appState.clearSessionState()
                                }
                            }
                            .padding(.horizontal, 16)
                        } else if appState.isShowingCachedBriefing {
                            CachedDataBanner(
                                savedAt: appState.cachedBriefingSavedAt,
                                isRefreshing: appState.isLoadingBriefing
                            )
                            .padding(.horizontal, 16)
                        }

                        if let err = appState.briefingError {
                            InlineErrorBanner(message: err) {
                                Task { await appState.refreshAll() }
                            }
                            .padding(.horizontal, 16)
                        }

                        if let snapshotToast {
                            HStack(spacing: 8) {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(DLTheme.positive)
                                Text(snapshotToast)
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(DLTheme.safeFg)
                                Spacer()
                            }
                            .padding(10)
                            .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.safeBg.opacity(0.4)))
                            .padding(.horizontal, 16)
                        }

                        if let briefing = appState.briefing {
                            // 5-State Status Strip
                            CoverageSummaryStrip(counts: briefing.coverage.counts) { status in
                                appState.statusFilter = status
                                appState.sportFilter = "all"
                                appState.selectedTab = .leagues
                            }

                            VStack(alignment: .leading, spacing: 16) {
                                // Subtitle bar
                                HStack {
                                    Text(
                                        appState.selectedBriefingDate == "live"
                                            ? "Live · Updated \(DLTimeFormat.relativeOrShort(ms: briefing.generatedAt))"
                                            : "Saved Briefing · \(appState.selectedBriefingDate)"
                                    )
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                    Spacer()
                                    Text(
                                        briefing.coverage.archivedCount > 0
                                            ? "\(briefing.coverage.total) active · \(briefing.coverage.archivedCount) archive"
                                            : "\(briefing.coverage.total) leagues tracked"
                                    )
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(DLTheme.muted)
                                }

                                // 1. Action Required Hero Section
                                actionRequiredSection(briefing)

                                // 1a. Opinion Catalysts / Review Queue (auto-scanned from drops, waivers, injuries, live stats)
                                if !briefing.opinionCatalysts.isEmpty {
                                    opinionCatalystsSection(briefing.opinionCatalysts)
                                }

                                // 1b. Live 15-min Yahoo Injury Watch (last 24h)
                                let recentInjuries = appState.injuryLog?.recentChanges(withinHours: 24) ?? []
                                if !recentInjuries.isEmpty {
                                    injuryWatchSection(recentInjuries)
                                }

                                // 2. Recent Waiver Outcomes
                                if !briefing.waiverOutcomes.isEmpty {
                                    waiverOutcomesSection(briefing.waiverOutcomes)
                                }

                                // 3. Newly Dropped Watchlist
                                if !briefing.newlyDropped.isEmpty {
                                    newlyDroppedSection(briefing.newlyDropped)
                                }

                                // 4. Advisories (collapsed by default)
                                if !briefing.advisories.isEmpty {
                                    advisoriesSection(briefing.advisories)
                                }

                                // 5. Coverage Gaps / Uncertainty (collapsed by default)
                                if !briefing.uncertainty.isEmpty {
                                    uncertaintySection(briefing.uncertainty)
                                }
                            }
                            .padding(.horizontal, 16)
                        } else if appState.isLoadingBriefing {
                            ProgressView("Loading 5-minute briefing…")
                                .tint(DLTheme.accent)
                                .foregroundStyle(DLTheme.muted)
                                .frame(maxWidth: .infinity, minHeight: 240)
                        } else {
                            emptyPlaceholder
                                .padding(.horizontal, 16)
                        }
                    }
                    .padding(.vertical, 12)
                }
                .refreshable {
                    await appState.refreshAll()
                }
            }
            .navigationTitle("Today")
            .navigationDestination(for: String.self) { leagueId in
                LeagueDetailView(leagueId: leagueId)
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    briefingDateMenu
                }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if let summary = appState.briefing?.textSummary, !summary.isEmpty {
                        ShareLink(item: summary) {
                            Image(systemName: "square.and.arrow.up")
                                .foregroundStyle(DLTheme.muted)
                        }
                        .accessibilityLabel("Share briefing text")

                        Button {
                            UIPasteboard.general.string = summary
                            DLHaptics.lightImpact()
                            copiedToast = true
                            Task {
                                try? await Task.sleep(for: .seconds(1.8))
                                copiedToast = false
                            }
                        } label: {
                            Image(systemName: copiedToast ? "checkmark" : "doc.on.doc")
                                .foregroundStyle(copiedToast ? DLTheme.positive : DLTheme.muted)
                        }
                        .accessibilityLabel("Copy briefing text")
                    }

                    Button {
                        appState.showingAccountSheet = true
                    } label: {
                        Image(systemName: "person.crop.circle")
                            .foregroundStyle(DLTheme.ink)
                    }
                }
            }
        }
    }

    // MARK: - Sections

    private var briefingDateMenu: some View {
        Menu {
            Button {
                Task { await appState.loadBriefing(date: "live") }
            } label: {
                Label("Live (Current)", systemImage: appState.selectedBriefingDate == "live" ? "checkmark" : "bolt.fill")
            }
            Button {
                Task {
                    let res = await appState.saveBriefingSnapshotNow()
                    if res.ok { DLHaptics.success() } else { DLHaptics.warning() }
                    snapshotToast = res.message
                    Task {
                        try? await Task.sleep(for: .seconds(3.0))
                        if snapshotToast == res.message { snapshotToast = nil }
                    }
                }
            } label: {
                Label("Save Snapshot Now", systemImage: "square.and.arrow.down")
            }
            if !appState.savedBriefings.isEmpty {
                Divider()
                ForEach(appState.savedBriefings) { entry in
                    Button {
                        Task { await appState.loadBriefing(date: entry.date) }
                    } label: {
                        let count = entry.actionCount ?? 0
                        let suffix = count > 0 ? " (\(count) action)" : " (clear)"
                        Label(
                            "\(entry.displayLabel)\(suffix)",
                            systemImage: appState.selectedBriefingDate == entry.date ? "checkmark" : (entry.slot == "night" || entry.date.hasSuffix(":night") ? "moon.stars" : "calendar")
                        )
                    }
                }
            }
        } label: {
            HStack(spacing: 4) {
                Image(systemName: "calendar.badge.clock")
                Text(
                    appState.selectedBriefingDate == "live"
                        ? "Live"
                        : SavedBriefingEntry(date: appState.selectedBriefingDate).displayLabel
                )
                .font(.caption.weight(.semibold))
            }
            .foregroundStyle(DLTheme.accent)
        }
    }

    @ViewBuilder
    private func actionRequiredSection(_ briefing: DailyBriefingResponse) -> some View {
        if briefing.actionItems.isEmpty {
            HStack(spacing: 12) {
                Image(systemName: "checkmark.shield.fill")
                    .font(.title2)
                    .foregroundStyle(DLTheme.positive)
                VStack(alignment: .leading, spacing: 2) {
                    Text("All Clear Across Verified Leagues")
                        .font(.headline)
                        .foregroundStyle(DLTheme.ink)
                    Text("No open slots, confirmed OUT starters, or unacknowledged commissioner changes.")
                        .font(.caption)
                        .foregroundStyle(DLTheme.muted)
                }
                Spacer()
            }
            .dlCard(borderColor: DLTheme.positive.opacity(0.45), backgroundColor: DLTheme.safeBg.opacity(0.22))
        } else {
            let grouped = groupedActions(briefing.actionItems)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Label("ACTION REQUIRED (\(briefing.actionItems.count))", systemImage: "exclamationmark.triangle.fill")
                        .font(.caption.weight(.heavy))
                        .foregroundStyle(DLTheme.actionOrange)
                    Spacer()
                }

                ForEach(grouped, id: \.leagueId) { group in
                    let liveLeague = appState.league(for: group.leagueId)
                    Button {
                        path.append(group.leagueId)
                    } label: {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack(spacing: 8) {
                                Text(group.leagueName)
                                    .font(.headline)
                                    .foregroundStyle(DLTheme.ink)
                                    .lineLimit(1)
                                if let sport = group.sport {
                                    SportBadge(sport: sport)
                                }
                                if let platform = liveLeague?.platform {
                                    MetaTagPill(text: platform.capitalized)
                                }
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.muted)
                            }

                            VStack(spacing: 8) {
                                ForEach(group.items) { item in
                                    let matchedDetail = liveLeague?.issues.first(where: {
                                        $0.code == item.code && $0.message == item.message
                                    })?.detail
                                    let urg = item.resolvedUrgency
                                    StructuredIssueRow(
                                        code: item.code,
                                        badgeTitle: item.badgeTitle,
                                        message: item.message,
                                        detail: matchedDetail,
                                        urgencyTier: urg.tier,
                                        urgencyLabel: urg.label,
                                        lockLabel: item.lockLabel
                                    )
                                }
                            }
                        }
                        .dlCard(borderColor: DLTheme.actionOrange.opacity(0.55))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func opinionCatalystsSection(_ items: [BriefingOpinionCatalyst]) -> some View {
        let excludedCount = items.filter(\.excluded).count

        return DisclosureGroup(isExpanded: $showCatalysts) {
            VStack(spacing: 8) {
                ForEach(items.prefix(12)) { item in
                    Button {
                        DLHaptics.selection()
                        appState.openOpinionReview(sport: item.sport, player: item.player)
                    } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(spacing: 6) {
                                Text(item.player)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                    .lineLimit(1)
                                Spacer(minLength: 4)
                                SportBadge(sport: item.sport)
                            }
                            HStack(spacing: 6) {
                                if item.excluded {
                                    MetaTagPill(text: "EXCLUDED", tint: DLTheme.danger)
                                } else if !item.stance.isEmpty {
                                    MetaTagPill(text: item.stance.uppercased(), tint: DLTheme.accent)
                                }
                                MetaTagPill(text: OpinionCatalystType.displayName(for: item.catalystType))
                                Spacer()
                            }
                            Text(item.summary)
                                .font(.caption)
                                .foregroundStyle(DLTheme.ink.opacity(0.9))
                                .fixedSize(horizontal: false, vertical: true)
                            HStack {
                                if !item.leagueName.isEmpty {
                                    Text(item.leagueName)
                                        .font(.caption2)
                                        .foregroundStyle(DLTheme.muted)
                                }
                                Spacer()
                                Text("Review in Opinions ›")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(DLTheme.accent)
                            }
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        } label: {
            HStack(spacing: 8) {
                Label("Opinion Catalysts (\(items.count))", systemImage: "bolt.badge.clock.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                if excludedCount > 0 {
                    MetaTagPill(text: "\(excludedCount) excluded", tint: DLTheme.danger)
                }
            }
        }
        .tint(DLTheme.muted)
        .dlCard(borderColor: excludedCount > 0 ? DLTheme.actionOrange.opacity(0.5) : DLTheme.border)
    }

    private func injuryWatchSection(_ changes: [InjuryChangeRecord]) -> some View {
        let sportsPresent = Array(Set(changes.map { $0.sport.lowercased() }.filter { !$0.isEmpty })).sorted()
        let filtered = injurySportFilter == "all"
            ? changes
            : changes.filter { $0.sport.lowercased() == injurySportFilter }
        let ruledOutCount = filtered.filter { $0.severity == .ruledOut }.count

        return DisclosureGroup(isExpanded: $showInjuryWatch) {
            VStack(alignment: .leading, spacing: 8) {
                if sportsPresent.count > 1 {
                    HStack(spacing: 6) {
                        ForEach(["all"] + sportsPresent, id: \.self) { sp in
                            let selected = injurySportFilter == sp
                            Button {
                                DLHaptics.selection()
                                injurySportFilter = sp
                            } label: {
                                Text(sp == "all" ? "All" : sp.uppercased())
                                    .font(.caption2.weight(.bold))
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 4)
                                    .background(Capsule().fill(selected ? DLTheme.accent : DLTheme.surfaceElevated))
                                    .foregroundStyle(selected ? .white : DLTheme.muted)
                            }
                            .buttonStyle(.plain)
                        }
                        Spacer()
                    }
                }

                ForEach(filtered.prefix(12)) { ch in
                    Button {
                        DLHaptics.selection()
                        appState.openOpinionReview(sport: ch.sport, player: ch.player)
                    } label: {
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: 3) {
                                HStack(spacing: 6) {
                                    Text(ch.player)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(DLTheme.ink)
                                    if !ch.team.isEmpty {
                                        Text(ch.team)
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(DLTheme.muted)
                                    }
                                    SportBadge(sport: ch.sport)
                                }
                                HStack(spacing: 5) {
                                    Text(ch.fromDisplay)
                                        .font(.caption2.weight(.bold))
                                        .foregroundStyle(DLTheme.muted)
                                    Image(systemName: "arrow.right")
                                        .font(.system(size: 9, weight: .bold))
                                        .foregroundStyle(DLTheme.muted)
                                    Text(ch.toDisplay)
                                        .font(.caption2.weight(.heavy))
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 1)
                                        .background(Capsule().fill(injurySeverityColor(ch.severity).opacity(0.22)))
                                        .foregroundStyle(injurySeverityColor(ch.severity))
                                    if let note = ch.toNote, !note.isEmpty {
                                        Text("· \(note)")
                                            .font(.caption2)
                                            .foregroundStyle(DLTheme.muted)
                                            .lineLimit(1)
                                    }
                                }
                            }
                            Spacer(minLength: 4)
                            VStack(alignment: .trailing, spacing: 2) {
                                Text(DLTimeFormat.relativeOrShort(ms: ch.seenAt))
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                                Text("Opinion ›")
                                    .font(.system(size: 9, weight: .semibold))
                                    .foregroundStyle(DLTheme.accent)
                            }
                        }
                        .padding(10)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        } label: {
            HStack(spacing: 8) {
                Label("Injury Watch 24h (\(filtered.count))", systemImage: "cross.case.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                if ruledOutCount > 0 {
                    MetaTagPill(text: "\(ruledOutCount) OUT", tint: DLTheme.danger)
                }
            }
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private func injurySeverityColor(_ severity: InjuryChangeRecord.Severity) -> Color {
        switch severity {
        case .ruledOut: return DLTheme.danger
        case .questionable: return DLTheme.warning
        case .cleared: return DLTheme.positive
        }
    }

    private func waiverOutcomesSection(_ items: [BriefingWaiverOutcome]) -> some View {
        DisclosureGroup(isExpanded: $showWaivers) {
            VStack(spacing: 8) {
                ForEach(items.prefix(12)) { w in
                    Button {
                        path.append(w.leagueId)
                    } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(spacing: 6) {
                                Text(w.leagueName)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.muted)
                                if w.mine {
                                    Text("YOU")
                                        .font(.system(size: 9, weight: .black))
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 2)
                                        .background(Capsule().fill(DLTheme.accent))
                                        .foregroundStyle(.white)
                                }
                                if let bid = w.faabBid {
                                    MetaTagPill(text: "$\(Int(bid))", tint: DLTheme.warning)
                                }
                                Spacer()
                                if let sport = w.sport {
                                    SportBadge(sport: sport)
                                }
                            }
                            HStack(spacing: 6) {
                                Text("+" + (w.added.map(\.name).joined(separator: ", ").isEmpty ? "none" : w.added.map(\.name).joined(separator: ", ")))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(DLTheme.positive)
                                if !w.dropped.isEmpty {
                                    Text("/ -" + w.dropped.map(\.name).joined(separator: ", "))
                                        .font(.footnote)
                                        .foregroundStyle(DLTheme.muted)
                                }
                            }
                            .lineLimit(2)
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        } label: {
            Label("Recent Waivers (\(items.count))", systemImage: "arrow.left.arrow.right.circle.fill")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DLTheme.ink)
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private func newlyDroppedSection(_ items: [BriefingDroppedPlayer]) -> some View {
        DisclosureGroup(isExpanded: $showDropped) {
            VStack(spacing: 8) {
                ForEach(items.prefix(12)) { d in
                    Button {
                        path.append(d.leagueId)
                    } label: {
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(d.name)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(DLTheme.ink)
                                    if let pos = d.pos, !pos.isEmpty {
                                        MetaTagPill(text: pos, tint: DLTheme.ink)
                                    }
                                    if let team = d.team, !team.isEmpty {
                                        Text(team)
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(DLTheme.muted)
                                    }
                                }
                                HStack(spacing: 6) {
                                    Text(d.leagueName)
                                        .font(.caption)
                                        .foregroundStyle(DLTheme.muted)
                                    if let label = d.clearLabel, !label.isEmpty {
                                        MetaTagPill(
                                            text: label,
                                            tint: (d.waiverLocked == true) ? DLTheme.warning : DLTheme.positive
                                        )
                                    }
                                }
                            }
                            Spacer()
                            if let sport = d.sport {
                                SportBadge(sport: sport)
                            }
                        }
                        .padding(10)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        } label: {
            Label("Newly Dropped Watchlist (\(items.count))", systemImage: "eye.circle.fill")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DLTheme.ink)
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private func advisoriesSection(_ items: [BriefingAdvisory]) -> some View {
        DisclosureGroup(isExpanded: $showAdvisories) {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(items) { adv in
                    Button {
                        path.append(adv.leagueId)
                    } label: {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(adv.leagueName)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DLTheme.warning)
                            Text(adv.message)
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        } label: {
            Label("Quiet Advisories (\(items.count))", systemImage: "info.circle.fill")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DLTheme.muted)
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private func uncertaintySection(_ items: [BriefingUncertainty]) -> some View {
        DisclosureGroup(isExpanded: $showUncertainty) {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(items) { u in
                    Button {
                        path.append(u.leagueId)
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(u.leagueName)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                Spacer()
                                CoverageStatusPill(status: u.status, compact: true)
                            }
                            Text(u.reasons.first ?? "Check coverage details.")
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 8)
        } label: {
            Label("Coverage Gaps (\(items.count))", systemImage: "shield.slash.fill")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DLTheme.muted)
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private var emptyPlaceholder: some View {
        VStack(spacing: 10) {
            Image(systemName: "tray")
                .font(.title2)
                .foregroundStyle(DLTheme.muted)
            Text("Pull down to load today's briefing.")
                .font(.subheadline)
                .foregroundStyle(DLTheme.muted)
        }
        .frame(maxWidth: .infinity, minHeight: 160)
        .dlCard()
    }

    private struct ActionGroup {
        let leagueId: String
        let leagueName: String
        let sport: String?
        let items: [BriefingActionItem]
    }

    private func groupedActions(_ items: [BriefingActionItem]) -> [ActionGroup] {
        let sorted = items.sorted { lhs, rhs in
            let l = lhs.resolvedUrgency
            let r = rhs.resolvedUrgency
            if l.tier != r.tier { return l.tier < r.tier }
            return lhs.leagueName.localizedCaseInsensitiveCompare(rhs.leagueName) == .orderedAscending
        }
        var order: [String] = []
        var map: [String: [BriefingActionItem]] = [:]
        for item in sorted {
            if map[item.leagueId] == nil { order.append(item.leagueId) }
            map[item.leagueId, default: []].append(item)
        }
        return order.compactMap { id in
            guard let list = map[id], let first = list.first else { return nil }
            return ActionGroup(leagueId: id, leagueName: first.leagueName, sport: first.sport, items: list)
        }
    }
}
