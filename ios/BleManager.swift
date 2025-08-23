@preconcurrency import CoreBluetooth
import ExpoModulesCore

enum BleState: String {
  case unknown = "unknown"
  case resetting = "resetting"
  case unsupported = "unsupported"
  case unauthorized = "unauthorized"
  case poweredOff = "poweredOff"
  case poweredOn = "poweredOn"
}

// Service discovery state management
struct ServiceDiscoveryState {
  let continuation: CheckedContinuation<[[String: Any]], Error>
  var serviceResults: [[String: Any]] = []
  var pendingServices: Int
  var completedServices: Int = 0
}

// Characteristic operation state management
struct CharacteristicOperation {
  let readContinuation: CheckedContinuation<[Int], Error>?
  let writeContinuation: CheckedContinuation<Void, Error>?
  let notifyContinuation: CheckedContinuation<Void, Error>?
  
  init(readContinuation: CheckedContinuation<[Int], Error>) {
    self.readContinuation = readContinuation
    self.writeContinuation = nil
    self.notifyContinuation = nil
  }
  
  init(writeContinuation: CheckedContinuation<Void, Error>) {
    self.readContinuation = nil
    self.writeContinuation = writeContinuation
    self.notifyContinuation = nil
  }
  
  init(notifyContinuation: CheckedContinuation<Void, Error>) {
    self.readContinuation = nil
    self.writeContinuation = nil
    self.notifyContinuation = notifyContinuation
  }
}

class BleManager: NSObject, @unchecked Sendable {
  private weak var module: ExpoBleModule?
  private var centralManager: CBCentralManager?
  private var discoveredDevices: [String: CBPeripheral] = [:]
  private var isScanning = false
  private var scanTimer: Timer?
  private var connectionContinuations: [String: CheckedContinuation<Void, Error>] = [:]
  private var serviceDiscoveryStates: [String: ServiceDiscoveryState] = [:]
  private var characteristicOperations: [String: CharacteristicOperation] = [:]
  private let stateQueue = DispatchQueue(label: "com.expo.ble.stateQueue", attributes: .concurrent)
  
  init(module: ExpoBleModule) {
    self.module = module
    super.init()
  }
  
  func initialize() {
    if centralManager == nil {
      centralManager = CBCentralManager(delegate: self, queue: nil)
    }
  }
  
  func getState() -> BleState {
    guard let centralManager = centralManager else { return .unknown }
    
    switch centralManager.state {
    case .unknown:
      return .unknown
    case .resetting:
      return .resetting
    case .unsupported:
      return .unsupported
    case .unauthorized:
      return .unauthorized
    case .poweredOff:
      return .poweredOff
    case .poweredOn:
      return .poweredOn
    @unknown default:
      return .unknown
    }
  }
  
  func requestPermissions() -> [String: Any] {
    let status = CBCentralManager.authorization
    let granted = status == .allowedAlways
    
    return [
      "granted": granted,
      "canAskAgain": status == .notDetermined,
      "status": [
        "bluetooth": authStatusToString(status)
      ]
    ]
  }
  
  func checkPermissions() -> [String: Any] {
    let status = CBCentralManager.authorization
    return [
      "bluetooth": authStatusToString(status)
    ]
  }
  
  func startScan(options: [String: Any]) throws {
    guard let centralManager = centralManager else { return }
    guard centralManager.state == .poweredOn else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Bluetooth is not powered on"])
    }
    
    stopScan()
    
    var serviceUUIDs: [CBUUID]? = nil
    if let uuidStrings = options["serviceUUIDs"] as? [String] {
      serviceUUIDs = uuidStrings.compactMap { CBUUID(string: $0) }
    }
    
    let allowDuplicates = options["allowDuplicates"] as? Bool ?? false
    let scanOptions: [String: Any] = allowDuplicates ? [CBCentralManagerScanOptionAllowDuplicatesKey: true] : [:]
    
    isScanning = true
    module?.sendEvent("onScanStarted")
    
    centralManager.scanForPeripherals(withServices: serviceUUIDs, options: scanOptions)
    
