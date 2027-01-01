import SwiftUI

struct CoverageStatusPill: View {
    let status: CoverageStatus
    var compact: Bool = false

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: status.iconName)
                .font(.system(size: compact ? 10 : 11, weight: .semibold))
            Text(compact ? status.shortLabel : status.label)
                .font(.system(size: compact ? 11 : 12, weight: .semibold))
        }
        .padding(.horizontal, compact ? 8 : 10)
        .padding(.vertical, compact ? 3 : 5)
        .background(Capsule().fill(status.badgeBackground))
        .foregroundStyle(status.badgeForeground)
    }
}

struct SportBadge: View {
    let sport: String

    var body: some View {
        let color = DLTheme.sportColor(sport)
        Text(sport.uppercased())
            .font(.system(size: 10, weight: .bold, design: .rounded))
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(Capsule().fill(color.opacity(0.18)))
            .overlay(Capsule().strokeBorder(color.opacity(0.45), lineWidth: 1))
            .foregroundStyle(color)
    }
}

struct MetaTagPill: View {
    let text: String
    var tint: Color = DLTheme.muted

    var body: some View {
        Text(text)
            .font(.system(size: 10, weight: .semibold))
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(Capsule().fill(DLTheme.surfaceElevated))
            .overlay(Capsule().strokeBorder(DLTheme.border, lineWidth: 1))
            .foregroundStyle(tint)
    }
}

struct UrgencyPill: View {
    let tier: Int
    let label: String

    var body: some View {
        let bg: Color = tier == 0 ? DLTheme.errorBg : (tier == 1 ? DLTheme.actionBg : DLTheme.unverifiedBg)
        let fg: Color = tier == 0 ? DLTheme.errorFg : (tier == 1 ? DLTheme.actionFg : DLTheme.unverifiedFg)
        Text(label)
            .font(.system(size: 9, weight: .heavy, design: .rounded))
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(RoundedRectangle(cornerRadius: 4, style: .continuous).fill(bg))
            .foregroundStyle(fg)
    }
}

struct CoverageSummaryStrip: View {
    let counts: CoverageCounts
    var onSelectStatus: ((CoverageStatus) -> Void)?

    private var orderedStatuses: [CoverageStatus] {
        // Always surface Action Required first, any non-zero Error/Unverified immediately next,
        // then Verified Safe and Partial so normal mornings fit cleanly without scrolling.
        let urgentNonZero = [CoverageStatus.error, .unverified].filter { counts.count(for: $0) > 0 }
        let urgentZero = [CoverageStatus.error, .unverified].filter { counts.count(for: $0) == 0 }
        return [.actionRequired] + urgentNonZero + [.verifiedSafe, .partial] + urgentZero
    }

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(orderedStatuses) { status in
                    let n = counts.count(for: status)
                    Button {
                        onSelectStatus?(status)
                    } label: {
                        HStack(spacing: 6) {
                            Circle()
                                .fill(status.accentColor)
                                .frame(width: 7, height: 7)
                            Text("\(n)")
                                .font(.system(size: 13, weight: .bold, design: .rounded))
                                .foregroundStyle(n > 0 ? DLTheme.ink : DLTheme.muted)
                            Text(status.shortLabel)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(DLTheme.muted)
                        }
                        .padding(.horizontal, 11)
                        .padding(.vertical, 7)
                        .background(
                            Capsule().fill(n > 0 && status == .actionRequired ? DLTheme.actionBg.opacity(0.55) : DLTheme.surface)
                        )
                        .overlay(
                            Capsule().strokeBorder(
                                n > 0 && status == .actionRequired ? DLTheme.actionOrange.opacity(0.7) : DLTheme.border,
                                lineWidth: 1
                            )
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
        }
    }
}

struct DemoPreviewBanner: View {
    let onExit: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "eye.fill")
                .font(.caption.weight(.semibold))
                .foregroundStyle(DLTheme.warning)
            Text("Sample Preview — offline demo data, not live Yahoo/Sleeper/Fantrax reads.")
                .font(.caption)
                .foregroundStyle(DLTheme.ink)
            Spacer(minLength: 4)
            Button("Sign In") {
                onExit()
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(DLTheme.accent)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(DLTheme.warning.opacity(0.14))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .strokeBorder(DLTheme.warning.opacity(0.45), lineWidth: 1)
        )
    }
}

struct CachedDataBanner: View {
    let savedAt: Date?
    let isRefreshing: Bool

    var body: some View {
        HStack(spacing: 8) {
            if isRefreshing {
                ProgressView()
                    .controlSize(.mini)
                    .tint(DLTheme.accent)
            } else {
                Image(systemName: "clock.arrow.circlepath")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(DLTheme.muted)
            }
            let age = DLTimeFormat.relativeOrShort(ms: savedAt.map { $0.timeIntervalSince1970 * 1000.0 })
            Text(isRefreshing ? "Showing cached snapshot (\(age)) · Refreshing…" : "Offline cached snapshot from \(age) — pull to refresh.")
                .font(.caption2)
                .foregroundStyle(DLTheme.muted)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(DLTheme.border, lineWidth: 1))
    }
}

