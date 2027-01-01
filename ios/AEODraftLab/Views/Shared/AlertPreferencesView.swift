import SwiftUI

/// Alert preferences & dry-run push preview screen backed by `/api/mobile/push/prefs`
/// and `/api/mobile/push/preview`. Works right away for configuring rules and verifying
/// zero-noise push candidates before APNs keys are added in Phase 2.
struct AlertPreferencesView: View {
    @Environment(AppState.self) private var appState
    @State private var draft: MobilePushPrefs = .defaults
    @State private var emailEnabled = false
    @State private var emailTo = ""
    @State private var emailCadence = "morning"
    @State private var emailHourPt = 8
    @State private var emailNightHourPt = 19
    @State private var showEmailFallback = false
    @State private var includeAlreadySent = false
    @State private var savedBanner: String?

    var body: some View {
        ZStack {
            DLTheme.canvas.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    // Server & Device Readiness Card
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Label("APNs Delivery Status", systemImage: "bell.badge.fill")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(DLTheme.ink)
                            Spacer()
                            MetaTagPill(
                                text: appState.apnsConfigured ? "APNs Live" : "Dry-Run Ready",
                                tint: appState.apnsConfigured ? DLTheme.positive : DLTheme.warning
                            )
                        }
                        HStack {
                            Text("This Device Permission")
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                            Spacer()
                            if appState.pushManager.authorizationStatus == .notDetermined {
                                Button("Allow Notifications") {
                                    Task { _ = await appState.pushManager.requestPermissionIfNeeded() }
                                }
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DLTheme.accent)
                            } else if appState.pushManager.authorizationStatus == .denied {
                                Button("Denied · Open Settings") {
                                    appState.pushManager.openSystemNotificationSettings()
                                }
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DLTheme.warning)
                            } else {
                                Text(appState.pushManager.statusLabel)
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(DLTheme.positive)
                            }
                        }
                        HStack {
                            Text("Registered iOS Devices")
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                            Spacer()
                            Text("\(appState.registeredDevicesCount)")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(DLTheme.ink)
                        }
                        if !appState.registeredDevices.isEmpty {
                            VStack(spacing: 6) {
                                ForEach(appState.registeredDevices) { device in
                                    HStack(spacing: 8) {
                                        VStack(alignment: .leading, spacing: 2) {
                                            HStack(spacing: 6) {
                                                Text(device.deviceName)
                                                    .font(.caption.weight(.semibold))
                                                    .foregroundStyle(DLTheme.ink)
                                                    .lineLimit(1)
                                                MetaTagPill(
                                                    text: device.environment == "sandbox" ? "Sandbox" : "Prod",
                                                    tint: device.environment == "sandbox" ? DLTheme.warning : DLTheme.positive
                                                )
                                            }
                                            Text("\(device.tokenHint) · \(DLTimeFormat.relativeOrShort(ms: device.updatedAt ?? device.registeredAt))")
                                                .font(.caption2.monospaced())
                                                .foregroundStyle(DLTheme.muted)
                                                .lineLimit(1)
                                        }
                                        Spacer(minLength: 4)
                                        Button(role: .destructive) {
                                            Task {
                                                if await appState.removeMobileDevice(tokenHash: device.tokenHash) {
                                                    DLHaptics.success()
                                                    savedBanner = "Removed \(device.deviceName) from APNs delivery."
                                                    Task {
                                                        try? await Task.sleep(for: .seconds(2.5))
                                                        savedBanner = nil
                                                    }
                                                }
                                            }
                                        } label: {
                                            Image(systemName: "trash")
                                                .font(.caption)
                                                .foregroundStyle(DLTheme.danger)
                                                .padding(6)
                                                .background(Circle().fill(DLTheme.errorBg.opacity(0.4)))
                                        }
                                        .buttonStyle(.plain)
                                        .disabled(appState.isLoadingPush)
                                        .accessibilityLabel("Remove \(device.deviceName)")
                                    }
                                    .padding(8)
                                    .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                                }
                            }
                        }
                        if let regErr = appState.pushManager.registrationError {
                            Text("APNs note: \(regErr)")
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                        if !appState.apnsConfigured {
                            Text("All filter, dedup, and quiet-hour rules are live on the Worker now. Adding APNs secrets after Apple Developer enrollment activates live delivery with zero app redesign.")
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                        }
                    }
                    .dlCard()

                    if let err = appState.pushError {
                        InlineErrorBanner(message: err)
                    }

                    if let savedBanner {
                        HStack(spacing: 8) {
                            Image(systemName: "checkmark.circle.fill")
                                .foregroundStyle(DLTheme.positive)
                            Text(savedBanner)
                                .font(.caption.weight(.medium))
                                .foregroundStyle(DLTheme.safeFg)
                            Spacer()
                        }
                        .padding(10)
                        .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.safeBg.opacity(0.4)))
                    }

                    // Master & Quiet Hours
                    VStack(alignment: .leading, spacing: 12) {
                        Text("DELIVERY & QUIET HOURS (PACIFIC)")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(DLTheme.muted)

                        Toggle("Enable Push Alerts", isOn: $draft.enabled)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(DLTheme.ink)
                            .tint(DLTheme.accent)

                        Toggle("Quiet Hours (defer overnight pings)", isOn: $draft.quietHoursEnabled)
                            .font(.subheadline)
                            .foregroundStyle(DLTheme.ink)
                            .tint(DLTheme.accent)

                        if draft.quietHoursEnabled {
                            HStack {
                                Picker("Start", selection: $draft.quietStartHourPt) {
                                    ForEach(0..<24, id: \.self) { h in
                                        Text(formatHour(h)).tag(h)
                                    }
                                }
                                .pickerStyle(.menu)
                                .tint(DLTheme.accent)

                                Text("to")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)

                                Picker("End", selection: $draft.quietEndHourPt) {
                                    ForEach(0..<24, id: \.self) { h in
                                        Text(formatHour(h)).tag(h)
                                    }
                                }
                                .pickerStyle(.menu)
                                .tint(DLTheme.accent)
                                Spacer()
                            }
                        }
                    }
                    .dlCard()

                    // Actionable Alert Categories
                    VStack(alignment: .leading, spacing: 10) {
                        Text("ACTIONABLE ALERT TRIGGERS")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(DLTheme.muted)

                        toggleRow("Confirmed OUT / INJ starter w/ bench option", isOn: $draft.notifyOutStarter)
                        toggleRow("Empty legal starter slot", isOn: $draft.notifyEmptySlot)
                        toggleRow("Lineup reset, stranded add, or Sleeper IR block", isOn: $draft.notifyLineupReset)
                        toggleRow("Idle daily starter w/ playing bench (today/tomorrow)", isOn: $draft.notifyIdleSwap)
                        toggleRow("Commissioner setting change / IL-rule drift", isOn: $draft.notifyCommissionerChange)
                        toggleRow("Pre-lock Q/GTD → OUT star downgrade", isOn: $draft.notifyInjuryDowngrade)

                        Divider().overlay(DLTheme.border)
                        Text("Always silenced: Q/GTD alone, deliberate Yahoo healthy-in-IL stashes, intentional bench holds, and games-cap roto idle swaps.")
                            .font(.caption2)
                            .foregroundStyle(DLTheme.muted)
                    }
                    .dlCard()

                    // Per-League Mutes (when leagues are loaded)
                    if let leagues = appState.coverageSummary?.leagues, !leagues.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("PER-LEAGUE ALERTS")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(DLTheme.muted)

                            ForEach(leagues) { league in
                                let isMuted = draft.mutedLeagues.contains(league.leagueId)
                                Toggle(isOn: Binding(
                                    get: { !isMuted },
                                    set: { allow in
                                        if allow {
                                            draft.mutedLeagues.removeAll { $0 == league.leagueId }
                                        } else if !draft.mutedLeagues.contains(league.leagueId) {
                                            draft.mutedLeagues.append(league.leagueId)
                                        }
                                    }
                                )) {
                                    HStack(spacing: 6) {
                                        Text(league.leagueName)
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(DLTheme.ink)
                                        SportBadge(sport: league.sport)
                                        if league.isArchiveOnly {
                                            MetaTagPill(text: "Archive")
                                        }
                                    }
                                }
                                .tint(DLTheme.accent)
                            }
                        }
                        .dlCard()
                    }

                    // Save Button
                    Button {
                        Task {
                            if await appState.savePushPrefs(draft) {
                                savedBanner = "Alert preferences saved."
                                await appState.loadPushPreview(includeSent: includeAlreadySent)
                                Task {
                                    try? await Task.sleep(for: .seconds(2.5))
                                    savedBanner = nil
                                }
                            }
                        }
                    } label: {
                        HStack {
                            if appState.isLoadingPush {
                                ProgressView().controlSize(.small).tint(.white)
                            }
                            Text("Save Preferences")
                                .font(.subheadline.weight(.semibold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(DLTheme.accent))
                        .foregroundStyle(.white)
                    }
                    .disabled(appState.isLoadingPush)

                    // Dry-Run Preview Card
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Label("Dry-Run Push Preview", systemImage: "paperplane.circle.fill")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(DLTheme.ink)
                            Spacer()
                            Button("Run Preview") {
                                Task { await appState.loadPushPreview(includeSent: includeAlreadySent) }
                            }
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(DLTheme.accent)
                        }

                        Toggle("Include already-sent alerts", isOn: $includeAlreadySent)
                            .font(.caption)
                            .foregroundStyle(DLTheme.muted)
                            .tint(DLTheme.accent)

                        if let preview = appState.pushPreview {
                            HStack(spacing: 8) {
                                MetaTagPill(
                                    text: "\(preview.readyToSend) ready",
                                    tint: preview.readyToSend > 0 ? DLTheme.actionOrange : DLTheme.positive
                                )
                                MetaTagPill(text: "\(preview.suppressedCount) suppressed")
                                if preview.inQuietHours {
                                    MetaTagPill(text: "Quiet Hours Active", tint: DLTheme.warning)
                                }
                            }

                            if preview.notifications.isEmpty {
                                Text("No new push notifications would fire right now.")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.positive)
                            } else {
                                ForEach(preview.notifications) { notif in
                                    VStack(alignment: .leading, spacing: 4) {
                                        HStack {
                                            Text(notif.title)
                                                .font(.caption.weight(.bold))
                                                .foregroundStyle(DLTheme.ink)
                                            Spacer()
                                            if notif.interruptionLevel == "time-sensitive" {
                                                MetaTagPill(text: "Time-Sensitive", tint: DLTheme.danger)
                                            }
                                        }
                                        Text(notif.body)
                                            .font(.caption)
                                            .foregroundStyle(DLTheme.muted)
                                            .fixedSize(horizontal: false, vertical: true)
                                    }
                                    .padding(10)
                                    .background(RoundedRectangle(cornerRadius: 10).fill(DLTheme.surfaceElevated))
                                }
                            }

                            if !preview.suppressedReasons.isEmpty {
                                Text(
                                    "Suppressed noise: " +
                                    preview.suppressedReasons
                                        .map { "\($0.reason) (\($0.count))" }
                                        .joined(separator: ", ")
                                )
                                .font(.caption2)
                                .foregroundStyle(DLTheme.muted)
                            }
                        } else {
                            Text("Tap Run Preview to see exactly which notifications would fire across your leagues.")
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                        }
                    }
                    .dlCard()

                    // Temporary Morning Email Fallback (turn off once APNs is live)
                    DisclosureGroup(isExpanded: $showEmailFallback) {
                        VStack(alignment: .leading, spacing: 10) {
                            Toggle("Send briefing email", isOn: $emailEnabled)
                                .font(.caption)
                                .foregroundStyle(DLTheme.ink)
                                .tint(DLTheme.accent)

                            Picker("Cadence", selection: $emailCadence) {
                                Text("Morning Only").tag("morning")
                                Text("Morning & Night").tag("morning_and_night")
                            }
                            .pickerStyle(.segmented)

                            TextField("Recipient email", text: $emailTo)
                                .font(.caption)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(8)
                                .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                                .foregroundStyle(DLTheme.ink)

                            HStack {
                                Text("Morning after")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                Picker("Morning Hour PT", selection: $emailHourPt) {
                                    ForEach(0..<24, id: \.self) { h in
                                        Text(formatHour(h)).tag(h)
                                    }
                                }
                                .pickerStyle(.menu)
                                .tint(DLTheme.accent)
                                Spacer()
                            }

                            if emailCadence == "morning_and_night" {
                                HStack {
                                    Text("Nightly after")
                                        .font(.caption)
                                        .foregroundStyle(DLTheme.muted)
                                    Picker("Night Hour PT", selection: $emailNightHourPt) {
                                        ForEach(0..<24, id: \.self) { h in
                                            Text(formatHour(h)).tag(h)
                                        }
                                    }
                                    .pickerStyle(.menu)
                                    .tint(DLTheme.accent)
                                    Spacer()
                                }
                            }

                            HStack(spacing: 10) {
                                Button {
                                    Task {
                                        if await appState.saveEmailConfig(
                                            enabled: emailEnabled,
                                            to: emailTo.trimmingCharacters(in: .whitespacesAndNewlines),
                                            hourPt: emailHourPt,
                                            cadence: emailCadence,
                                            nightHourPt: emailNightHourPt
                                        ) {
                                            DLHaptics.success()
                                            savedBanner = emailEnabled
                                                ? (emailCadence == "morning_and_night" ? "Morning & nightly email briefing saved." : "Morning email briefing saved.")
                                                : "Temporary email briefing turned off."
                                            Task {
                                                try? await Task.sleep(for: .seconds(2.5))
                                                savedBanner = nil
                                            }
                                        }
                                    }
                                } label: {
                                    Text("Save Email Setting")
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 7)
                                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.surfaceElevated))
                                        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.border, lineWidth: 1))
                                        .foregroundStyle(DLTheme.accent)
                                }
                                .disabled(appState.isLoadingPush)

                                Button {
                                    Task {
                                        let trimmed = emailTo.trimmingCharacters(in: .whitespacesAndNewlines)
                                        let res = await appState.sendBriefingEmailNow(to: trimmed.isEmpty ? nil : trimmed)
                                        if res.ok {
                                            DLHaptics.success()
                                            savedBanner = res.message
                                            Task {
                                                try? await Task.sleep(for: .seconds(3.0))
                                                savedBanner = nil
                                            }
                                        } else {
                                            DLHaptics.warning()
                                            if appState.pushError == nil {
                                                appState.pushError = res.message
                                            }
                                        }
                                    }
                                } label: {
                                    Label("Send Now", systemImage: "paperplane.fill")
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 7)
                                        .background(RoundedRectangle(cornerRadius: 8).fill(DLTheme.accent.opacity(0.18)))
                                        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(DLTheme.accent.opacity(0.5), lineWidth: 1))
                                        .foregroundStyle(DLTheme.accent)
                                }
                                .disabled(appState.isLoadingPush)
                            }
                        }
                        .padding(.top, 8)
                    } label: {
                        HStack {
                            Label("Temporary Briefing Email", systemImage: "envelope.fill")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(DLTheme.ink)
                            Spacer()
                            MetaTagPill(
                                text: appState.emailConfig.enabled
                                    ? (appState.emailConfig.cadence == "morning_and_night" ? "2× Daily" : "Morning")
                                    : "Off",
                                tint: appState.emailConfig.enabled ? DLTheme.warning : DLTheme.muted
                            )
                        }
                    }
                    .tint(DLTheme.muted)
                    .dlCard()
                }
                .padding(16)
            }
        }
        .navigationTitle("Alerts & Push")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await appState.pushManager.refreshAuthorizationStatus()
            await appState.loadPushPrefs()
            draft = appState.pushPrefs
            emailEnabled = appState.emailConfig.enabled
            emailTo = appState.emailConfig.to
            emailCadence = appState.emailConfig.cadence
            emailHourPt = appState.emailConfig.hourPt
            emailNightHourPt = appState.emailConfig.nightHourPt
            await appState.loadPushPreview(includeSent: includeAlreadySent)
        }
    }

    private func toggleRow(_ title: String, isOn: Binding<Bool>) -> some View {
        Toggle(title, isOn: isOn)
            .font(.caption)
            .foregroundStyle(DLTheme.ink)
            .tint(DLTheme.accent)
    }

    private func formatHour(_ h: Int) -> String {
        let hour12 = h % 12 == 0 ? 12 : h % 12
        let suffix = h < 12 ? "AM" : "PM"
        return "\(hour12) \(suffix)"
    }
}
