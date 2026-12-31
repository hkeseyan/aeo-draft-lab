import SwiftUI
import UIKit

/// Glanceable Roto Progression ("Normalized on Me") summary computed deterministically from
/// cached live Yahoo standings (`/api/roto-current`), `/api/tools/category_gaps`, and optionally
/// enriched by server-side `/api/tools/roto_progression` (cap pacing, player buckets, filler targets, weekly note).
struct RotoProgressionCard: View {
    let summary: RotoProgressionSummary
    var serverNote: RotoProgressionToolResponse.WeeklyNoteData? = nil

    @State private var showFullStandings = false
    @State private var showAllCategories = true
    @State private var showBuckets = false
    @State private var copiedNote = false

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

            // Server-enriched Games Budget, Filler Targets, Player Buckets & Weekly Note
            if let serverNote {
                serverEnrichmentSection(serverNote)
            }
        }
    }

    @ViewBuilder
    private func serverEnrichmentSection(_ note: RotoProgressionToolResponse.WeeklyNoteData) -> some View {
        if let pacing = note.pacing {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text("GAMES BUDGET")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(DLTheme.muted)
                    Spacer()
                    MetaTagPill(text: "Phase: \(pacing.phase.capitalized)", tint: phaseTint(pacing.phase))
                }
                if pacing.weekly {
                    Text("Weekly lineup mode · \(formatPts(pacing.plannedTotal)) planned games")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(DLTheme.ink)
                } else {
                    let deltaNote = pacing.overUnder > 0.05
                        ? "\(formatPts(pacing.overUnder)) over cap"
                        : "\(formatPts(pacing.unfilled)) filler open"
                    Text("\(formatPts(pacing.used)) / \(Int(pacing.totalCapacity.rounded())) used (\(deltaNote))")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(DLTheme.ink)
                }
                if !pacing.phaseNote.isEmpty {
                    Text(pacing.phaseNote)
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(9)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
        }

        if let filler = note.fillerTarget {
            let contestedTargets = filler.categories.filter(\.isContested).compactMap(\.compactTargetLabel)
            if !contestedTargets.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("CONTESTED FILLER TARGETS")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(DLTheme.muted)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(contestedTargets, id: \.self) { label in
                                MetaTagPill(text: label, tint: DLTheme.accent)
                            }
                        }
                    }
                }
            }
        }

        if let buckets = note.buckets,
           (!buckets.sureStarts.isEmpty || !buckets.selective.isEmpty || !buckets.avoidOverstarting.isEmpty) {
            DisclosureGroup(isExpanded: $showBuckets) {
                VStack(alignment: .leading, spacing: 6) {
                    if !buckets.sureStarts.isEmpty {
                        bucketRow(label: "Sure starts", tint: DLTheme.positive, players: buckets.sureStarts)
                    }
                    if !buckets.selective.isEmpty {
                        bucketRow(label: "Selective", tint: DLTheme.warning, players: buckets.selective)
                    }
                    if !buckets.avoidOverstarting.isEmpty {
                        bucketRow(label: "Avoid overstarting", tint: DLTheme.danger, players: buckets.avoidOverstarting)
                    }
                }
                .padding(.top, 4)
            } label: {
                Text("PLAYER BUCKETS (\(buckets.sureStarts.count) sure · \(buckets.selective.count) selective · \(buckets.avoidOverstarting.count) trim)")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(DLTheme.muted)
            }
            .tint(DLTheme.muted)
        }

        if let summaryText = note.summaryText, !summaryText.isEmpty {
            HStack(spacing: 8) {
                Button {
                    UIPasteboard.general.string = summaryText
                    DLHaptics.lightImpact()
                    copiedNote = true
                    Task {
                        try? await Task.sleep(for: .seconds(1.8))
                        copiedNote = false
                    }
                } label: {
                    Label(copiedNote ? "Copied Weekly Note" : "Copy Weekly Note", systemImage: copiedNote ? "checkmark" : "doc.on.doc")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(copiedNote ? DLTheme.positive : DLTheme.accent)
                }
                .buttonStyle(.plain)

                Spacer()

                ShareLink(item: summaryText) {
                    Label("Share", systemImage: "square.and.arrow.up")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(DLTheme.muted)
                }
            }
            .padding(.top, 2)
        }
    }

    private func bucketRow(label: String, tint: Color, players: [RotoProgressionToolResponse.BucketPlayer]) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(label.uppercased()) (\(players.count))")
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(tint)
            Text(players.prefix(8).map(\.name).joined(separator: ", "))
                .font(.caption2)
                .foregroundStyle(DLTheme.ink.opacity(0.9))
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(7)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
    }

    private func phaseTint(_ phase: String) -> Color {
        switch phase.lowercased() {
        case "over-cap": return DLTheme.actionOrange
        case "push": return DLTheme.accent
        case "ramp": return DLTheme.warning
        case "patient": return DLTheme.positive
        default: return DLTheme.muted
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
