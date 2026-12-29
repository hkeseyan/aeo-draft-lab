import SwiftUI

@main
struct AEODraftLabApp: App {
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
        #endif
        _appState = State(initialValue: state)
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appState)
                .preferredColorScheme(.dark)
                .tint(DLTheme.accent)
                .onOpenURL { url in
                    appState.handleIncomingURL(url)
                }
        }
    }
}

private struct RootView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        Group {
            if appState.auth.isAuthenticated {
                MainTabView()
                    .task {
                        await appState.loadInitialIfNeeded()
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
