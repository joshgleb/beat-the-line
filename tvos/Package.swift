// swift-tools-version:5.9
// Only for checking the game's core on any computer (tools/test/tvos-core.sh): `swift run CoreCheck`.
// The app itself is built from project.yml on a Mac.
import PackageDescription

let package = Package(
    name: "BeatTheLineCore",
    targets: [
        .target(name: "Core", path: "Sources/Core"),
        .executableTarget(name: "CoreCheck", dependencies: ["Core"], path: "Tests/CoreCheck"),
    ]
)
