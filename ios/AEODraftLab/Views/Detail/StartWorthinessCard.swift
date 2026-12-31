import SwiftUI

/// Read-only Games-Cap Start Worthiness card powered by `GET /api/inseason/roto-start-worthiness`.
/// Shows cap pressure, contested categories, and per-player START vs SKIP CAP verdicts so
/// managers in games-cap roto leagues don't burn scarce starts on low-fit streamers.
struct StartWorthinessCard: View {
    let data: RotoStartWorthinessResponse?
    let isLoading: Bool
    let note: String?
    let onLoad: () -> Void

    @State private var isExpanded = false

    var body: some View {
        DisclosureGroup(isExpanded: $isExpanded) {
            VStack(alignment: .leading, spacing: 10) {
                if let data {
                    content(data)
                } else if isLoading {
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small).tint(DLTheme.accent)
                        Text("Computing games-cap start worthiness…")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                    }
                    .padding(.vertical, 6)
                } else {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(note ?? "Evaluate whether each rostered player is worth spending a scarce games-cap start on.")
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                        Button {
                            DLHaptics.selection()
                            onLoad()
                        } label: {
                            Label("Load Start Worthiness", systemImage: "gauge.with.dots.needle.67percent")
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
                Label("Games-Cap Start Worthiness", systemImage: "gauge.with.dots.needle.67percent")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                if isLoading {
                    ProgressView().controlSize(.mini).tint(DLTheme.accent)
                } else if let cap = data?.capSummary {
                    let pct = cap.capFillRatio.map { " \(Int(($0 * 100).rounded()))%" } ?? ""
                    MetaTagPill(
                        text: "\(cap.capPressure.capitalized)\(pct)",
                        tint: pressureTint(cap.capPressure)
                    )
                }
            }
        }
        .tint(DLTheme.muted)
        .onChange(of: isExpanded) { _, expanded in
            if expanded && data == nil && !isLoading {
                onLoad()
            }
        }
        .dlCard()
    }

    @ViewBuilder
    private func content(_ data: RotoStartWorthinessResponse) -> some View {
        if !data.contestedCategories.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Text("CONTESTED CATEGORIES")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(DLTheme.muted)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 5) {
                        ForEach(data.contestedCategories) { cat in
                            let suffix = (cat.opportunity && cat.atRisk) ? " (tight)" : (cat.opportunity ? " (opp)" : " (risk)")
                            MetaTagPill(
                                text: "\(cat.key)\(suffix)",
                                tint: cat.atRisk ? DLTheme.danger : DLTheme.positive
                            )
                        }
                    }
                }
            }
        }

        let sorted = data.evaluations.sorted { lhs, rhs in
            if lhs.sortPriority != rhs.sortPriority { return lhs.sortPriority < rhs.sortPriority }
            return (lhs.score ?? -999) > (rhs.score ?? -999)
        }

        if sorted.isEmpty {
            Text("No player evaluations available for this roster snapshot.")
                .font(.caption)
                .foregroundStyle(DLTheme.muted)
        } else {
            VStack(spacing: 6) {
                ForEach(sorted) { ev in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(ev.name)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DLTheme.ink)
                                .lineLimit(1)
                            if let tier = ev.tier, !tier.isEmpty {
                                Text(tier)
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                            }
                            Spacer()
                            if let score = ev.score {
                                let thresh = ev.threshold.map { " / \(formatScore($0))" } ?? ""
                                Text("\(formatScore(score))\(thresh)")
                                    .font(.caption2.monospacedDigit())
                                    .foregroundStyle(DLTheme.muted)
                            }
                            verdictPill(ev.verdict)
                        }
                        if !ev.reasons.isEmpty {
                            Text(ev.reasons.prefix(2).joined(separator: " · "))
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .padding(8)
                    .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                }
            }
        }
    }

    private func verdictPill(_ verdict: String) -> some View {
        let (label, tint): (String, Color) = {
            switch verdict {
            case "START_WORTHY": return ("START", DLTheme.positive)
            case "SKIP_CAP_PRESERVE": return ("SKIP CAP", DLTheme.actionOrange)
            default: return ("UNCERTAIN", DLTheme.muted)
            }
        }()
        return Text(label)
            .font(.system(size: 9, weight: .heavy))
            .padding(.horizontal, 7)
            .padding(.vertical, 2)
            .background(Capsule().fill(tint.opacity(0.22)))
            .foregroundStyle(tint)
    }

    private func pressureTint(_ pressure: String) -> Color {
        switch pressure.lowercased() {
        case "tight": return DLTheme.actionOrange
        case "balanced": return DLTheme.warning
        case "surplus": return DLTheme.positive
        default: return DLTheme.muted
        }
    }

    private func formatScore(_ value: Double) -> String {
        if value.rounded() == value { return String(Int(value)) }
        return String(format: "%.1f", value)
    }
}
