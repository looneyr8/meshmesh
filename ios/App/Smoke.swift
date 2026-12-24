import UIKit

/// The build's check in the simulator: `-smoke '{"kind":"wifi",…}'` connects as the page would and writes what the page
/// shows to smoke.json in the app's folder. `-tour '["JavaScript", …]'` then runs each step on the page for a picture: it writes
/// shot-N and goes on once the build has taken the picture and removed the file.
enum Smoke {
    static func startIfAsked(_ engine: Engine, _ screen: WebScreen) {
        #if targetEnvironment(simulator)
        guard let at = CommandLine.arguments.firstIndex(of: "-smoke"), at + 1 < CommandLine.arguments.count else { return }
        let spec = CommandLine.arguments[at + 1], end = Date().addingTimeInterval(120)
        var asked = false
        Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { timer in
            screen.web.evaluateJavaScript("""
            JSON.stringify({host:!!window.MeshHost,lang:document.documentElement.lang,panel:document.getElementById('hostPanel')?.innerText||'',
             state:window.MeshHost?JSON.parse(MeshNative.state()):null,version:MeshNative.version(),storages:MeshNative.mapStorages(),app:!document.getElementById('app').hidden,home:document.getElementById('tiles')?.innerText||''})
            """) { value, error in
                let text = value as? String ?? "{\"error\":\(Engine.json(error?.localizedDescription ?? "none"))}", o = Engine.object(text) ?? [:]
                if o["host"] as? Bool == true, !asked { asked = true; screen.web.evaluateJavaScript("document.querySelector('[data-safe=agree]')?.click(); 0"); engine.call("connect", "[\(Engine.json(spec))]") }
                let state = (o["state"] as? [String: Any])?["state"] as? String
                guard (asked && (state == "failed" || o["home"] as? String ?? "" != "")) || Date() > end else { return }
                timer.invalidate(); try? Data(text.utf8).write(to: Engine.folder.appendingPathComponent("smoke.json"))
                if let t = CommandLine.arguments.firstIndex(of: "-tour"), t + 1 < CommandLine.arguments.count,
                   let steps = try? JSONSerialization.jsonObject(with: Data(CommandLine.arguments[t + 1].utf8)) as? [String] { tour(steps, 0, screen) }
            }
        }
        #endif
    }
    #if targetEnvironment(simulator)
    private static func tour(_ steps: [String], _ n: Int, _ screen: WebScreen) {
        guard n < steps.count else { return }
        let mark = Engine.folder.appendingPathComponent("shot-\(n)")
        screen.web.evaluateJavaScript(steps[n] + ";document.activeElement?.blur();0") { _, error in
            if let error { Engine.log("tour \(n) \(error)") }
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
                screen.web.evaluateJavaScript("document.getElementById('notice').textContent='';0") { _, _ in
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                        try? Data().write(to: mark)
                        Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { t in if !FileManager.default.fileExists(atPath: mark.path) { t.invalidate(); tour(steps, n + 1, screen) } }
                    }
                }
            }
        }
    }
    #endif
}
