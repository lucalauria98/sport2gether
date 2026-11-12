import Foundation
import Security

/// Ablage fuer den Anmelde-Token. In der App der Schluesselbund, in Tests ein
/// Speicher im Arbeitsspeicher.
protocol TokenStore: Sendable {
    var token: String? { get }
    func save(_ token: String)
    func clear()
}

/// Token im Schluesselbund, nie in UserDefaults.
struct KeychainTokenStore: TokenStore {
    private let service = "api-token"

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
    }

    var token: String? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data
        else { return nil }
        return String(decoding: data, as: UTF8.self)
    }

    func save(_ token: String) {
        clear()
        var q = query
        q[kSecValueData as String] = Data(token.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }

    func clear() {
        SecItemDelete(query as CFDictionary)
    }
}