    if let timeout = options["timeout"] as? Double {
      scanTimer = Timer.scheduledTimer(withTimeInterval: timeout / 1000.0, repeats: false) { _ in
        self.stopScan()
      }
    }
  }
  
  func stopScan() {
    guard isScanning else { return }
    
    centralManager?.stopScan()
    scanTimer?.invalidate()
    scanTimer = nil
    isScanning = false
    
    module?.sendEvent("onScanStopped")
  }
  
  func connect(deviceId: String, options: [String: Any]) async throws {
    print("ExpoBle: Attempting to connect to device: \(deviceId)")
    
    var peripheral: CBPeripheral?
    stateQueue.sync {
      peripheral = discoveredDevices[deviceId]
    }
    
    guard let peripheral = peripheral else {
      print("ExpoBle: Device not found: \(deviceId)")
      throw NSError(domain: "ExpoBle", code: 2, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    print("ExpoBle: Peripheral state before connection: \(peripheral.state.rawValue)")
    
    return try await withCheckedThrowingContinuation { continuation in
      let timeout = (options["timeout"] as? Double ?? 5000) / 1000.0
      let deviceId = peripheral.identifier.uuidString
      print("ExpoBle: Connection timeout set to: \(timeout) seconds")
      
      // Store continuation in our dictionary with thread safety
      stateQueue.async(flags: .barrier) {
        self.connectionContinuations[deviceId] = continuation
      }
      print("ExpoBle: Continuation stored for peripheral: \(deviceId)")
      
      centralManager?.connect(peripheral, options: nil)
      print("ExpoBle: Connect command issued to Central Manager")
      
      // Use weak references to avoid capture warnings
      DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { [weak self] in
        guard let self = self else { 
          print("ExpoBle: Timeout handler - self is nil")
          return 
        }
        
        var peripheral: CBPeripheral?
        self.stateQueue.sync {
          peripheral = self.discoveredDevices[deviceId]
        }
        
        guard let peripheral = peripheral else {
          print("ExpoBle: Timeout handler - peripheral not found")
          return
        }
        
        print("ExpoBle: Timeout handler - peripheral state: \(peripheral.state.rawValue)")
        
        // Only timeout if still connecting (not connected or disconnected)
        if peripheral.state == .connecting {
          print("ExpoBle: Connection timeout - cancelling connection")
          self.centralManager?.cancelPeripheralConnection(peripheral)
          
          // Check if continuation is still valid before resuming
          self.stateQueue.async(flags: .barrier) {
            if let continuation = self.connectionContinuations[deviceId] {
              print("ExpoBle: Resuming continuation with timeout error")
              continuation.resume(throwing: NSError(domain: "ExpoBle", code: 3, userInfo: [NSLocalizedDescriptionKey: "Connection timeout"]))
              self.connectionContinuations.removeValue(forKey: deviceId)
            } else {
              print("ExpoBle: No continuation to resume in timeout handler")
            }
          }
        } else {
          print("ExpoBle: Timeout handler - device not in connecting state, no action needed")
        }
      }
    }
  }
  
  func disconnect(deviceId: String) {
    var peripheral: CBPeripheral?
    stateQueue.sync {
      peripheral = discoveredDevices[deviceId]
    }
    guard let peripheral = peripheral else { return }
    centralManager?.cancelPeripheralConnection(peripheral)
  }
  
  func discoverServices(deviceId: String) async throws -> [[String: Any]] {
    print("ExpoBle: Discovering services for device: \(deviceId)")
    
    var peripheral: CBPeripheral?
    stateQueue.sync {
      peripheral = discoveredDevices[deviceId]
    }
    
    guard let peripheral = peripheral else {
      print("ExpoBle: Device not found for service discovery: \(deviceId)")
      throw NSError(domain: "ExpoBle", code: 2, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    guard peripheral.state == .connected else {
      print("ExpoBle: Device not connected for service discovery: \(deviceId)")
      throw NSError(domain: "ExpoBle", code: 5, userInfo: [NSLocalizedDescriptionKey: "Device not connected"])
    }
    
    return try await withCheckedThrowingContinuation { continuation in
      // Create discovery state with placeholder pending services count
      // This will be updated when services are discovered
      let state = ServiceDiscoveryState(
        continuation: continuation,
        serviceResults: [],
        pendingServices: 0
      )
      stateQueue.async(flags: .barrier) {
        self.serviceDiscoveryStates[deviceId] = state
      }
      
      // Set delegate and discover services
      peripheral.delegate = self
      peripheral.discoverServices(nil)
    }
  }
  
  func getConnectedDevices(serviceUUIDs: [String]?) -> [[String: Any]] {
    var services: [CBUUID]? = nil
    if let uuidStrings = serviceUUIDs {
      services = uuidStrings.compactMap { CBUUID(string: $0) }
    }
    
    let connectedPeripherals = centralManager?.retrieveConnectedPeripherals(withServices: services ?? []) ?? []
    
    return connectedPeripherals.map { peripheral in
      return deviceToDictionary(peripheral)
    }
  }
  
  private func authStatusToString(_ status: CBManagerAuthorization) -> String {
    switch status {
    case .notDetermined:
      return "undetermined"
    case .restricted, .denied:
      return "denied"
    case .allowedAlways:
      return "granted"
    @unknown default:
      return "undetermined"
    }
  }
  
  private func deviceToDictionary(_ peripheral: CBPeripheral) -> [String: Any] {
    return [
      "id": peripheral.identifier.uuidString,
      "name": peripheral.name as Any,
      "connectionState": connectionStateString(peripheral.state)
    ]
  }
  
  private func connectionStateString(_ state: CBPeripheralState) -> String {
    switch state {
    case .disconnected:
      return "disconnected"
    case .connecting:
      return "connecting"
    case .connected:
      return "connected"
    case .disconnecting:
      return "disconnecting"
    @unknown default:
      return "disconnected"
    }
  }
}

extension BleManager: CBCentralManagerDelegate {
  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    module?.sendEvent("onStateChange", [
      "state": getState().rawValue
    ])
  }
  
  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String : Any], rssi RSSI: NSNumber) {
    stateQueue.async(flags: .barrier) {
      self.discoveredDevices[peripheral.identifier.uuidString] = peripheral
    }
    
    var device = deviceToDictionary(peripheral)
    device["rssi"] = RSSI.intValue
    
    var adData: [String: Any] = [:]
    if let localName = advertisementData[CBAdvertisementDataLocalNameKey] as? String {
      adData["localName"] = localName
    }
    if let serviceUUIDs = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] {
      adData["serviceUUIDs"] = serviceUUIDs.map { $0.uuidString }
    }
    if let txPower = advertisementData[CBAdvertisementDataTxPowerLevelKey] as? NSNumber {
      adData["txPowerLevel"] = txPower.intValue
    }
    if let isConnectable = advertisementData[CBAdvertisementDataIsConnectable] as? NSNumber {
      adData["isConnectable"] = isConnectable.boolValue
    }
    
    device["advertisementData"] = adData
    
    module?.sendEvent("onDeviceFound", device)
  }
  
  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    let deviceId = peripheral.identifier.uuidString
    print("ExpoBle: Device connected: \(deviceId)")
    
    module?.sendEvent("onDeviceConnected", [
      "deviceId": deviceId
    ])
    
    stateQueue.async(flags: .barrier) {
      if let continuation = self.connectionContinuations[deviceId] {
        print("ExpoBle: Resuming connection continuation")
        continuation.resume()
        self.connectionContinuations.removeValue(forKey: deviceId)
      } else {
        print("ExpoBle: No continuation found for connected device: \(deviceId)")
      }
    }
  }
  
  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    let deviceId = peripheral.identifier.uuidString
    print("ExpoBle: Failed to connect to device: \(deviceId), error: \(String(describing: error))")
    
    stateQueue.async(flags: .barrier) {
      if let continuation = self.connectionContinuations[deviceId] {
        print("ExpoBle: Resuming continuation with connection failure")
        continuation.resume(throwing: error ?? NSError(domain: "ExpoBle", code: 4, userInfo: [NSLocalizedDescriptionKey: "Failed to connect"]))
        self.connectionContinuations.removeValue(forKey: deviceId)
      } else {
        print("ExpoBle: No continuation found for failed connection: \(deviceId)")
      }
    }
  }
  
  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    module?.sendEvent("onDeviceDisconnected", [
      "deviceId": peripheral.identifier.uuidString,
      "reason": error?.localizedDescription as Any
    ])
  }
}

