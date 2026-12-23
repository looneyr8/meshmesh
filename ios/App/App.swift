import UIKit
import UserNotifications

/// MeshMesh for iPhone: the device's own page in a web view (WebScreen), the shared logic in JavaScriptCore (Engine),
/// and the phone's Bluetooth, network, position, camera and notifications under it. Everything runs on the main queue.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    var window: UIWindow?
    private var background = UIBackgroundTaskIdentifier.invalid
    let engine = Engine()

    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        let screen = WebScreen(engine: engine)
        engine.screen = screen
        engine.start()
        engine.bluetooth.onEvent = { [weak self] in self?.stayAwake() }
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = screen
        window?.makeKeyAndVisible()
        Smoke.startIfAsked(engine, screen)
        return true
    }
    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        engine.on("link", url.absoluteString); return true
    }
    func applicationDidEnterBackground(_ app: UIApplication) { engine.on("visible", false); stayAwake() }
    func applicationWillEnterForeground(_ app: UIApplication) { endTask(); engine.on("visible", true) }

    /// In the background iOS runs the app for a short time after each Bluetooth event: enough to wait for the next poll,
    /// whose answer is the next event.
    private func stayAwake() {
        guard UIApplication.shared.applicationState == .background else { return }
        let old = background
        background = UIApplication.shared.beginBackgroundTask { [weak self] in self?.endTask() }
        if old != .invalid { UIApplication.shared.endBackgroundTask(old) }
    }
    private func endTask() {
        if background != .invalid { UIApplication.shared.endBackgroundTask(background); background = .invalid }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let route = response.notification.request.content.userInfo["route"] as? String ?? ""
        DispatchQueue.main.async { if !route.isEmpty { self.engine.on("go", route) }; done() }
    }
}
