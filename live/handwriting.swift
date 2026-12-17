import AppKit
import Darwin
import PencilKit

@available(macOS 27.0, *)
func readLabel(_ lines: [[[Double]]]) async -> [String: String] {
    let points = lines.flatMap { $0 }
    let minX = points.map { $0[0] }.min() ?? 0
    let minY = points.map { $0[1] }.min() ?? 0
    // The editor measures in logical pixels. Convert to points uniformly so a
    // new dot or ascender doesn't resize the letters the user already wrote.
    let scale = 72.0 / 96
    let strokes = lines.map { line in
        let id = UUID()
        let start = line.first.flatMap { $0.count > 2 ? $0[2] : nil } ?? 0
        let samples = line.enumerated().map { index, point in
            let offset = point.count > 2 ? max(0, point[2] - start) : Double(index) / 120
            let pressure = point.count > 3 ? min(1, max(0.01, point[3])) : 0.5
            let width = 1.0 + pressure
            return PKStrokePoint(location: CGPoint(x: 24 + (point[0] - minX) * scale,
                                            y: 24 + (point[1] - minY) * scale),
                          timeOffset: offset, size: CGSize(width: width, height: width),
                          opacity: 1, force: pressure, azimuth: 0, altitude: .pi / 2)
        }
        let path = PKStrokePath(controlPoints: samples, creationDate: Date(timeIntervalSince1970: start), id: id)
        return PKStroke(ink: PKInk(.pen, color: .black), path: path, id: id)
    }
    // Requests can refer to different fields, including after undo or deletion.
    let recognizer = PKStrokeRecognizer(preferredLanguages: [.init(identifier: "en-Latn")])
    await recognizer.updateDrawing(PKDrawing(strokes: strokes))
    let text = (await recognizer.recognizedText() ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return ["text": text, "engine": text.isEmpty ? "none" : "pencilkit"]
}

func connectToServer(path: String) throws -> FileHandle {
    var address = sockaddr_un()
    let bytes = Array(path.utf8CString)
    guard bytes.count <= MemoryLayout.size(ofValue: address.sun_path) else { throw POSIXError(.ENAMETOOLONG) }
    address.sun_family = sa_family_t(AF_UNIX)
    address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
    withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes.map { UInt8(bitPattern: $0) }) }
    let fd = socket(AF_UNIX, SOCK_STREAM, 0)
    guard fd >= 0 else { throw POSIXError(.EIO) }
    let status = withUnsafePointer(to: &address) { ptr in
        ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) {
            Darwin.connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
        }
    }
    guard status == 0 else { close(fd); throw POSIXError(.ENOTCONN) }
    return FileHandle(fileDescriptor: fd, closeOnDealloc: true)
}

@MainActor
final class Companion: NSObject, NSApplicationDelegate {
    // On macOS 27.2 PencilKit returned no text in a windowless process.
    // Keep an empty, non-interactive panel for the life of this agent.
    private let panel = NSPanel(
        contentRect: NSRect(x: 0, y: 0, width: 1, height: 1),
        styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false
    )

    func applicationDidFinishLaunching(_ notification: Notification) {
        panel.alphaValue = 0
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.ignoresCycle, .transient]
        panel.orderBack(nil)
        Task { await serve() }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        false
    }

    func serve() async {
        defer { NSApp.terminate(nil) }
        // Let Launch Services register the ordered window before accepting the
        // first drawing. An immediate request can still be treated as background.
        try? await Task.sleep(for: .milliseconds(650))
        guard let path = CommandLine.arguments.dropFirst().last,
              let connection = try? connectToServer(path: path) else { return }
        do {
            for try await line in connection.bytes.lines {
                let strokes = try JSONDecoder().decode([[[Double]]].self, from: Data(line.utf8))
                let result = await readLabel(strokes)
                try connection.write(contentsOf: JSONEncoder().encode(result) + Data([10]))
            }
        } catch { return }
    }
}

signal(SIGPIPE, SIG_IGN)
MainActor.assumeIsolated {
    let app = NSApplication.shared
    let companion = Companion()
    app.delegate = companion
    withExtendedLifetime(companion) { app.run() }
}
