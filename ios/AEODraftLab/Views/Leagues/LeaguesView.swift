import SwiftUI

/// Screen 2: Leagues — Urgency-sorted Safety & Coverage ledger across all tracked leagues.
struct LeaguesView: View {
    @Environment(AppState.self) private var appState
    @State private var path = NavigationPath()

    private let sports = ["all", "nba", "nhl", "nfl"]

    var body: some View {
        NavigationStack(path: $path) {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        if appState.auth.isDemoMode {
                            DemoPreviewBanner {
                                Task {
                                    await appState.auth.signOut()
                                    appState.clearSessionState()
                                }
                            }
                            .padding(.horizontal, 16)
                        } else if appState.isShowingCachedCoverage {
                            CachedDataBanner(
                                savedAt: appState.cachedCoverageSavedAt,
                                isRefreshing: appState.isLoadingCoverage
                            )
                            .padding(.horizontal, 16)
                        }

                        if let err = appState.coverageError {
                            InlineErrorBanner(message: err) {
                                Task { await appState.loadCoverage() }
                            }
                            .padding(.horizontal, 16)
                        }

                        // Filter Chips
                        filterBar

                        if let summary = appState.coverageSummary {
                            HStack {
                                Text("\(appState.sortedLeagues.count) of \(summary.total) league(s)")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                Spacer()
                                if !appState.flaggedLeagueIds.isEmpty {
                                    Button {
                                        Task { await appState.recheckAllFlaggedLeagues() }
                                    } label: {
                                        HStack(spacing: 4) {
                                            if appState.isBatchCheckingFlagged {
                                                ProgressView()
                                                    .controlSize(.mini)
                                                    .tint(DLTheme.accent)
                                            } else {
                                                Image(systemName: "bolt.shield.fill")
                                                    .font(.caption2)
                                            }
                                            Text(
                                                appState.isBatchCheckingFlagged
                                                    ? (appState.batchCheckProgress ?? "Checking…")
                                                    : "Re-check Flagged (\(appState.flaggedLeagueIds.count))"
                                            )
                                            .font(.caption2.weight(.semibold))
                                        }
                                        .padding(.horizontal, 9)
                                        .padding(.vertical, 4)
                                        .background(Capsule().fill(DLTheme.surfaceElevated))
                                        .overlay(Capsule().strokeBorder(DLTheme.accent.opacity(0.6), lineWidth: 1))
                                        .foregroundStyle(DLTheme.accent)
                                    }
                                    .disabled(appState.isBatchCheckingFlagged)
                                } else {
                                    Text("Updated \(DLTimeFormat.relativeOrShort(ms: summary.generatedAt))")
                                        .font(.caption)
                                        .foregroundStyle(DLTheme.muted)
                                }
                            }
                            .padding(.horizontal, 16)

                            if appState.sortedLeagues.isEmpty {
                                VStack(spacing: 8) {
                                    Text("No leagues match this filter.")
                                        .font(.subheadline)
                                        .foregroundStyle(DLTheme.muted)
                                    Button("Clear Filters") {
                                        appState.statusFilter = nil
                                        appState.sportFilter = "all"
                                        appState.platformFilter = "all"
                                        appState.hideArchivedLeagues = false
                                    }
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.accent)
                                }
                                .frame(maxWidth: .infinity, minHeight: 120)
                                .dlCard()
                                .padding(.horizontal, 16)
                            } else {
                                LazyVStack(spacing: 12) {
                                    ForEach(appState.sortedLeagues) { entry in
                                        leagueCard(entry)
                                    }
                                }
                                .padding(.horizontal, 16)
                            }
                        } else if appState.isLoadingCoverage {
                            ProgressView("Loading league coverage…")
                                .tint(DLTheme.accent)
                                .foregroundStyle(DLTheme.muted)
                                .frame(maxWidth: .infinity, minHeight: 220)
                        }
                    }
                    .padding(.vertical, 12)
                }
                .refreshable {
                    await appState.loadCoverage()
                }
            }
            .navigationTitle("Leagues")
            .searchable(
                text: Binding(
                    get: { appState.leagueSearchText },
                    set: { appState.leagueSearchText = $0 }
                ),
                placement: .navigationBarDrawer(displayMode: .automatic),
                prompt: "Search leagues, sport, or platform"
            )
            .navigationDestination(for: String.self) { leagueId in
                LeagueDetailView(leagueId: leagueId)
            }
            .onAppear {
                if let leagueId = appState.pendingDeepLinkLeagueId {
                    appState.pendingDeepLinkLeagueId = nil
                    path.append(leagueId)
                }
            }
            .onChange(of: appState.pendingDeepLinkLeagueId) { _, newValue in
                if let leagueId = newValue {
                    appState.pendingDeepLinkLeagueId = nil
                    path.append(leagueId)
                }
            }
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        Task { await appState.loadCoverage() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                            .foregroundStyle(DLTheme.muted)
                    }
                    .disabled(appState.isLoadingCoverage)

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

    private var filterBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(sports, id: \.self) { sport in
                    let selected = appState.sportFilter == sport
                    Button {
                        DLHaptics.selection()
                        appState.sportFilter = sport
                    } label: {
                        Text(sport == "all" ? "All Sports" : sport.uppercased())
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(Capsule().fill(selected ? DLTheme.accent : DLTheme.surface))
                            .overlay(Capsule().strokeBorder(selected ? DLTheme.accent : DLTheme.border, lineWidth: 1))
                            .foregroundStyle(selected ? .white : DLTheme.muted)
                    }
                    .buttonStyle(.plain)
                }

                if appState.availablePlatforms.count > 1 {
                    Divider()
                        .frame(height: 18)
                        .overlay(DLTheme.border)

                    ForEach(appState.availablePlatforms, id: \.self) { plat in
                        let selected = appState.platformFilter == plat
                        Button {
                            DLHaptics.selection()
                            appState.platformFilter = selected ? "all" : plat
                        } label: {
                            Text(plat.capitalized)
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 7)
                                .background(Capsule().fill(selected ? DLTheme.accent : DLTheme.surface))
                                .overlay(Capsule().strokeBorder(selected ? DLTheme.accent : DLTheme.border, lineWidth: 1))
                                .foregroundStyle(selected ? .white : DLTheme.muted)
                        }
                        .buttonStyle(.plain)
                    }
                }

                if appState.hasArchivedLeagues {
                    Divider()
                        .frame(height: 18)
                        .overlay(DLTheme.border)

                    Button {
                        DLHaptics.selection()
                        appState.hideArchivedLeagues.toggle()
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: appState.hideArchivedLeagues ? "eye.slash.fill" : "archivebox")
                                .font(.caption2)
                            Text(appState.hideArchivedLeagues ? "Archived Hidden" : "Hide Archived")
                                .font(.caption.weight(.semibold))
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .background(Capsule().fill(appState.hideArchivedLeagues ? DLTheme.accent.opacity(0.22) : DLTheme.surface))
                        .overlay(Capsule().strokeBorder(appState.hideArchivedLeagues ? DLTheme.accent : DLTheme.border, lineWidth: 1))
                        .foregroundStyle(appState.hideArchivedLeagues ? DLTheme.accent : DLTheme.muted)
                    }
                    .buttonStyle(.plain)
                }

                Divider()
                    .frame(height: 18)
                    .overlay(DLTheme.border)

                ForEach(CoverageStatus.allCases) { status in
                    let selected = appState.statusFilter == status
                    Button {
                        DLHaptics.selection()
                        appState.statusFilter = selected ? nil : status
                    } label: {
                        HStack(spacing: 5) {
                            Circle().fill(status.accentColor).frame(width: 6, height: 6)
                            Text(status.shortLabel)
                                .font(.caption.weight(.semibold))
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .background(Capsule().fill(selected ? status.badgeBackground : DLTheme.surface))
                        .overlay(Capsule().strokeBorder(selected ? status.accentColor : DLTheme.border, lineWidth: 1))
                        .foregroundStyle(selected ? status.badgeForeground : DLTheme.muted)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
        }
    }

    private func leagueCard(_ entry: CoverageLeagueEntry) -> some View {
        let isChecking = appState.checkingLeagueIds.contains(entry.leagueId)

        return Button {
            path.append(entry.leagueId)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: 8) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(entry.leagueName)
                                .font(.headline)
                                .foregroundStyle(DLTheme.ink)
                                .lineLimit(1)
                            if entry.pilot {
                                MetaTagPill(text: "Pilot", tint: DLTheme.accent)
                            }
                            if entry.isArchiveOnly {
                                MetaTagPill(text: "Archive", tint: DLTheme.muted)
                            }
                        }
                        HStack(spacing: 6) {
                            SportBadge(sport: entry.sport)
                            MetaTagPill(text: entry.platform.capitalized)
                            if !entry.format.isEmpty {
                                Text(entry.format)
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                                    .lineLimit(1)
                            }
                        }
                    }
                    Spacer(minLength: 6)
                    CoverageStatusPill(status: entry.status, compact: true)
                }

                HStack(spacing: 6) {
                    Text(entry.oneLineSummary)
                        .font(.caption)
                        .foregroundStyle(entry.status == .actionRequired ? DLTheme.actionFg : DLTheme.muted)
                        .lineLimit(2)
                    Spacer(minLength: 8)
                    if isChecking {
                        ProgressView()
                            .controlSize(.small)
                            .tint(DLTheme.accent)
                    } else {
                        Text(DLTimeFormat.relativeOrShort(ms: entry.lastSuccessfulReadAt))
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                    }
                }
            }
            .dlCard(
                borderColor: entry.isArchiveOnly
                    ? DLTheme.border.opacity(0.6)
                    : (entry.status == .actionRequired
                        ? DLTheme.actionOrange.opacity(0.6)
                        : (entry.status == .error ? DLTheme.danger.opacity(0.6) : DLTheme.border))
            )
            .opacity(entry.isArchiveOnly ? 0.72 : 1.0)
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button {
                Task { await appState.runLiveCheck(leagueId: entry.leagueId) }
            } label: {
                Label("Run Live Check", systemImage: "bolt.shield")
            }
            if (entry.settings?.unacknowledgedChangeCount ?? 0) > 0 {
                Button {
                    Task { _ = await appState.acknowledgeSettings(leagueId: entry.leagueId) }
                } label: {
                    Label("Acknowledge Setting Change", systemImage: "checkmark.circle")
                }
            }
            Button {
                Task {
                    let lm = entry.lineupMode
                    _ = await appState.saveLineupMode(
                        leagueId: entry.leagueId,
                        efficiencyMode: lm?.efficiencyMode ?? false,
                        ignoreIdleSwaps: lm?.ignoreIdleSwaps ?? entry.isRoto,
                        intentionalBench: lm?.intentionalBench ?? [],
                        note: lm?.note ?? "Updated from iOS context menu",
                        archiveOnly: !entry.isArchiveOnly
                    )
                    DLHaptics.success()
                }
            } label: {
                Label(
                    entry.isArchiveOnly ? "Unarchive League" : "Mark Archive-Only",
                    systemImage: entry.isArchiveOnly ? "tray.and.arrow.up" : "archivebox"
                )
            }
            if let webURL = webLeagueURL(for: entry) {
                Link(destination: webURL) {
                    Label("Open in Web App", systemImage: "safari")
                }
            }
        }
    }

    private func webLeagueURL(for entry: CoverageLeagueEntry) -> URL? {
        var comps = URLComponents(url: appState.auth.baseURL, resolvingAgainstBaseURL: false)
        comps?.queryItems = [URLQueryItem(name: "league", value: entry.leagueId)]
        comps?.fragment = entry.isRoto ? "inseason/roto" : "inseason/coverage"
        return comps?.url
    }
}
