import Foundation
import Observation
import UIKit
import UserNotifications

/// Manages native iOS notification permission, APNs device-token registration with
/// `/api/mobile/devices`, and APNs payload deep-link extraction.
/// Safe without push entitlements on Simulator or Personal Team builds; once the
/// Push Notifications capability (`aps-environment`) is enabled, registration runs
/// automatically with zero additional code changes.
@MainActor
@Observable
final class PushRegistrationManager {
    private(set) var authorizationStatus: UNAuthorizationStatus = .notDetermined
    private(set) var lastRegisteredTokenHash: String?
    private(set) var registrationError: String?

    var statusLabel: String {
        switch authorizationStatus {
        case .authorized: return "Allowed"
        case .provisional: return "Provisional"
        case .ephemeral: return "Ephemeral"
        case .denied: return "Denied"
        case .notDetermined: return "Not Set"
        @unknown default: return "Unknown"
        }
    }

    func refreshAuthorizationStatus() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        authorizationStatus = settings.authorizationStatus
    }

    func requestPermissionIfNeeded() async -> Bool {
        registrationError = nil
        do {
            let granted = try await UNUserNotificationCenter.current().requestAuthorization(
                options: [.alert, .badge, .sound, .timeSensitive]
            )
            await refreshAuthorizationStatus()
            if granted {
                UIApplication.shared.registerForRemoteNotifications()
            }
            return granted
        } catch {
            registrationError = error.localizedDescription
            return false
        }
    }

    func openSystemNotificationSettings() {
        guard let url = URL(string: UIApplication.openNotificationSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }

    func handleDeviceToken(_ tokenData: Data, api: DraftLabAPI) async {
        let hex = tokenData.map { String(format: "%02x", $0) }.joined()
        #if DEBUG
        let env = "sandbox"
        #else
        let env = "production"
        #endif
        do {
            let res = try await api.registerDeviceToken(
                hex,
                environment: env,
                deviceName: UIDevice.current.name
            )
            lastRegisteredTokenHash = res.device.tokenHash
            registrationError = nil
        } catch {
            registrationError = error.localizedDescription
        }
    }

    func handleRegistrationFailure(_ error: Error) {
        // Simulator and Personal Team builds without aps-environment report an entitlement error;
        // surface cleanly without alarming crashes.
        registrationError = error.localizedDescription
    }

    func unregisterCurrentDevice(api: DraftLabAPI) async {
        guard let hash = lastRegisteredTokenHash else { return }
        lastRegisteredTokenHash = nil
        _ = try? await api.deleteDevice(tokenHash: hash)
    }

    /// Parses deep-link URL from an APNs `userInfo` dictionary (`deepLink` or `leagueId`).
    nonisolated static func deepLinkURL(from userInfo: [AnyHashable: Any]) -> URL? {
        if let raw = userInfo["deepLink"] as? String,
           let url = URL(string: raw),
           url.scheme == AuthManager.callbackScheme {
            return url
        }
        if let leagueId = userInfo["leagueId"] as? String,
           !leagueId.isEmpty,
           let url = URL(string: "\(AuthManager.callbackScheme)://league/\(leagueId)") {
            return url
        }
        return nil
    }
}
