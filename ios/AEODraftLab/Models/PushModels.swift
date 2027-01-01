import Foundation

struct MobilePushPrefs: Codable, Sendable, Equatable {
    var enabled: Bool
    var quietHoursEnabled: Bool
    var quietStartHourPt: Int
    var quietEndHourPt: Int
    var notifyOutStarter: Bool
    var notifyEmptySlot: Bool
    var notifyLineupReset: Bool
    var notifyIdleSwap: Bool
    var notifyCommissionerChange: Bool
    var notifyInjuryDowngrade: Bool
    var mutedLeagues: [String]
    var updatedAt: Double?

    static let defaults = MobilePushPrefs(
        enabled: true,
        quietHoursEnabled: true,
        quietStartHourPt: 23,
        quietEndHourPt: 7,
        notifyOutStarter: true,
        notifyEmptySlot: true,
        notifyLineupReset: true,
        notifyIdleSwap: true,
        notifyCommissionerChange: true,
        notifyInjuryDowngrade: true,
        mutedLeagues: [],
        updatedAt: nil
    )

    init(
        enabled: Bool = true,
        quietHoursEnabled: Bool = true,
        quietStartHourPt: Int = 23,
        quietEndHourPt: Int = 7,
        notifyOutStarter: Bool = true,
        notifyEmptySlot: Bool = true,
        notifyLineupReset: Bool = true,
        notifyIdleSwap: Bool = true,
        notifyCommissionerChange: Bool = true,
        notifyInjuryDowngrade: Bool = true,
        mutedLeagues: [String] = [],
        updatedAt: Double? = nil
    ) {
        self.enabled = enabled
        self.quietHoursEnabled = quietHoursEnabled
        self.quietStartHourPt = quietStartHourPt
        self.quietEndHourPt = quietEndHourPt
        self.notifyOutStarter = notifyOutStarter
        self.notifyEmptySlot = notifyEmptySlot
        self.notifyLineupReset = notifyLineupReset
        self.notifyIdleSwap = notifyIdleSwap
        self.notifyCommissionerChange = notifyCommissionerChange
        self.notifyInjuryDowngrade = notifyInjuryDowngrade
        self.mutedLeagues = mutedLeagues
        self.updatedAt = updatedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        enabled = try c.decodeIfPresent(Bool.self, forKey: .enabled) ?? true
        quietHoursEnabled = try c.decodeIfPresent(Bool.self, forKey: .quietHoursEnabled) ?? true
        quietStartHourPt = try c.decodeIfPresent(Int.self, forKey: .quietStartHourPt) ?? 23
        quietEndHourPt = try c.decodeIfPresent(Int.self, forKey: .quietEndHourPt) ?? 7
        notifyOutStarter = try c.decodeIfPresent(Bool.self, forKey: .notifyOutStarter) ?? true
        notifyEmptySlot = try c.decodeIfPresent(Bool.self, forKey: .notifyEmptySlot) ?? true
        notifyLineupReset = try c.decodeIfPresent(Bool.self, forKey: .notifyLineupReset) ?? true
        notifyIdleSwap = try c.decodeIfPresent(Bool.self, forKey: .notifyIdleSwap) ?? true
        notifyCommissionerChange = try c.decodeIfPresent(Bool.self, forKey: .notifyCommissionerChange) ?? true
        notifyInjuryDowngrade = try c.decodeIfPresent(Bool.self, forKey: .notifyInjuryDowngrade) ?? true
        mutedLeagues = try c.decodeIfPresent([String].self, forKey: .mutedLeagues) ?? []
        updatedAt = try c.decodeIfPresent(Double.self, forKey: .updatedAt)
    }
}

struct MobilePushPrefsResponse: Codable, Sendable {
    let ok: Bool?
    let apnsConfigured: Bool
    let registeredDevices: Int
    let prefs: MobilePushPrefs
}

struct MobilePushNotificationPreview: Codable, Sendable, Identifiable, Hashable {
    var id: String { fingerprint }
    let fingerprint: String
    let leagueId: String?
    let leagueName: String?
    let sport: String?
    let category: String
    let urgencyLabel: String?
    let interruptionLevel: String?
    let title: String
    let body: String
    let deepLink: String?
    let itemCount: Int?
}