extension BleManager: CBPeripheralDelegate {
  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    let deviceId = peripheral.identifier.uuidString
    print("ExpoBle: Services discovered for peripheral: \(deviceId)")
    
    if let error = error {
      print("ExpoBle: Service discovery error: \(error)")
      stateQueue.async(flags: .barrier) {
        if let state = self.serviceDiscoveryStates[deviceId] {
          state.continuation.resume(throwing: error)
          self.serviceDiscoveryStates.removeValue(forKey: deviceId)
        }
      }
      return
    }
    
    guard let services = peripheral.services else {
      print("ExpoBle: No services found")
      stateQueue.async(flags: .barrier) {
        if let state = self.serviceDiscoveryStates[deviceId] {
          state.continuation.resume(returning: [])
          self.serviceDiscoveryStates.removeValue(forKey: deviceId)
        }
      }
      return
    }
    
    let totalServices = services.count
    
    if totalServices == 0 {
      stateQueue.async(flags: .barrier) {
        if let state = self.serviceDiscoveryStates[deviceId] {
          state.continuation.resume(returning: [])
          self.serviceDiscoveryStates.removeValue(forKey: deviceId)
        }
      }
      return
    }
    
    // Create or update the discovery state
    stateQueue.async(flags: .barrier) {
      if var existingState = self.serviceDiscoveryStates[deviceId] {
        // Update existing state with service count
        existingState.pendingServices = totalServices
        self.serviceDiscoveryStates[deviceId] = existingState
      } else {
        // This shouldn't happen, but handle it gracefully
        print("ExpoBle: Warning - no continuation found for service discovery")
        return
      }
    }
    
