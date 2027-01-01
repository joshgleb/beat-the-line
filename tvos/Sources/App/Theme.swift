import SwiftUI
import CoreText
import CoreImage.CIFilterBuiltins
import UIKit

// The game's look (stage.css): the base colours, each category's colours, Inter, the artwork.

extension Color {
    init(hex: String) {
        var v: UInt64 = 0
        Scanner(string: hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))).scanHexInt64(&v)
        self.init(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
    static let ink = Color(hex: "#f8f7ff"), muted = Color(hex: "#aaa5bd"), bg = Color(hex: "#100e19")
    static let gold = Color(hex: "#ffd894"), goldHi = Color(hex: "#ffe7aa"), ivory = Color(hex: "#fff6e0")
    static let right = Color(hex: "#56dc95"), wrong = Color(hex: "#ff6b76"), line = Color.white.opacity(0.1)
    static let surface = Color.white.opacity(0.06)
}

struct Palette {
    let accent: Color, second: Color, glow: Color, hot: Color, bg: Color
    static func of(_ theme: String) -> Palette {
        switch theme {
        case "eighties": return Palette(accent: Color(hex: "#c79bff"), second: Color(hex: "#55f0df"), glow: Color(hex: "#5926c2"), hot: Color(hex: "#ff7ec8"), bg: Color(hex: "#120826"))
        case "club": return Palette(accent: Color(hex: "#b2a8ff"), second: Color(hex: "#7beaff"), glow: Color(hex: "#2942c8"), hot: Color(hex: "#ff8bca"), bg: Color(hex: "#070814"))
        case "rock": return Palette(accent: Color(hex: "#ffc28d"), second: Color(hex: "#ffe1a1"), glow: Color(hex: "#98401d"), hot: Color(hex: "#ff8a6b"), bg: Color(hex: "#140d0a"))
        case "screen": return Palette(accent: Color(hex: "#e0c6ff"), second: Color(hex: "#ffd994"), glow: Color(hex: "#493276"), hot: Color(hex: "#ff9a9a"), bg: Color(hex: "#0e0b16"))
        case "country": return Palette(accent: Color(hex: "#ffb46a"), second: Color(hex: "#9fd4ff"), glow: Color(hex: "#8a3b1c"), hot: Color(hex: "#ff7f6b"), bg: Color(hex: "#140c0a"))
        case "hiphop": return Palette(accent: Color(hex: "#ffc15e"), second: Color(hex: "#ff8fc8"), glow: Color(hex: "#641d1d"), hot: Color(hex: "#ff8a5c"), bg: Color(hex: "#12060a"))
        case "punk": return Palette(accent: Color(hex: "#ff5a78"), second: Color(hex: "#c6ff5a"), glow: Color(hex: "#420523"), hot: Color(hex: "#ffb347"), bg: Color(hex: "#0c0509"))
        case "onehit": return Palette(accent: Color(hex: "#ffd166"), second: Color(hex: "#7ee0d6"), glow: Color(hex: "#401f13"), hot: Color(hex: "#ff8f6b"), bg: Color(hex: "#0b0609"))
        case "kidspop": return Palette(accent: Color(hex: "#ffb3e6"), second: Color(hex: "#8fe3ff"), glow: Color(hex: "#591f65"), hot: Color(hex: "#ffd36b"), bg: Color(hex: "#14062a"))
        case "toons": return Palette(accent: Color(hex: "#3fe0d0"), second: Color(hex: "#ff4fa3"), glow: Color(hex: "#3b1450"), hot: Color(hex: "#ffa53c"), bg: Color(hex: "#0f0812"))
        case "cartoons": return Palette(accent: Color(hex: "#ffd23f"), second: Color(hex: "#5ad1ff"), glow: Color(hex: "#2b3bb0"), hot: Color(hex: "#ff5a5a"), bg: Color(hex: "#0d1442"))
        case "xmas": return Palette(accent: Color(hex: "#a7ecc0"), second: Color(hex: "#ffd58a"), glow: Color(hex: "#0d604b"), hot: Color(hex: "#ff8e8e"), bg: Color(hex: "#08140f"))
        case "kids": return Palette(accent: Color(hex: "#ffd283"), second: Color(hex: "#92eaff"), glow: Color(hex: "#3c3d9f"), hot: Color(hex: "#ff9ab8"), bg: Color(hex: "#101237"))
        default: return Palette(accent: Color(hex: "#ff4fb9"), second: Color(hex: "#c9ff3f"), glow: Color(hex: "#4f26b9"), hot: Color(hex: "#ff8f6b"), bg: Color(hex: "#0b0b12"))
        }
    }
}

enum Fonts {
    static func register() {
        // Inter for the game; each music tile's own lettering (Resources/Fonts/themes, with their licences)
        let themed = ["Bungee-Regular", "Audiowide-Regular", "Monoton-Regular", "MetalMania-Regular", "Limelight-Regular",
                      "Rye-Regular", "MountainsofChristmas-Bold", "Fredoka-Bold",
                      "SedgwickAveDisplay-Regular", "PermanentMarker-Regular", "Shrikhand-Regular", "Chewy-Regular", "LuckiestGuy-Regular", "Bangers-Regular"]
        for name in ["inter-500", "inter-700", "inter-800", "inter-900-italic"] + themed {
            if let url = Bundle.main.url(forResource: name, withExtension: "ttf") ?? Bundle.main.url(forResource: name, withExtension: "ttf", subdirectory: "Fonts")
                ?? Bundle.main.url(forResource: name, withExtension: "ttf", subdirectory: "Fonts/themes") {
                CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            }
        }
    }
}
extension Font {
    /// "BTL Display": headlines, answers, scores, names on bands
    static func display(_ size: CGFloat) -> Font { .custom("Inter-BlackItalic", fixedSize: size) }
    /// "BTL Text": everything else
    static func text(_ size: CGFloat, _ weight: Int = 500) -> Font {
        .custom(weight >= 800 ? "Inter-ExtraBold" : weight >= 700 ? "Inter-Bold" : "Inter-Medium", fixedSize: size)
    }
}

/// The artwork, bundled from the web game's art folder (portraits art/c, stage backgrounds art/bg).
enum Art {
    static var cache: [String: UIImage] = [:]
    static func image(_ path: String) -> UIImage? {
        if let i = cache[path] { return i }
        guard let url = Bundle.main.resourceURL?.appendingPathComponent(path), let i = UIImage(contentsOfFile: url.path) else { return nil }
        cache[path] = i
        return i
    }
    static func photo(_ dataURL: String) -> UIImage? {
        if let i = cache[dataURL] { return i }
        guard let comma = dataURL.firstIndex(of: ","), let d = Data(base64Encoded: String(dataURL[dataURL.index(after: comma)...])), let i = UIImage(data: d) else { return nil }
        if cache.count > 200 { cache = cache.filter { !$0.key.hasPrefix("data:") } }
        cache[dataURL] = i
        return i
    }
}

enum QR {
    static func image(_ text: String) -> UIImage? {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(text.utf8)
        f.correctionLevel = "M"
        guard let out = f.outputImage?.transformed(by: CGAffineTransform(scaleX: 12, y: 12)),
              let cg = CIContext().createCGImage(out, from: out.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}
