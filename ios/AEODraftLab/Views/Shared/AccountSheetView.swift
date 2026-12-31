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
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .foregroundStyle(DLTheme.accent)
                }
            }
        }
    }

    private var initials: String {
        let name = appState.auth.currentUser?.name ?? "AD"
        let parts = name.split(separator: " ").prefix(2)
        return parts.compactMap { $0.first.map(String.init) }.joined().uppercased()
    }
}
