import SwiftUI

struct AccountSheetView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss
    @State private var showAlerts = false

    var body: some View {
        NavigationStack {
            ZStack {
                DLTheme.canvas.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 16) {
                        // Profile Card
                        VStack(alignment: .leading, spacing: 10) {
                            HStack(spacing: 12) {
                                ZStack {
                                    Circle()
                                        .fill(DLTheme.accent.opacity(0.22))
                                        .frame(width: 46, height: 46)
                                    Text(initials)
                                        .font(.headline.bold())
                                        .foregroundStyle(DLTheme.accent)
                                }
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(appState.auth.currentUser?.name ?? "Admin")
                                        .font(.headline)
                                        .foregroundStyle(DLTheme.ink)
                                    Text(appState.auth.currentUser?.email ?? "")
                                        .font(.caption)
                                        .foregroundStyle(DLTheme.muted)
                                }
                                Spacer()
                                MetaTagPill(
                                    text: appState.auth.isDemoMode ? "Preview" : "Admin",
                                    tint: appState.auth.isDemoMode ? DLTheme.warning : DLTheme.positive
                                )
                            }
                            Divider().overlay(DLTheme.border)
                            HStack {
                                Text("Worker Endpoint")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                Spacer()
                                Text(appState.auth.baseURL.host ?? "")
                                    .font(.caption.monospaced())
                                    .foregroundStyle(DLTheme.ink)
                            }
                            HStack {
                                Text("Token Storage")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                Spacer()
                                Text(appState.auth.isDemoMode ? "None (Offline Preview)" : "iOS Keychain (Bearer)")
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(DLTheme.positive)
                            }
                        }
                        .dlCard()

                        // Platform Connections Health Card (Read-Only)
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Label("Platform Connections", systemImage: "antenna.radiowaves.left.and.right")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                Spacer()
                                if appState.isLoadingYahooStatus {
                                    ProgressView().controlSize(.mini).tint(DLTheme.accent)
                                }
                            }

                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Yahoo Fantasy OAuth")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(DLTheme.ink)
                                    if let ys = appState.yahooStatus {
                                        if ys.connected {
                                            Text("Connected \(DLTimeFormat.relativeOrShort(ms: ys.connectedAt))")
                                                .font(.caption2)
                                                .foregroundStyle(DLTheme.muted)
                                        } else if ys.staleGrant {
                                            Text("OAuth client rotated — reconnect Yahoo in web app")
                                                .font(.caption2)
                                                .foregroundStyle(DLTheme.warning)
                                        } else {
                                            Text("Not connected — sign in to Yahoo from web Leagues tab")
                                                .font(.caption2)
                                                .foregroundStyle(DLTheme.danger)
                                        }
                                    } else {
                                        Text("Checking live Worker token health…")
                                            .font(.caption2)
                                            .foregroundStyle(DLTheme.muted)
                                    }
                                }
                                Spacer()
                                if let ys = appState.yahooStatus {
                                    MetaTagPill(
                                        text: ys.connected ? "Connected" : (ys.staleGrant ? "Stale Grant" : "Disconnected"),
                                        tint: ys.connected ? DLTheme.positive : (ys.staleGrant ? DLTheme.warning : DLTheme.danger)
                                    )
                                }
                            }

                            if let ys = appState.yahooStatus, !ys.connected || ys.staleGrant,
                               let reconnectURL = yahooReconnectWebURL {
                                Link(destination: reconnectURL) {
                                    Label("Reconnect Yahoo in Web App", systemImage: "safari")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(DLTheme.accent)
                                }
                            }

                            Divider().overlay(DLTheme.border)

                            HStack {
                                Text("Sleeper & Fantrax")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(DLTheme.ink)
                                Spacer()
                                MetaTagPill(text: "Public Read-Only", tint: DLTheme.positive)
                            }
                        }
                        .dlCard()

                        // Push Notifications & Dry-Run Preview Card
                        NavigationLink {
                            AlertPreferencesView()
                        } label: {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack {
                                    Label("Alerts & Push Preferences", systemImage: "bell.badge.fill")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(DLTheme.ink)
                                    Spacer()
                                    MetaTagPill(
                                        text: appState.apnsConfigured ? "APNs Live" : "Dry-Run Ready",
                                        tint: appState.apnsConfigured ? DLTheme.positive : DLTheme.accent
                                    )
                                    Image(systemName: "chevron.right")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(DLTheme.muted)
                                }
                                Text("Configure quiet hours (PT), toggle actionable triggers, mute specific leagues, and dry-run preview the exact push notifications that would fire right now.")
                                    .font(.caption)
                                    .foregroundStyle(DLTheme.muted)
                                    .multilineTextAlignment(.leading)
                            }
                            .dlCard()
                        }
                        .buttonStyle(.plain)

                        // Safety Boundary Card
                        VStack(alignment: .leading, spacing: 6) {
                            Label("Read-Only Safety Boundary", systemImage: "lock.shield.fill")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(DLTheme.positive)
                            Text("This companion never writes to Yahoo, Sleeper, or Fantrax rosters, waivers, or trades. Controls inside League Detail only update your private AEO Draft Lab audit preferences.")
                                .font(.caption)
                                .foregroundStyle(DLTheme.muted)
                        }
                        .dlCard()

                        Button(role: .destructive) {
                            Task {
                                if !appState.auth.isDemoMode {
                                    await appState.pushManager.unregisterCurrentDevice(api: appState.api)
                                }
                                await appState.auth.signOut()
                                appState.clearSessionState()
                                dismiss()
                            }
                        } label: {
                            Label(
                                appState.auth.isDemoMode ? "Exit Sample Preview" : "Sign Out & Revoke Token",
                                systemImage: "rectangle.portrait.and.arrow.right"
                            )
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 13)
                            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(DLTheme.errorBg.opacity(0.45)))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(DLTheme.danger.opacity(0.6), lineWidth: 1))
                            .foregroundStyle(DLTheme.errorFg)
                        }
                    }
                    .padding(16)
                }
            }
            .navigationTitle("Account & Safety")
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(isPresented: $showAlerts) {
                AlertPreferencesView()
            }
            .onAppear {
                if appState.autoOpenAlertsInAccount {
                    appState.autoOpenAlertsInAccount = false
                    showAlerts = true
                }
            }
            .task {
                await appState.loadYahooStatus()
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .foregroundStyle(DLTheme.accent)
                }
            }
        }
    }

    private var yahooReconnectWebURL: URL? {
        var comps = URLComponents(url: appState.auth.baseURL, resolvingAgainstBaseURL: false)
        comps?.fragment = "leagues"
        return comps?.url
    }

    private var initials: String {
        let name = appState.auth.currentUser?.name ?? "AD"
        let parts = name.split(separator: " ").prefix(2)
        return parts.compactMap { $0.first.map(String.init) }.joined().uppercased()
    }
}
