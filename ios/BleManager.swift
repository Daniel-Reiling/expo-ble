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

class BleManager: NSObject {
  private weak var module: ExpoBleModule?
  private var centralManager: CBCentralManager?
  private var discoveredDevices: [String: CBPeripheral] = [:]
  private var isScanning = false
  private var scanTimer: Timer?
  private var connectionContinuations: [String: CheckedContinuation<Void, Error>] = [:]
  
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
    
    guard let peripheral = discoveredDevices[deviceId] else {
      print("ExpoBle: Device not found: \(deviceId)")
      throw NSError(domain: "ExpoBle", code: 2, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    print("ExpoBle: Peripheral state before connection: \(peripheral.state.rawValue)")
    
    return try await withCheckedThrowingContinuation { continuation in
      let timeout = (options["timeout"] as? Double ?? 5000) / 1000.0
      let deviceId = peripheral.identifier.uuidString
      print("ExpoBle: Connection timeout set to: \(timeout) seconds")
      
      // Store continuation in our dictionary
      connectionContinuations[deviceId] = continuation
      print("ExpoBle: Continuation stored for peripheral: \(deviceId)")
      
      centralManager?.connect(peripheral, options: nil)
      print("ExpoBle: Connect command issued to Central Manager")
      
      // Use weak references to avoid capture warnings
      DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { [weak self] in
        guard let self = self else { 
          print("ExpoBle: Timeout handler - self is nil")
          return 
        }
        
        guard let peripheral = self.discoveredDevices[deviceId] else {
          print("ExpoBle: Timeout handler - peripheral not found")
          return
        }
        
        print("ExpoBle: Timeout handler - peripheral state: \(peripheral.state.rawValue)")
        
        // Only timeout if still connecting (not connected or disconnected)
        if peripheral.state == .connecting {
          print("ExpoBle: Connection timeout - cancelling connection")
          self.centralManager?.cancelPeripheralConnection(peripheral)
          
          // Check if continuation is still valid before resuming
          if let continuation = self.connectionContinuations[deviceId] {
            print("ExpoBle: Resuming continuation with timeout error")
            continuation.resume(throwing: NSError(domain: "ExpoBle", code: 3, userInfo: [NSLocalizedDescriptionKey: "Connection timeout"]))
            self.connectionContinuations.removeValue(forKey: deviceId)
          } else {
            print("ExpoBle: No continuation to resume in timeout handler")
          }
        } else {
          print("ExpoBle: Timeout handler - device not in connecting state, no action needed")
        }
      }
    }
  }
  
  func disconnect(deviceId: String) {
    guard let peripheral = discoveredDevices[deviceId] else { return }
    centralManager?.cancelPeripheralConnection(peripheral)
  }
  
  func discoverServices(deviceId: String) async throws -> [[String: Any]] {
    print("ExpoBle: Discovering services for device: \(deviceId)")
    
    guard let peripheral = discoveredDevices[deviceId] else {
      print("ExpoBle: Device not found for service discovery: \(deviceId)")
      throw NSError(domain: "ExpoBle", code: 2, userInfo: [NSLocalizedDescriptionKey: "Device not found"])
    }
    
    guard peripheral.state == .connected else {
      print("ExpoBle: Device not connected for service discovery: \(deviceId)")
      throw NSError(domain: "ExpoBle", code: 5, userInfo: [NSLocalizedDescriptionKey: "Device not connected"])
    }
    
    return try await withCheckedThrowingContinuation { continuation in
      // Store continuation for service discovery
      objc_setAssociatedObject(peripheral, "serviceDiscoveryContinuation", continuation, .OBJC_ASSOCIATION_RETAIN)
      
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
    discoveredDevices[peripheral.identifier.uuidString] = peripheral
    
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
    
    if let continuation = connectionContinuations[deviceId] {
      print("ExpoBle: Resuming connection continuation")
      continuation.resume()
      connectionContinuations.removeValue(forKey: deviceId)
    } else {
      print("ExpoBle: No continuation found for connected device: \(deviceId)")
    }
  }
  
  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    let deviceId = peripheral.identifier.uuidString
    print("ExpoBle: Failed to connect to device: \(deviceId), error: \(String(describing: error))")
    
    if let continuation = connectionContinuations[deviceId] {
      print("ExpoBle: Resuming continuation with connection failure")
      continuation.resume(throwing: error ?? NSError(domain: "ExpoBle", code: 4, userInfo: [NSLocalizedDescriptionKey: "Failed to connect"]))
      connectionContinuations.removeValue(forKey: deviceId)
    } else {
      print("ExpoBle: No continuation found for failed connection: \(deviceId)")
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
    print("ExpoBle: Services discovered for peripheral: \(peripheral.identifier.uuidString)")
    
    if let error = error {
      print("ExpoBle: Service discovery error: \(error)")
      if let continuation = objc_getAssociatedObject(peripheral, "serviceDiscoveryContinuation") as? CheckedContinuation<[[String: Any]], Error> {
        continuation.resume(throwing: error)
        objc_setAssociatedObject(peripheral, "serviceDiscoveryContinuation", nil, .OBJC_ASSOCIATION_RETAIN)
      }
      return
    }
    
    guard let services = peripheral.services else {
      print("ExpoBle: No services found")
      if let continuation = objc_getAssociatedObject(peripheral, "serviceDiscoveryContinuation") as? CheckedContinuation<[[String: Any]], Error> {
        continuation.resume(returning: [])
        objc_setAssociatedObject(peripheral, "serviceDiscoveryContinuation", nil, .OBJC_ASSOCIATION_RETAIN)
      }
      return
    }
    
    var discoveredCharacteristics = 0
    let totalServices = services.count
    var serviceResults: [[String: Any]] = []
    
    if totalServices == 0 {
      if let continuation = objc_getAssociatedObject(peripheral, "serviceDiscoveryContinuation") as? CheckedContinuation<[[String: Any]], Error> {
        continuation.resume(returning: [])
        objc_setAssociatedObject(peripheral, "serviceDiscoveryContinuation", nil, .OBJC_ASSOCIATION_RETAIN)
      }
      return
    }
    
    // Store service results array on the peripheral
    objc_setAssociatedObject(peripheral, "serviceResults", serviceResults, .OBJC_ASSOCIATION_RETAIN)
    objc_setAssociatedObject(peripheral, "discoveredCharacteristics", 0, .OBJC_ASSOCIATION_RETAIN)
    objc_setAssociatedObject(peripheral, "totalServices", totalServices, .OBJC_ASSOCIATION_RETAIN)
    
    // Discover characteristics for each service
    for service in services {
      print("ExpoBle: Discovering characteristics for service: \(service.uuid.uuidString)")
      peripheral.discoverCharacteristics(nil, for: service)
    }
  }
  
  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    print("ExpoBle: Characteristics discovered for service: \(service.uuid.uuidString)")
    
    if let error = error {
      print("ExpoBle: Characteristic discovery error: \(error)")
      return
    }
    
    var serviceInfo: [String: Any] = [
      "uuid": service.uuid.uuidString,
      "isPrimary": service.isPrimary
    ]
    
    var characteristicsInfo: [[String: Any]] = []
    
    if let characteristics = service.characteristics {
      for characteristic in characteristics {
        var charInfo: [String: Any] = [
          "uuid": characteristic.uuid.uuidString,
          "properties": characteristicPropertiesToDict(characteristic.properties)
        ]
        characteristicsInfo.append(charInfo)
      }
    }
    
    serviceInfo["characteristics"] = characteristicsInfo
    
    // Update the stored results
    var serviceResults = objc_getAssociatedObject(peripheral, "serviceResults") as? [[String: Any]] ?? []
    serviceResults.append(serviceInfo)
    objc_setAssociatedObject(peripheral, "serviceResults", serviceResults, .OBJC_ASSOCIATION_RETAIN)
    
    let discoveredCharacteristics = (objc_getAssociatedObject(peripheral, "discoveredCharacteristics") as? Int ?? 0) + 1
    let totalServices = objc_getAssociatedObject(peripheral, "totalServices") as? Int ?? 0
    objc_setAssociatedObject(peripheral, "discoveredCharacteristics", discoveredCharacteristics, .OBJC_ASSOCIATION_RETAIN)
    
    // Check if we've discovered all characteristics
    if discoveredCharacteristics >= totalServices {
      print("ExpoBle: All characteristics discovered, returning results")
      if let continuation = objc_getAssociatedObject(peripheral, "serviceDiscoveryContinuation") as? CheckedContinuation<[[String: Any]], Error> {
        continuation.resume(returning: serviceResults)
        objc_setAssociatedObject(peripheral, "serviceDiscoveryContinuation", nil, .OBJC_ASSOCIATION_RETAIN)
        objc_setAssociatedObject(peripheral, "serviceResults", nil, .OBJC_ASSOCIATION_RETAIN)
        objc_setAssociatedObject(peripheral, "discoveredCharacteristics", nil, .OBJC_ASSOCIATION_RETAIN)
        objc_setAssociatedObject(peripheral, "totalServices", nil, .OBJC_ASSOCIATION_RETAIN)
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
}