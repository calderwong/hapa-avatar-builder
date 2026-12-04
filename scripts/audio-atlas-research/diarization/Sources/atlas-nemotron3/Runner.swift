import Foundation
import CoreML
import FluidAudio

struct Segment: Codable { let speaker: String; let start_ms: Int; let end_ms: Int }
struct Pass: Codable {
    let index: Int
    let inference_seconds: Double
    let frames: Int
    let segments: [Segment]
}
struct Receipt: Codable {
    let runtime = "FluidAudio 0.18.5 / Core ML"
    let runtime_revision = "84f3724aa6fd7b53cb90360270acdf0276665fb4"
    let model = "FluidInference/nemotron-3-diarization-coreml"
    let model_revision = "25a90f97f254428d4b30374b76af9c74fdee8327"
    let weight_license = "OpenMDW-1.1"
    let variant = "c128-split-w8a8"
    let task = "diarization, not speaker identification"
    let sample_hz = 16000
    let frame_ms = 10
    let duration_ms: Int
    let model_load_seconds: Double
    let decode_seconds: Double
    let compute_units_requested: String
    let compute_units_measured: String? // Core ML execution placement was not instrumented.
    let passes: [Pass]
}
struct RunnerError: Error { let message: String }
@main struct Runner {
    static func main() async throws {
        let args = Array(CommandLine.arguments.dropFirst())
        guard args.count == 4, let repeatCount = Int(args[3]), (1...5).contains(repeatCount)
        else { throw RunnerError(message: "usage: atlas-nemotron3 AUDIO MODEL_DIR OUTPUT_JSON REPEATS") }
        let clock = ContinuousClock()
        func seconds(_ start: ContinuousClock.Instant) -> Double {
            let parts = start.duration(to: clock.now).components
            return Double(parts.seconds) + Double(parts.attoseconds) / 1e18
        }
        let modelDir = URL(fileURLWithPath: args[1], isDirectory: true)
        guard let cfg = Nemotron3Config.preset(named: "c128-split-w8a8")
        else { throw RunnerError(message: "pinned preset absent") }
        let load = clock.now
        let models = try await Nemotron3Models.load(config: cfg, directory: modelDir, computeUnits: .cpuAndNeuralEngine)
        let loadS = seconds(load)
        let diarizer = Nemotron3Diarizer(config: cfg, models: models)
        let decode = clock.now
        let audio = try AudioConverter().resampleAudioFile(path: args[0])
        let decodeS = seconds(decode)
        guard !audio.isEmpty, audio.count <= 9_600_000 else { throw RunnerError(message: "expected 1–600 seconds") }
        let duration = Int((Double(audio.count) / 16.0).rounded(.up))
        var passes = [Pass]()
        for i in 0..<repeatCount {
            diarizer.reset()
            let start = clock.now
            let (probs, frames) = try diarizer.processComplete(audio)
            let elapsed = seconds(start)
            guard probs.count == frames*8, frames > 0, probs.allSatisfy({ $0.isFinite && $0 >= 0 && $0 <= 1 })
            else { throw RunnerError(message: "invalid probabilities") }
            var rows = [Segment]()
            for s in Nemotron3Diarizer.segments(probabilities: probs, frameCount: frames, threshold: 0.5) {
                guard (0..<8).contains(s.speakerIndex) else { throw RunnerError(message: "invalid speaker slot") }
                let a = max(0, Int((s.startSeconds*1000).rounded()))
                let b = min(duration, Int((s.endSeconds*1000).rounded()))
                if a < b { rows.append(Segment(speaker:"speaker-\(s.speakerIndex)",start_ms:a,end_ms:b)) }
            }
            passes.append(Pass(index: i, inference_seconds: elapsed, frames: frames, segments: rows))
        }
        let result = Receipt(duration_ms:duration, model_load_seconds:loadS, decode_seconds:decodeS, compute_units_requested:"cpuAndNeuralEngine", compute_units_measured:nil, passes:passes)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted,.sortedKeys]
        try encoder.encode(result).write(to: URL(fileURLWithPath:args[2]), options:.atomic)
    }
}
