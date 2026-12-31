// swift-tools-version:5.9
// The Mac host check (Tests/HostCheck): ci/hostcheck.sh copies the game's core, Sources/App/WebRTC.swift and
// Tests/HostCheck/main.swift into Sources/HostCheck next to a copy of this file, so they build as one module, as in the app.
import PackageDescription

let package = Package(
    name: "HostCheck",
    platforms: [.macOS(.v14)],
    dependencies: [.package(url: "https://github.com/livekit/webrtc-xcframework", exact: "150.7871.10")],
    targets: [
        .executableTarget(name: "HostCheck", dependencies: [.product(name: "LiveKitWebRTC", package: "webrtc-xcframework")],
                          path: "Sources/HostCheck", swiftSettings: [.define("WEBRTC")]),
    ]
)
