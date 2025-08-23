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
    private val gattMap: Map<String, BluetoothGatt> get() = gattConnections
    private val serviceDiscoveryPromises = mutableMapOf<String, Promise>()
    private val characteristicReadPromises = mutableMapOf<String, Promise>()
    private val characteristicWritePromises = mutableMapOf<String, Promise>()
    private val descriptorWritePromises = mutableMapOf<String, Promise>()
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
            
            override fun onCharacteristicRead(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                status: Int
            ) {
                val key = getCharacteristicKey(
                    deviceId,
                    characteristic.service.uuid.toString(),
                    characteristic.uuid.toString()
                )
                val promise = characteristicReadPromises[key]
                
                if (promise != null) {
                    characteristicReadPromises.remove(key)
                    
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        val value = characteristic.value.map { it.toInt() and 0xFF }
                        promise.resolve(value)
                    } else {
                        promise.reject("READ_FAILED", "Characteristic read failed with status: $status", null)
                    }
                }
            }
            
            override fun onCharacteristicWrite(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                status: Int
            ) {
                val key = getCharacteristicKey(
                    deviceId,
                    characteristic.service.uuid.toString(),
                    characteristic.uuid.toString()
                )
                val promise = characteristicWritePromises[key]
                
                if (promise != null) {
                    characteristicWritePromises.remove(key)
                    
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        promise.resolve(null)
                    } else {
                        promise.reject("WRITE_FAILED", "Characteristic write failed with status: $status", null)
                    }
                }
            }
            
            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic
            ) {
                val value = characteristic.value.map { it.toInt() and 0xFF }
                
                module.sendEvent("onCharacteristicValueUpdate", mapOf(
                    "deviceId" to deviceId,
                    "serviceUUID" to characteristic.service.uuid.toString(),
                    "characteristicUUID" to characteristic.uuid.toString(),
                    "value" to value
                ))
            }
            
            override fun onDescriptorWrite(
                gatt: BluetoothGatt,
                descriptor: BluetoothGattDescriptor,
                status: Int
            ) {
                val key = getCharacteristicKey(
                    deviceId,
                    descriptor.characteristic.service.uuid.toString(),
                    descriptor.characteristic.uuid.toString()
                )
                val promise = descriptorWritePromises[key]
                
                if (promise != null) {
                    descriptorWritePromises.remove(key)
                    
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        promise.resolve(null)
                    } else {
                        promise.reject("DESCRIPTOR_WRITE_FAILED", "Descriptor write failed with status: $status", null)
                    }
                }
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
    
    // Characteristic Operations
    
    fun readCharacteristic(deviceId: String, serviceUUID: String, characteristicUUID: String, promise: Promise) {
        val gatt = gattMap[deviceId]
        if (gatt == null) {
            promise.reject("DEVICE_NOT_FOUND", "Device not found or not connected", null)
            return
        }
        
        val service = gatt.getService(UUID.fromString(serviceUUID))
        if (service == null) {
            promise.reject("SERVICE_NOT_FOUND", "Service not found", null)
            return
        }
        
        val characteristic = service.getCharacteristic(UUID.fromString(characteristicUUID))
        if (characteristic == null) {
            promise.reject("CHARACTERISTIC_NOT_FOUND", "Characteristic not found", null)
            return
        }
        
        if (characteristic.properties and BluetoothGattCharacteristic.PROPERTY_READ == 0) {
            promise.reject("CHARACTERISTIC_NOT_READABLE", "Characteristic is not readable", null)
            return
        }
        
        // Store the promise for later resolution
        characteristicReadPromises[getCharacteristicKey(deviceId, serviceUUID, characteristicUUID)] = promise
        
        if (!gatt.readCharacteristic(characteristic)) {
            characteristicReadPromises.remove(getCharacteristicKey(deviceId, serviceUUID, characteristicUUID))
            promise.reject("READ_FAILED", "Failed to initiate characteristic read", null)
        }
    }
    
    fun writeCharacteristic(
        deviceId: String, 
        serviceUUID: String, 
        characteristicUUID: String, 
        value: List<Int>, 
        options: Map<String, Any>?,
        promise: Promise
    ) {
        val gatt = gattMap[deviceId]
        if (gatt == null) {
            promise.reject("DEVICE_NOT_FOUND", "Device not found or not connected", null)
            return
        }
        
        val service = gatt.getService(UUID.fromString(serviceUUID))
        if (service == null) {
            promise.reject("SERVICE_NOT_FOUND", "Service not found", null)
            return
        }
        
        val characteristic = service.getCharacteristic(UUID.fromString(characteristicUUID))
        if (characteristic == null) {
            promise.reject("CHARACTERISTIC_NOT_FOUND", "Characteristic not found", null)
            return
        }
        
        val withResponse = options?.get("withResponse") as? Boolean ?: true
        val writeType = if (withResponse) {
            BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
        } else {
            BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        }
        
        // Check if the characteristic supports the requested write type
        if (withResponse && characteristic.properties and BluetoothGattCharacteristic.PROPERTY_WRITE == 0) {
            promise.reject("CHARACTERISTIC_NOT_WRITABLE", "Characteristic does not support write with response", null)
            return
        } else if (!withResponse && characteristic.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE == 0) {
            promise.reject("CHARACTERISTIC_NOT_WRITABLE", "Characteristic does not support write without response", null)
            return
        }
        
        // Convert List<Int> to ByteArray
        val data = value.map { it.toByte() }.toByteArray()
        characteristic.value = data
        characteristic.writeType = writeType
        
        if (withResponse) {
            // Store the promise for later resolution
            characteristicWritePromises[getCharacteristicKey(deviceId, serviceUUID, characteristicUUID)] = promise
        }
        
        if (!gatt.writeCharacteristic(characteristic)) {
            if (withResponse) {
                characteristicWritePromises.remove(getCharacteristicKey(deviceId, serviceUUID, characteristicUUID))
            }
            promise.reject("WRITE_FAILED", "Failed to initiate characteristic write", null)
        } else if (!withResponse) {
            // Write without response doesn't have a callback, so resolve immediately
            promise.resolve(null)
        }
    }
    
    fun subscribeToCharacteristic(deviceId: String, serviceUUID: String, characteristicUUID: String, promise: Promise) {
        val gatt = gattMap[deviceId]
        if (gatt == null) {
            promise.reject("DEVICE_NOT_FOUND", "Device not found or not connected", null)
            return
        }
        
        val service = gatt.getService(UUID.fromString(serviceUUID))
        if (service == null) {
            promise.reject("SERVICE_NOT_FOUND", "Service not found", null)
            return
        }
        
        val characteristic = service.getCharacteristic(UUID.fromString(characteristicUUID))
        if (characteristic == null) {
            promise.reject("CHARACTERISTIC_NOT_FOUND", "Characteristic not found", null)
            return
        }
        
        if (characteristic.properties and (BluetoothGattCharacteristic.PROPERTY_NOTIFY or BluetoothGattCharacteristic.PROPERTY_INDICATE) == 0) {
            promise.reject("CHARACTERISTIC_NOT_NOTIFIABLE", "Characteristic does not support notifications", null)
            return
        }
        
        // Enable notifications
        if (!gatt.setCharacteristicNotification(characteristic, true)) {
            promise.reject("NOTIFICATION_FAILED", "Failed to enable notifications", null)
            return
        }
        
        // Write to descriptor to enable notifications
        val descriptor = characteristic.getDescriptor(UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"))
        if (descriptor != null) {
            val value = if (characteristic.properties and BluetoothGattCharacteristic.PROPERTY_INDICATE != 0) {
                BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
            } else {
                BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
            }
            descriptor.value = value
            
            // Store the promise for later resolution
            descriptorWritePromises[getCharacteristicKey(deviceId, serviceUUID, characteristicUUID)] = promise
            
            if (!gatt.writeDescriptor(descriptor)) {
                descriptorWritePromises.remove(getCharacteristicKey(deviceId, serviceUUID, characteristicUUID))
                promise.reject("DESCRIPTOR_WRITE_FAILED", "Failed to write descriptor", null)
            }
        } else {
            // If no descriptor, just resolve
            promise.resolve(null)
        }
    }
    
    fun unsubscribeFromCharacteristic(deviceId: String, serviceUUID: String, characteristicUUID: String, promise: Promise) {
        val gatt = gattMap[deviceId]
        if (gatt == null) {
            promise.reject("DEVICE_NOT_FOUND", "Device not found or not connected", null)
            return
        }
        
        val service = gatt.getService(UUID.fromString(serviceUUID))
        if (service == null) {
            promise.reject("SERVICE_NOT_FOUND", "Service not found", null)
            return
        }
        
        val characteristic = service.getCharacteristic(UUID.fromString(characteristicUUID))
        if (characteristic == null) {
            promise.reject("CHARACTERISTIC_NOT_FOUND", "Characteristic not found", null)
            return
        }
        
        // Disable notifications
        gatt.setCharacteristicNotification(characteristic, false)
        
        // Write to descriptor to disable notifications
        val descriptor = characteristic.getDescriptor(UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"))
        if (descriptor != null) {
            descriptor.value = BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
            gatt.writeDescriptor(descriptor)
        }
        
        promise.resolve(null)
    }
    
    private fun getCharacteristicKey(deviceId: String, serviceUUID: String, characteristicUUID: String): String {
        return "$deviceId-$serviceUUID-$characteristicUUID"
    }
}