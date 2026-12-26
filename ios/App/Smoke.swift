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
                   let steps = try? JSONSerialization.jsonObject(with: Data(CommandLine.arguments[t + 1].utf8)) as? [String] { tour(steps, 0, 0, spec, engine, screen) }
            }
        }
        #endif
    }
    #if targetEnvironment(simulator)
    /// A step counts once the page that ran it is still there, connected and painted: a busy simulator may stop the page's
    /// process, and the app then loads it anew at the connection screen. The step is connected and run again.
    private static func tour(_ steps: [String], _ n: Int, _ tries: Int, _ spec: String, _ engine: Engine, _ screen: WebScreen) {
        guard n < steps.count, tries < 12 else { return }
        let mark = Engine.folder.appendingPathComponent("shot-\(n)")
        func again(_ why: String) {
            Engine.log("tour \(n) again: \(why)")
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { tour(steps, n, tries + 1, spec, engine, screen) }
        }
        let ready = "typeof MeshHost==='undefined'?'loading':document.getElementById('app').hidden||!document.getElementById('tiles').innerText?'offline':'ready'"
        screen.web.evaluateJavaScript(ready) { value, _ in
            guard value as? String == "ready" else {
                if value as? String == "offline" { engine.call("connect", "[\(Engine.json(spec))]") }
                return again(value as? String ?? "no answer")
            }
            screen.web.evaluateJavaScript(steps[n] + ";window.tourStep=\(n);document.activeElement?.blur();0") { _, error in
                if let error { return again("\(error)") }
                DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
                    screen.web.callAsyncJavaScript("""
                    document.getElementById('notice').textContent='';
                    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
                    return window.tourStep===\(n)&&!document.getElementById('app').hidden
                    """, arguments: [:], in: nil, in: .page) { result in
                        guard case .success(let ok) = result, ok as? Bool == true else { return again("\(result)") }
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                            Engine.log("tour \(n) shown"); try? Data().write(to: mark)
                            Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { t in if !FileManager.default.fileExists(atPath: mark.path) { t.invalidate(); tour(steps, n + 1, 0, spec, engine, screen) } }
                        }
                    }
                }
            }
        }
    }
    #endif
}
