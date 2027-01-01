import AppIntents
import Foundation

/// Pure spoken-briefing formatter shared by Siri / Apple Shortcuts (`CheckLineupSafetyIntent`)
/// and unit tests. Always prioritizes `TODAY` / `NOW` urgent action items ahead of `TOMORROW`.
enum BriefingSpeechFormatter {
    static func spokenSummary(for briefing: DailyBriefingResponse, maxItems: Int = 3) -> String {
        let activeCount = briefing.coverage.total
        if briefing.actionItems.isEmpty {
            if activeCount > 0 {
                return "All clear across \(activeCount) active fantasy league\(activeCount == 1 ? "" : "s"). No open slots, confirmed OUT starters, or unacknowledged setting changes."
            }
            return "All clear. No urgent fantasy lineup issues right now."
        }

        let sorted = briefing.actionItems.sorted { lhs, rhs in
            let lu = lhs.resolvedUrgency
            let ru = rhs.resolvedUrgency
            if lu.tier != ru.tier { return lu.tier < ru.tier }
            return lhs.leagueName.localizedCaseInsensitiveCompare(rhs.leagueName) == .orderedAscending
        }
        let uniqueLeagues = Set(sorted.map(\.leagueId)).count
        let header = "You have \(sorted.count) action item\(sorted.count == 1 ? "" : "s") across \(uniqueLeagues) league\(uniqueLeagues == 1 ? "" : "s")."

        let snippets = sorted.prefix(maxItems).map { item -> String in
            let urgency = item.resolvedUrgency.label
            let cleanMsg = item.message
                .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
                .trimmingCharacters(in: .whitespacesAndNewlines)
            return "\(item.leagueName) (\(urgency)): \(cleanMsg)"
        }

        var parts = [header] + snippets
        if sorted.count > maxItems {
            let extra = sorted.count - maxItems
            parts.append("Plus \(extra) more in AEO Draft Lab.")
        }
        return parts.joined(separator: " ")
    }
}

/// Strictly read-only Siri & Apple Shortcuts intent that fetches the live 5-minute briefing
/// using the stored Keychain Bearer token and speaks/returns urgent lineup alerts.
struct CheckLineupSafetyIntent: AppIntent {
    static let title: LocalizedStringResource = "Check Fantasy Lineups"
    static let description = IntentDescription(
        "Runs a strictly read-only check of your live AEO Draft Lab 5-minute briefing and reports any urgent lineup alerts."
    )
    static let openAppWhenRun: Bool = false

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let spoken = await Self.fetchSpokenBriefing()
        return .result(value: spoken, dialog: IntentDialog(stringLiteral: spoken))
    }

    @MainActor
    private static func fetchSpokenBriefing() async -> String {
        let auth = AuthManager()
        guard auth.isAuthenticated, !auth.isDemoMode else {
            return "Sign in to AEO Draft Lab first to check your live fantasy lineups."
        }
        let api = DraftLabAPI(auth: auth)
        do {
            let briefing = try await api.fetchBriefing(date: "live")
            return BriefingSpeechFormatter.spokenSummary(for: briefing)
        } catch {
            return "Could not reach AEO Draft Lab right now: \(error.localizedDescription)"
        }
    }
}

/// Opens AEO Draft Lab directly to the Today briefing screen (ideal for iPhone Action Button or Spotlight).
struct OpenTodayBriefingIntent: AppIntent {
    static let title: LocalizedStringResource = "Open Today Briefing"
    static let description = IntentDescription("Opens your AEO Draft Lab 5-minute fantasy briefing.")
    static let openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult {
        .result()
    }
}

/// Registers built-in voice phrases with Siri, Spotlight, and the Apple Shortcuts app (zero paid entitlements).
struct AEODraftLabShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: CheckLineupSafetyIntent(),
            phrases: [
                "Check my lineups in \(.applicationName)",
                "Check fantasy briefing in \(.applicationName)",
                "Any lineup alerts in \(.applicationName)",
            ],
            shortTitle: "Check Lineups",
            systemImageName: "shield.checkered"
        )
        AppShortcut(
            intent: OpenTodayBriefingIntent(),
            phrases: [
                "Open today in \(.applicationName)",
                "Show my briefing in \(.applicationName)",
            ],
            shortTitle: "Today Briefing",
            systemImageName: "sun.max.fill"
        )
    }
}
