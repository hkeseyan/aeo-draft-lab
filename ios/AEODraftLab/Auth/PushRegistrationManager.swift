import Foundation
import Observation
import UIKit
import UserNotifications

/// Prepares native APNs registration & deep-link handling.
/// Once Apple Developer Program enrollment completes and the Push Notifications
/// capability (`aps-environment`) is enabled, `requestAndRegister()` registers
/// the APNs token with `/api/mobile/devices`.
@MainActor
@Observable
final class PushRegistrationManager {
    private(set) var authorizationStatus: UNAuthorizationStatus = .notDetermined
    private(set) var lastRegisteredTokenHash: String?
    private(set) var registrationError: String?

    func refreshAuthorizationStatus() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        authorizationStatus = settings.authorizationStatus
    }

    func requestPermissionIfNeeded() async -> Bool {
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

    func unregisterCurrentDevice(api: DraftLabAPI) async {
        guard let hash = lastRegisteredTokenHash else { return }
        lastRegisteredTokenHash = nil
        _ = try? await api.deleteDevice(tokenHash: hash)
    }
}
