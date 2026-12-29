import SwiftUI

struct SignInView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        ZStack {
            DLTheme.canvas.ignoresSafeArea()

            VStack(spacing: 24) {
                Spacer()

                // Brand Hero
                VStack(spacing: 12) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 22, style: .continuous)
                            .fill(
                                LinearGradient(
                                    colors: [DLTheme.accent, Color(hex: 0x2563EB)],
                                    startPoint: .topLeading,
                                    endPoint: .bottomTrailing
                                )
                            )
                            .frame(width: 74, height: 74)
                        Image(systemName: "shield.lefthalf.filled.badge.checkmark")
                            .font(.system(size: 34, weight: .semibold))
                            .foregroundStyle(.white)
                    }
                    .shadow(color: DLTheme.accent.opacity(0.35), radius: 16, y: 8)

                    Text("AEO Draft Lab")
                        .font(.largeTitle.bold())
                        .foregroundStyle(DLTheme.ink)

                    Text("In-season lineup safety, 5-minute briefings, and low-noise fantasy alerts across all your leagues.")
                        .font(.subheadline)
                        .foregroundStyle(DLTheme.muted)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 12)
                }

                // Core Guarantees
                VStack(alignment: .leading, spacing: 12) {
                    featureRow(
                        icon: "exclamationmark.triangle.fill",
                        tint: DLTheme.actionOrange,
                        title: "Actionable First",
                        detail: "Confirmed OUT starters, empty slots, and commissioner setting changes pinned at the top."
                    )
                    featureRow(
                        icon: "lock.shield.fill",
                        tint: DLTheme.positive,
                        title: "Strictly Read-Only",
                        detail: "Never executes Yahoo, Sleeper, or Fantrax lineup, waiver, or trade writes."
                    )
                    featureRow(
                        icon: "bell.badge.fill",
                        tint: DLTheme.accent,
                        title: "Zero-Noise Design",
                        detail: "Ignores Q/GTD noise and deliberate Yahoo IL stashes. Native APNs alerts arrive in Phase 2."
                    )
                }
                .dlCard()

                if let error = appState.auth.authError {
                    InlineErrorBanner(message: error)
                }

                VStack(spacing: 12) {
                    Button {
                        Task {
                            await appState.auth.signInWithGoogle()
                            if appState.auth.isAuthenticated {
                                await appState.refreshAll()
                            }
                        }
                    } label: {
                        HStack(spacing: 10) {
                            if appState.auth.isSigningIn {
                                ProgressView()
                                    .tint(.white)
                            } else {
                                Image(systemName: "person.badge.key.fill")
                                    .font(.headline)
                            }
                            Text(appState.auth.isSigningIn ? "Signing in…" : "Sign in with Google")
                                .font(.headline)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 15)
                        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(DLTheme.accent))
                        .foregroundStyle(.white)
                    }
                    .disabled(appState.auth.isSigningIn)

                    Button {
                        appState.auth.enterDemoMode()
                        Task { await appState.refreshAll() }
                    } label: {
                        Text("Preview with Sample Data")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(DLTheme.surfaceElevated))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(DLTheme.border, lineWidth: 1))
                            .foregroundStyle(DLTheme.muted)
                    }
                    .disabled(appState.auth.isSigningIn)
                }

                Spacer()

                Text("Backend: \(appState.auth.baseURL.host ?? "")")
                    .font(.caption2.monospaced())
                    .foregroundStyle(DLTheme.muted.opacity(0.75))
            }
            .padding(.horizontal, 22)
            .padding(.vertical, 16)
        }
    }

    private func featureRow(icon: String, tint: Color, title: String, detail: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(tint)
                .frame(width: 24, height: 24)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DLTheme.ink)
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(DLTheme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
