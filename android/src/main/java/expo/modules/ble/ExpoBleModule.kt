package expo.modules.ble

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import expo.modules.interfaces.permissions.PermissionsResponseListener
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

class ExpoBleModule : Module(), PermissionsResponseListener {
  private val context get() = appContext.reactContext ?: throw IllegalStateException("React context is null")
  private lateinit var bleManager: BleManager

  override fun definition() = ModuleDefinition {
    Name("ExpoBle")

    Events(
      "onStateChange",
      "onDeviceFound", 
      "onDeviceDisconnected",
      "onDeviceConnected",
      "onScanStarted",
      "onScanStopped",
      "onCharacteristicValueUpdate"
    )

    OnCreate {
      bleManager = BleManager(context, this@ExpoBleModule)
    }

    AsyncFunction("initialize") {
      bleManager.initialize()
    }

    AsyncFunction("getState") {
      return@AsyncFunction bleManager.getState().value
    }

    AsyncFunction("requestPermissions") { promise: Promise ->
      bleManager.requestPermissions(promise)
    }

    AsyncFunction("checkPermissions") {
      return@AsyncFunction bleManager.checkPermissions()
    }

    AsyncFunction("startScan") { options: Map<String, Any?> ->
      bleManager.startScan(options)
    }

    AsyncFunction("stopScan") {
      bleManager.stopScan()
    }

    AsyncFunction("connect") { deviceId: String, options: Map<String, Any?>, promise: Promise ->
      bleManager.connect(deviceId, options, promise)
    }

    AsyncFunction("disconnect") { deviceId: String ->
      bleManager.disconnect(deviceId)
    }

    AsyncFunction("getConnectedDevices") { serviceUUIDs: List<String>? ->
      return@AsyncFunction bleManager.getConnectedDevices(serviceUUIDs)
    }

    AsyncFunction("discoverServices") { deviceId: String, promise: Promise ->
      bleManager.discoverServices(deviceId, promise)
    }

    AsyncFunction("enableBluetooth") {
      bleManager.enableBluetooth()
    }
    
    AsyncFunction("readCharacteristic") { deviceId: String, serviceUUID: String, characteristicUUID: String, promise: Promise ->
      bleManager.readCharacteristic(deviceId, serviceUUID, characteristicUUID, promise)
    }
    
    AsyncFunction("writeCharacteristic") { deviceId: String, serviceUUID: String, characteristicUUID: String, value: List<Int>, options: Map<String, Any>?, promise: Promise ->
      bleManager.writeCharacteristic(deviceId, serviceUUID, characteristicUUID, value, options, promise)
    }
    
    AsyncFunction("subscribeToCharacteristic") { deviceId: String, serviceUUID: String, characteristicUUID: String, promise: Promise ->
      bleManager.subscribeToCharacteristic(deviceId, serviceUUID, characteristicUUID, promise)
    }
    
    AsyncFunction("unsubscribeFromCharacteristic") { deviceId: String, serviceUUID: String, characteristicUUID: String, promise: Promise ->
      bleManager.unsubscribeFromCharacteristic(deviceId, serviceUUID, characteristicUUID, promise)
    }

    OnDestroy {
      bleManager.destroy()
    }
  }
  
  override fun onPermissionResult(permissions: Array<String>, grantResults: IntArray) {
    bleManager.onRequestPermissionsResult(
      BleManager.REQUEST_CODE_BLE_PERMISSIONS,
      permissions,
      grantResults
    )
  }
}