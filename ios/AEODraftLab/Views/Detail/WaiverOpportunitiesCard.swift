import SwiftUI

/// Live read-only Waiver Opportunities card backed by `GET /api/inseason/waiver-opportunities`.
/// Surfaces honest "No move recommended" verdicts, stuck-IR drop cost warnings, keeper-protected
/// players (PR #242), suggested drop order with live mpg/form, top add/drop pairings, and ranked targets.
struct WaiverOpportunitiesCard: View {
    let data: WaiverOpportunitiesResponse?
    let isLoading: Bool
    let note: String?
    let onScan: () -> Void
    var onDraftTicket: ((WaiverOpportunitiesResponse.WaiverCandidateRow) -> Void)? = nil

    @State private var isExpanded = false

    var body: some View {
        DisclosureGroup(isExpanded: $isExpanded) {
            VStack(alignment: .leading, spacing: 10) {
                if let data {
                    summaryContent(data)
                } else if isLoading {
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small).tint(DLTheme.accent)
                        Text("Evaluating available targets, clear dates & drop cost…")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                    }
                    .padding(.vertical, 6)
                } else {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(note ?? "Scan available free agents, waiver clear dates, drop cost, and add/drop pairings.")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        Button {
                            DLHaptics.selection()
                            onScan()
                        } label: {
                            Label("Scan Live Waiver Targets", systemImage: "magnifyingglass.circle.fill")
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 12)
                                .padding(.vertical, 7)
                                .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                                .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.accent.opacity(0.6), lineWidth: 1))
                                .foregroundStyle(DLTheme.accent)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.top, 8)
        } label: {
            HStack(spacing: 8) {
                Label("Waiver Targets (Live)", systemImage: "sparkles")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                if isLoading {
                    ProgressView().controlSize(.mini).tint(DLTheme.accent)
                } else if let data {
                    MetaTagPill(
                        text: data.isNoMoveRecommended ? "No Move" : "\(data.candidates.count) Ranked",
                        tint: data.isNoMoveRecommended ? DLTheme.warning : DLTheme.positive
                    )
                } else {
                    MetaTagPill(text: "Tap to scan", tint: DLTheme.accent)
                }
            }
        }
        .tint(DLTheme.muted)
        .onChange(of: isExpanded) { _, expanded in
            if expanded && data == nil && !isLoading {
                onScan()
            }
        }
        .dlCard()
    }

    @ViewBuilder
    private func summaryContent(_ data: WaiverOpportunitiesResponse) -> some View {
        if !data.recommendationReason.isEmpty {
            Text(data.recommendationReason)
                .font(.caption)
                .foregroundStyle(DLTheme.ink.opacity(0.92))
                .fixedSize(horizontal: false, vertical: true)
        }

        // Drop cost / stuck-IR warning
        if let warn = data.dropCost.warning, !warn.isEmpty {
            HStack(alignment: .top, spacing: 6) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(.caption)
                    .foregroundStyle(DLTheme.actionOrange)
                Text(warn)
                    .font(.caption2)
                    .foregroundStyle(DLTheme.actionFg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.actionBg.opacity(0.45)))
        } else {
            let costText = data.dropCost.openRosterSpots > 0
                ? "\(data.dropCost.openRosterSpots) open roster spot(s) — 0 drops needed"
                : "\(data.dropCost.requiredDropsForOneAdd) drop(s) needed per add"
            Text("Drop cost: \(costText)")
                .font(.caption2)
                .foregroundStyle(DLTheme.muted)
        }

        // Keeper-protected holds (PR #242)
        if !data.keeperHolds.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Text("KEEPER HOLDS PROTECTED FROM DROPS")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(DLTheme.positive)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 5) {
                        ForEach(data.keeperHolds.prefix(8), id: \.self) { name in
                            MetaTagPill(text: name, tint: DLTheme.positive)
                        }
                    }
                }
            }
        }

        // Top Add/Drop Pairings
        if !data.pairings.isEmpty {
            VStack(alignment: .leading, spacing: 5) {
                Text("TOP ADD / DROP PAIRINGS")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(DLTheme.muted)
                ForEach(data.pairings.prefix(3)) { pair in
                    HStack(spacing: 6) {
                        Text("+\(pair.addPlayer)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DLTheme.positive)
                            .lineLimit(1)
                        Text("/")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                        Text(pair.suggestedDrops.isEmpty ? "0 drops" : "-\(pair.suggestedDrops.joined(separator: " & "))")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                            .lineLimit(1)
                        Spacer()
                        if let gp = pair.usableGames7d {
                            MetaTagPill(text: "\(gp)g/7d", tint: DLTheme.accent)
                        }
                    }
                    .padding(7)
                    .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                }
            }
        }

        // Suggested Drop Order
        if !data.suggestedDrops.isEmpty {
            VStack(alignment: .leading, spacing: 5) {
                Text("SUGGESTED DROP ORDER")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(DLTheme.muted)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(data.suggestedDrops.prefix(5)) { drop in
                            let mpg = drop.liveStats?.recentMpg ?? drop.liveStats?.mpg
                            let mpgSuffix = mpg.map { " · \(String(format: "%.0f", $0))m" } ?? ""
                            let tint: Color = drop.tier == "protected" ? DLTheme.danger : (drop.tier == "replaceable" ? DLTheme.warning : DLTheme.muted)
                            MetaTagPill(
                                text: "\(drop.name) [\(drop.tier)\(drop.stuckIr ? ", IR" : "")\(mpgSuffix)]",
                                tint: tint
                            )
                        }
                    }
                }
            }
        }

        // Ranked Available Candidates
        if !data.candidates.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("RANKED TARGETS (\(min(data.candidates.count, 8)))")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(DLTheme.muted)
                    Spacer()
                    Button("Refresh") {
                        DLHaptics.selection()
                        onScan()
                    }
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(DLTheme.accent)
                    .buttonStyle(.plain)
                }

                ForEach(data.candidates.prefix(8)) { cand in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(cand.name)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DLTheme.ink)
                                .lineLimit(1)
                            if !cand.pos.isEmpty {
                                MetaTagPill(text: cand.pos)
                            }
                            if !cand.team.isEmpty {
                                Text(cand.team)
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                            }
                            Spacer()
                            MetaTagPill(
                                text: cand.clearLabel,
                                tint: cand.availabilityStatus == "W" ? DLTheme.warning : DLTheme.positive
                            )
                        }
                        HStack(spacing: 8) {
                            if let pct = cand.rosterPct {
                                Text("\(Int(pct.rounded()))% own")
                                    .font(.caption2.weight(.medium))
                                    .foregroundStyle(DLTheme.muted)
                            }
                            if let gp = cand.usableGames7d {
                                Text("\(gp)g in 7d")
                                    .font(.caption2.weight(.medium))
                                    .foregroundStyle(DLTheme.accent)
                            }
                            if !cand.helpsCategories.isEmpty {
                                Text("Helps \(cand.helpsCategories.prefix(3).joined(separator: "/"))")
                                    .font(.caption2.weight(.medium))
                                    .foregroundStyle(DLTheme.positive)
                            }
                        }
                        if !cand.reasons.isEmpty {
                            Text(cand.reasons.prefix(3).joined(separator: " · "))
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                                .lineLimit(2)
                        }
                        if let onDraftTicket {
                            HStack {
                                Spacer()
                                Button {
                                    DLHaptics.selection()
                                    onDraftTicket(cand)
                                } label: {
                                    Label("Draft Ticket", systemImage: "plus.circle.fill")
                                        .font(.caption2.weight(.semibold))
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 4)
                                        .background(Capsule().fill(DLTheme.accent.opacity(0.18)))
                                        .foregroundStyle(DLTheme.accent)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                    .padding(9)
                    .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
                }
            }
        }
    }
}
