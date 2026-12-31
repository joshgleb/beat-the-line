// swift-tools-version:5.9
// Only for checking the game's core on any computer (tools/test/tvos-core.sh): `swift run CoreCheck`;
// `swift run SongCheck` loads real games from Apple's catalog and lrclib (tools/test/tvos-songs.sh).
// The app itself is built from project.yml on a Mac.
import PackageDescription

let package = Package(
    name: "BeatTheLineCore",
    targets: [
        .target(name: "Core", path: "Sources/Core"),
        .executableTarget(name: "CoreCheck", dependencies: ["Core"], path: "Tests/CoreCheck"),
        .executableTarget(name: "SongCheck", dependencies: ["Core"], path: "Tests/SongCheck"),
    ]
)
