import SwiftUI

/// Tab 3: P3 Versioned Player Opinions (NBA / NHL / NFL).
struct OpinionsView: View {
    @Environment(AppState.self) private var appState
    @State private var showingAddSheet = false

    private let sports = ["nba", "nhl", "nfl"]

    var body: some View {
        NavigationStack {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Picker("Sport", selection: Binding(
                            get: { appState.opinionsSport },
                            set: { newSport in
                                Task { await appState.loadOpinions(sport: newSport) }
                            }
                        )) {
                            ForEach(sports, id: \.self) { sport in
                                Text(sport.uppercased()).tag(sport)
                            }
                        }
                        .pickerStyle(.segmented)
                        .padding(.horizontal, 16)

                        if let err = appState.opinionsError {
                            InlineErrorBanner(message: err) {
                                Task { await appState.loadOpinions() }
                            }
                            .padding(.horizontal, 16)
                        }

                        if appState.isLoadingOpinions && appState.opinions.isEmpty {
                            ProgressView("Loading opinions…")
                                .tint(DLTheme.accent)
                                .foregroundStyle(DLTheme.muted)
                                .frame(maxWidth: .infinity, minHeight: 200)
                        } else if appState.opinions.isEmpty {
                            VStack(spacing: 8) {
                                Image(systemName: "text.bubble")
                                    .font(.title2)
                                    .foregroundStyle(DLTheme.muted)
                                Text("No \(appState.opinionsSport.uppercased()) player opinions yet.")
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(DLTheme.ink)
                                Text("Capture reasoned takes with scope & confidence. Catalysts will flag exceptions without silently mutating your opinion.")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                    .multilineTextAlignment(.center)
                            }
                            .frame(maxWidth: .infinity)
                            .dlCard()
                            .padding(.horizontal, 16)
                        } else {
                            LazyVStack(spacing: 12) {
                                ForEach(appState.opinions) { op in
                                    opinionCard(op)
                                }
                            }
                            .padding(.horizontal, 16)
                        }
                    }
                    .padding(.vertical, 12)
                }
                .refreshable {
                    await appState.loadOpinions()
                }
            }
            .navigationTitle("Opinions")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        showingAddSheet = true
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .foregroundStyle(DLTheme.accent)
                    }
                    Button {
                        appState.showingAccountSheet = true
                    } label: {
                        Image(systemName: "person.crop.circle")
                            .foregroundStyle(DLTheme.ink)
                    }
                }
            }
            .sheet(isPresented: $showingAddSheet) {
                AddOpinionSheet(initialSport: appState.opinionsSport)
            }
            .task {
                if appState.opinions.isEmpty {
                    await appState.loadOpinions()
                }
            }
        }
    }

    private func opinionCard(_ op: PlayerOpinion) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(op.player)
                    .font(.headline)
                    .foregroundStyle(DLTheme.ink)
                Spacer()
                stancePill(op.stance, excluded: op.excluded)
            }

            HStack(spacing: 6) {
                MetaTagPill(text: op.scope.capitalized)
                MetaTagPill(text: op.teamContext.capitalized)
                MetaTagPill(text: "\(op.confidence.capitalized) conf")
                MetaTagPill(text: "v\(op.version)")
                Spacer()
            }

            Text(op.reasoning)
                .font(.subheadline)
                .foregroundStyle(DLTheme.ink.opacity(0.92))
                .fixedSize(horizontal: false, vertical: true)

            if let updated = op.updatedAt {
                Text("Updated \(DLTimeFormat.relativeOrShort(ms: updated))")
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
            }
        }
        .dlCard()
    }

    private func stancePill(_ stance: String, excluded: Bool) -> some View {
        let color: Color
        switch stance.lowercased() {
        case "like", "target": color = DLTheme.positive
        case "dislike", "avoid", "exclude": color = DLTheme.danger
        default: color = DLTheme.muted
        }
        let label = excluded ? "EXCLUDED" : stance.uppercased()
        return Text(label)
            .font(.system(size: 10, weight: .bold))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Capsule().fill(color.opacity(0.2)))
            .foregroundStyle(color)
    }
}

private struct AddOpinionSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    @State private var draft: OpinionDraft
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(initialSport: String) {
        _draft = State(initialValue: OpinionDraft(sport: initialSport))
    }

    var body: some View {
        NavigationStack {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()
                Form {
                    Section("Player & Scope") {
                        TextField("Player name", text: $draft.player)
                        Picker("Sport", selection: $draft.sport) {
                            Text("NBA").tag("nba")
                            Text("NHL").tag("nhl")
                            Text("NFL").tag("nfl")
                        }
                        Picker("Scope", selection: $draft.scope) {
                            Text("Redraft").tag("redraft")
                            Text("Dynasty").tag("dynasty")
                            Text("Keeper").tag("keeper")
                        }
                        Picker("Team Context", selection: $draft.teamContext) {
                            Text("General").tag("general")
                            Text("Contender").tag("contender")
                            Text("Rebuilding").tag("rebuilding")
                        }
                    }
                    .listRowBackground(DLTheme.surface)

                    Section("Assessment") {
                        Picker("Stance", selection: $draft.stance) {
                            Text("Like").tag("like")
                            Text("Target").tag("target")
                            Text("Neutral").tag("neutral")
                            Text("Dislike").tag("dislike")
                            Text("Avoid").tag("avoid")
                            Text("Exclude").tag("exclude")
                        }
                        Picker("Confidence", selection: $draft.confidence) {
                            Text("Low").tag("low")
                            Text("Medium").tag("medium")
                            Text("High").tag("high")
                        }
                        TextField("Reasoning (required)", text: $draft.reasoning, axis: .vertical)
                            .lineLimit(3...6)
                    }
                    .listRowBackground(DLTheme.surface)

                    if let errorMessage {
                        Section {
                            Text(errorMessage).font(.caption).foregroundStyle(DLTheme.danger)
                        }
                        .listRowBackground(DLTheme.surface)
                    }
                }
                .scrollContentBackground(.hidden)
            }
            .navigationTitle("Save Opinion")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "Saving…" : "Save") {
                        Task { await save() }
                    }
                    .disabled(
                        isSaving ||
                        draft.player.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                        draft.reasoning.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    )
                }
            }
        }
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }
        do {
            try await appState.addOpinion(draft)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
