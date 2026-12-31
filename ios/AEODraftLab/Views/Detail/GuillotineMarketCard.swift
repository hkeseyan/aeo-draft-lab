import SwiftUI

/// Read-only Guillotine FAAB Historical Market card powered by `GET /api/inseason/guillotine-history`.
/// Summarizes surviving market liquidity, dead cash lost to eliminations, spend by phase & position,
/// and contextualized winning bids or elimination waves without dense tables.
struct GuillotineMarketCard: View {
    let history: GuillotineHistoryResponse?
    let isLoading: Bool
    let note: String?
    var isArchiving: Bool = false
    var onArchive: (() -> Void)? = nil

    @State private var isExpanded = true
    @State private var listTab: MarketListTab = .recentBids

    private enum MarketListTab: String, CaseIterable, Identifiable {
        case recentBids = "Recent"
        case topBids = "Top Bids"
        case waves = "Waves"
        var id: String { rawValue }
    }

    var body: some View {
        DisclosureGroup(isExpanded: $isExpanded) {
            VStack(alignment: .leading, spacing: 12) {
                if let h = history {
                    liquidityGrid(h)

                    if !h.orderedPhases.isEmpty {
                        phasesSection(h)
                    }

                    if !h.orderedPositions.isEmpty {
                        positionsSection(h)
                    }

                    if !h.bids.isEmpty || !h.waves.isEmpty {
                        detailListSection(h)
                    }

                    if let onArchive {
                        Button {
                            onArchive()
                        } label: {
                            HStack(spacing: 6) {
                                if isArchiving {
                                    ProgressView().controlSize(.mini).tint(DLTheme.accent)
                                } else {
                                    Image(systemName: "arrow.clockwise")
                                }
                                Text(isArchiving ? "Archiving Yahoo History…" : "Refresh Transaction Archive")
                                    .font(.caption.weight(.semibold))
                            }
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.border, lineWidth: 1))
                            .foregroundStyle(DLTheme.accent)
                        }
                        .disabled(isArchiving)
                    }
                } else if isLoading {
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small).tint(DLTheme.accent)
                        Text("Loading guillotine FAAB history…")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                    }
                    .padding(.vertical, 6)
                } else {
                    if let note {
                        Text(note)
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let onArchive {
                        Button {
                            onArchive()
                        } label: {
                            HStack(spacing: 6) {
                                if isArchiving {
                                    ProgressView().controlSize(.small).tint(.white)
                                } else {
                                    Image(systemName: "archivebox.fill")
                                }
                                Text(isArchiving ? "Archiving Waiver History…" : "Archive Waiver History")
                                    .font(.caption.weight(.semibold))
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(RoundedRectangle(cornerRadius: 9, style: .continuous).fill(DLTheme.accent))
                            .foregroundStyle(.white)
                        }
                        .disabled(isArchiving)
                    }
                }
            }
            .padding(.top, 8)
        } label: {
            HStack(spacing: 8) {
                Label("Guillotine FAAB Market", systemImage: "dollarsign.gauge.chart.lefthalf.righthalf")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                if let h = history {
                    MetaTagPill(
                        text: "\(h.teamsRemaining) alive · \(formatDollars(h.survivingMarketCashFinal))",
                        tint: DLTheme.accent
                    )
                } else if isLoading {
                    ProgressView().controlSize(.mini).tint(DLTheme.accent)
                }
            }
        }
        .tint(DLTheme.muted)
        .dlCard()
    }

    private func liquidityGrid(_ h: GuillotineHistoryResponse) -> some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 8) {
            statTile(
                title: "TEAMS ALIVE",
                value: "\(h.teamsRemaining) / \(h.initialTeams)",
                sub: "\(h.eliminationsDetected) eliminated",
                accent: DLTheme.ink
            )
            statTile(
                title: "SURVIVING CASH",
                value: formatDollars(h.survivingMarketCashFinal),
                sub: "of \(formatDollars(h.startingMarketCash)) start",
                accent: DLTheme.positive
            )
            statTile(
                title: "DEAD CASH CHOPPED",
                value: formatDollars(h.cumulativeDeadBudget),
                sub: h.startingMarketCash > 0
                    ? "\(Int((h.cumulativeDeadBudget / h.startingMarketCash * 100).rounded()))% removed"
                    : "from chops",
                accent: DLTheme.danger
            )
            statTile(
                title: "TOTAL FAAB SPENT",
                value: formatDollars(h.totalFaabSpent),
                sub: "\(h.totalFaabBids) winning bids",
                accent: DLTheme.warning
            )
        }
    }

    private func statTile(title: String, value: String, sub: String, accent: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(DLTheme.muted)
            Text(value)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(accent)
                .lineLimit(1)
            Text(sub)
                .font(.caption2)
                .foregroundStyle(DLTheme.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(9)
        .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
    }

    private func phasesSection(_ h: GuillotineHistoryResponse) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("MEDIAN SPEND BY PHASE")
                .font(.caption2.weight(.bold))
                .foregroundStyle(DLTheme.muted)

            HStack(spacing: 8) {
                ForEach(h.orderedPhases, id: \.key) { item in
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 4) {
                            Text(item.label)
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(DLTheme.ink)
                            Spacer()
                            Text("\(item.summary.count)")
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                        Text(formatDollars(item.summary.medianBid))
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(DLTheme.warning)
                        Text("\(formatPct(item.summary.medianPctWinnerBudget)) bud")
                            .font(.system(size: 10))
                            .foregroundStyle(DLTheme.muted)
                            .lineLimit(1)
                        Text("\(formatPct(item.summary.medianPctMarketCash)) mkt")
                            .font(.system(size: 10))
                            .foregroundStyle(DLTheme.muted)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(8)
                    .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                }
            }
        }
    }

    private func positionsSection(_ h: GuillotineHistoryResponse) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("BY POSITION")
                .font(.caption2.weight(.bold))
                .foregroundStyle(DLTheme.muted)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(h.orderedPositions.prefix(5), id: \.pos) { item in
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 5) {
                                MetaTagPill(text: item.pos, tint: DLTheme.accent)
                                Text("\(item.summary.count) bids")
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                            }
                            Text("Med \(formatDollars(item.summary.medianBid)) · Max \(formatDollars(item.summary.maxBid))")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(DLTheme.ink)
                            Text("\(formatPct(item.summary.medianPctWinnerBudget)) of winner budget")
                                .font(.system(size: 10))
                                .foregroundStyle(DLTheme.muted)
                        }
                        .padding(8)
                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                    }
                }
            }
        }
    }

    private func detailListSection(_ h: GuillotineHistoryResponse) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Picker("Market View", selection: $listTab) {
                ForEach(MarketListTab.allCases) { tab in
                    Text(tab.rawValue).tag(tab)
                }
            }
            .pickerStyle(.segmented)

            switch listTab {
            case .recentBids:
                let rows = Array(h.bids.reversed().prefix(6))
                if rows.isEmpty {
                    emptyRow("No winning FAAB bids recorded yet.")
                } else {
                    ForEach(rows) { bid in bidRow(bid) }
                }

            case .topBids:
                let rows = Array(h.bids.sorted { $0.faabBid > $1.faabBid }.prefix(6))
                if rows.isEmpty {
                    emptyRow("No winning FAAB bids recorded yet.")
                } else {
                    ForEach(rows) { bid in bidRow(bid) }
                }

            case .waves:
                let rows = Array(h.waves.reversed().prefix(6))
                if rows.isEmpty {
                    emptyRow("No elimination chop waves detected yet.")
                } else {
                    ForEach(rows) { wave in waveRow(wave) }
                }
            }
        }
    }

    private func bidRow(_ bid: GuillotineContextualBid) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text(bid.player.isEmpty ? "Unknown" : bid.player)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                    .lineLimit(1)
                if !bid.pos.isEmpty {
                    MetaTagPill(text: bid.pos)
                }
                if !bid.nflTeam.isEmpty {
                    Text(bid.nflTeam)
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                }
                Spacer()
                MetaTagPill(text: formatDollars(bid.faabBid), tint: DLTheme.warning)
            }

            HStack(spacing: 6) {
                Text("Wave \(bid.waveIndex) · \(bid.teamsAlive) alive")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
                if let pctBud = bid.pctOfWinnerBudget {
                    Text("· \(formatPct(pctBud)) bud")
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                }
                if let pctMkt = bid.pctOfMarketCash {
                    Text("· \(formatPct(pctMkt)) mkt")
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                }
                Spacer()
                if !bid.date.isEmpty {
                    Text(bid.date)
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                }
            }

            if !bid.dropped.isEmpty {
                Text("Drop: \(bid.dropped.joined(separator: ", "))")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
                    .lineLimit(1)
            }
        }
        .padding(9)
        .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
    }

    private func waveRow(_ wave: GuillotineWaveEntry) -> some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text("Wave \(wave.wave)")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(DLTheme.ink)
                    if !wave.date.isEmpty {
                        Text(wave.date)
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                    }
                }
                Text("\(wave.droppedCount) chopped · \(wave.teamsAliveAfter) alive · \(formatDollars(wave.survivingMarketCashAfter)) live")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
            }
            Spacer()
            MetaTagPill(text: "-\(formatDollars(wave.deadBudgetRemoved))", tint: DLTheme.danger)
        }
        .padding(9)
        .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
    }

    private func emptyRow(_ text: String) -> some View {
        Text(text)
            .font(.caption)
            .foregroundStyle(DLTheme.muted)
            .padding(.vertical, 4)
    }

    private func formatDollars(_ amount: Double) -> String {
        if amount >= 10_000 {
            return String(format: "$%.1fk", amount / 1000.0)
        }
        return "$\(Int(amount.rounded()))"
    }

    private func formatPct(_ value: Double) -> String {
        if value >= 10 { return "\(Int(value.rounded()))%" }
        return String(format: "%.1f%%", value)
    }
}
