import SwiftUI

/// Interactive catalyst reassessment trigger checker backed by `POST /api/opinions/review-triggers`.
/// Supports 1-tap scanning of recent 24h Injury Watch transitions as well as custom catalyst checks.
/// Never auto-mutates stored opinions — surfaces reviewable exceptions (including excluded players)
/// with 1-tap handoff to record a new versioned take.
struct OpinionTriggersSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let sport: String
    let onReassess: (OpinionTriggerItem) -> Void

    @State private var playerName = ""
    @State private var catalystType: OpinionCatalystType = .roleChange
    @State private var summary = ""
    @State private var rankDeltaText = ""
    @State private var rankDeltaThreshold = 15

    @State private var isChecking = false
    @State private var errorMessage: String?
    @State private var lastResult: OpinionTriggersResponse?
    @State private var lastCheckSourceLabel: String?

    private var sportInjuryCatalysts: [OpinionCatalystInput] {
        let recent = appState.injuryLog?.recentChanges(withinHours: 24) ?? []
        return OpinionCatalystInput.fromInjuryChanges(recent, sport: sport)
    }

    private var storedPlayerNames: [String] {
        var seen = Set<String>()
        var names: [String] = []
        for op in appState.opinions {
            let key = op.player.lowercased()
            if seen.insert(key).inserted {
                names.append(op.player)
            }
        }
        return names
    }

    var body: some View {
        NavigationStack {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        injuryScanCard
                        customCatalystCard

                        if let errorMessage {
                            InlineErrorBanner(message: errorMessage)
                        }

                        if let result = lastResult {
                            resultsSection(result)
                        }
                    }
                    .padding(16)
                }
            }
            .navigationTitle("Catalyst Triggers (\(sport.uppercased()))")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }

    // MARK: - 1-Tap 24h Injury Watch Scan

    private var injuryScanCard: some View {
        let catalysts = sportInjuryCatalysts
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Scan 24h Injury Watch", systemImage: "cross.case.fill")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                Spacer()
                MetaTagPill(
                    text: "\(catalysts.count) update\(catalysts.count == 1 ? "" : "s")",
                    tint: catalysts.isEmpty ? DLTheme.muted : DLTheme.accent
                )
            }

            Text("Cross-check recent \(sport.uppercased()) injury transitions against your stored takes (including excluded players).")
                .font(.caption)
                .foregroundStyle(DLTheme.muted)
                .fixedSize(horizontal: false, vertical: true)

            Button {
                Task { await runCheck(catalysts: catalysts, sourceLabel: "24h Injury Watch (\(catalysts.count))") }
            } label: {
                HStack(spacing: 6) {
                    if isChecking {
                        ProgressView().controlSize(.small).tint(.white)
                    } else {
                        Image(systemName: "bolt.badge.clock.fill")
                    }
                    Text(catalysts.isEmpty ? "No 24h \(sport.uppercased()) Injury Changes" : "Scan \(catalysts.count) Injury Update\(catalysts.count == 1 ? "" : "s")")
                        .font(.subheadline.weight(.semibold))
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(catalysts.isEmpty ? DLTheme.surfaceElevated : DLTheme.accent))
                .foregroundStyle(catalysts.isEmpty ? DLTheme.muted : .white)
            }
            .disabled(isChecking || catalysts.isEmpty)
        }
        .dlCard()
    }

    // MARK: - Custom Catalyst Form

    private var customCatalystCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Test Custom Catalyst", systemImage: "sparkles.rectangle.stack")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(DLTheme.ink)

            if !storedPlayerNames.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(storedPlayerNames.prefix(8), id: \.self) { name in
                            let selected = playerName.caseInsensitiveCompare(name) == .orderedSame
                            Button {
                                DLHaptics.selection()
                                playerName = name
                            } label: {
                                Text(name)
                                    .font(.caption2.weight(.semibold))
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 5)
                                    .background(Capsule().fill(selected ? DLTheme.accent : DLTheme.surfaceElevated))
                                    .foregroundStyle(selected ? .white : DLTheme.ink)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }

            TextField("Player name", text: $playerName)
                .font(.subheadline)
                .padding(10)
                .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
                .foregroundStyle(DLTheme.ink)

            HStack {
                Text("Catalyst Type")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(DLTheme.muted)
                Spacer()
                Picker("Catalyst Type", selection: $catalystType) {
                    ForEach(OpinionCatalystType.allCases) { kind in
                        Text(kind.displayName).tag(kind)
                    }
                }
                .pickerStyle(.menu)
                .tint(DLTheme.accent)
            }

            TextField("What changed? (e.g., named starting PG, traded)", text: $summary, axis: .vertical)
                .lineLimit(2...4)
                .font(.caption)
                .padding(10)
                .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
                .foregroundStyle(DLTheme.ink)

            HStack(spacing: 10) {
                TextField("Rank delta (optional, e.g. 20)", text: $rankDeltaText)
                    .keyboardType(.numbersAndPunctuation)
                    .font(.caption)
                    .padding(9)
                    .background(RoundedRectangle(cornerRadius: 9).fill(DLTheme.surfaceElevated))
                    .foregroundStyle(DLTheme.ink)

                Stepper("Min ±\(rankDeltaThreshold)", value: $rankDeltaThreshold, in: 5...50, step: 5)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(DLTheme.muted)
            }

            Button {
                let delta = Int(rankDeltaText.trimmingCharacters(in: .whitespacesAndNewlines))
                let input = OpinionCatalystInput(
                    player: playerName.trimmingCharacters(in: .whitespacesAndNewlines),
                    type: catalystType.rawValue,
                    summary: summary.trimmingCharacters(in: .whitespacesAndNewlines),
                    rankDelta: delta,
                    source: "ios-manual"
                )
                Task { await runCheck(catalysts: [input], sourceLabel: "Custom Catalyst") }
            } label: {
                Text(isChecking ? "Checking…" : "Run Catalyst Check")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(DLTheme.surfaceElevated))
                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(DLTheme.accent, lineWidth: 1))
                    .foregroundStyle(DLTheme.accent)
            }
            .disabled(isChecking || playerName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .dlCard()
    }

    // MARK: - Results List

    private func resultsSection(_ result: OpinionTriggersResponse) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Reviewable Exceptions (\(result.count))", systemImage: "exclamationmark.bubble.fill")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(result.triggers.isEmpty ? DLTheme.ink : DLTheme.actionOrange)
                Spacer()
                if let label = lastCheckSourceLabel {
                    MetaTagPill(text: label)
                }
            }

            if result.triggers.isEmpty {
                Text("No stored \(sport.uppercased()) opinions matched those catalysts above threshold. Nothing needs reassessment.")
                    .font(.caption)
                    .foregroundStyle(DLTheme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                ForEach(result.triggers) { item in
                    triggerCard(item)
                }
            }
        }
        .dlCard(borderColor: result.triggers.isEmpty ? DLTheme.border : DLTheme.actionOrange.opacity(0.55))
    }

    private func triggerCard(_ item: OpinionTriggerItem) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 6) {
                Text(item.player)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(DLTheme.ink)
                MetaTagPill(text: OpinionCatalystType.displayName(for: item.catalystType), tint: DLTheme.accent)
                Spacer()
                if item.wasExcluded {
                    MetaTagPill(text: "EXCLUDED EXCEPTION", tint: DLTheme.danger)
                }
            }

            HStack(spacing: 6) {
                MetaTagPill(text: item.currentStance.uppercased(), tint: item.wasExcluded ? DLTheme.danger : DLTheme.muted)
                MetaTagPill(text: item.scope.capitalized)
                MetaTagPill(text: "\(item.currentConfidence.capitalized) conf")
            }

            Text(item.whatChanged)
                .font(.caption.weight(.medium))
                .foregroundStyle(DLTheme.ink)
                .fixedSize(horizontal: false, vertical: true)

            if !item.note.isEmpty {
                Text(item.note)
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }

            HStack {
                Spacer()
                Button {
                    DLHaptics.selection()
                    dismiss()
                    onReassess(item)
                } label: {
                    Label("Reassess Take", systemImage: "square.and.pencil")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(Capsule().fill(DLTheme.accent.opacity(0.18)))
                        .foregroundStyle(DLTheme.accent)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.surfaceElevated))
    }

    // MARK: - Actions

    private func runCheck(catalysts: [OpinionCatalystInput], sourceLabel: String) async {
        isChecking = true
        errorMessage = nil
        defer { isChecking = false }
        do {
            let res = try await appState.reviewOpinionTriggers(
                sport: sport,
                catalysts: catalysts,
                rankDeltaThreshold: rankDeltaThreshold
            )
            lastResult = res
            lastCheckSourceLabel = sourceLabel
            if res.count > 0 {
                DLHaptics.warning()
            } else {
                DLHaptics.success()
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
