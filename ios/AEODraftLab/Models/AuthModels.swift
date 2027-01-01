import Foundation

struct AuthUser: Codable, Sendable, Equatable {
    let id: String
    let email: String
    let name: String
    let picture: String
    let admin: Bool
}

struct MobileTokenResponse: Codable, Sendable {
    let accessToken: String
    let refreshToken: String
    let tokenType: String
    let expiresIn: Int
    let refreshExpiresIn: Int?
    let user: AuthUser

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case tokenType = "token_type"
        case expiresIn = "expires_in"
        case refreshExpiresIn = "refresh_expires_in"
        case user
    }
}

struct MeResponse: Codable, Sendable {
    let accountsEnabled: Bool
    let signedIn: Bool
    let admin: Bool
    let user: MeUser?

    struct MeUser: Codable, Sendable {
        let id: String
        let email: String
        let name: String
        let picture: String
    }
}

struct APIErrorBody: Codable, Sendable {
    let error: String?
}

struct YahooConnectionStatus: Codable, Sendable, Equatable {
    let connected: Bool
    let staleGrant: Bool
    let connectedAt: Double?
    let expiresAt: Double?

    enum CodingKeys: String, CodingKey {
        case connected
        case staleGrant = "stale_grant"
        case connectedAt = "connected_at"
        case expiresAt = "expires_at"
    }

    init(connected: Bool, staleGrant: Bool = false, connectedAt: Double? = nil, expiresAt: Double? = nil) {
        self.connected = connected
        self.staleGrant = staleGrant
        self.connectedAt = connectedAt
        self.expiresAt = expiresAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        connected = try c.decodeIfPresent(Bool.self, forKey: .connected) ?? false
        staleGrant = try c.decodeIfPresent(Bool.self, forKey: .staleGrant) ?? false
        connectedAt = try c.decodeIfPresent(Double.self, forKey: .connectedAt)
        expiresAt = try c.decodeIfPresent(Double.self, forKey: .expiresAt)
    }
}
