// swift-tools-version:5.10
import PackageDescription

let package = Package(
  name: "StreetVoiceMenuBar",
  platforms: [.macOS(.v13)],
  products: [
    .executable(name: "StreetVoiceMenuBar", targets: ["StreetVoiceMenuBar"]),
  ],
  targets: [
    .target(name: "MenuBarCore"),
    .executableTarget(name: "StreetVoiceMenuBar", dependencies: ["MenuBarCore"]),
    .testTarget(
      name: "MenuBarCoreTests",
      dependencies: ["MenuBarCore"],
      swiftSettings: [.enableUpcomingFeature("BareSlashRegexLiterals")]
    ),
  ]
)