struct InlineErrorBanner: View {
    let message: String
    var onRetry: (() -> Void)?

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "exclamationmark.octagon.fill")
                .foregroundStyle(DLTheme.danger)
            Text(message)
                .font(.footnote)
                .foregroundStyle(DLTheme.errorFg)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 6)
            if let onRetry {
                Button("Retry", action: onRetry)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(DLTheme.accent)
            }
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(DLTheme.errorBg.opacity(0.45)))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(DLTheme.danger.opacity(0.6), lineWidth: 1))
    }
}

/// Renders structured, scannable swap chips whenever `CoverageIssueDetail` is present,
/// falling back cleanly to concise message text otherwise.
struct StructuredIssueRow: View {
    let code: String
    let badgeTitle: String
    let message: String
    let detail: CoverageIssueDetail?
    var urgencyTier: Int? = nil
    var urgencyLabel: String? = nil
    var lockLabel: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                if let tier = urgencyTier, let label = urgencyLabel, !label.isEmpty {
                    UrgencyPill(tier: tier, label: label)
                }
                Text(badgeTitle)
                    .font(.system(size: 10, weight: .bold))
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .background(Capsule().fill(DLTheme.actionOrange.opacity(0.22)))
                    .foregroundStyle(DLTheme.actionFg)
                if let date = detail?.date, !date.isEmpty, urgencyLabel != date {
                    Text(date)
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(DLTheme.muted)
                }
                if let slot = detail?.slot, !slot.isEmpty {
                    Text(slot)
                        .font(.caption2.weight(.bold))
                        .padding(.horizontal, 5)
                        .padding(.vertical, 1)
                        .background(RoundedRectangle(cornerRadius: 4).fill(DLTheme.surfaceElevated))
                        .foregroundStyle(DLTheme.ink)
                }
                Spacer()
            }

            if let detail, let bench = detail.benchPlayers, !bench.isEmpty {
                swapLine(
                    label: "START",
                    tint: DLTheme.positive,
                    players: bench.map { formatPlayer($0) }
                )
                if let idle = detail.idleStarters, !idle.isEmpty {
                    swapLine(
                        label: "OFF",
                        tint: DLTheme.muted,
                        players: idle.map { p in
                            [p.slot, p.name].compactMap { $0 }.joined(separator: " ")
                        }
                    )
                }
            } else if let detail, let starter = detail.starter, let reps = detail.replacements, !reps.isEmpty {
                swapLine(
                    label: starter.status ?? "OUT",
                    tint: DLTheme.danger,
                    players: [formatPlayer(starter)]
                )
                swapLine(
                    label: "START",
                    tint: DLTheme.positive,
                    players: reps.map { formatPlayer($0) }
                )
            } else if let detail, let players = detail.players, !players.isEmpty, code == "sleeper_stuck_ir_blocks_lineup" {
                swapLine(
                    label: "BLOCKED",
                    tint: DLTheme.danger,
                    players: players.map { p in
                        let st = (p.status?.isEmpty == false) ? " (\(p.status!))" : " (healthy)"
                        return "\(p.name)\(st)"
                    }
                )
                Text("Sleeper blocks lineup edits and adds until ineligible IR player(s) are moved.")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            } else if let detail, let area = detail.area, let field = detail.field {
                HStack(spacing: 6) {
                    Text("\(area).\(field)")
                        .font(.caption.monospaced())
                        .foregroundStyle(DLTheme.ink)
                    Text("\(detail.before?.displayString ?? "—") → \(detail.after?.displayString ?? "—")")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(DLTheme.warning)
                }
            } else {
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(DLTheme.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if let lockLabel, !lockLabel.isEmpty {
                HStack(spacing: 4) {
                    Image(systemName: "clock")
                        .font(.system(size: 9, weight: .semibold))
                    Text(lockLabel)
                        .font(.caption2)
                        .lineLimit(1)
                }
                .foregroundStyle(DLTheme.muted)
            }
        }
        .padding(10)
        .background(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(DLTheme.surfaceElevated)
        )
    }

    private func formatPlayer(_ p: IssuePlayerRef) -> String {
        if let team = p.team, !team.isEmpty {
            return "\(p.name) (\(team))"
        }
        return p.name
    }

    private func swapLine(label: String, tint: Color, players: [String]) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(label)
                .font(.system(size: 10, weight: .heavy, design: .rounded))
                .foregroundStyle(tint)
                .frame(width: 42, alignment: .leading)
            Text(players.joined(separator: ", "))
                .font(.footnote.weight(.medium))
                .foregroundStyle(DLTheme.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}