struct SuppressedReasonCount: Codable, Sendable, Identifiable, Hashable {
    var id: String { reason }
    let reason: String
    let count: Int
}

struct MobilePushPreviewResponse: Codable, Sendable {
    let ok: Bool
    let dryRun: Bool
    let apnsConfigured: Bool
    let inQuietHours: Bool
    let deferredForQuietHours: Bool?
    let registeredDevices: Int
    let readyToSend: Int
    let sentCount: Int?
    let alreadySentCount: Int
    let suppressedCount: Int
    let suppressedReasons: [SuppressedReasonCount]
    let notifications: [MobilePushNotificationPreview]
}

struct MobileDeviceRecord: Codable, Sendable, Identifiable, Hashable {
    var id: String { tokenHash }
    let tokenHash: String
    let tokenHint: String
    let environment: String
    let deviceName: String
    let bundleId: String
    let registeredAt: Double?
    let updatedAt: Double?
}

struct MobileDeviceRegisterResponse: Codable, Sendable {
    let ok: Bool
    let apnsConfigured: Bool
    let device: MobileDeviceRecord
    let count: Int
}

struct MobileDevicesListResponse: Codable, Sendable {
    let apnsConfigured: Bool
    let count: Int
    let devices: [MobileDeviceRecord]

    init(apnsConfigured: Bool = false, count: Int = 0, devices: [MobileDeviceRecord] = []) {
        self.apnsConfigured = apnsConfigured
        self.count = count
        self.devices = devices
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        apnsConfigured = try c.decodeIfPresent(Bool.self, forKey: .apnsConfigured) ?? false
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
        devices = try c.decodeIfPresent([MobileDeviceRecord].self, forKey: .devices) ?? []
    }
}

struct BriefingEmailConfig: Codable, Sendable, Equatable {
    var enabled: Bool
    var to: String
    var cadence: String
    var hourPt: Int
    var nightHourPt: Int
    var lastSentDate: String?
    var lastSentMorningDate: String?
    var lastSentNightDate: String?
    var lastSentAt: Double?
    var emailConfigured: Bool?

    init(
        enabled: Bool = false,
        to: String = "",
        cadence: String = "morning",
        hourPt: Int = 8,
        nightHourPt: Int = 19,
        lastSentDate: String? = nil,
        lastSentMorningDate: String? = nil,
        lastSentNightDate: String? = nil,
        lastSentAt: Double? = nil,
        emailConfigured: Bool? = nil
    ) {
        self.enabled = enabled
        self.to = to
        self.cadence = cadence
        self.hourPt = hourPt
        self.nightHourPt = nightHourPt
        self.lastSentDate = lastSentDate
        self.lastSentMorningDate = lastSentMorningDate
        self.lastSentNightDate = lastSentNightDate
        self.lastSentAt = lastSentAt
        self.emailConfigured = emailConfigured
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        enabled = try c.decodeIfPresent(Bool.self, forKey: .enabled) ?? false
        to = try c.decodeIfPresent(String.self, forKey: .to) ?? ""
        cadence = try c.decodeIfPresent(String.self, forKey: .cadence) ?? "morning"
        hourPt = try c.decodeIfPresent(Int.self, forKey: .hourPt) ?? 8
        nightHourPt = try c.decodeIfPresent(Int.self, forKey: .nightHourPt) ?? 19
        lastSentDate = try c.decodeIfPresent(String.self, forKey: .lastSentDate)
        lastSentMorningDate = try c.decodeIfPresent(String.self, forKey: .lastSentMorningDate)
        lastSentNightDate = try c.decodeIfPresent(String.self, forKey: .lastSentNightDate)
        lastSentAt = try c.decodeIfPresent(Double.self, forKey: .lastSentAt)
        emailConfigured = try c.decodeIfPresent(Bool.self, forKey: .emailConfigured)
    }
}

struct BriefingEmailSaveResponse: Codable, Sendable {
    let ok: Bool
    let config: BriefingEmailConfig
    let emailConfigured: Bool?
}

struct BriefingEmailSendResponse: Codable, Sendable {
    let ok: Bool
    let date: String?
    let subject: String?
    let actionCount: Int?
    let reason: String?
}
