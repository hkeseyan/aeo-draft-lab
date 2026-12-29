import CryptoKit
import Foundation
import Security

/// RFC 7636 PKCE (`S256`) helper using CryptoKit and SecRandomCopyBytes.
struct PKCEPair: Sendable {
    let verifier: String
    let challenge: String
    let state: String

    static func generate() -> PKCEPair {
        let verifier = randomBase64URL(byteCount: 48)
        let digest = SHA256.hash(data: Data(verifier.utf8))
        let challenge = Data(digest).base64URLEncodedString()
        let state = randomBase64URL(byteCount: 24)
        return PKCEPair(verifier: verifier, challenge: challenge, state: state)
    }

    private static func randomBase64URL(byteCount: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        let status = SecRandomCopyBytes(kSecRandomDefault, byteCount, &bytes)
        if status != errSecSuccess {
            for i in bytes.indices {
                bytes[i] = UInt8.random(in: 0...255)
            }
        }
        return Data(bytes).base64URLEncodedString()
    }
}

private extension Data {
    func base64URLEncodedString() -> String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
