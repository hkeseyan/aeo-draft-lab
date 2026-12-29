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
        }
    }

    private func submit() async {
        let desc = descriptionText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !desc.isEmpty else { return }
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        if appState.auth.isDemoMode {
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
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
