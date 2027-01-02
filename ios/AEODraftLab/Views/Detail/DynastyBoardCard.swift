import SwiftUI

/// Entry card shown on Sleeper NFL leagues inside `LeagueDetailView` that loads
/// `GET /api/dynasty/board` and opens the interactive Dynasty Values & Trade Check sheet.
struct DynastyBoardCard: View {
    let leagueId: String
    let leagueName: String
    let board: DynastyBoardResponse?
    let isLoading: Bool
    let note: String?
    let onLoad: () -> Void
    let onAdjustSaved: ([String: Int]) -> Void

    @State private var showBoardSheet = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Label("Dynasty Values & Trade Check", systemImage: "scale.3d")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                Spacer()
                if isLoading {
                    ProgressView().controlSize(.small).tint(DLTheme.accent)
                } else if let board {
                    MetaTagPill(text: board.league.settings.shortSummary, tint: DLTheme.accent)
                }
            }

            if let board {
                let sh = board.resolvedShares
                let mPct = Int((sh.market * 100).rounded())
                let sPct = Int((sh.stats * 100).rounded())
                let ePct = Int((sh.expert * 100).rounded())
                let expertName = board.expert?.source ?? "DynastyProcess"
                let blendDesc = ePct > 0
                    ? "\(mPct)% market / \(sPct)% stats / \(ePct)% \(expertName)"
                    : "\(mPct)% market / \(sPct)% stats"
                Text("Market (\(board.market.source)) beside Mine (\(blendDesc) + outlook & your personal % adjustments).")
                    .font(.caption)
                    .foregroundStyle(DLTheme.muted)
                    .fixedSize(horizontal: false, vertical: true)

                if let firstTeam = board.teams.first {
                    let topPlayers = firstTeam.players
                        .compactMap { id -> (String, DynastyPlayer, Double)? in
                            guard let p = board.players[id],
                                  let m = DynastyTradeMath.mineValue(player: p, playerId: id, outlook: .neutral, adjust: board.adjust)
                            else { return nil }
                            return (id, p, m)
                        }
                        .sorted { $0.2 > $1.2 }
                        .prefix(3)

                    if !topPlayers.isEmpty {
                        VStack(spacing: 5) {
                            ForEach(Array(topPlayers), id: \.0) { item in
                                let gap = DynastyTradeMath.gap(player: item.1, playerId: item.0, outlook: .neutral, adjust: board.adjust)
                                HStack(spacing: 6) {
                                    Text(item.1.name)
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(DLTheme.ink)
                                        .lineLimit(1)
                                    MetaTagPill(text: item.1.pos)
                                    if firstTeam.isTaxi(item.0) {
                                        MetaTagPill(text: "TAXI", tint: DLTheme.accent)
                                    }
                                    Spacer()
                                    Text("Mkt \(formatVal(item.1.market))")
                                        .font(.caption2.monospacedDigit())
                                        .foregroundStyle(DLTheme.muted)
                                    Text("Mine \(formatVal(item.2))")
                                        .font(.caption.weight(.bold).monospacedDigit())
                                        .foregroundStyle(DLTheme.ink)
                                    if let gap {
                                        Text(formatSigned(gap))
                                            .font(.caption2.weight(.bold).monospacedDigit())
                                            .foregroundStyle(gap >= 0 ? DLTheme.positive : DLTheme.danger)
                                    }
                                }
                                .padding(.horizontal, 8)
                                .padding(.vertical, 6)
                                .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            }
                        }
                    }
                }

                Button {
                    DLHaptics.selection()
                    showBoardSheet = true
                } label: {
                    Label("Open Full Board & Trade Check", systemImage: "arrow.left.arrow.right.circle.fill")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.accent))
                        .foregroundStyle(.white)
                }
                .buttonStyle(.plain)
            } else if !isLoading {
                Text(note ?? "Compare FantasyCalc Market vs. Mine values across all rosters and check uneven packages.")
                    .font(.caption)
                    .foregroundStyle(DLTheme.muted)
                    .fixedSize(horizontal: false, vertical: true)

                Button {
                    DLHaptics.selection()
                    onLoad()
                } label: {
                    Label("Load Dynasty Values", systemImage: "scale.3d")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.accent.opacity(0.6), lineWidth: 1))
                        .foregroundStyle(DLTheme.accent)
                }
                .buttonStyle(.plain)
            }
        }
        .dlCard()
        .sheet(isPresented: $showBoardSheet) {
            if let board {
                DynastyBoardSheet(board: board, onAdjustSaved: onAdjustSaved)
                    .preferredColorScheme(.dark)
            }
        }
    }

    private func formatVal(_ v: Double?) -> String {
        guard let v else { return "—" }
        return Int(v.rounded()).formatted()
    }

    private func formatSigned(_ v: Double) -> String {
        let n = Int(v.rounded())
        return n > 0 ? "+\(n.formatted())" : n.formatted()
    }
}

