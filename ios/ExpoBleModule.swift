import ExpoModulesCore
import CoreBluetooth

public class ExpoBleModule: Module {
  private var bleManager: BleManager?
  
  public func definition() -> ModuleDefinition {
    Name("ExpoBle")
    
    Events(
      "onStateChange",
      "onDeviceFound",
      "onDeviceDisconnected",
      "onDeviceConnected",
      "onScanStarted",
      "onScanStopped"
    )
    
    OnCreate {
      self.bleManager = BleManager(module: self)
    }
    
    AsyncFunction("initialize") { () in
      self.bleManager?.initialize()
    }
    
    AsyncFunction("getState") { () -> String in
      return self.bleManager?.getState().rawValue ?? BleState.unknown.rawValue
    }
    
    AsyncFunction("requestPermissions") { () -> [String: Any] in
      return self.bleManager?.requestPermissions() ?? [:]
    }
    
    AsyncFunction("checkPermissions") { () -> [String: Any] in
      return self.bleManager?.checkPermissions() ?? [:]
    }
    
    AsyncFunction("startScan") { (options: [String: Any]) in
      try self.bleManager?.startScan(options: options)
    }
    
    AsyncFunction("stopScan") { () in
      self.bleManager?.stopScan()
    }
    
    AsyncFunction("connect") { (deviceId: String, options: [String: Any]) in
      try await self.bleManager?.connect(deviceId: deviceId, options: options)
    }
    
    AsyncFunction("disconnect") { (deviceId: String) in
      self.bleManager?.disconnect(deviceId: deviceId)
    }
    
    AsyncFunction("getConnectedDevices") { (serviceUUIDs: [String]?) -> [[String: Any]] in
      return self.bleManager?.getConnectedDevices(serviceUUIDs: serviceUUIDs) ?? []
    }
    
    AsyncFunction("discoverServices") { (deviceId: String) -> [[String: Any]] in
      return try await self.bleManager?.discoverServices(deviceId: deviceId) ?? []
    }
    
    AsyncFunction("enableBluetooth") { () in
      // iOS doesn't support enabling Bluetooth programmatically
    }
  }
}