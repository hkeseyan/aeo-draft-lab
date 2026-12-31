import AuthenticationServices
import Foundation
import Observation
import UIKit

/// Manages native Google OAuth sign-in via `ASWebAuthenticationSession` (PKCE S256),
/// opaque Bearer token persistence in Keychain, single-flight token refresh, and sign-out revocation.
@MainActor
@Observable
final class AuthManager: NSObject {
    nonisolated static let defaultOrigin = URL(string: "https://aeo-draft-lab.hkeseyan.workers.dev")!
    nonisolated static let callbackScheme = "aeodraftlab"
    nonisolated static let redirectURI = "aeodraftlab://auth/callback"

    private static let accessAccount = "mobile_access_token"
    private static let refreshAccount = "mobile_refresh_token"
    private static let userAccount = "mobile_user_json"

    let baseURL: URL
    private let keychain: any SecretStore
    private let session: URLSession

    private(set) var currentAccessToken: String?
    private(set) var currentUser: AuthUser?
    private(set) var isSigningIn = false
    private(set) var isDemoMode = false
    var authError: String?

    private var activeWebAuthSession: ASWebAuthenticationSession?
    private var inFlightRefreshTask: Task<String?, Never>?

    var isAuthenticated: Bool {
        isDemoMode || currentAccessToken != nil
    }

    private var currentRefreshToken: String? {
        keychain.read(account: Self.refreshAccount)
    }

    init(
        baseURL: URL = AuthManager.defaultOrigin,
        keychain: any SecretStore = KeychainStore(),
        session: URLSession = .shared
    ) {
        self.baseURL = baseURL
        self.keychain = keychain
        self.session = session
        self.currentAccessToken = keychain.read(account: Self.accessAccount)
        super.init()
        restorePersistedUser()
    }

    private func restorePersistedUser() {
        guard currentAccessToken != nil,
              let raw = keychain.read(account: Self.userAccount),
              let data = raw.data(using: .utf8),
              let decoded = try? JSONDecoder().decode(AuthUser.self, from: data)
        else { return }
        currentUser = decoded
    }

    func enterDemoMode() {
        authError = nil
        isDemoMode = true
        currentUser = AuthUser(
            id: "demo-preview",
            email: "preview@aeodraftlab.local",
            name: "Hovo (Preview)",
            picture: "",
            admin: true
        )
    }