/// Interactive full-board Dynasty Values & Trade Check sheet mirroring `public/dynasty-ui.js`.
struct DynastyBoardSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let board: DynastyBoardResponse
    let onAdjustSaved: ([String: Int]) -> Void

    @State private var myRosterId: Int
    @State private var outlooksByRoster: [Int: DynastyOutlook] = [:]
    @State private var scopeRosterId: Int? = nil // nil = My Team, -1 = All Teams, >0 = specific team
    @State private var posFilter: String = "ALL"
    @State private var sortMode: SortMode = .mine
    @State private var searchText = ""
    @State private var adjustMap: [String: Int]
    @State private var tradeItems: [TradeAssetRef] = []
    @State private var statusNote: String?

    private var hasTaxiSupport: Bool {
        board.league.taxiSlots > 0 || board.teams.contains(where: { !$0.taxi.isEmpty })
    }

    private var positions: [String] {
        hasTaxiSupport ? ["ALL", "QB", "RB", "WR", "TE", "TAXI", "PICKS"] : ["ALL", "QB", "RB", "WR", "TE", "PICKS"]
    }
    private let adjustChoices = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50]

    enum SortMode: String, CaseIterable, Identifiable {
        case mine = "Mine"
        case market = "Market"
        case highGap = "High Gap"
        case lowGap = "Low Gap"
        var id: String { rawValue }
    }

    struct PlayerRow: Identifiable {
        let id: String
        let team: DynastyTeam
        let player: DynastyPlayer
    }

    struct TradeAssetRef: Hashable, Identifiable {
        var id: String { "\(ownerRosterId)|\(assetKey)" }
        let assetKey: String
        let ownerRosterId: Int
        let isPick: Bool
    }

    init(board: DynastyBoardResponse, onAdjustSaved: @escaping ([String: Int]) -> Void) {
        self.board = board
        self.onAdjustSaved = onAdjustSaved
        _myRosterId = State(initialValue: board.teams.first?.rosterId ?? 1)
        _adjustMap = State(initialValue: board.adjust)
    }

    private func outlook(for rosterId: Int) -> DynastyOutlook {
        outlooksByRoster[rosterId] ?? .neutral
    }

    private var myTeam: DynastyTeam? {
        board.teams.first(where: { $0.rosterId == myRosterId }) ?? board.teams.first
    }

    private var activePartnerRosterId: Int? {
        tradeItems.first(where: { $0.ownerRosterId != myRosterId })?.ownerRosterId
    }

    private var scopedTeams: [DynastyTeam] {
        if scopeRosterId == -1 { return board.teams }
        if let rid = scopeRosterId, let t = board.teams.first(where: { $0.rosterId == rid }) {
            return [t]
        }
        return myTeam.map { [$0] } ?? board.teams
    }

    private var filteredPlayerRows: [PlayerRow] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let meOutlook = outlook(for: myRosterId)
        let rows: [PlayerRow] = scopedTeams.flatMap { team in
            team.players.compactMap { id -> PlayerRow? in
                guard let player = board.players[id] else { return nil }
                if posFilter == "TAXI" {
                    if !team.isTaxi(id) { return nil }
                } else if posFilter != "ALL" && posFilter != "PICKS" && player.pos.uppercased() != posFilter {
                    return nil
                }
                if !q.isEmpty {
                    let hay = "\(player.name) \(player.pos) \(team.name)".lowercased()
                    if !hay.contains(q) { return nil }
                }
                return PlayerRow(id: id, team: team, player: player)
            }
        }
        return rows.sorted { lhs, rhs in
            let lVal = sortMetric(lhs.id, lhs.player, outlook: meOutlook)
            let rVal = sortMetric(rhs.id, rhs.player, outlook: meOutlook)
            if lVal != rVal { return lVal > rVal }
            return lhs.player.name.localizedCaseInsensitiveCompare(rhs.player.name) == .orderedAscending
        }
    }

    private func sortMetric(_ id: String, _ p: DynastyPlayer, outlook: DynastyOutlook) -> Double {
        switch sortMode {
        case .mine:
            return DynastyTradeMath.mineValue(player: p, playerId: id, outlook: outlook, adjust: adjustMap) ?? -1
        case .market:
            return p.market ?? -1
        case .highGap:
            return DynastyTradeMath.gap(player: p, playerId: id, outlook: outlook, adjust: adjustMap) ?? -1e9
        case .lowGap:
            return -(DynastyTradeMath.gap(player: p, playerId: id, outlook: outlook, adjust: adjustMap) ?? 1e9)
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        controlsHeader

                        if let statusNote {
                            Text(statusNote)
                                .font(.caption)
                                .foregroundStyle(DLTheme.warning)
                                .padding(.horizontal, 4)
                        }

                        if !tradeItems.isEmpty {
                            tradeCheckTray
                        }

                        filterAndSortBar

                        if posFilter == "PICKS" {
                            picksSection
                        } else {
                            playersSection
                            if posFilter != "TAXI" && hasTaxiSupport {
                                taxiSquadSection
                            }
                        }

                        methodologyFooter
                    }
                    .padding(16)
                }
            }
            .navigationTitle(board.league.name.isEmpty ? "Dynasty Values" : board.league.name)
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $searchText, prompt: "Search player or team")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }

    // MARK: - Controls Header

    private var controlsHeader: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Menu {
                    ForEach(board.teams) { team in
                        Button {
                            DLHaptics.selection()
                            myRosterId = team.rosterId
                            tradeItems = []
                        } label: {
                            Label(team.name, systemImage: team.rosterId == myRosterId ? "checkmark" : "person")
                        }
                    }
                } label: {
                    HStack(spacing: 5) {
                        Text("My Team:")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                        Text(myTeam?.name ?? "Select")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(DLTheme.ink)
                            .lineLimit(1)
                        Image(systemName: "chevron.down")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(DLTheme.accent)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Capsule().fill(DLTheme.surfaceElevated))
                }

                Spacer()

                Menu {
                    Button("My Team") { scopeRosterId = nil }
                    Button("All Teams (\(board.teams.count))") { scopeRosterId = -1 }
                    Divider()
                    ForEach(board.teams.filter { $0.rosterId != myRosterId }) { team in
                        Button(team.name) { scopeRosterId = team.rosterId }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(scopeLabel)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DLTheme.accent)
                            .lineLimit(1)
                        Image(systemName: "line.3.horizontal.decrease.circle")
                            .font(.caption)
                            .foregroundStyle(DLTheme.accent)
                    }
                }
            }

            Picker("My Outlook", selection: Binding(
                get: { outlook(for: myRosterId) },
                set: {
                    DLHaptics.selection()
                    outlooksByRoster[myRosterId] = $0
                }
            )) {
                ForEach(DynastyOutlook.allCases) { o in
                    Text(o.label).tag(o)
                }
            }
            .pickerStyle(.segmented)
        }
        .dlCard()
    }

    private var scopeLabel: String {
        if scopeRosterId == -1 { return "All Teams" }
        if let rid = scopeRosterId, let t = board.teams.first(where: { $0.rosterId == rid }) {
            return t.name
        }
        return "My Team"
    }

    // MARK: - Live Trade Check Tray

    private var tradeCheckTray: some View {
        let give = tradeItems.filter { $0.ownerRosterId == myRosterId }
        let receive = tradeItems.filter { $0.ownerRosterId != myRosterId }
        let partnerId = activePartnerRosterId
        let partnerTeam = partnerId.flatMap { id in board.teams.first(where: { $0.rosterId == id }) }

        let giveMarket = give.map { assetMarket($0) ?? 0 }
        let recMarket = receive.map { assetMarket($0) ?? 0 }
        let myGiveMine = give.map { assetMine($0, viewer: myRosterId) ?? 0 }
        let myRecMine = receive.map { assetMine($0, viewer: myRosterId) ?? 0 }

        let netMkt = DynastyTradeMath.netTrade(incoming: recMarket, outgoing: giveMarket)
        let netMine = DynastyTradeMath.netTrade(incoming: myRecMine, outgoing: myGiveMine)

        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Trade Check", systemImage: "arrow.left.arrow.right")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                Spacer()
                Button("Clear") {
                    DLHaptics.selection()
                    tradeItems = []
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(DLTheme.danger)
                .buttonStyle(.plain)
            }

            HStack(alignment: .top, spacing: 10) {
                tradeSideColumn(title: "YOU GIVE", tint: DLTheme.muted, items: give)
                tradeSideColumn(title: "YOU GET", tint: DLTheme.positive, items: receive)
            }

            if let partnerTeam, let pid = partnerId {
                Divider().overlay(DLTheme.border)

                HStack {
                    Text("\(partnerTeam.name) outlook:")
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                    Spacer()
                    Picker("Partner Outlook", selection: Binding(
                        get: { outlook(for: pid) },
                        set: { outlooksByRoster[pid] = $0 }
                    )) {
                        ForEach(DynastyOutlook.allCases) { o in
                            Text(o.label).tag(o)
                        }
                    }
                    .pickerStyle(.menu)
                    .tint(DLTheme.accent)
                }

                let pGiveMine = receive.map { assetMine($0, viewer: pid) ?? 0 }
                let pRecMine = give.map { assetMine($0, viewer: pid) ?? 0 }
                let pNetMine = DynastyTradeMath.netTrade(incoming: pRecMine, outgoing: pGiveMine)
                let pNetMkt = DynastyTradeMath.netTrade(incoming: giveMarket, outgoing: recMarket)

                VStack(alignment: .leading, spacing: 4) {
                    netLine(label: "Net for you", market: netMkt, mine: netMine, outlook: outlook(for: myRosterId))
                    netLine(label: "Net for \(partnerTeam.name)", market: pNetMkt, mine: pNetMine, outlook: outlook(for: pid))
                }

                if give.count != receive.count {
                    Text("Uneven package: extra pieces count only above \(Int(DynastyTradeMath.spotValue)) pts for the roster spot taken.")
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                }
            } else {
                Text("Switch scope to All Teams or a partner team and tap + on assets to compare a trade.")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
            }
        }
        .dlCard(borderColor: DLTheme.accent.opacity(0.55))
    }

    private func tradeSideColumn(title: String, tint: Color, items: [TradeAssetRef]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(tint)
            if items.isEmpty {
                Text("Nothing selected")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
            } else {
                ForEach(items) { item in
                    HStack(spacing: 4) {
                        Text(assetLabel(item))
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(DLTheme.ink)
                            .lineLimit(1)
                        Spacer(minLength: 2)
                        Text(formatVal(assetMine(item, viewer: myRosterId)))
                            .font(.caption2.monospacedDigit())
                            .foregroundStyle(DLTheme.muted)
                    }
                    .padding(.horizontal, 6)
                    .padding(.vertical, 4)
                    .background(RoundedRectangle(cornerRadius: 6).fill(DLTheme.surfaceElevated))
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func netLine(label: String, market: (adjusted: Double, plain: Double), mine: (adjusted: Double, plain: Double), outlook: DynastyOutlook) -> some View {
        HStack(spacing: 6) {
            Text("\(label):")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(DLTheme.muted)
            Text("Mkt \(formatSigned(market.adjusted))")
                .font(.caption2.weight(.bold).monospacedDigit())
                .foregroundStyle(market.adjusted >= 0 ? DLTheme.positive : DLTheme.danger)
            Text("· Mine \(formatSigned(mine.adjusted))")
                .font(.caption2.weight(.bold).monospacedDigit())
                .foregroundStyle(mine.adjusted >= 0 ? DLTheme.positive : DLTheme.danger)
            if Int(mine.adjusted.rounded()) != Int(mine.plain.rounded()) {
                Text("(plain \(formatSigned(mine.plain)))")
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(DLTheme.muted)
            }
            Spacer(minLength: 0)
        }
    }

    // MARK: - Filter & Sort Bar

    private var filterAndSortBar: some View {
        VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(positions, id: \.self) { pos in
                        let selected = posFilter == pos
                        Button {
                            DLHaptics.selection()
                            posFilter = pos
                        } label: {
                            Text(pos)
                                .font(.caption2.weight(.bold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(Capsule().fill(selected ? DLTheme.accent : DLTheme.surface))
                                .overlay(Capsule().strokeBorder(selected ? DLTheme.accent : DLTheme.border, lineWidth: 1))
                                .foregroundStyle(selected ? .white : DLTheme.muted)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }

            if posFilter != "PICKS" {
                HStack {
                    Text("\(filteredPlayerRows.count) players")
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                    Spacer()
                    Picker("Sort", selection: $sortMode) {
                        ForEach(SortMode.allCases) { m in
                            Text("Sort: \(m.rawValue)").tag(m)
                        }
                    }
                    .pickerStyle(.menu)
                    .tint(DLTheme.accent)
                }
            }
        }
    }

    // MARK: - Players & Picks Lists

    private var playersSection: some View {
        let meOutlook = outlook(for: myRosterId)
        return LazyVStack(spacing: 8) {
            ForEach(filteredPlayerRows.prefix(80)) { row in
                dynastyPlayerCard(row: row, meOutlook: meOutlook)
            }
        }
    }

    private var taxiSquadSection: some View {
        let meOutlook = outlook(for: myRosterId)
        let taxiRows = filteredPlayerRows.filter { $0.team.isTaxi($0.id) }
        let isSingleTeamScope = scopeRosterId != -1
        let slots = board.league.taxiSlots
        let countBadge = isSingleTeamScope && slots > 0 ? "\(taxiRows.count)/\(slots)" : "\(taxiRows.count)"

        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Label("Taxi Squad", systemImage: "tray.full.fill")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                MetaTagPill(text: countBadge, tint: DLTheme.accent)
                if let ruleSummary = board.league.taxiRuleSummary {
                    Text(ruleSummary)
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                        .lineLimit(1)
                }
                Spacer()
            }

            if taxiRows.isEmpty {
                Text("No players currently on Taxi for this selection.")
                    .font(.caption)
                    .foregroundStyle(DLTheme.muted)
            } else {
                VStack(spacing: 8) {
                    ForEach(taxiRows) { row in
                        dynastyPlayerCard(row: row, meOutlook: meOutlook)
                    }
                }
            }
        }
        .dlCard()
    }

    private func dynastyPlayerCard(row: PlayerRow, meOutlook: DynastyOutlook) -> some View {
        let mineVal = DynastyTradeMath.mineValue(player: row.player, playerId: row.id, outlook: meOutlook, adjust: adjustMap)
        let gapVal = DynastyTradeMath.gap(player: row.player, playerId: row.id, outlook: meOutlook, adjust: adjustMap)
        let currentAdj = adjustMap[row.id] ?? 0
        let inTrade = tradeItems.contains(where: { $0.assetKey == row.id && $0.ownerRosterId == row.team.rosterId })
        let onTaxi = row.team.isTaxi(row.id)

        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 5) {
                        Text(row.player.name)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(DLTheme.ink)
                            .lineLimit(1)
                        MetaTagPill(text: row.player.pos)
                        if onTaxi {
                            MetaTagPill(text: "TAXI", tint: DLTheme.accent)
                        }
                        if let age = row.player.age {
                            Text("\(age)y")
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                    }
                    HStack(spacing: 6) {
                        if scopeRosterId == -1 {
                            Text(row.team.name)
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                        if let ppg = row.player.ppg {
                            Text("\(String(format: "%.1f", ppg)) ppg")
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                    }
                }

                Spacer(minLength: 4)

                // Personal adjustment menu (-50% .. +50%)
                Menu {
                    ForEach(adjustChoices, id: \.self) { pct in
                        Button {
                            Task { await updateAdjustment(playerId: row.id, pct: pct) }
                        } label: {
                            Label(pct > 0 ? "+\(pct)%" : "\(pct)%", systemImage: pct == currentAdj ? "checkmark" : "slider.horizontal.3")
                        }
                    }
                } label: {
                    Text(currentAdj == 0 ? "Adj" : (currentAdj > 0 ? "+\(currentAdj)%" : "\(currentAdj)%"))
                        .font(.caption2.weight(.bold))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 4)
                        .background(Capsule().fill(currentAdj == 0 ? DLTheme.surface : DLTheme.accent.opacity(0.2)))
                        .overlay(Capsule().strokeBorder(currentAdj == 0 ? DLTheme.border : DLTheme.accent, lineWidth: 1))
                        .foregroundStyle(currentAdj == 0 ? DLTheme.muted : DLTheme.accent)
                }

                Button {
                    DLHaptics.selection()
                    toggleTradeAsset(key: row.id, ownerRosterId: row.team.rosterId, isPick: false)
                } label: {
                    Image(systemName: inTrade ? "checkmark.circle.fill" : "plus.circle")
                        .font(.title3)
                        .foregroundStyle(inTrade ? DLTheme.positive : DLTheme.accent)
                }
                .buttonStyle(.plain)
            }

            HStack(spacing: 12) {
                valueChip(label: "Market", value: formatVal(row.player.market), tint: DLTheme.muted)
                valueChip(label: "Mine", value: formatVal(mineVal), tint: DLTheme.ink)
                if let gapVal {
                    valueChip(
                        label: "Gap",
                        value: formatSigned(gapVal),
                        tint: gapVal > 0 ? DLTheme.positive : (gapVal < 0 ? DLTheme.danger : DLTheme.muted)
                    )
                }
                Spacer()
            }
        }
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.surface))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(inTrade ? DLTheme.positive.opacity(0.6) : DLTheme.border, lineWidth: 1))
    }

    private var picksSection: some View {
        let meOutlook = outlook(for: myRosterId)
        return VStack(alignment: .leading, spacing: 10) {
            ForEach(scopedTeams) { team in
                VStack(alignment: .leading, spacing: 6) {
                    Text(team.name)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(DLTheme.ink)
                    if team.picks.isEmpty {
                        Text("No draft picks listed.")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                    } else {
                        ForEach(team.picks) { pick in
                            let inTrade = tradeItems.contains(where: { $0.assetKey == pick.id && $0.ownerRosterId == team.rosterId })
                            let fromNote = pick.from == team.rosterId
                                ? ""
                                : " (from \(board.teams.first(where: { $0.rosterId == pick.from })?.name ?? "T\(pick.from)"))"
                            HStack(spacing: 8) {
                                Text("\(pick.name)\(fromNote)")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                    .lineLimit(1)
                                Spacer()
                                Text("Mkt \(formatVal(pick.market)) · Mine \(formatVal(pick.mineValue(outlook: meOutlook)))")
                                    .font(.caption2.monospacedDigit())
                                    .foregroundStyle(DLTheme.muted)
                                Button {
                                    DLHaptics.selection()
                                    toggleTradeAsset(key: pick.id, ownerRosterId: team.rosterId, isPick: true)
                                } label: {
                                    Image(systemName: inTrade ? "checkmark.circle.fill" : "plus.circle")
                                        .font(.subheadline)
                                        .foregroundStyle(inTrade ? DLTheme.positive : DLTheme.accent)
                                }
                                .buttonStyle(.plain)
                            }
                            .padding(8)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                        }
                    }
                }
                .dlCard()
            }
        }
    }

    private var methodologyFooter: some View {
        let sh = board.resolvedShares
        let mPct = Int((sh.market * 100).rounded())
        let sPct = Int((sh.stats * 100).rounded())
        let ePct = Int((sh.expert * 100).rounded())
        let expertLabel: String = {
            guard ePct > 0 else { return "" }
            let src = board.expert?.source ?? "DynastyProcess"
            let datePart = (board.expert?.date.isEmpty == false) ? " (\(board.expert!.date))" : ""
            return " + \(ePct)% \(src)\(datePart)"
        }()
        let teNote = (ePct > 0 && board.league.tePremium > 0)
            ? " Tight ends omit \(board.expert?.source ?? "DynastyProcess") in TE-premium leagues."
            : ""

        return VStack(alignment: .leading, spacing: 4) {
            Text("Market: \(board.market.source) (\(board.league.settings.shortSummary)) · Mine = \(mPct)% market + \(sPct)% scoring-matched production over 7 yrs\(expertLabel), shifted up to ±30% by outlook, then your personal % adjustment.\(teNote)")
                .font(.caption2)
                .foregroundStyle(DLTheme.muted)
            if !board.uncounted.isEmpty {
                Text("Uncounted scoring rules: \(board.uncounted.joined(separator: ", ")).")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.warning)
            }
        }
        .padding(.top, 4)
    }

    private func valueChip(label: String, value: String, tint: Color) -> some View {
        HStack(spacing: 4) {
            Text(label)
                .font(.caption2)
                .foregroundStyle(DLTheme.muted)
            Text(value)
                .font(.caption.weight(.bold).monospacedDigit())
                .foregroundStyle(tint)
        }
    }

    // MARK: - Trade & Adjustment Helpers

    private func toggleTradeAsset(key: String, ownerRosterId: Int, isPick: Bool) {
        if let idx = tradeItems.firstIndex(where: { $0.assetKey == key && $0.ownerRosterId == ownerRosterId }) {
            tradeItems.remove(at: idx)
            return
        }
        // One trade partner at a time: selecting from a new opponent replaces prior opponent assets.
        if ownerRosterId != myRosterId {
            tradeItems.removeAll { $0.ownerRosterId != myRosterId && $0.ownerRosterId != ownerRosterId }
        }
        tradeItems.append(TradeAssetRef(assetKey: key, ownerRosterId: ownerRosterId, isPick: isPick))
    }

    private func assetLabel(_ ref: TradeAssetRef) -> String {
        if !ref.isPick, let p = board.players[ref.assetKey] {
            return p.name
        }
        if let pick = board.teams.first(where: { $0.rosterId == ref.ownerRosterId })?.picks.first(where: { $0.id == ref.assetKey }) {
            return pick.name
        }
        return ref.assetKey
    }

    private func assetMarket(_ ref: TradeAssetRef) -> Double? {
        if !ref.isPick { return board.players[ref.assetKey]?.market }
        return board.teams.first(where: { $0.rosterId == ref.ownerRosterId })?.picks.first(where: { $0.id == ref.assetKey })?.market
    }

    private func assetMine(_ ref: TradeAssetRef, viewer: Int) -> Double? {
        let dir = outlook(for: viewer)
        if !ref.isPick, let p = board.players[ref.assetKey] {
            return DynastyTradeMath.mineValue(player: p, playerId: ref.assetKey, outlook: dir, adjust: adjustMap)
        }
        return board.teams.first(where: { $0.rosterId == ref.ownerRosterId })?.picks.first(where: { $0.id == ref.assetKey })?.mineValue(outlook: dir)
    }

    private func updateAdjustment(playerId: String, pct: Int) async {
        statusNote = nil
        if appState.auth.isDemoMode {
            if pct == 0 { adjustMap.removeValue(forKey: playerId) } else { adjustMap[playerId] = pct }
            onAdjustSaved(adjustMap)
            DLHaptics.success()
            return
        }
        do {
            let updated = try await appState.api.saveDynastyAdjustment(playerId: playerId, pct: pct)
            adjustMap = updated
            onAdjustSaved(updated)
            DLHaptics.success()
        } catch {
            statusNote = "Adjustment not saved: \(error.localizedDescription)"
        }
    }

    private func formatVal(_ v: Double?) -> String {
        guard let v else { return "—" }
        return Int(v.rounded()).formatted()
    }

    private func formatSigned(_ v: Double) -> String {
        let n = Int(v.rounded())
        return n > 0 ? "+\(n.formatted())" : n.formatted()
    }
}
