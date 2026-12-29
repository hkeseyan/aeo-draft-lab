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
