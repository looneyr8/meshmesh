import CoreLocation
import Foundation
import Network
import NetworkExtension

/// Connections to tools/usb_tcp_bridge.py on a computer.
final class Tcp {
    var hear: (String, [String: Any]) -> Void = { _, _ in }
    private var open: [Int: NWConnection] = [:]

    func open(_ id: Int, _ host: String, _ port: Int, _ done: @escaping Done) {
        guard let p = UInt16(exactly: port).flatMap(NWEndpoint.Port.init(rawValue:)), port > 0 else { return done(.failure(Failure(code: "port"))) }
        let options = NWProtocolTCP.Options(); options.noDelay = true; options.connectionTimeout = 5
        let c = NWConnection(host: NWEndpoint.Host(host), port: p, using: NWParameters(tls: nil, tcp: options)); open[id] = c
        var answer: Done? = done
        let fail: (String) -> Void = { [weak self] text in let a = answer; answer = nil; self?.close(id); a?(.failure(Failure(code: "network", text: text))) }
        c.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready: let a = answer; answer = nil; a?(.success(nil)); self?.read(id, c)
            case .failed(let e): if answer != nil { fail(e.localizedDescription) } else { self?.lost(id) }
            default: break
            }
        }
        c.start(queue: .main)
        // "waiting" (no route, access to the local network not given yet) has no end of its own.
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { if answer != nil { fail("timeout") } }
    }
    private func read(_ id: Int, _ c: NWConnection) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, end, error in
            guard let self, self.open[id] === c else { return }
            if let data, !data.isEmpty { self.hear("tcp.data", ["socket": id, "data": data.base64EncodedString()]) }
            if end || error != nil { self.lost(id) } else { self.read(id, c) }
        }
    }
    private func lost(_ id: Int) { guard open[id] != nil else { return }; close(id); hear("tcp.closed", ["socket": id]) }
    func write(_ id: Int, _ data: Data, _ done: @escaping Done) {
        guard let c = open[id] else { return done(.failure(Failure(code: "closed"))) }
        c.send(content: data, completion: .contentProcessed { e in done(e == nil ? .success(nil) : .failure(Failure(code: "network"))) })
    }
    func close(_ id: Int) { open.removeValue(forKey: id)?.cancel() }
}

/// Joins the board's access point. Needs Apple's Hotspot Configuration entitlement (a paid developer account);
/// without it iOS answers with an error, and the person joins the network in Settings.
final class Wifi {
    private static let prefix = "MM-"
    func join(_ ssid: String?, _ password: String, _ done: @escaping Done) {
        guard (8...63).contains(password.utf8.count) else { return done(.failure(Failure(code: "password"))) }
        let c = ssid.map { NEHotspotConfiguration(ssid: $0, passphrase: password, isWEP: false) } ?? NEHotspotConfiguration(ssidPrefix: Self.prefix, passphrase: password, isWEP: false)
        c.joinOnce = true
        NEHotspotConfigurationManager.shared.apply(c) { e in
            let n = e as NSError?
            if n == nil || n?.code == NEHotspotConfigurationError.alreadyAssociated.rawValue { done(.success(nil)) } else { done(.failure(Failure(code: "join", text: "\(n!.domain) \(n!.code)"))) }
        }
    }
    func leave(_ ssid: String?) {
        let m = NEHotspotConfigurationManager.shared
        if let ssid { m.removeConfiguration(forSSID: ssid) } else { m.getConfiguredSSIDs { $0.filter { $0.hasPrefix(Self.prefix) }.forEach(m.removeConfiguration(forSSID:)) } }
    }
}

final class Location: NSObject, CLLocationManagerDelegate {
    var hear: (String, [String: Any]) -> Void = { _, _ in }
    private lazy var manager: CLLocationManager = { let m = CLLocationManager(); m.delegate = self; m.desiredAccuracy = kCLLocationAccuracyBest; return m }()
    private var wanted = false
    func start() { wanted = true; locationManagerDidChangeAuthorization(manager) }
    func stop() { wanted = false; manager.stopUpdatingLocation() }
    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        guard wanted else { return }
        switch m.authorizationStatus {
        case .notDetermined: m.requestWhenInUseAuthorization()
        case .denied, .restricted: hear("location", ["error": "denied"])
        default: m.startUpdatingLocation()
        }
    }
    func locationManager(_ m: CLLocationManager, didUpdateLocations list: [CLLocation]) {
        guard wanted, let l = list.last, l.horizontalAccuracy >= 0 else { return }
        hear("location", ["lat": l.coordinate.latitude, "lon": l.coordinate.longitude, "accuracy": l.horizontalAccuracy, "age": max(0, -l.timestamp.timeIntervalSinceNow)])
    }
    func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}
}
