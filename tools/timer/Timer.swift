// Studio Timer: a menu bar time tracker for Studio Hours.
// Time is kept on this Mac and sent to /api/time, so it works offline.

import AppKit
import Carbon.HIToolbox
import ServiceManagement
import SwiftUI

// MARK: - Data

struct Project: Codable, Identifiable, Hashable { let id: String; let name: String; let rateCents: Int }
struct WebTimer: Codable { let name: String; let note: String; let startedAt: String }
struct Remote: Codable {
    var projects: [Project] = []
    var categories: [String] = ["General consulting"]
    var todayMinutes = 0
    var weekMinutes = 0
    var unbilledCents = 0
    var running: WebTimer?
}
struct Task_: Codable, Hashable { var projectId: String; var category: String; var note: String }
struct Running: Codable { var task: Task_; var startedAt: Date; var removedSeconds: Double = 0 }
struct Pending: Codable { var projectId: String; var minutes: Int; var category: String; var note: String; var workedOn: String; var clientKey: String }
struct Saved: Codable {
    var server = "http://localhost:3000"
    var key = ""
    var running: Running?
    var queue: [Pending] = []
    var rejected: [Pending] = []
    var recent: [Task_] = []
    var remote = Remote()
}

func localDay(_ date: Date) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
}
func clock(_ seconds: Double) -> String {
    let m = Int(seconds / 60)
    return "\(m / 60):" + String(format: "%02d", m % 60)
}

let idleLimit: Double = 10 * 60

@MainActor
final class Model: ObservableObject {
    static let shared = Model()

    @Published var saved: Saved
    @Published var draft: Task_
    @Published var now = Date()
    @Published var status = ""
    /// Set while you are away from a running timer: when you left.
    @Published var awaySince: Date?
    @Published var forgot = false

    private let file: URL
    private var activeWithoutTimer: Double = 0
    private var syncing = false
    private var sleptAt: Date?

    init() {
        let dir = ProcessInfo.processInfo.environment["STUDIO_TIMER_DIR"].map { URL(fileURLWithPath: $0) }
            ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("StudioTimer")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        file = dir.appendingPathComponent("state.json")
        let loaded = (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(Saved.self, from: $0) } ?? Saved()
        saved = loaded
        draft = loaded.running?.task ?? loaded.recent.first ?? Task_(projectId: "", category: "General consulting", note: "")
    }

    func persist() {
        guard let data = try? JSONEncoder().encode(saved) else { return }
        try? data.write(to: file, options: .atomic)
        // The file holds the app key.
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    }

    func projectName(_ id: String) -> String { saved.remote.projects.first { $0.id == id }?.name ?? "Project" }

    var elapsed: Double {
        guard let r = saved.running else { return 0 }
        return max(0, now.timeIntervalSince(r.startedAt) - r.removedSeconds)
    }
    var todaySeconds: Double {
        let day = localDay(now)
        let waiting = saved.queue.filter { $0.workedOn == day }.reduce(0) { $0 + $1.minutes }
        return Double(saved.remote.todayMinutes + waiting) * 60 + elapsed
    }
    var menuTitle: String {
        if saved.running != nil { return clock(elapsed) }
        return forgot ? "No timer" : ""
    }

    // MARK: Timer

    func start(_ task: Task_? = nil) {
        let next = task ?? draft
        guard saved.remote.projects.contains(where: { $0.id == next.projectId }) else { status = "Pick a project first."; return }
        if saved.running != nil { stop() }
        draft = next
        saved.running = Running(task: next, startedAt: Date())
        now = Date()
        forgot = false
        persist()
    }

    func stop(at end: Date = Date()) {
        guard var r = saved.running else { return }
        // Edits made while it ran (note, type, project) are what gets saved.
        r.task = draft
        saved.running = nil
        awaySince = nil
        let seconds = end.timeIntervalSince(r.startedAt) - r.removedSeconds
        if seconds >= 30 {
            saved.queue.append(Pending(
                projectId: r.task.projectId, minutes: min(1440, max(1, Int((seconds / 60).rounded()))),
                category: r.task.category, note: r.task.note, workedOn: localDay(r.startedAt), clientKey: UUID().uuidString))
            saved.recent = Array(([r.task] + saved.recent.filter { $0 != r.task }).prefix(6))
        }
        persist()
        Task { await sync() }
    }

    /// Global shortcut: stop what is running, or pick up the last thing again.
    func toggle() {
        if saved.running != nil { stop() } else { start(saved.recent.first ?? draft) }
    }

    func startedEarlier(_ minutes: Double) {
        saved.running?.startedAt.addTimeInterval(-minutes * 60)
        persist()
    }

    // MARK: Away