    // Discover characteristics for each service
    for service in services {
      print("ExpoBle: Discovering characteristics for service: \(service.uuid.uuidString)")
      peripheral.discoverCharacteristics(nil, for: service)
    }
  }
  
  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    let deviceId = peripheral.identifier.uuidString
    print("ExpoBle: Characteristics discovered for service: \(service.uuid.uuidString)")
    
    if let error = error {
      print("ExpoBle: Characteristic discovery error: \(error)")
      // Continue with other services even if one fails
    }
    
    var serviceInfo: [String: Any] = [
      "uuid": service.uuid.uuidString,
      "isPrimary": service.isPrimary
    ]
    
    var characteristicsInfo: [[String: Any]] = []
    
    if let characteristics = service.characteristics {
      for characteristic in characteristics {
        let charInfo: [String: Any] = [
          "uuid": characteristic.uuid.uuidString,
          "properties": characteristicPropertiesToDict(characteristic.properties)
        ]
        characteristicsInfo.append(charInfo)
      }
    }
    
    serviceInfo["characteristics"] = characteristicsInfo
    
    // Update the state with thread safety
    stateQueue.async(flags: .barrier) {
      guard var state = self.serviceDiscoveryStates[deviceId] else {
        print("ExpoBle: Warning - no discovery state found for device: \(deviceId)")
        return
      }
      
      state.serviceResults.append(serviceInfo)
      state.completedServices += 1
      
      // Check if we've discovered all characteristics
      if state.completedServices >= state.pendingServices {
        print("ExpoBle: All characteristics discovered, returning results")
        state.continuation.resume(returning: state.serviceResults)
        self.serviceDiscoveryStates.removeValue(forKey: deviceId)
      } else {
        // Update the state for the next callback
        self.serviceDiscoveryStates[deviceId] = state
      }
    }
  }
  
  private func characteristicPropertiesToDict(_ properties: CBCharacteristicProperties) -> [String: Bool] {
    return [
      "read": properties.contains(.read),
      "write": properties.contains(.write),
      "writeWithoutResponse": properties.contains(.writeWithoutResponse),
      "notify": properties.contains(.notify),
      "indicate": properties.contains(.indicate),
      "broadcast": properties.contains(.broadcast),
      "extendedProperties": properties.contains(.extendedProperties),
      "authenticatedSignedWrites": properties.contains(.authenticatedSignedWrites)
    ]
  }
  
  // MARK: - Characteristic Operations
  
  func readCharacteristic(deviceId: String, serviceUUID: String, characteristicUUID: String) async throws -> [Int] {
    guard let peripheral = discoveredDevices[deviceId] else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    guard peripheral.state == .connected else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Device not connected"])
    }
    
    guard let service = peripheral.services?.first(where: { $0.uuid.uuidString.lowercased() == serviceUUID.lowercased() }),
          let characteristic = service.characteristics?.first(where: { $0.uuid.uuidString.lowercased() == characteristicUUID.lowercased() }) else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Service or characteristic not found"])
    }
    
    guard characteristic.properties.contains(.read) else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Characteristic is not readable"])
    }
    
    return try await withCheckedThrowingContinuation { continuation in
      // Store the continuation for the read operation
      let key = "\(deviceId)-\(serviceUUID)-\(characteristicUUID)-read"
      stateQueue.async(flags: .barrier) {
        self.characteristicOperations[key] = CharacteristicOperation(readContinuation: continuation)
      }
      
      peripheral.readValue(for: characteristic)
    }
  }
  
  func writeCharacteristic(deviceId: String, serviceUUID: String, characteristicUUID: String, value: [Int], options: [String: Any]?) async throws {
    guard let peripheral = discoveredDevices[deviceId] else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    guard peripheral.state == .connected else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Device not connected"])
    }
    
    guard let service = peripheral.services?.first(where: { $0.uuid.uuidString.lowercased() == serviceUUID.lowercased() }),
          let characteristic = service.characteristics?.first(where: { $0.uuid.uuidString.lowercased() == characteristicUUID.lowercased() }) else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Service or characteristic not found"])
    }
    
    let withResponse = options?["withResponse"] as? Bool ?? true
    let writeType: CBCharacteristicWriteType = withResponse ? .withResponse : .withoutResponse
    
    if writeType == .withResponse && !characteristic.properties.contains(.write) {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Characteristic does not support write with response"])
    } else if writeType == .withoutResponse && !characteristic.properties.contains(.writeWithoutResponse) {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Characteristic does not support write without response"])
    }
    
    let data = Data(value.map { UInt8($0) })
    
    if writeType == .withResponse {
      return try await withCheckedThrowingContinuation { continuation in
        // Store the continuation for the write operation
        let key = "\(deviceId)-\(serviceUUID)-\(characteristicUUID)-write"
        stateQueue.async(flags: .barrier) {
          self.characteristicOperations[key] = CharacteristicOperation(writeContinuation: continuation)
        }
        
        peripheral.writeValue(data, for: characteristic, type: writeType)
      }
    } else {
      // Write without response doesn't need to wait
      peripheral.writeValue(data, for: characteristic, type: writeType)
    }
  }
  
  func subscribeToCharacteristic(deviceId: String, serviceUUID: String, characteristicUUID: String) async throws {
    guard let peripheral = discoveredDevices[deviceId] else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    guard peripheral.state == .connected else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Device not connected"])
    }
    
    guard let service = peripheral.services?.first(where: { $0.uuid.uuidString.lowercased() == serviceUUID.lowercased() }),
          let characteristic = service.characteristics?.first(where: { $0.uuid.uuidString.lowercased() == characteristicUUID.lowercased() }) else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Service or characteristic not found"])
    }
    
    guard characteristic.properties.contains(.notify) || characteristic.properties.contains(.indicate) else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Characteristic does not support notifications"])
    }
    
    return try await withCheckedThrowingContinuation { continuation in
      // Store the continuation for the subscribe operation
      let key = "\(deviceId)-\(serviceUUID)-\(characteristicUUID)-notify"
      stateQueue.async(flags: .barrier) {
        self.characteristicOperations[key] = CharacteristicOperation(notifyContinuation: continuation)
      }
      
      peripheral.setNotifyValue(true, for: characteristic)
    }
  }
  
  func unsubscribeFromCharacteristic(deviceId: String, serviceUUID: String, characteristicUUID: String) async throws {
    guard let peripheral = discoveredDevices[deviceId] else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    guard let service = peripheral.services?.first(where: { $0.uuid.uuidString.lowercased() == serviceUUID.lowercased() }),
          let characteristic = service.characteristics?.first(where: { $0.uuid.uuidString.lowercased() == characteristicUUID.lowercased() }) else {
      throw NSError(domain: "ExpoBle", code: 1, userInfo: [NSLocalizedDescriptionKey: "Service or characteristic not found"])
    }
    
    peripheral.setNotifyValue(false, for: characteristic)
  }
  
  // MARK: - Characteristic Value Updates
  
  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    let deviceId = peripheral.identifier.uuidString
    let serviceUUID = characteristic.service?.uuid.uuidString ?? ""
    let characteristicUUID = characteristic.uuid.uuidString
    
    if let error = error {
      print("ExpoBle: Error updating value for characteristic: \(error)")
      
      // Check if this was a read operation
      let readKey = "\(deviceId)-\(serviceUUID)-\(characteristicUUID)-read"
      stateQueue.async(flags: .barrier) {
        if let operation = self.characteristicOperations[readKey] {
          operation.readContinuation?.resume(throwing: error)
          self.characteristicOperations.removeValue(forKey: readKey)
        }
      }
      return
    }
    
    guard let value = characteristic.value else { return }
    let byteArray = Array(value).map { Int($0) }
    
    // Check if this was a read operation
    let readKey = "\(deviceId)-\(serviceUUID)-\(characteristicUUID)-read"
    var wasReadOperation = false
    
    stateQueue.sync {
      if let operation = self.characteristicOperations[readKey] {
        wasReadOperation = true
        operation.readContinuation?.resume(returning: byteArray)
      }
    }
    
    if wasReadOperation {
      stateQueue.async(flags: .barrier) {
        self.characteristicOperations.removeValue(forKey: readKey)
      }
    } else {
      // This is a notification/indication update
      module?.sendEvent("onCharacteristicValueUpdate", [
        "deviceId": deviceId,
        "serviceUUID": serviceUUID,
        "characteristicUUID": characteristicUUID,
        "value": byteArray
      ])
    }
  }
  
  func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
    let deviceId = peripheral.identifier.uuidString
    let serviceUUID = characteristic.service?.uuid.uuidString ?? ""
    let characteristicUUID = characteristic.uuid.uuidString
    let writeKey = "\(deviceId)-\(serviceUUID)-\(characteristicUUID)-write"
    
    stateQueue.async(flags: .barrier) {
      if let operation = self.characteristicOperations[writeKey] {
        if let error = error {
          operation.writeContinuation?.resume(throwing: error)
        } else {
          operation.writeContinuation?.resume()
        }
        self.characteristicOperations.removeValue(forKey: writeKey)
      }
    }
  }
  
  func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
    let deviceId = peripheral.identifier.uuidString
    let serviceUUID = characteristic.service?.uuid.uuidString ?? ""
    let characteristicUUID = characteristic.uuid.uuidString
    let notifyKey = "\(deviceId)-\(serviceUUID)-\(characteristicUUID)-notify"
    
    stateQueue.async(flags: .barrier) {
      if let operation = self.characteristicOperations[notifyKey] {
        if let error = error {
          operation.notifyContinuation?.resume(throwing: error)
        } else {
          operation.notifyContinuation?.resume()
        }
        self.characteristicOperations.removeValue(forKey: notifyKey)
      }
    }
  }
}