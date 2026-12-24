import AVFoundation
import UIKit
import WebKit

/// The page (web/index.html with host.js) over the whole screen, served from the app as app://meshmesh/.
final class WebScreen: UIViewController, WKURLSchemeHandler, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private static let origin = "app://meshmesh"
    private let engine: Engine
    private(set) var web: WKWebView!
    private var saving: Done?

    init(engine: Engine) { self.engine = engine; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError() }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func loadView() {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(self, forURLScheme: "app")
        c.userContentController.add(self, name: "mesh")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self; web.uiDelegate = self
        web.isOpaque = false; web.backgroundColor = UIColor(named: "Launch"); web.scrollView.contentInsetAdjustmentBehavior = .never // the page leaves room itself
        if #available(iOS 16.4, *) { web.isInspectable = true }
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(back)); edge.edges = .left; web.addGestureRecognizer(edge)
        view = web
    }
    override func viewDidLoad() { super.viewDidLoad(); load() }
    private func load() { web.load(URLRequest(url: URL(string: Self.origin + "/index.html")!)) }
    func run(_ code: String) { web.evaluateJavaScript(code) { _, e in if let e { Engine.log("page \(e.localizedDescription)") } } }
    @objc private func back(_ g: UIScreenEdgePanGestureRecognizer) { if g.state == .recognized { run("window.MeshHost&&MeshHost.back();0") } }

    // The page's files.
    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let f = url.host == "meshmesh" ? engine.serve(url.path + (url.query.map { "?" + $0 } ?? "")) : nil
        let data = (f?["text"] as? String).map { Data($0.utf8) } ?? (f?["data"] as? String).flatMap { Data(base64Encoded: $0) } ?? Data()
        let type = f?["type"] as? String ?? "text/plain"
        task.didReceive(HTTPURLResponse(url: url, statusCode: f == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type.hasPrefix("text/") ? type + "; charset=utf-8" : type, "Content-Length": String(data.count), "Cache-Control": "no-store"])!)
        task.didReceive(data); task.didFinish()
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}

    // MeshNative (page/native.js).
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == "app", let (name, args) = Self.command(m.body as? String ?? "") else { return }
        engine.call(name, args)
    }
    private static func command(_ text: String) -> (String, String)? {
        guard let l = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [Any], l.count == 2, let name = l[0] as? String else { return nil }
        return (name, Engine.json(l[1]))
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler done: @escaping (String?) -> Void) {
        let mark = "meshmesh:"
        if prompt.hasPrefix(mark) {
            guard frame.isMainFrame, frame.securityOrigin.protocol == "app", let (name, args) = Self.command(String(prompt.dropFirst(mark.count))) else { return done(nil) }
            return done(engine.ask(name, args))
        }
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: Self.word("Cancel"), style: .cancel) { _ in done(nil) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(a.textFields?.first?.text ?? "") })
        show(a) { done(nil) }
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: Self.word("Cancel"), style: .cancel) { _ in done(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(true) })
        show(a) { done(false) }
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler done: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in done() })
        show(a, or: done)
    }
    /// The system's own word in the phone's language.
    private static func word(_ s: String) -> String { Bundle(for: UIApplication.self).localizedString(forKey: s, value: s, table: nil) }
    private func show(_ a: UIViewController, or not: () -> Void) { if presentedViewController == nil { present(a, animated: true) } else { not() } }

    // Navigation: only the page itself stays here.
    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler decide: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decide(.cancel) }
        if url.absoluteString.hasPrefix(Self.origin + "/") || url.scheme == "about" || url.scheme == "blob" { return decide(.allow) }
        decide(.cancel); leave(url)
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let u = action.request.url { leave(u) }; return nil }
    private func leave(_ url: URL) {
        if url.scheme == "meshcore" { engine.on("link", url.absoluteString) } else if ["http", "https", "mailto"].contains(url.scheme) { UIApplication.shared.open(url) }
    }
    func webView(_ w: WKWebView, didStartProvisionalNavigation n: WKNavigation!) { engine.on("page", false) }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { Engine.log("page shown"); engine.on("page", true) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        Engine.log("page not loaded \(e.localizedDescription)")
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in if self?.web.url == nil { self?.load() } }
    }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { Engine.log("page failed \(e.localizedDescription)") }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { Engine.log("page gone"); engine.on("page", false); load() }

    // Sheets.
    func share(_ text: String) {
        let s = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        s.popoverPresentationController?.sourceView = view; s.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        show(s) {}
    }
    func scanQr(_ done: @escaping Done) {
        AVCaptureDevice.requestAccess(for: .video) { ok in
            DispatchQueue.main.async {
                guard ok, let scanner = QrScreen(done) else { return done(.failure(Failure(code: "camera"))) }
                self.show(scanner) { done(.success(nil)) }
            }
        }
    }
}
extension WebScreen: UIDocumentPickerDelegate {
    func save(_ name: String, _ data: Data, _ done: @escaping Done) {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(name.isEmpty ? "file" : name)
        do { try data.write(to: file) } catch { return done(.failure(Failure(code: "file", text: error.localizedDescription))) }
        saving?(.success(false)); saving = done
        let p = UIDocumentPickerViewController(forExporting: [file], asCopy: true); p.delegate = self
        show(p) { self.endSaving(false) }
    }
    private func endSaving(_ ok: Bool) { let s = saving; saving = nil; s?(.success(ok)) }
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { endSaving(true) }
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) { endSaving(false) }
}

/// The camera until it sees a QR code; swiping the sheet down gives up.
final class QrScreen: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let session = AVCaptureSession(), preview: AVCaptureVideoPreviewLayer
    private var done: Done?
    init?(_ done: @escaping Done) {
        preview = AVCaptureVideoPreviewLayer(session: session)
        guard let camera = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input) else { return nil }
        super.init(nibName: nil, bundle: nil)
        let out = AVCaptureMetadataOutput(); session.addInput(input)
        guard session.canAddOutput(out) else { return nil }
        session.addOutput(out); out.setMetadataObjectsDelegate(self, queue: .main); out.metadataObjectTypes = [.qr]
        self.done = done
    }
    required init?(coder: NSCoder) { fatalError() }
    override func viewDidLoad() { super.viewDidLoad(); view.backgroundColor = .black; preview.videoGravity = .resizeAspectFill; view.layer.addSublayer(preview) }
    override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); preview.frame = view.bounds }
    override func viewWillAppear(_ animated: Bool) { super.viewWillAppear(animated); let s = session; DispatchQueue.global(qos: .userInitiated).async { s.startRunning() } }
    override func viewDidDisappear(_ animated: Bool) { super.viewDidDisappear(animated); end(nil) }
    private func end(_ text: String?) { let s = session; DispatchQueue.global(qos: .userInitiated).async { s.stopRunning() }; let d = done; done = nil; d?(.success(text)) }
    func metadataOutput(_ o: AVCaptureMetadataOutput, didOutput list: [AVMetadataObject], from c: AVCaptureConnection) {
        guard done != nil, let text = (list.first as? AVMetadataMachineReadableCodeObject)?.stringValue else { return }
        end(text); dismiss(animated: true)
    }
}
