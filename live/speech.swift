import AVFoundation
import Speech

// Keep the local model resident between clips. A new analyzer for every request
// gives each utterance independent context. Prepare it while the speaker talks.
func nextClip() async throws -> Bool {
    let transcriber = SpeechTranscriber(locale: Locale(identifier: "en-US"), preset: .transcription)
    let analyzer = SpeechAnalyzer(
        modules: [transcriber],
        options: .init(priority: .userInitiated, modelRetention: .processLifetime)
    )
    let hints = AnalysisContext()
    hints.contextualStrings[.general] = [
        "Helvetica", "Georgia", "ABC Areal", "Futura", "Courier", "Times New Roman",
        "typeset", "stickers", "circles", "IDEP"
    ]
    try? await analyzer.setContext(hints)
    try await analyzer.prepareToAnalyze(in: nil)
    while let path = readLine() {
        if path.isEmpty {
            print("{\"ready\":true}")
            fflush(stdout)
            continue
        }
        let audio = try AVAudioFile(forReading: URL(fileURLWithPath: path))
        let transcript = Task {
            var text = ""
            for try await result in transcriber.results {
                text += String(result.text.characters)
            }
            return text.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let end = try await analyzer.analyzeSequence(from: audio) {
            try await analyzer.finalizeAndFinish(through: end)
        } else {
            await analyzer.cancelAndFinishNow()
        }
        let reply = try JSONEncoder().encode(["text": try await transcript.value])
        print(String(decoding: reply, as: UTF8.self))
        fflush(stdout)
        return true
    }
    await analyzer.cancelAndFinishNow()
    return false
}

do {
    while try await nextClip() {}
} catch {
    // The server restarts this helper if the speech service drops out.
    exit(1)
}