    func tick() {
        now = Date()
        let idle = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!)
        if saved.running != nil {
            forgot = false
            activeWithoutTimer = 0
            if awaySince == nil, idle >= idleLimit { awaySince = now.addingTimeInterval(-idle) }
            else if let since = awaySince, idle < 30 { askAbout(since) }
        } else {
            // After 25 minutes of weekday work with nothing running, say so in the menu bar.
            let cal = Calendar.current
            let workTime = !cal.isDateInWeekend(now) && (9..<18).contains(cal.component(.hour, from: now))
            if idle >= idleLimit || !workTime { activeWithoutTimer = 0 }
            else if idle < 60 { activeWithoutTimer += 1 }
            forgot = activeWithoutTimer >= 25 * 60
        }
    }

    func willSleep() { sleptAt = Date() }
    func didWake() {
        if saved.running != nil, let slept = sleptAt, Date().timeIntervalSince(slept) >= idleLimit, awaySince == nil { awaySince = slept }
        sleptAt = nil
    }

    private var asking = false
    private func askAbout(_ since: Date) {
        guard !asking else { return }
        asking = true
        let back = Date()
        let away = back.timeIntervalSince(since)
        let alert = NSAlert()
        alert.messageText = "You were away \(Int(away / 60)) minutes"
        alert.informativeText = "The timer for \(projectName(draft.projectId)) kept running. What should happen to that time?"
        alert.addButton(withTitle: "Remove it")
        alert.addButton(withTitle: "Keep it")
        alert.addButton(withTitle: "Remove it and stop")
        NSApp.activate(ignoringOtherApps: true)
        switch alert.runModal() {
        case .alertFirstButtonReturn: saved.running?.removedSeconds += away
        case .alertThirdButtonReturn: stop(at: since)
        default: break
        }
        awaySince = nil
        asking = false
        persist()
    }

    // MARK: Sync

    private func request(_ method: String, _ body: Data? = nil) async throws -> (Data, Int) {
        guard let url = URL(string: saved.server.trimmingCharacters(in: .whitespaces) + "/api/time"),
              url.scheme == "https" || url.host == "localhost" else { throw URLError(.badURL) }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = method
        req.setValue("Bearer \(saved.key)", forHTTPHeaderField: "Authorization")
        req.httpBody = body
        let (data, response) = try await URLSession.shared.data(for: req)
        return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
    }

    func sync() async {
        guard !saved.key.isEmpty, !syncing else { return }
        syncing = true
        defer { syncing = false; persist() }
        do {
            while let entry = saved.queue.first {
                let (_, code) = try await request("POST", try JSONEncoder().encode(entry))
                if code == 200 { saved.queue.removeFirst() }
                else if code == 400 { saved.rejected.append(saved.queue.removeFirst()) }
                else { status = code == 401 ? "That key was not accepted." : "Server error \(code). Will retry."; return }
            }
            let (data, code) = try await request("GET")
            guard code == 200 else { status = code == 401 ? "That key was not accepted." : "Server error \(code)."; return }
            saved.remote = try JSONDecoder().decode(Remote.self, from: data)
            if draft.projectId.isEmpty { draft.projectId = saved.remote.projects.first?.id ?? "" }
            status = saved.rejected.isEmpty ? "" : "\(saved.rejected.count) entries were refused. Add them on the web."
        } catch {
            status = "Offline. Time is saved here and will sync."
        }
    }

    func stopWebTimer() async {
        _ = try? await request("POST", Data(#"{"action":"stop"}"#.utf8))
        await sync()
    }
}

// MARK: - Views

struct Panel: View {
    @ObservedObject var model = Model.shared
    @State private var settings = false
    @State private var atLogin = SMAppService.mainApp.status == .enabled

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if model.saved.key.isEmpty || settings { setup } else { tracker }
        }
        .padding(14)
        .frame(width: 320)
        .task { await model.sync() }
    }

    @ViewBuilder var setup: some View {
        Text("Connect to Studio Hours").font(.headline)
        Text("Paste TIMER_KEY from your .env.local (or your host's settings).").font(.caption).foregroundStyle(.secondary)
        SecureField("Key", text: $model.saved.key)
        TextField("Server", text: $model.saved.server)
        Toggle("Open at login", isOn: $atLogin).onChange(of: atLogin) { _, on in
            do { if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() } }
            catch { model.status = "Could not change the login setting." }
        }
        if !model.status.isEmpty { Text(model.status).font(.caption).foregroundStyle(.red) }
        HStack {
            Button("Save") { settings = false; model.persist(); Task { await model.sync() } }.keyboardShortcut(.defaultAction)
            Spacer()
            Button("Quit") { NSApp.terminate(nil) }
        }
    }

    @ViewBuilder var tracker: some View {
        let running = model.saved.running != nil
        HStack(alignment: .firstTextBaseline) {
            Text(running ? clock(model.elapsed) : "Not tracking").font(.system(size: running ? 30 : 17, weight: .semibold)).monospacedDigit()
            Spacer()
            Text("Today \(clock(model.todaySeconds))").font(.caption).foregroundStyle(.secondary)
        }
        Picker("Project", selection: $model.draft.projectId) {
            ForEach(model.saved.remote.projects) { Text($0.name).tag($0.id) }
        }.labelsHidden()
        Picker("Type", selection: $model.draft.category) {
            ForEach(model.saved.remote.categories, id: \.self) { Text($0).tag($0) }
        }.labelsHidden()
        TextField("What are you doing?", text: $model.draft.note).onSubmit { if !running { model.start() } }
        HStack {
            Button(running ? "Stop" : "Start") { if running { model.stop() } else { model.start() } }
                .buttonStyle(.borderedProminent)
            if running {
                Button("−5 min start") { model.startedEarlier(5) }.help("I started 5 minutes before this")
                Button("−15") { model.startedEarlier(15) }.help("I started 15 minutes before this")
            }
            Spacer()
            Text("⌃⌥T").font(.caption).foregroundStyle(.tertiary)
        }

        if let web = model.saved.remote.running {
            Divider()
            HStack {
                Text("Web timer running: \(web.name)").font(.caption)
                Spacer()
                Button("Stop it") { Task { await model.stopWebTimer() } }
            }
        }
        if !model.saved.recent.isEmpty {
            Divider()
            ForEach(model.saved.recent, id: \.self) { task in
                Button { model.start(task) } label: {
                    HStack {
                        Image(systemName: "play.fill").font(.caption2)
                        Text(task.note.isEmpty ? task.category : task.note).lineLimit(1)
                        Spacer()
                        Text(model.projectName(task.projectId)).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
        }
        Divider()
        HStack {
            Text("Week \(clock(Double(model.saved.remote.weekMinutes) * 60)) · Unbilled $\(model.saved.remote.unbilledCents / 100)")
            Spacer()
            if !model.saved.queue.isEmpty { Text("\(model.saved.queue.count) to sync") }
        }.font(.caption).foregroundStyle(.secondary)
        if !model.status.isEmpty { Text(model.status).font(.caption).foregroundStyle(.orange) }
        HStack {
            Button("Open Studio Hours") { if let u = URL(string: model.saved.server) { NSWorkspace.shared.open(u) } }
            Spacer()
            Button { settings = true } label: { Image(systemName: "gearshape") }.help("Settings")
        }
    }
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var timers: [Timer] = []
    private var hotKey: EventHotKeyRef?

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let i = CommandLine.arguments.firstIndex(of: "--snapshot"), i + 1 < CommandLine.arguments.count {
            Task { @MainActor in await snapshot(to: CommandLine.arguments[i + 1]) }
            return
        }
        NSApp.setActivationPolicy(.accessory)
        timers = [
            Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in Task { @MainActor in Model.shared.tick() } },
            Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { _ in Task { @MainActor in await Model.shared.sync() } },
        ]
        let center = NSWorkspace.shared.notificationCenter
        center.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { _ in MainActor.assumeIsolated { Model.shared.willSleep() } }
        center.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { _ in MainActor.assumeIsolated { Model.shared.didWake() } }

        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            MainActor.assumeIsolated { Model.shared.toggle() }
            return noErr
        }, 1, &spec, nil, nil)
        RegisterEventHotKey(UInt32(kVK_ANSI_T), UInt32(controlKey | optionKey), EventHotKeyID(signature: OSType(0x53544D52), id: 1),
                            GetApplicationEventTarget(), 0, &hotKey)
        Task { @MainActor in await Model.shared.sync() }
    }

    /// For testing: log a minute through the real code path, sync, draw the panel to a PNG and quit.
    @MainActor private func snapshot(to path: String) async {
        let model = Model.shared
        await model.sync()
        model.draft.note = "Homepage layout"
        model.start()
        model.startedEarlier(15)
        model.stop()
        for _ in 0..<50 where !model.saved.queue.isEmpty { try? await Task.sleep(for: .milliseconds(100)); await model.sync() }
        model.start()
        model.startedEarlier(15)
        model.now = Date()
        try? await Task.sleep(for: .milliseconds(500))
        let view = NSHostingView(rootView: Panel().background(Color(NSColor.windowBackgroundColor)))
        view.frame = NSRect(origin: .zero, size: view.fittingSize)
        let window = NSWindow(contentRect: view.frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.contentView = view
        try? await Task.sleep(for: .milliseconds(800))
        if let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) {
            view.cacheDisplay(in: view.bounds, to: rep)
            try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
        }
        print("queue=\(model.saved.queue.count) rejected=\(model.saved.rejected.count) today=\(model.saved.remote.todayMinutes) status=\(model.status)")
        NSApp.terminate(nil)
    }
}

@main
struct StudioTimerApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @ObservedObject var model = Model.shared

    var body: some Scene {
        MenuBarExtra {
            Panel()
        } label: {
            Image(systemName: model.saved.running != nil ? "record.circle.fill" : "clock")
            if !model.menuTitle.isEmpty { Text(model.menuTitle) }
        }
        .menuBarExtraStyle(.window)
    }
}
