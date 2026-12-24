import AVFoundation
import JavaScriptCore
import UIKit
import UserNotifications

/// An error with a code that js/links.js knows.
struct Failure: Error { let code: String; var text = "" }
typealias Done = (Result<Any?, Failure>) -> Void

/// engine.js (js/ and windows/lib) in JavaScriptCore, and the operations it asks for (js/native.js).
final class Engine {
    weak var screen: WebScreen?
    let bluetooth = Bluetooth()
    private let tcp = Tcp(), wifi = Wifi(), location = Location()
    private let context = JSContext()!
    private var timers: [Int: DispatchSourceTimer] = [:]
    private var engine: JSValue?
    private lazy var http: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpMaximumConnectionsPerHost = 2; c.waitsForConnectivity = false
        c.requestCachePolicy = .reloadIgnoringLocalCacheData; c.httpShouldSetCookies = false
        return URLSession(configuration: c, delegate: nil, delegateQueue: .main)
    }()
    static let folder: URL = {
        let u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("MeshMesh")
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true); return u
    }()

    static let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    func start() {
        context.exceptionHandler = { _, e in Engine.log("error \(e?.toString() ?? "") \(e?.objectForKeyedSubscript("stack")?.toString() ?? "")") }
        let native = JSValue(newObjectIn: context)!
        let sync: @convention(block) (String, String) -> String = { [weak self] in self?.sync($0, $1) ?? "{}" }
        let send: @convention(block) (String, String) -> Void = { [weak self] in self?.send($0, $1) }
        let timer: @convention(block) (Int, Double, Bool) -> Void = { [weak self] in self?.timer($0, $1, $2) }
        let stop: @convention(block) (Int) -> Void = { [weak self] in self?.timers.removeValue(forKey: $0)?.cancel() }
        let log: @convention(block) (String) -> Void = { Engine.log($0) }
        native.setObject(sync, forKeyedSubscript: "sync" as NSString); native.setObject(send, forKeyedSubscript: "send" as NSString)
        native.setObject(timer, forKeyedSubscript: "timer" as NSString); native.setObject(stop, forKeyedSubscript: "stopTimer" as NSString)
        native.setObject(log, forKeyedSubscript: "log" as NSString)
        context.setObject(native, forKeyedSubscript: "Native" as NSString)
        let hear: (String, [String: Any]) -> Void = { [weak self] in self?.on($0, $1) }
        bluetooth.hear = hear; tcp.hear = hear; location.hear = hear

        let files = Bundle.main.bundleURL
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        Engine.log("start \(version) iOS \(UIDevice.current.systemVersion)")
        guard let source = try? String(contentsOf: files.appendingPathComponent("engine.js"), encoding: .utf8) else { return Engine.log("no engine.js") }
        context.evaluateScript(source, withSourceURL: URL(string: "engine.js"))
        engine = context.objectForKeyedSubscript("Engine")
        engine?.invokeMethod("start", withArguments: [Engine.json(["dir": Engine.folder.path, "web": files.appendingPathComponent("web").path,
            "own": files.appendingPathComponent("own").path, "version": version, "languages": Locale.preferredLanguages])])
    }
    func on(_ kind: String, _ value: Any) { engine?.invokeMethod("on", withArguments: [kind, Engine.json(value)]) }
    func ask(_ name: String, _ args: String) -> String? { let v = engine?.invokeMethod("ask", withArguments: [name, args]); return v?.isString == true ? v?.toString() : nil }
    func call(_ name: String, _ args: String) { engine?.invokeMethod("call", withArguments: [name, args]) }
    func serve(_ route: String) -> [String: Any]? { Engine.object(engine?.invokeMethod("serve", withArguments: [route])?.toString() ?? "") }

    static func json(_ value: Any) -> String { (try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed)).flatMap { String(data: $0, encoding: .utf8) } ?? "null" }
    static func object(_ text: String) -> [String: Any]? { (try? JSONSerialization.jsonObject(with: Data(text.utf8), options: .fragmentsAllowed)) as? [String: Any] }

    /// Steps of a connection, for finding faults; never a PIN, a password or a message.
    /// The Files app shows it: On My iPhone → Manymesh.
    static func log(_ text: String) {
        NSLog("Manymesh: %@", text)
        let file = documents.appendingPathComponent("meshmesh.log"), line = Data("\(ISO8601DateFormatter().string(from: Date())) \(text)\n".utf8)
        if let size = try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int, size > 200_000 { try? FileManager.default.removeItem(at: file) }
        if let h = try? FileHandle(forWritingTo: file) { _ = try? h.seekToEnd(); try? h.write(contentsOf: line); try? h.close() } else { try? line.write(to: file) }
    }

    private func timer(_ id: Int, _ ms: Double, _ again: Bool) {
        let t = DispatchSource.makeTimerSource(queue: .main), gap = max(ms, again ? 1 : 0) / 1000
        t.schedule(deadline: .now() + gap, repeating: again ? .milliseconds(max(1, Int(ms))) : .never)
        t.setEventHandler { [weak self] in
            guard let self else { return }
            if !again { self.timers.removeValue(forKey: id)?.cancel() }
            self.context.objectForKeyedSubscript("__timer")?.call(withArguments: [id])
        }
        timers[id] = t; t.resume()
    }

    // Operations that answer at once: files and the clipboard.
    private func sync(_ op: String, _ json: String) -> String {
        do { return Engine.json(["value": try file(op, Engine.object(json) ?? [:]) ?? NSNull()]) }
        catch { return Engine.json(["error": error.localizedDescription, "code": ""]) }
    }
    private func file(_ op: String, _ a: [String: Any]) throws -> Any? {
        let fm = FileManager.default, path = a["path"] as? String ?? "", url = URL(fileURLWithPath: path)
        switch op {
        case "stat":
            guard let s = try? fm.attributesOfItem(atPath: path) else { return nil }
            return ["size": s[.size] as? Int ?? 0, "mtime": (s[.modificationDate] as? Date ?? .distantPast).timeIntervalSince1970 * 1000, "dir": s[.type] as? FileAttributeType == .typeDirectory] as [String: Any]
        case "list":
            return try fm.contentsOfDirectory(at: url, includingPropertiesForKeys: [.isDirectoryKey]).map { ["name": $0.lastPathComponent, "dir": (try? $0.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true] as [String: Any] }
        case "readText": return try String(contentsOf: url, encoding: .utf8)
        case "read": return try Data(contentsOf: url).base64EncodedString()
        case "writeText": try Data((a["text"] as? String ?? "").utf8).write(to: url)
        case "write": try (Data(base64Encoded: a["data"] as? String ?? "") ?? Data()).write(to: url)
        case "rename": // replaces, as rename(2)
            if rename(path, a["to"] as? String ?? "") != 0 { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
        case "mkdir": try fm.createDirectory(at: url, withIntermediateDirectories: true)
        case "remove": if fm.fileExists(atPath: path) { try fm.removeItem(at: url) }
        case "touch": try fm.setAttributes([.modificationDate: Date()], ofItemAtPath: path)
        case "space":
            let s = try fm.attributesOfFileSystem(forPath: path); return ["bavail": s[.systemFreeSize] as? Int ?? 0, "blocks": s[.systemSize] as? Int ?? 0]
        case "clipboard": return UIPasteboard.general.string
        default: throw Failure(code: "operation", text: op)
        }
        return nil
    }

    // Operations that answer later, with Engine.on('reply').
    private func send(_ op: String, _ json: String) {
        let a = Engine.object(json) ?? [:], id = a["id"] as? Int ?? 0
        let done: Done = { [weak self] r in
            DispatchQueue.main.async {
                guard id != 0 else { return }
                switch r {
                case .success(let v): self?.on("reply", ["id": id, "value": v ?? NSNull()])
                case .failure(let f): self?.on("reply", ["id": id, "error": f.text.isEmpty ? f.code : f.text, "code": f.code])
                }
            }
        }
        let text: (String) -> String = { a[$0] as? String ?? "" }
        switch op {
        case "page": screen?.run(text("code")); done(.success(nil))
        case "http": request(a, done)
        case "tcp.open": tcp.open(a["socket"] as? Int ?? 0, text("host"), a["port"] as? Int ?? 0, done)
        case "tcp.write": tcp.write(a["socket"] as? Int ?? 0, Data(base64Encoded: text("data")) ?? Data(), done)
        case "tcp.close": tcp.close(a["socket"] as? Int ?? 0); done(.success(nil))
        case "ble.scan": bluetooth.scan(done)
        case "ble.stop": bluetooth.stop(); done(.success(nil))
        case "ble.connect": bluetooth.connect(text("device"), done)
        case "ble.services": bluetooth.services(done)
        case "ble.pair": bluetooth.pair(done)
        case "ble.listen": bluetooth.listen(done)
        case "ble.write": bluetooth.write(Data(base64Encoded: text("data")) ?? Data(), done)
        case "ble.disconnect": bluetooth.disconnect(); done(.success(nil))
        case "wifi.join": wifi.join(a["ssid"] as? String, text("password"), done)
        case "wifi.leave": wifi.leave(a["ssid"] as? String); done(.success(nil))
        case "location.start": location.start(); done(.success(nil))
        case "location.stop": location.stop(); done(.success(nil))
        case "notify.allow":
            if CommandLine.arguments.contains("-smoke") { return done(.success(nil)) } // the question would cover the picture
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in done(.success(nil)) }
        case "notify": notify(a); done(.success(nil))
        case "qr": screen?.scanQr(done)
        case "share": screen?.share(text("text")); done(.success(nil))
        case "file.save": screen?.save(text("name"), Data(base64Encoded: text("data")) ?? Data(), done)
        default: done(.failure(Failure(code: "operation", text: op)))
        }
    }
    private func request(_ a: [String: Any], _ done: @escaping Done) {
        guard let url = URL(string: a["url"] as? String ?? "") else { return done(.failure(Failure(code: "url"))) }
        var r = URLRequest(url: url, timeoutInterval: (a["timeout"] as? Double ?? 25000) / 1000)
        r.httpMethod = a["method"] as? String; r.allHTTPHeaderFields = a["headers"] as? [String: String]
        r.httpBody = (a["body"] as? String).flatMap { Data(base64Encoded: $0) }
        http.dataTask(with: r) { data, answer, error in
            guard let answer = answer as? HTTPURLResponse else { return done(.failure(Failure(code: "network", text: error?.localizedDescription ?? ""))) }
            done(.success(["status": answer.statusCode, "body": (data ?? Data()).base64EncodedString()] as [String: Any]))
        }.resume()
    }
    private func notify(_ a: [String: Any]) {
        let n = UNMutableNotificationContent()
        n.title = a["title"] as? String ?? ""; n.body = a["text"] as? String ?? ""
        n.userInfo = ["route": a["route"] as? String ?? ""]; n.sound = a["silent"] as? Bool == true ? nil : .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: (a["key"] as? String) ?? UUID().uuidString, content: n, trigger: nil))
    }
}
