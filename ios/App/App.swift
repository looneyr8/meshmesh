import UIKit
import UserNotifications

/// MeshMesh for iPhone: the device's own page in a web view (WebScreen), the shared logic in JavaScriptCore (Engine),
/// and the phone's Bluetooth, network, position, camera and notifications under it. Everything runs on the main queue.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    private var background = UIBackgroundTaskIdentifier.invalid
    let engine = Engine()
    private(set) lazy var screen = WebScreen(engine: engine)

    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        engine.screen = screen
        engine.start()
        engine.bluetooth.onEvent = { [weak self] in self?.stayAwake() }
        Smoke.startIfAsked(engine, screen)
        return true
    }
    func hidden() { engine.on("visible", false); stayAwake(true) }
    func shown() { endTask(); engine.on("visible", true) }

    /// In the background iOS runs the app for a short time after each Bluetooth event: enough to wait for the next poll,
    /// whose answer is the next event.
    private func stayAwake(_ leaving: Bool = false) {
        guard leaving || UIApplication.shared.applicationState == .background else { return }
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

/// The app's one window. Apps built with the iOS 27 SDK start only with scenes (Apple's TN3187). iOS may drop the scene in
/// the background and make another: the page and the link to the board belong to the AppDelegate and stay.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var app: AppDelegate? { UIApplication.shared.delegate as? AppDelegate }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene, let app else { return }
        window = UIWindow(windowScene: scene)
        window?.rootViewController = app.screen
        window?.makeKeyAndVisible()
        open(options.urlContexts)
    }
    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) { open(contexts) }
    func sceneDidEnterBackground(_ scene: UIScene) { app?.hidden() }
    func sceneWillEnterForeground(_ scene: UIScene) { app?.shown() }
    private func open(_ contexts: Set<UIOpenURLContext>) { for c in contexts { app?.engine.on("link", c.url.absoluteString) } }
}
