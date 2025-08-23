package expo.modules.ble

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import java.util.*

enum class BleState(val value: String) {
    UNKNOWN("unknown"),
    RESETTING("resetting"),
    UNSUPPORTED("unsupported"),
    UNAUTHORIZED("unauthorized"),
    POWERED_OFF("poweredOff"),
    POWERED_ON("poweredOn")
}

class BleManager(
    private val context: Context,
    private val module: ExpoBleModule
) {
    private var bluetoothAdapter: BluetoothAdapter? = null
    private var bluetoothLeScanner: BluetoothLeScanner? = null
    private var isScanning = false
    private val discoveredDevices = mutableMapOf<String, BluetoothDevice>()
    private val gattConnections = mutableMapOf<String, BluetoothGatt>()
    private val serviceDiscoveryPromises = mutableMapOf<String, Promise>()
    private val handler = Handler(Looper.getMainLooper())
    private var scanCallback: ScanCallback? = null
    private var scanTimeoutRunnable: Runnable? = null

    private val bluetoothStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                BluetoothAdapter.ACTION_STATE_CHANGED -> {
                    val state = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)
                    module.sendEvent("onStateChange", mapOf("state" to getState().value))
                }
            }
        }
    }

    fun initialize() {
        val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
        bluetoothAdapter = bluetoothManager.adapter
        bluetoothLeScanner = bluetoothAdapter?.bluetoothLeScanner
        
        context.registerReceiver(
            bluetoothStateReceiver,
            IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED)
        )
    }

    fun getState(): BleState {
        val adapter = bluetoothAdapter ?: return BleState.UNSUPPORTED
        
        return when {
            !context.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE) -> BleState.UNSUPPORTED
            !hasBluetoothPermissions() -> BleState.UNAUTHORIZED
            !adapter.isEnabled -> BleState.POWERED_OFF
            adapter.isEnabled -> BleState.POWERED_ON
            else -> BleState.UNKNOWN
        }
    }

    fun requestPermissions(): Map<String, Any> {

        val activity = appContext.currentActivity as? FragmentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No current activity available")
            return
        }
  
        val permissions = getRequiredPermissions()
        ActivityCompat.requestPermissions(activity, permissions, REQUEST_CODE_BLE)
  
        // Store promise to resolve in onRequestPermissionsResult callback
        permissionPromise = promise
        
        return mapOf(
            "granted" to granted,
            "canAskAgain" to true,
            "status" to checkPermissions()
        )
    }

    fun checkPermissions(): Map<String, Any> {
        val bluetoothGranted = hasBluetoothPermissions()
        val locationGranted = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        
        val result = mutableMapOf<String, Any>(
            "bluetooth" to if (bluetoothGranted) "granted" else "denied"
        )
        
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            result["location"] = if (locationGranted) "granted" else "denied"
        }
        
        return result
    }

    @SuppressLint("MissingPermission")
    fun startScan(options: Map<String, Any?>) {
        if (!hasBluetoothPermissions()) {
            throw CodedException("Bluetooth permission not granted")
        }
        
        stopScan()
        
        val serviceUUIDs = (options["serviceUUIDs"] as? List<String>)?.map { 
            UUID.fromString(it) 
        }
        
        val scanSettings = ScanSettings.Builder().apply {
            val scanMode = when (options["scanMode"] as? String) {
                "lowPower" -> ScanSettings.SCAN_MODE_LOW_POWER
                "balanced" -> ScanSettings.SCAN_MODE_BALANCED
                "lowLatency" -> ScanSettings.SCAN_MODE_LOW_LATENCY
                else -> ScanSettings.SCAN_MODE_BALANCED
            }
            setScanMode(scanMode)
            
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val callbackType = when (options["callbackType"] as? String) {
                    "firstMatch" -> ScanSettings.CALLBACK_TYPE_FIRST_MATCH
                    "matchLost" -> ScanSettings.CALLBACK_TYPE_MATCH_LOST
                    else -> ScanSettings.CALLBACK_TYPE_ALL_MATCHES
                }
                setCallbackType(callbackType)
            }
        }.build()
        
        val scanFilters = serviceUUIDs?.map { uuid ->
            ScanFilter.Builder()
                .setServiceUuid(ParcelUuid(uuid))
                .build()
        } ?: emptyList()
        
        scanCallback = createScanCallback()
        
        isScanning = true
        module.sendEvent("onScanStarted", emptyMap<String, Any>())
        
        bluetoothLeScanner?.startScan(scanFilters, scanSettings, scanCallback)
        
        (options["timeout"] as? Double)?.let { timeout ->
            scanTimeoutRunnable = Runnable { stopScan() }
            handler.postDelayed(scanTimeoutRunnable!!, timeout.toLong())
        }
    }

    @SuppressLint("MissingPermission")
    fun stopScan() {
        if (!isScanning) return
        
        scanTimeoutRunnable?.let { handler.removeCallbacks(it) }
        scanTimeoutRunnable = null
        
        scanCallback?.let { bluetoothLeScanner?.stopScan(it) }
        scanCallback = null
        
        isScanning = false
        module.sendEvent("onScanStopped", emptyMap<String, Any>())
    }

    @SuppressLint("MissingPermission")
    fun connect(deviceId: String, options: Map<String, Any?>, promise: Promise) {
        val device = discoveredDevices[deviceId] ?: run {
            promise.reject("DEVICE_NOT_FOUND", "Device not found", null)
            return
        }
        
        val autoConnect = options["autoConnect"] as? Boolean ?: false
        val timeout = (options["timeout"] as? Double ?: 5000.0).toLong()
        
        val gattCallback = createGattCallback(deviceId, promise)
        val gatt = device.connectGatt(context, autoConnect, gattCallback)
        
        gattConnections[deviceId] = gatt
        
        handler.postDelayed({
            val currentGatt = gattConnections[deviceId]
            if (currentGatt != null) {
                val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
                val connectionState = bluetoothManager.getConnectionState(device, BluetoothProfile.GATT)
                if (connectionState != BluetoothGatt.STATE_CONNECTED) {
                    gatt.disconnect()
                    gattConnections.remove(deviceId)
                    promise.reject("CONNECTION_TIMEOUT", "Connection timeout", null)
                }
            }
        }, timeout)
    }

    @SuppressLint("MissingPermission")
    fun disconnect(deviceId: String) {
        gattConnections[deviceId]?.let { gatt ->
            gatt.disconnect()
            gatt.close()
            gattConnections.remove(deviceId)
        }
    }

    @SuppressLint("MissingPermission")
    fun getConnectedDevices(serviceUUIDs: List<String>?): List<Map<String, Any>> {
        val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
        
        val connectedDevices = if (serviceUUIDs.isNullOrEmpty()) {
            bluetoothManager.getConnectedDevices(BluetoothProfile.GATT)
        } else {
            serviceUUIDs.flatMap { uuidString ->
                val uuid = UUID.fromString(uuidString)
                bluetoothManager.getConnectedDevices(BluetoothProfile.GATT).filter { device ->
                    device.uuids?.any { it.uuid == uuid } == true
                }
            }.distinct()
        }
        
        return connectedDevices.map { deviceToMap(it) }
    }

    @SuppressLint("MissingPermission")
    fun discoverServices(deviceId: String, promise: Promise) {
        val gatt = gattConnections[deviceId]
        if (gatt == null) {
            promise.reject("DEVICE_NOT_CONNECTED", "Device not connected", null)
            return
        }

        // Store promise for callback
        serviceDiscoveryPromises[deviceId] = promise
        
        // Start service discovery
        val success = gatt.discoverServices()
        if (!success) {
            serviceDiscoveryPromises.remove(deviceId)
            promise.reject("SERVICE_DISCOVERY_FAILED", "Failed to start service discovery", null)
        }
    }

    fun enableBluetooth() {
        val enableBtIntent = Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)
        enableBtIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
        context.startActivity(enableBtIntent)
    }

    fun destroy() {
        stopScan()
        gattConnections.values.forEach { it.close() }
        gattConnections.clear()
        discoveredDevices.clear()
        
        try {
            context.unregisterReceiver(bluetoothStateReceiver)
        } catch (e: Exception) {
            // Receiver was not registered
        }
    }

    private fun hasBluetoothPermissions(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH) == PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_ADMIN) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun getRequiredPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT
            )
        } else {
            arrayOf(
                Manifest.permission.BLUETOOTH,
                Manifest.permission.BLUETOOTH_ADMIN,
                Manifest.permission.ACCESS_FINE_LOCATION
            )
        }
    }

    private fun createScanCallback(): ScanCallback {
        return object : ScanCallback() {
            @SuppressLint("MissingPermission")
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val device = result.device
                discoveredDevices[device.address] = device
                
                val deviceMap = deviceToMap(device).toMutableMap()
                deviceMap["rssi"] = result.rssi
                
                val advertisementData = mutableMapOf<String, Any>()
                result.scanRecord?.let { scanRecord ->
                    scanRecord.deviceName?.let { advertisementData["localName"] = it }
                    
                    val serviceUUIDs = scanRecord.serviceUuids?.map { it.toString() }
                    if (!serviceUUIDs.isNullOrEmpty()) {
                        advertisementData["serviceUUIDs"] = serviceUUIDs
                    }
                    
                    scanRecord.txPowerLevel.takeIf { it != Int.MIN_VALUE }?.let {
                        advertisementData["txPowerLevel"] = it
                    }
                }
                
                deviceMap["advertisementData"] = advertisementData
                
                module.sendEvent("onDeviceFound", deviceMap)
            }
            
            override fun onScanFailed(errorCode: Int) {
                stopScan()
            }
        }
    }

    private fun createGattCallback(deviceId: String, promise: Promise): BluetoothGattCallback {
        return object : BluetoothGattCallback() {
            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                when (newState) {
                    BluetoothProfile.STATE_CONNECTED -> {
                        module.sendEvent("onDeviceConnected", mapOf("deviceId" to deviceId))
                        promise.resolve(null)
                    }
                    BluetoothProfile.STATE_DISCONNECTED -> {
                        module.sendEvent("onDeviceDisconnected", mapOf(
                            "deviceId" to deviceId,
                            "reason" to "Disconnected"
                        ))
                        gattConnections.remove(deviceId)
                        serviceDiscoveryPromises.remove(deviceId)
                        gatt.close()
                    }
                }
            }
            
            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                val promise = serviceDiscoveryPromises[deviceId]
                if (promise == null) {
                    return
                }
                
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    serviceDiscoveryPromises.remove(deviceId)
                    promise.reject("SERVICE_DISCOVERY_FAILED", "Service discovery failed with status: $status", null)
                    return
                }
                
                val services = gatt.services
                val serviceList = mutableListOf<Map<String, Any>>()
                
                for (service in services) {
                    val serviceInfo = mutableMapOf<String, Any>(
                        "uuid" to service.uuid.toString(),
                        "isPrimary" to (service.type == BluetoothGattService.SERVICE_TYPE_PRIMARY)
                    )
                    
                    val characteristics = mutableListOf<Map<String, Any>>()
                    for (characteristic in service.characteristics) {
                        val charInfo = mapOf<String, Any>(
                            "uuid" to characteristic.uuid.toString(),
                            "properties" to characteristicPropertiesToMap(characteristic.properties)
                        )
                        characteristics.add(charInfo)
                    }
                    
                    serviceInfo["characteristics"] = characteristics
                    serviceList.add(serviceInfo)
                }
                
                serviceDiscoveryPromises.remove(deviceId)
                promise.resolve(serviceList)
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun deviceToMap(device: BluetoothDevice): Map<String, Any> {
        return mapOf(
            "id" to device.address,
            "name" to (device.name ?: null as Any?),
            "connectionState" to "disconnected"
        ).filterValues { it != null } as Map<String, Any>
    }
    
    private fun characteristicPropertiesToMap(properties: Int): Map<String, Boolean> {
        return mapOf(
            "read" to (properties and BluetoothGattCharacteristic.PROPERTY_READ != 0),
            "write" to (properties and BluetoothGattCharacteristic.PROPERTY_WRITE != 0),
            "writeWithoutResponse" to (properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE != 0),
            "notify" to (properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0),
            "indicate" to (properties and BluetoothGattCharacteristic.PROPERTY_INDICATE != 0),
            "broadcast" to (properties and BluetoothGattCharacteristic.PROPERTY_BROADCAST != 0),
            "extendedProperties" to (properties and BluetoothGattCharacteristic.PROPERTY_EXTENDED_PROPS != 0),
            "authenticatedSignedWrites" to (properties and BluetoothGattCharacteristic.PROPERTY_SIGNED_WRITE != 0)
        )
    }
}