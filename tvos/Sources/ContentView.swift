import SwiftUI

// The game's colours (stage.css): near-black stage, lavender for "Line", pink for the main button.
extension Color {
    static let stage = Color(red: 0x07 / 255, green: 0x08 / 255, blue: 0x14 / 255)    // #070814
    static let lavender = Color(red: 0xb3 / 255, green: 0x95 / 255, blue: 0xff / 255) // #b395ff
    static let hotPink = Color(red: 0xff / 255, green: 0x4f / 255, blue: 0xb9 / 255)  // #ff4fb9
}

struct ContentView: View {
    @State private var presses = 0

    var body: some View {
        ZStack {
            Color.stage.ignoresSafeArea()
            RadialGradient(colors: [Color.lavender.opacity(0.22), .clear], center: .top, startRadius: 40, endRadius: 900)
                .ignoresSafeArea()

            VStack(spacing: 36) {
                (Text("BEAT THE ").foregroundColor(.white) + Text("LINE").foregroundColor(.lavender))
                    .font(.system(size: 120, weight: .black).italic())
                    .tracking(-3)

                Text("You know the song. Prove it.")
                    .font(.system(size: 40, weight: .semibold))
                    .foregroundColor(.white.opacity(0.75))

                Button {
                    presses += 1
                } label: {
                    Text(presses == 0 ? "Press to test the remote" : "Remote works · pressed \(presses)×")
                        .font(.system(size: 36, weight: .bold))
                        .padding(.horizontal, 40)
                        .padding(.vertical, 12)
                }
                .tint(.hotPink)
                .padding(.top, 30)

                Text("Apple TV test build \(Self.version)")
                    .font(.system(size: 24))
                    .foregroundColor(.white.opacity(0.45))
                    .padding(.top, 40)
            }
        }
    }

    static var version: String {
        let info = Bundle.main.infoDictionary
        return "\(info?["CFBundleShortVersionString"] as? String ?? "?") (\(info?["CFBundleVersion"] as? String ?? "?"))"
    }
}
