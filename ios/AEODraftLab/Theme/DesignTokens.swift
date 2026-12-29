import SwiftUI

/// Shared visual design tokens aligned with `public/index.html` and `public/coverage-ui.js`.
/// Centralized here so web and iOS can evolve together as one design system.
enum DLTheme {
    // MARK: - Core Surfaces
    static let canvas = Color(hex: 0x0F1420)
    static let surface = Color(hex: 0x161D2E)
    static let surfaceElevated = Color(hex: 0x1D2739)
    static let border = Color(hex: 0x2A3550)

    // MARK: - Typography Ink
    static let ink = Color(hex: 0xE8EDF7)
    static let muted = Color(hex: 0x93A1BD)

    // MARK: - Brand & Semantic Accents
    static let accent = Color(hex: 0x4F8CFF)
    static let positive = Color(hex: 0x22C55E)
    static let warning = Color(hex: 0xF59E0B)
    static let danger = Color(hex: 0xEF4444)
    static let actionOrange = Color(hex: 0xF97316)

    // MARK: - 5-State Coverage Pill Palette (exact parity with public/coverage-ui.js)
    static let safeBg = Color(hex: 0x166534)
    static let safeFg = Color(hex: 0xDCFCE7)

    static let actionBg = Color(hex: 0x9A3412)
    static let actionFg = Color(hex: 0xFFEDD5)

    static let partialBg = Color(hex: 0x854D0E)
    static let partialFg = Color(hex: 0xFEF9C3)

    static let unverifiedBg = Color(hex: 0x374151)
    static let unverifiedFg = Color(hex: 0xF3F4F6)

    static let errorBg = Color(hex: 0x991B1B)
    static let errorFg = Color(hex: 0xFEE2E2)

    // MARK: - Sport Accent Colors
    static func sportColor(_ sport: String?) -> Color {
        switch (sport ?? "").lowercased() {
        case "nba": return Color(hex: 0xFB923C)
        case "nhl": return Color(hex: 0x38BDF8)
        case "nfl": return Color(hex: 0x34D399)
        case "mlb": return Color(hex: 0xC084FC)
        default: return muted
        }
    }

    // MARK: - Layout Constants
    static let cardRadius: CGFloat = 14
    static let pillRadius: CGFloat = 999
    static let cardPadding: CGFloat = 14
    static let sectionSpacing: CGFloat = 16
}

extension Color {
    init(hex: UInt32, alpha: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }
}

struct DLCardModifier: ViewModifier {
    var borderColor: Color = DLTheme.border
    var backgroundColor: Color = DLTheme.surface

    func body(content: Content) -> some View {
        content
            .padding(DLTheme.cardPadding)
            .background(
                RoundedRectangle(cornerRadius: DLTheme.cardRadius, style: .continuous)
                    .fill(backgroundColor)
            )
            .overlay(
                RoundedRectangle(cornerRadius: DLTheme.cardRadius, style: .continuous)
                    .strokeBorder(borderColor, lineWidth: 1)
            )
    }
}

extension View {
    func dlCard(
        borderColor: Color = DLTheme.border,
        backgroundColor: Color = DLTheme.surface
    ) -> some View {
        modifier(DLCardModifier(borderColor: borderColor, backgroundColor: backgroundColor))
    }
}
