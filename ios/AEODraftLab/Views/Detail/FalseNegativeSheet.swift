import SwiftUI

struct FalseNegativeSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let leagueId: String
    let leagueName: String

    @State private var category = "lineup"
    @State private var player = ""
    @State private var descriptionText = ""
    @State private var isSubmitting = false
    @State private var errorMessage: String?
    @State private var history: [FalseNegativeRecord] = []
    @State private var isLoadingHistory = false

    private let categories = ["lineup", "injury", "settings", "transactions", "other"]

    var body: some View {
        NavigationStack {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()

                Form {
                    Section {
                        Picker("Category", selection: $category) {
                            ForEach(categories, id: \.self) { cat in
                                Text(cat.capitalized).tag(cat)
                            }
                        }
                        TextField("Player name (optional)", text: $player)
                        TextField("What did Draft Lab miss?", text: $descriptionText, axis: .vertical)
                            .lineLimit(3...6)
                    } header: {
                        Text(leagueName)
                    } footer: {
                        Text("Logged privately to Draft Lab KV so future audit rules can catch this edge case.")
                    }
                    .listRowBackground(DLTheme.surface)

                    if let errorMessage {
                        Section {
                            Text(errorMessage)
                                .foregroundStyle(DLTheme.danger)
                                .font(.caption)
                        }
                        .listRowBackground(DLTheme.surface)
                    }

                    if isLoadingHistory {
                        Section("Previously Logged") {
                            HStack(spacing: 8) {
                                ProgressView().controlSize(.small).tint(DLTheme.accent)
                                Text("Loading log history…")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                            }
                        }
                        .listRowBackground(DLTheme.surface)
                    } else if !history.isEmpty {
                        Section("Previously Logged (\(history.count))") {
                            ForEach(history.prefix(15)) { entry in
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack(spacing: 6) {
                                        MetaTagPill(text: entry.category.capitalized, tint: DLTheme.accent)
                                        if !entry.player.isEmpty {
                                            Text(entry.player)
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(DLTheme.ink)
                                        }
                                        Spacer()
                                        Text(entry.date)
                                            .font(.caption2)
                                            .foregroundStyle(DLTheme.muted)
                                    }
                                    Text(entry.description)
                                        .font(.caption)
                                        .foregroundStyle(DLTheme.ink.opacity(0.9))
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                                .padding(.vertical, 2)
                            }
                        }
                        .listRowBackground(DLTheme.surface)
                    }
                }
                .scrollContentBackground(.hidden)
            }
            .navigationTitle("Log Missed Issue")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSubmitting ? "Saving…" : "Save") {
                        Task { await submit() }
                    }
                    .disabled(isSubmitting || descriptionText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .task {
                await loadHistory()
            }
        }
    }

    private func loadHistory() async {
        if appState.auth.isDemoMode {
            history = SampleData.sampleFalseNegatives(for: leagueId)
            return
        }
        isLoadingHistory = true
        defer { isLoadingHistory = false }
        if let res = try? await appState.api.fetchFalseNegatives(leagueId: leagueId) {
            history = res.entries
        }
    }

    private func submit() async {
        let desc = descriptionText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !desc.isEmpty else { return }
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        if appState.auth.isDemoMode {
            DLHaptics.success()
            dismiss()
            return
        }
        do {
            _ = try await appState.api.logFalseNegative(
                leagueId: leagueId,
                category: category,
                player: player.trimmingCharacters(in: .whitespacesAndNewlines),
                description: desc
            )
            DLHaptics.success()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
