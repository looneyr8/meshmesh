import CoreBluetooth

/// The MeshMesh GATT service (src/Portal.cpp): commands are written to RX with a response, answers come as TX
/// notifications. One step at a time; js/links.js puts them in order and repeats them.
final class Bluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    var hear: (String, [String: Any]) -> Void = { _, _ in }
    var onEvent: () -> Void = {}
    private static let service = CBUUID(string: "7a9e0001-98bd-4d56-89a8-c4eab4179010")
    private static let rx = CBUUID(string: "7a9e0002-98bd-4d56-89a8-c4eab4179010"), tx = CBUUID(string: "7a9e0003-98bd-4d56-89a8-c4eab4179010")
    private var central: CBCentralManager?
    private var whenOn: [(Failure?) -> Void] = []
    private var seen: [UUID: CBPeripheral] = [:]
    private var board: CBPeripheral?, rxChar: CBCharacteristic?, txChar: CBCharacteristic?
    private var step: Done?
    private var writes: [Done] = []

    /// The first use asks the person for access to Bluetooth.
    private func on(_ then: @escaping (Failure?) -> Void) {
        if central == nil { central = CBCentralManager(delegate: self, queue: .main) }
        if let f = stateFailure() { then(f) } else if central?.state == .poweredOn { then(nil) } else { whenOn.append(then) }
    }
    private func stateFailure() -> Failure? {
        switch central?.state {
        case .poweredOff, .unsupported: return Failure(code: "off")
        case .unauthorized: return Failure(code: "denied")
        default: return nil
        }
    }
    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        let f = stateFailure()
        if f != nil { lost("Bluetooth off", f!) }
        guard f != nil || c.state == .poweredOn else { return }
        let waiting = whenOn; whenOn = []; waiting.forEach { $0(f) }
    }

    func scan(_ done: @escaping Done) {
        on { [weak self] f in
            if let f { return done(.failure(f)) }
            self?.central?.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false]); done(.success(nil))
        }
    }
    func stop() { if central?.state == .poweredOn { central?.stopScan() } }
    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String: Any], rssi: NSNumber) {
        // Since firmware 0.9.0 the "MM" mark of company 0xFFFF, before it the service; the names for the rest.
        let mark = (ad[CBAdvertisementDataManufacturerDataKey] as? Data)?.starts(with: [0xFF, 0xFF, 0x4D, 0x4D]) == true
        let ours = (ad[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID])?.contains(Self.service) == true
        let name = ad[CBAdvertisementDataLocalNameKey] as? String ?? p.name ?? ""
        guard mark || ours || name.hasPrefix("MeshCore-") || name.hasPrefix("MeshMesh ") else { return }
        seen[p.identifier] = p
        hear("ble.found", ["device": p.identifier.uuidString, "name": name.isEmpty ? "MeshMesh" : name, "rssi": rssi.intValue == 127 ? -100 : rssi.intValue])
    }

    private func begin(_ done: @escaping Done) { finish(.failure(Failure(code: "cancelled"))); step = done }
    private func finish(_ r: Result<Any?, Failure>) { let s = step; step = nil; s?(r) }

    func connect(_ id: String, _ done: @escaping Done) {
        on { [weak self] f in
            guard let self, let central = self.central else { return }
            if let f { return done(.failure(f)) }
            guard let uuid = UUID(uuidString: id), let p = self.seen[uuid] ?? central.retrievePeripherals(withIdentifiers: [uuid]).first else { return done(.failure(Failure(code: "unknown"))) }
            if let old = self.board, old !== p { central.cancelPeripheralConnection(old) }
            self.begin(done); self.board = p; self.rxChar = nil; self.txChar = nil; p.delegate = self
            if p.state == .connected { self.finish(.success(nil)) } else { central.connect(p) }
        }
    }
    func services(_ done: @escaping Done) {
        guard let p = board, p.state == .connected else { return done(.failure(Failure(code: "dropped"))) }
        begin(done); p.discoverServices([Self.service])
    }
    /// The protected read makes iOS ask for the PIN.
    func pair(_ done: @escaping Done) {
        guard let p = board, let c = txChar, p.state == .connected else { return done(.failure(Failure(code: "dropped"))) }
        begin(done); p.readValue(for: c)
    }
    func listen(_ done: @escaping Done) {
        guard let p = board, let c = txChar, p.state == .connected else { return done(.failure(Failure(code: "dropped"))) }
        begin(done); p.setNotifyValue(true, for: c)
    }
    func write(_ data: Data, _ done: @escaping Done) {
        guard let p = board, let c = rxChar, p.state == .connected else { return done(.failure(Failure(code: "dropped"))) }
        writes.append(done); p.writeValue(data, for: c, type: .withResponse)
    }
    func disconnect() {
        guard let p = board else { return }
        forget(Failure(code: "cancelled"))
        if central?.state == .poweredOn { central?.cancelPeripheralConnection(p) }
    }
    private func forget(_ f: Failure) {
        board = nil; rxChar = nil; txChar = nil
        let w = writes; writes = []; finish(.failure(f)); w.forEach { $0(.failure(f)) }
    }
    private func lost(_ reason: String, _ f: Failure) { guard board != nil else { return }; forget(f); hear("ble.closed", ["reason": reason]) }

    static func failure(_ e: Error?, _ other: String = "dropped") -> Failure {
        let n = e as NSError?, text = n.map { "\($0.domain) \($0.code) \($0.localizedDescription)" } ?? ""
        if n?.domain == CBErrorDomain, n?.code == CBError.peerRemovedPairingInformation.rawValue { return Failure(code: "forgotten", text: text) }
        if n?.domain == CBATTErrorDomain, [CBATTError.insufficientAuthentication, .insufficientEncryption, .insufficientAuthorization, .insufficientEncryptionKeySize].contains(where: { $0.rawValue == n?.code }) { return Failure(code: "refused", text: text) }
        return Failure(code: other, text: text)
    }
    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) { if p === board { finish(.success(nil)) } else { c.cancelPeripheralConnection(p) } }
    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) { if p === board { lost("connect", Self.failure(error)) } }
    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        guard p === board else { return }
        let f = Self.failure(error); lost(f.text, f); onEvent()
    }
    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard p === board else { return }
        if let error { return finish(.failure(Self.failure(error))) }
        guard let s = p.services?.first(where: { $0.uuid == Self.service }) else { return finish(.failure(Failure(code: "service"))) }
        p.discoverCharacteristics([Self.rx, Self.tx], for: s)
    }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        guard p === board else { return }
        if let error { return finish(.failure(Self.failure(error))) }
        rxChar = s.characteristics?.first { $0.uuid == Self.rx }; txChar = s.characteristics?.first { $0.uuid == Self.tx }
        finish(rxChar != nil && txChar != nil ? .success(nil) : .failure(Failure(code: "service")))
    }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        guard p === board else { return }
        finish(error == nil ? .success(nil) : .failure(Self.failure(error)))
    }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard p === board else { return }
        if !c.isNotifying { return finish(error == nil ? .success(nil) : .failure(Self.failure(error))) } // the read of pair()
        if error == nil, let v = c.value { hear("ble.data", ["data": v.base64EncodedString()]) }
        onEvent()
    }
    func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) {
        guard p === board, !writes.isEmpty else { return }
        writes.removeFirst()(error == nil ? .success(nil) : .failure(Self.failure(error, "write")))
    }
}
