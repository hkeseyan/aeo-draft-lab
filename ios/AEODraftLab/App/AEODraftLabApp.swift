import SwiftUI
import UIKit
import UserNotifications

@MainActor
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    weak var appState: AppState?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        guard let appState, appState.auth.isAuthenticated, !appState.auth.isDemoMode else { return }
        Task { @MainActor in
            await appState.pushManager.handleDeviceToken(deviceToken, api: appState.api)
            await appState.loadPushPrefs()
        }
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        appState?.pushManager.handleRegistrationFailure(error)
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound, .badge]
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let url = PushRegistrationManager.deepLinkURL(from: response.notification.request.content.userInfo)
        guard let url else { return }
        await MainActor.run {
            self.appState?.handleIncomingURL(url)
        }
    }
}

@main
struct AEODraftLabApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var appState: AppState

    init() {
        let state = AppState()
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if args.contains("--preview-demo") {
            state.auth.enterDemoMode()
        }
        if args.contains("--tab=leagues") {
            state.selectedTab = .leagues
        } else if args.contains("--tab=opinions") {
            state.selectedTab = .opinions
        }
        if let leagueArg = args.first(where: { $0.hasPrefix("--league=") }) {
            let leagueId = String(leagueArg.dropFirst("--league=".count))
            if !leagueId.isEmpty {
                state.selectedTab = .leagues
                state.pendingDeepLinkLeagueId = leagueId
            }
        }
        if args.contains("--alerts") {
            state.showingAccountSheet = true
            state.autoOpenAlertsInAccount = true
        }
        #endif
        _appState = State(initialValue: state)
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appState)
                .preferredColorScheme(.dark)
                .tint(DLTheme.accent)
                .onAppear {
                    appDelegate.appState = appState
                }
                .onOpenURL { url in
                    appState.handleIncomingURL(url)
                }
        }
    }
}

private struct RootView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if appState.auth.isAuthenticated {
                MainTabView()
                    .task {
                        await appState.loadInitialIfNeeded()
                        await appState.pushManager.refreshAuthorizationStatus()
                        await appState.syncAppIconBadge()
                    }
                    .onChange(of: scenePhase) { _, phase in
                        if phase == .active {
                            Task { await appState.refreshIfStaleOnForeground() }
                        }
                    }
            } else {
                SignInView()
            }
        }
        .sheet(isPresented: Binding(
            get: { appState.showingAccountSheet },
            set: { appState.showingAccountSheet = $0 }
        )) {
            AccountSheetView()
                .preferredColorScheme(.dark)
        }
    }
}

private struct MainTabView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        let actionCount = appState.briefing?.actionItems.count ?? 0

        TabView(selection: Binding(
            get: { appState.selectedTab },
            set: { appState.selectedTab = $0 }
        )) {
            Tab("Today", systemImage: "sun.max.fill", value: MainTab.today) {
                TodayView()
            }
            .badge(actionCount)

            Tab("Leagues", systemImage: "shield.checkered", value: MainTab.leagues) {
                LeaguesView()
            }

            Tab("Opinions", systemImage: "text.bubble.fill", value: MainTab.opinions) {
                OpinionsView()
            }
        }
        .tint(DLTheme.accent)
    }
}
