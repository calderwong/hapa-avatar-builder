// swift-tools-version: 6.2
import PackageDescription
let package = Package(
    name: "AtlasNemotronDiarizer", platforms: [.macOS(.v14)],
    dependencies: [.package(path: "FluidAudio-84f3724aa6fd7b53cb90360270acdf0276665fb4", traits: ["Diarizer"])],
    targets: [.executableTarget(name:"atlas-nemotron3", dependencies:[.product(name:"FluidAudio", package:"FluidAudio-84f3724aa6fd7b53cb90360270acdf0276665fb4")])]
)