    func signInWithGoogle() async {
        guard !isSigningIn else { return }
        isSigningIn = true
        authError = nil
        defer {
            isSigningIn = false
            activeWebAuthSession = nil
        }

        let pkce = PKCEPair.generate()
        var components = URLComponents(url: baseURL.appendingPathComponent("auth/mobile/start"), resolvingAgainstBaseURL: false)
        components?.queryItems = [
            URLQueryItem(name: "redirect_uri", value: Self.redirectURI),
            URLQueryItem(name: "code_challenge", value: pkce.challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: pkce.state),
            URLQueryItem(name: "device_name", value: UIDevice.current.name),
        ]
        guard let startURL = components?.url else {
            authError = "Could not build sign-in URL."
            return
        }

        do {
            let callbackURL = try await runWebAuthSession(url: startURL)
            guard let items = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)?.queryItems else {
                throw MobileAuthError.invalidCallback("Missing callback parameters.")
            }
            let returnedState = items.first(where: { $0.name == "state" })?.value
            guard returnedState == pkce.state else {
                throw MobileAuthError.invalidCallback("State mismatch — please try signing in again.")
            }
            if let errorCode = items.first(where: { $0.name == "error" })?.value {
                let desc = items.first(where: { $0.name == "error_description" })?.value
                if errorCode == "access_denied" && desc == "admin_required" {
                    throw MobileAuthError.adminRequired
                }
                throw MobileAuthError.serverError(desc ?? errorCode)
            }
            guard let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty else {
                throw MobileAuthError.invalidCallback("Missing authorization code.")
            }

            let tokenResponse = try await exchangeAuthorizationCode(code: code, verifier: pkce.verifier)
            try persist(tokenResponse: tokenResponse)
            isDemoMode = false
        } catch let err as ASWebAuthenticationSessionError where err.code == .canceledLogin {
            // User dismissed the browser sheet intentionally — stay quiet.
        } catch {
            authError = error.localizedDescription
        }
    }

    /// Single-flight refresh token rotation; called automatically by `DraftLabAPI` on HTTP 401.
    func refreshAccessToken() async -> String? {
        if isDemoMode { return nil }
        if let existing = inFlightRefreshTask {
            return await existing.value
        }
        guard let refreshToken = currentRefreshToken else {
            clearLocalCredentials()
            return nil
        }

        let task = Task<String?, Never> { @MainActor in
            defer { inFlightRefreshTask = nil }
            do {
                let payload: [String: String] = [
                    "grant_type": "refresh_token",
                    "refresh_token": refreshToken,
                    "device_name": UIDevice.current.name,
                ]
                var request = URLRequest(url: baseURL.appendingPathComponent("auth/mobile/token"))
                request.httpMethod = "POST"
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = try JSONEncoder().encode(payload)

                let (data, response) = try await session.data(for: request)
                guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
                    clearLocalCredentials()
                    return nil
                }
                let decoded = try JSONDecoder().decode(MobileTokenResponse.self, from: data)
                try persist(tokenResponse: decoded)
                return decoded.accessToken
            } catch {
                return nil
            }
        }
        inFlightRefreshTask = task
        return await task.value
    }

    func signOut() async {
        if isDemoMode {
            isDemoMode = false
            currentUser = nil
            authError = nil
            return
        }
        let access = currentAccessToken
        let refresh = currentRefreshToken
        clearLocalCredentials()

        guard access != nil || refresh != nil else { return }
        var request = URLRequest(url: baseURL.appendingPathComponent("auth/mobile/revoke"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let access {
            request.setValue("Bearer \(access)", forHTTPHeaderField: "Authorization")
        }
        let body: [String: String] = [
            "access_token": access ?? "",
            "refresh_token": refresh ?? "",
        ].filter { !$0.value.isEmpty }
        request.httpBody = try? JSONEncoder().encode(body)
        _ = try? await session.data(for: request)
    }

    private func exchangeAuthorizationCode(code: String, verifier: String) async throws -> MobileTokenResponse {
        var request = URLRequest(url: baseURL.appendingPathComponent("auth/mobile/token"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let payload: [String: String] = [
            "grant_type": "authorization_code",
            "code": code,
            "code_verifier": verifier,
            "redirect_uri": Self.redirectURI,
            "device_name": UIDevice.current.name,
        ]
        request.httpBody = try JSONEncoder().encode(payload)

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw MobileAuthError.serverError("Invalid server response.")
        }
        guard http.statusCode == 200 else {
            let apiErr = (try? JSONDecoder().decode(APIErrorBody.self, from: data))?.error
            throw MobileAuthError.serverError(apiErr ?? "Token exchange failed (HTTP \(http.statusCode)).")
        }
        return try JSONDecoder().decode(MobileTokenResponse.self, from: data)
    }

    func persist(tokenResponse: MobileTokenResponse) throws {
        try keychain.save(tokenResponse.accessToken, account: Self.accessAccount)
        try keychain.save(tokenResponse.refreshToken, account: Self.refreshAccount)
        if let userData = try? JSONEncoder().encode(tokenResponse.user),
           let userString = String(data: userData, encoding: .utf8) {
            try keychain.save(userString, account: Self.userAccount)
        }
        currentAccessToken = tokenResponse.accessToken
        currentUser = tokenResponse.user
        authError = nil
    }

    private func clearLocalCredentials() {
        keychain.delete(account: Self.accessAccount)
        keychain.delete(account: Self.refreshAccount)
        keychain.delete(account: Self.userAccount)
        currentAccessToken = nil
        currentUser = nil
    }

    private func runWebAuthSession(url: URL) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            let webSession = ASWebAuthenticationSession(
                url: url,
                callbackURLScheme: Self.callbackScheme
            ) { callbackURL, error in
                if let error {
                    continuation.resume(throwing: error)
                } else if let callbackURL {
                    continuation.resume(returning: callbackURL)
                } else {
                    continuation.resume(throwing: MobileAuthError.invalidCallback("No callback URL returned."))
                }
            }
            webSession.presentationContextProvider = self
            webSession.prefersEphemeralWebBrowserSession = false
            self.activeWebAuthSession = webSession
            if !webSession.start() {
                continuation.resume(throwing: MobileAuthError.invalidCallback("Could not launch sign-in session."))
            }
        }
    }
}

extension AuthManager: ASWebAuthenticationPresentationContextProviding {
    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            if let keyWindow = scenes.flatMap(\.windows).first(where: \.isKeyWindow) {
                return keyWindow
            }
            if let firstWindow = scenes.flatMap(\.windows).first {
                return firstWindow
            }
            if let firstScene = scenes.first {
                return UIWindow(windowScene: firstScene)
            }
            return ASPresentationAnchor()
        }
    }
}

enum MobileAuthError: LocalizedError {
    case adminRequired
    case invalidCallback(String)
    case serverError(String)

    var errorDescription: String? {
        switch self {
        case .adminRequired:
            return "Admin Google account required for AEO Draft Lab mobile access."
        case .invalidCallback(let msg):
            return msg
        case .serverError(let msg):
            return msg
        }
    }
}
