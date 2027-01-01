import SwiftUI

/// Tab 3: P3 Versioned Player Opinions (NBA / NHL / NFL) with search, inline version history,
/// and 1-tap update to record new versioned takes without losing prior reasoning.
struct OpinionsView: View {
    @Environment(AppState.self) private var appState
    @State private var editorDraft: OpinionDraft?
    @State private var isEditingExisting = false
    @State private var showingTriggersSheet = false
    @State private var pendingReassessDraft: (draft: OpinionDraft, isEditing: Bool)?
    @State private var expandedKeys: Set<String> = []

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
                                DLHaptics.selection()
                                Task { await appState.loadOpinions(sport: newSport) }
                            }
                        )) {
                            ForEach(sports, id: \.self) { sport in
                                Text(sport.uppercased()).tag(sport)
                            }
                        }
                        .pickerStyle(.segmented)
                        .padding(.horizontal, 16)

                        triggerCheckBanner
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
                        } else if appState.filteredOpinions.isEmpty {
                            VStack(spacing: 8) {
                                Image(systemName: "text.bubble")
                                    .font(.title2)
                                    .foregroundStyle(DLTheme.muted)
                                Text(
                                    appState.opinionSearchText.isEmpty
                                        ? "No \(appState.opinionsSport.uppercased()) player opinions yet."
                                        : "No opinions match “\(appState.opinionSearchText)”."
                                )
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(DLTheme.ink)
                                Text("Capture reasoned takes with scope & confidence. Catalysts surface exceptions without silently mutating your opinion.")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                    .multilineTextAlignment(.center)

                                let trimmedQuery = appState.opinionSearchText.trimmingCharacters(in: .whitespacesAndNewlines)
                                if !trimmedQuery.isEmpty {
                                    Button {
                                        DLHaptics.selection()
                                        isEditingExisting = false
                                        editorDraft = OpinionDraft(player: trimmedQuery, sport: appState.opinionsSport)
                                    } label: {
                                        Label("Add Opinion for “\(trimmedQuery)”", systemImage: "plus.circle.fill")
                                            .font(.caption.weight(.semibold))
                                            .padding(.horizontal, 12)
                                            .padding(.vertical, 7)
                                            .background(Capsule().fill(DLTheme.accent))
                                            .foregroundStyle(.white)
                                    }
                                    .buttonStyle(.plain)
                                    .padding(.top, 4)
                                }
                            }
                            .frame(maxWidth: .infinity)
                            .dlCard()
                            .padding(.horizontal, 16)
                        } else {
                            LazyVStack(spacing: 12) {
                                ForEach(appState.filteredOpinions) { op in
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
            .searchable(
                text: Binding(
                    get: { appState.opinionSearchText },
                    set: { appState.opinionSearchText = $0 }
                ),
                placement: .navigationBarDrawer(displayMode: .automatic),
                prompt: "Search player, stance, or reasoning"
            )
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        DLHaptics.selection()
                        showingTriggersSheet = true
                    } label: {
                        Image(systemName: "bolt.badge.clock")
                            .foregroundStyle(DLTheme.accent)
                    }
                    .accessibilityLabel("Check catalyst triggers")
                    Button {
                        isEditingExisting = false
                        editorDraft = OpinionDraft(sport: appState.opinionsSport)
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
            .sheet(isPresented: $showingTriggersSheet, onDismiss: {
                if let pending = pendingReassessDraft {
                    pendingReassessDraft = nil
                    isEditingExisting = pending.isEditing
                    editorDraft = pending.draft
                }
            }) {
                OpinionTriggersSheet(sport: appState.opinionsSport) { trigger in
                    if let existing = appState.opinions.first(where: { $0.key == trigger.opinionKey }) {
                        pendingReassessDraft = (OpinionDraft(from: existing), true)
                    } else {
                        pendingReassessDraft = (
                            OpinionDraft(
                                player: trigger.player,
                                sport: appState.opinionsSport,
                                scope: trigger.scope,
                                teamContext: trigger.teamContext,
                                stance: trigger.currentStance,
                                confidence: trigger.currentConfidence,
                                reasoning: "",
                                excluded: trigger.wasExcluded
                            ),
                            false
                        )
                    }
                }
            }
            .sheet(isPresented: Binding(
                get: { editorDraft != nil },
                set: { if !$0 { editorDraft = nil } }
            )) {
                if let draft = editorDraft {
                    AddOpinionSheet(initialDraft: draft, isEditing: isEditingExisting)
                }
            }
            .task {
                if appState.opinions.isEmpty {
                    await appState.loadOpinions()
                }
            }
        }
    }

    private var triggerCheckBanner: some View {
        let injuryCount = OpinionCatalystInput.fromInjuryChanges(
            appState.injuryLog?.recentChanges(withinHours: 24) ?? [],
            sport: appState.opinionsSport
        ).count

        return Button {
            DLHaptics.selection()
            showingTriggersSheet = true
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "bolt.badge.clock.fill")
                    .font(.subheadline)
                    .foregroundStyle(DLTheme.accent)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Check Catalyst Triggers")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(DLTheme.ink)
                    Text(
                        injuryCount > 0
                            ? "\(injuryCount) 24h \(appState.opinionsSport.uppercased()) injury update\(injuryCount == 1 ? "" : "s") ready to scan, or test any catalyst"
                            : "Test role, depth-chart, trade, or rank shifts against your takes"
                    )
                    .font(.caption2)
                    .foregroundStyle(DLTheme.muted)
                    .lineLimit(1)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(DLTheme.muted)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(DLTheme.surface))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(DLTheme.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private func opinionCard(_ op: PlayerOpinion) -> some View {
        let isExpanded = expandedKeys.contains(op.key)

        return VStack(alignment: .leading, spacing: 8) {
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
                MetaTagPill(text: "v\(op.version)", tint: op.version > 1 ? DLTheme.accent : DLTheme.muted)
                Spacer()
            }

            Text(op.reasoning)
                .font(.subheadline)
                .foregroundStyle(DLTheme.ink.opacity(0.92))
                .fixedSize(horizontal: false, vertical: true)

            HStack {
                if let updated = op.updatedAt {
                    Text("Updated \(DLTimeFormat.relativeOrShort(ms: updated))")
                        .font(.caption2)
                        .foregroundStyle(DLTheme.muted)
                }
                Spacer()
                if !op.history.isEmpty {
                    Button(isExpanded ? "Hide History" : "History (\(op.history.count))") {
                        if isExpanded { expandedKeys.remove(op.key) } else { expandedKeys.insert(op.key) }
                    }
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(DLTheme.muted)
                }
                Button("Update Take") {
                    isEditingExisting = true
                    editorDraft = OpinionDraft(from: op)
                }
                .font(.caption2.weight(.semibold))
                .foregroundStyle(DLTheme.accent)
            }

            if isExpanded && !op.history.isEmpty {
                Divider().overlay(DLTheme.border)
                VStack(alignment: .leading, spacing: 6) {
                    Text("PRIOR VERSIONS")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(DLTheme.muted)
                    ForEach(op.history) { prior in
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text("v\(prior.version)")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(DLTheme.accent)
                                Text("\(prior.stance.uppercased()) · \(prior.confidence.capitalized)")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(DLTheme.muted)
                                Spacer()
                                Text(DLTimeFormat.relativeOrShort(ms: prior.updatedAt))
                                    .font(.caption2)
                                    .foregroundStyle(DLTheme.muted)
                            }
                            Text(prior.reasoning)
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(8)
                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                    }
                }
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

    let isEditing: Bool
    @State private var draft: OpinionDraft
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(initialDraft: OpinionDraft, isEditing: Bool) {
        self.isEditing = isEditing
        _draft = State(initialValue: initialDraft)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()
                Form {
                    Section("Player & Scope") {
                        TextField("Player name", text: $draft.player)
                            .disabled(isEditing)
                        Picker("Sport", selection: $draft.sport) {
                            Text("NBA").tag("nba")
                            Text("NHL").tag("nhl")
                            Text("NFL").tag("nfl")
                        }
                        .disabled(isEditing)
                        Picker("Scope", selection: $draft.scope) {
                            Text("Redraft").tag("redraft")
                            Text("Dynasty").tag("dynasty")
                            Text("Keeper").tag("keeper")
                        }
                        .disabled(isEditing)
                        Picker("Team Context", selection: $draft.teamContext) {
                            Text("General").tag("general")
                            Text("Contender").tag("contender")
                            Text("Rebuilding").tag("rebuilding")
                        }
                        .disabled(isEditing)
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
            .navigationTitle(isEditing ? "Update Opinion" : "Save Opinion")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "Saving…" : (isEditing ? "Save New Version" : "Save")) {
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
