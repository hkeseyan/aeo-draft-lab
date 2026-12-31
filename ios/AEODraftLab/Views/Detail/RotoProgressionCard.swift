import SwiftUI

/// Glanceable Roto Progression ("Normalized on Me") summary computed deterministically from
/// cached live Yahoo standings (`/api/roto-current`) and `/api/tools/category_gaps`.
struct RotoProgressionCard: View {
    let summary: RotoProgressionSummary

    @State private var showFullStandings = false
    @State private var showAllCategories = true

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Text("ROTO PROGRESSION")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(DLTheme.muted)
                Spacer()
                if let pacing = summary.pacingLabel {
                    MetaTagPill(text: pacing, tint: DLTheme.accent)
                }
            }

            // Standings Rank & Points vs League Average Banner
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline) {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text("#\(summary.rank)")
                            .font(.title2.weight(.heavy))
                            .foregroundStyle(DLTheme.ink)
                        Text("of \(summary.totalTeams)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DLTheme.muted)
                        Text("· \(summary.teamName)")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(DLTheme.ink)
                            .lineLimit(1)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("\(formatPts(summary.points)) pts")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(DLTheme.ink)
                        let delta = summary.pointsDeltaVsAvg
                        Text("\(delta >= 0 ? "+" : "")\(formatPts(delta)) vs avg")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(delta >= 0 ? DLTheme.positive : DLTheme.danger)
                    }
                }

                // Immediate Standing Neighbors
                HStack(spacing: 10) {
                    if let ahead = summary.teamAhead, let diff = summary.pointsBehindAhead {
                        Label("-\(formatPts(diff)) to #\(ahead.rank) \(ahead.name)", systemImage: "arrow.up.right")
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(DLTheme.warning)
                            .lineLimit(1)
                    } else {
                        Label("League leader", systemImage: "crown.fill")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(DLTheme.positive)
                    }
                    Spacer(minLength: 4)
                    if let behind = summary.teamBehind, let cushion = summary.pointsAheadOfBehind {
                        Text("+\(formatPts(cushion)) over \(behind.name)")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                            .lineLimit(1)
                    }
                }

                Button {
                    DLHaptics.selection()
                    withAnimation(.easeInOut(duration: 0.2)) {
                        showFullStandings.toggle()
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(showFullStandings ? "Hide Standings Ladder" : "Standings Ladder (\(summary.totalTeams))")
                            .font(.caption2.weight(.semibold))
                        Image(systemName: showFullStandings ? "chevron.up" : "chevron.down")
                            .font(.system(size: 9, weight: .bold))
                    }
                    .foregroundStyle(DLTheme.accent)
                }
                .buttonStyle(.plain)

                if showFullStandings {
                    Divider().overlay(DLTheme.border)
                    VStack(spacing: 4) {
                        ForEach(summary.standings) { row in
                            HStack(spacing: 8) {
                                Text("#\(row.rank)")
                                    .font(.caption2.weight(.bold).monospacedDigit())
                                    .frame(width: 24, alignment: .leading)
                                    .foregroundStyle(row.mine ? DLTheme.accent : DLTheme.muted)
                                Text(row.name)
                                    .font(.caption.weight(row.mine ? .bold : .regular))
                                    .foregroundStyle(row.mine ? DLTheme.ink : DLTheme.muted)
                                    .lineLimit(1)
                                Spacer()
                                Text(formatPts(row.points))
                                    .font(.caption.weight(row.mine ? .bold : .medium).monospacedDigit())
                                    .foregroundStyle(row.mine ? DLTheme.accent : DLTheme.ink)
                            }
                            .padding(.horizontal, 6)
                            .padding(.vertical, 3)
                            .background(
                                RoundedRectangle(cornerRadius: 6)
                                    .fill(row.mine ? DLTheme.accent.opacity(0.14) : Color.clear)
                            )
                        }
                    }
                }
            }
            .padding(10)
            .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.surfaceElevated))

            // Normalized on Me Category Matrix
            if !summary.categories.isEmpty {
                DisclosureGroup(isExpanded: $showAllCategories) {
                    VStack(spacing: 5) {
                        ForEach(summary.categories) { row in
                            normalizedCategoryRow(row)
                        }
                    }
                    .padding(.top, 6)
                } label: {
                    HStack(spacing: 6) {
                        Text("NORMALIZED ON ME (\(summary.categories.count) CATS)")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(DLTheme.muted)
                        let contested = summary.categories.filter { $0.tier == .contested }.count
                        if contested > 0 {
                            MetaTagPill(text: "\(contested) contested", tint: DLTheme.warning)
                        }
                    }
                }
                .tint(DLTheme.muted)
            }
        }
    }

    private func normalizedCategoryRow(_ row: RotoNormalizedCategoryRow) -> some View {
        let deltaColor: Color = {
            guard let d = row.deltaVsAvg else { return DLTheme.muted }
            if d > 1e-8 { return DLTheme.positive }
            if d < -1e-8 { return DLTheme.danger }
            return DLTheme.muted
        }()

        return HStack(spacing: 6) {
            HStack(spacing: 4) {
                Circle()
                    .fill(tierDotColor(row.tier))
                    .frame(width: 6, height: 6)
                Text(row.key)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                    .lineLimit(1)
            }
            .frame(width: 48, alignment: .leading)

            VStack(alignment: .leading, spacing: 1) {
                Text(row.formattedMyValue)
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .foregroundStyle(DLTheme.ink)
                Text("avg \(row.formattedLeagueAvg)")
                    .font(.system(size: 10).monospacedDigit())
                    .foregroundStyle(DLTheme.muted)
            }

            Spacer(minLength: 4)

            if let rank = row.myRank, let pts = row.myPoints {
                Text("#\(rank) · \(formatPts(pts))")
                    .font(.caption2.weight(.medium).monospacedDigit())
                    .foregroundStyle(DLTheme.muted)
            }

            Text(row.formattedDeltaVsAvg)
                .font(.caption2.weight(.bold).monospacedDigit())
                .padding(.horizontal, 7)
                .padding(.vertical, 3)
                .background(Capsule().fill(deltaColor.opacity(0.16)))
                .foregroundStyle(deltaColor)
                .frame(minWidth: 56, alignment: .trailing)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
    }

    private func tierDotColor(_ tier: RotoNormalizedCategoryRow.Tier) -> Color {
        switch tier {
        case .contested: return DLTheme.warning
        case .strong: return DLTheme.positive
        case .lagging: return DLTheme.danger
        case .neutral: return DLTheme.muted
        }
    }

    private func formatPts(_ value: Double) -> String {
        if value.rounded() == value { return String(Int(value)) }
        return String(format: "%.1f", value)
    }
}
