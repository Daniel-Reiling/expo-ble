import { Platform } from "expo-modules-core";
import ExpoBleModule, { ExpoBleModuleEvents } from "./ExpoBleModule";
import {
  BleState,
  PermissionResponse,
  PermissionStatus,
  ConnectionOptions,
  EventListener,
  UnsubscribeFn,
  ScanOptions,
  NativeDevice,
  ConnectionState,
  ServiceInfo,
  CharacteristicValueUpdate,
  CharacteristicWriteOptions,
  BleError,
} from "./ExpoBle.types";
import { EventEmitter } from "expo-modules-core/build/ts-declarations/EventEmitter";

/**
 * Event name constants to prevent typos and provide type safety.
 * @internal
 */
const BLE_EVENTS = {
  STATE_CHANGE: 'stateChange',
  DEVICE_FOUND: 'deviceFound',
  DEVICE_CONNECTED: 'deviceConnected',
  DEVICE_DISCONNECTED: 'deviceDisconnected',
  SCAN_STARTED: 'scanStarted',
  SCAN_STOPPED: 'scanStopped',
  CHARACTERISTIC_VALUE_UPDATE: 'characteristicValueUpdate',
  PERMISSIONS_CHANGED: 'permissionsChanged',
} as const;

/**
 * Maps BLE event names to their payload types for type-safe event emission.
 * @internal
 */
interface BleEventMap {
  [BLE_EVENTS.STATE_CHANGE]: BleState;
  [BLE_EVENTS.DEVICE_FOUND]: NativeDevice;
  [BLE_EVENTS.DEVICE_CONNECTED]: { device: NativeDevice };
  [BLE_EVENTS.DEVICE_DISCONNECTED]: { device: NativeDevice };
  [BLE_EVENTS.SCAN_STARTED]: { options?: ScanOptions };
  [BLE_EVENTS.SCAN_STOPPED]: Record<string, never>;
  [BLE_EVENTS.CHARACTERISTIC_VALUE_UPDATE]: CharacteristicValueUpdate;
  [BLE_EVENTS.PERMISSIONS_CHANGED]: PermissionResponse;
}

/**
 * Native event name constants.
 * @internal
 */
const NATIVE_EVENTS = {
  ON_STATE_CHANGE: 'onStateChange',
  ON_DEVICE_FOUND: 'onDeviceFound',
  ON_DEVICE_CONNECTED: 'onDeviceConnected',
  ON_DEVICE_DISCONNECTED: 'onDeviceDisconnected',
  ON_SCAN_STARTED: 'onScanStarted',
  ON_SCAN_STOPPED: 'onScanStopped',
  ON_CHARACTERISTIC_VALUE_UPDATE: 'onCharacteristicValueUpdate',
} as const;

/**
 * Type for native subscription objects.
 * @internal
 */
interface NativeSubscription {
  remove: () => void;
}

/**
 * BleManager - Central manager for all Bluetooth Low Energy operations.
 *
 * This class provides a comprehensive API for interacting with BLE devices, including:
 * - Device scanning and discovery
 * - Connection management
 * - Service and characteristic discovery
 * - Reading, writing, and subscribing to characteristics
 * - Permission handling
 * - State monitoring
 *
 * @remarks
 * BleManager follows the Singleton pattern. Use `BleManager.getInstance()`
 * or import the default instance from the package to access the manager.
 *
 * @example
 * ```typescript
 * import bleManager from 'expo-ble';
 *
 * // Initialize the manager
 * await bleManager.initialize();
 *
 * // Start scanning for devices
 * bleManager.onDeviceFound((device) => {
 *   console.log('Found device:', device.name);
 * });
 *
 * await bleManager.startScan({ serviceUUIDs: ['180D'] });
 *
 * // Connect to a device
 * const device = await bleManager.connect('device-id');
 *
 * // Discover services
 * const services = await bleManager.discoverServices('device-id');
 * ```
 *
 * @see {@link https://github.com/your-repo/expo-ble|GitHub Repository}
 */
export class BleManager {
  private static instance: BleManager;
  private emitter: EventEmitter<ExpoBleModuleEvents>;
  private devices: Map<string, NativeDevice>;
  private listeners: Map<keyof BleEventMap, Set<EventListener>>;
  private _state: BleState = BleState.Unknown;
  private _isScanning: boolean = false;
  private nativeSubscriptions: NativeSubscription[] = [];

  /**
   * Private constructor to enforce Singleton pattern.
   * Use `getInstance()` to access the BleManager instance.
   * @private
   */
  private constructor() {
    this.emitter = ExpoBleModule;
    this.devices = new Map();
    this.listeners = new Map();
    this.initializeEventListeners();
  }

  /**
   * Gets the singleton instance of BleManager.
   *
   * @returns The singleton BleManager instance
   *
   * @example
   * ```typescript
   * const manager = BleManager.getInstance();
   * await manager.initialize();
   * ```
   */
  static getInstance(): BleManager {
    if (!BleManager.instance) {
      BleManager.instance = new BleManager();
    }
    return BleManager.instance;
  }

  /**
   * Initializes the BLE manager and retrieves the current Bluetooth state.
   *
   * This method must be called before performing any BLE operations.
   * It sets up the native module and determines the current Bluetooth adapter state.
   *
   * @returns A promise that resolves when initialization is complete
   *
   * @example
   * ```typescript
   * await bleManager.initialize();
   * console.log('BLE State:', bleManager.state);
   * ```
   */
  async initialize(): Promise<void> {
    await ExpoBleModule.initialize();
    this._state = await ExpoBleModule.getState();

    // Re-establish event listeners if they were removed (e.g., after destroy())
    if (this.nativeSubscriptions.length === 0) {
      this.initializeEventListeners();
    }
  }

  /**
   * Gets the current Bluetooth adapter state.
   *
   * @returns The current BLE state (Unknown, PoweredOn, PoweredOff, etc.)
   *
   * @example
   * ```typescript
   * if (bleManager.state === BleState.PoweredOn) {
   *   await bleManager.startScan();
   * }
   * ```
   */
  get state(): BleState {
    return this._state;
  }

  /**
   * Indicates whether a BLE scan is currently in progress.
   *
   * @returns `true` if scanning, `false` otherwise
   *
   * @example
   * ```typescript
   * if (!bleManager.isScanning) {
   *   await bleManager.startScan();
   * }
   * ```
   */
  get isScanning(): boolean {
    return this._isScanning;
  }

  /**
   * Gets all devices discovered during the current or most recent scan.
   *
   * The device list is cleared when a new scan starts.
   *
   * @returns Array of discovered BLE devices
   *
   * @example
   * ```typescript
   * await bleManager.startScan();
   * await new Promise(resolve => setTimeout(resolve, 5000));
   * const devices = bleManager.discoveredDevices;
   * console.log(`Found ${devices.length} devices`);
   * ```
   */
  get discoveredDevices(): NativeDevice[] {
    return Array.from(this.devices.values());
  }

  /**
   * Requests Bluetooth permissions from the user.
   *
   * On Android 12+, this requests BLUETOOTH_SCAN and BLUETOOTH_CONNECT permissions.
   * On older Android versions, this requests BLUETOOTH and location permissions.
   * On iOS, this triggers the system Bluetooth permission dialog.
   *
   * @returns A promise resolving to the permission response with grant status
   *
   * @example
   * ```typescript
   * const response = await bleManager.requestPermissions();
   * if (response.granted) {
   *   console.log('Permissions granted');
   * } else {
   *   console.log('Permissions denied');
   * }
   * ```
   */
  async requestPermissions(): Promise<PermissionResponse> {
    const response = await ExpoBleModule.requestPermissions();
    this.emit(BLE_EVENTS.PERMISSIONS_CHANGED, response);
    return response;
  }

  /**
   * Checks the current Bluetooth permission status without requesting.
   *
   * Use this to determine if permissions need to be requested
   * before attempting to start scanning or connecting.
   *
   * @returns A promise resolving to the current permission status
   *
   * @example
   * ```typescript
   * const status = await bleManager.checkPermissions();
   * if (status.bluetooth !== 'granted') {
   *   await bleManager.requestPermissions();
   * }
   * ```
   */
  async checkPermissions(): Promise<PermissionStatus> {
    return await ExpoBleModule.checkPermissions();
  }

  /**
   * Ensures Bluetooth permissions are granted, requesting if necessary.
   *
   * This is a convenience method that checks permissions and automatically
   * requests them if not already granted.
   *
   * @returns A promise resolving to `true` if permissions are granted, `false` otherwise
   *
   * @example
   * ```typescript
   * const hasPermissions = await bleManager.ensurePermissions();
   * if (hasPermissions) {
   *   await bleManager.startScan();
   * }
   * ```
   */
  async ensurePermissions(): Promise<boolean> {
    const status = await this.checkPermissions();
    if (status.bluetooth !== "granted") {
      const response = await this.requestPermissions();
      return response.granted;
    }
    return true;
  }

  /**
   * Starts scanning for nearby BLE devices.
   *
   * Automatically requests permissions if not already granted.
   * Clears previously discovered devices when starting a new scan.
   * Emits 'deviceFound' events for each discovered device.
   *
   * @param options - Optional scan configuration
   * @param options.serviceUUIDs - Filter devices by service UUIDs
   * @param options.allowDuplicates - Allow duplicate device reports (default: false)
   * @param options.scanMode - Scan mode: 'lowPower', 'balanced', or 'lowLatency' (Android only)
   * @param options.timeout - Automatically stop scan after timeout in milliseconds
   *
   * @returns A promise that resolves when the scan starts
   *
   * @throws Error if Bluetooth permissions are not granted
   *
   * @example
   * ```typescript
   * // Basic scan
   * await bleManager.startScan();
   *
   * // Scan for specific service
   * await bleManager.startScan({
   *   serviceUUIDs: ['180D'], // Heart Rate Service
   *   scanMode: 'lowLatency'
   * });
   *
   * // Scan with timeout
   * await bleManager.startScan({ timeout: 10000 });
   * ```
   */
  async startScan(options?: ScanOptions): Promise<void> {
    const hasPermissions = await this.ensurePermissions();
    if (!hasPermissions) {
      throw BleError.bluetoothUnauthorized();
    }

    this.devices.clear();
    await ExpoBleModule.startScan(options || {});
    this._isScanning = true;
    this.emit(BLE_EVENTS.SCAN_STARTED, { options });
  }

  /**
   * Stops the current BLE device scan.
   *
   * @returns A promise that resolves when the scan stops
   *
   * @example
   * ```typescript
   * await bleManager.startScan();
   * setTimeout(async () => {
   *   await bleManager.stopScan();
   *   console.log('Scan stopped');
   * }, 5000);
   * ```
   */
  async stopScan(): Promise<void> {
    await ExpoBleModule.stopScan();
    this._isScanning = false;
    this.emit(BLE_EVENTS.SCAN_STOPPED, {});
  }

  /**
   * Connects to a BLE device.
   *
   * The device must have been discovered during a scan before connecting.
   * Verifies that Bluetooth is powered on before attempting connection.
   *
   * @param deviceId - The unique identifier of the device to connect to
   * @param options - Optional connection configuration
   * @param options.autoConnect - Auto-connect when device is available (Android only)
   * @param options.timeout - Connection timeout in milliseconds
   * @param options.requestMTU - Request specific MTU size (Android only)
   * @param options.priority - Connection priority: 'high', 'balanced', or 'lowPower'
   *
   * @returns A promise resolving to the connected device
   *
   * @throws Error if Bluetooth is not powered on
   * @throws Error if device is not found in discovered devices
   * @throws Error if native connection fails
   *
   * @example
   * ```typescript
   * // Basic connection
   * const device = await bleManager.connect('device-id');
   *
   * // Connection with options
   * const device = await bleManager.connect('device-id', {
   *   timeout: 10000,
   *   requestMTU: 512,
   *   priority: 'high'
   * });
   * ```
   */
  async connect(
    deviceId: string,
    options?: ConnectionOptions
  ): Promise<NativeDevice> {
    // Check Bluetooth state first
    if (this.state !== BleState.PoweredOn) {
      throw BleError.bluetoothPoweredOff(`Bluetooth is not ready. Current state: ${this.state}`);
    }

    const device = this.devices.get(deviceId);

    if (!device) {
      throw BleError.deviceNotFound(deviceId);
    }

    await ExpoBleModule.connect(deviceId, options || {});
    device.connectionState = ConnectionState.Connected;
    this.emit(BLE_EVENTS.DEVICE_CONNECTED, { device });
    return device;
  }

  /**
   * Disconnects from a BLE device.
   *
   * If the device is not in the discovered devices list, this method
   * will silently return without throwing an error.
   *
   * @param deviceId - The unique identifier of the device to disconnect from
   *
   * @returns A promise that resolves when disconnection is complete
   *
   * @example
   * ```typescript
   * await bleManager.disconnect('device-id');
   * console.log('Device disconnected');
   * ```
   */
  async disconnect(deviceId: string): Promise<void> {
    const device = this.devices.get(deviceId);
    if (device) {
      await ExpoBleModule.disconnect(deviceId);
      device.connectionState = ConnectionState.Disconnected;
      this.emit(BLE_EVENTS.DEVICE_DISCONNECTED, { device });
    }
  }

  /**
   * Discovers all services and characteristics for a connected device.
   *
   * Must be called after successfully connecting to a device before
   * reading, writing, or subscribing to characteristics.
   *
   * @param deviceId - The unique identifier of the connected device
   *
   * @returns A promise resolving to an array of discovered services with their characteristics
   *
   * @throws Error if device is not found
   * @throws Error if device is not connected
   * @throws Error if service discovery fails
   *
   * @example
   * ```typescript
   * const device = await bleManager.connect('device-id');
   * const services = await bleManager.discoverServices('device-id');
   *
   * services.forEach(service => {
   *   console.log('Service:', service.uuid);
   *   service.characteristics.forEach(char => {
   *     console.log('  Characteristic:', char.uuid);
   *     console.log('  Properties:', char.properties);
   *   });
   * });
   * ```
   */
  async discoverServices(deviceId: string): Promise<ServiceInfo[]> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw BleError.deviceNotFound(deviceId);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw BleError.deviceDisconnected(deviceId, 'Device is not connected');
    }

    const services = await ExpoBleModule.discoverServices(deviceId);
    return services;
  }

  /**
   * Reads the current value of a characteristic.
   *
   * The device must be connected and services must be discovered before reading.
   * Ensure the characteristic has the 'read' property before calling this method.
   *
   * @param deviceId - The unique identifier of the connected device
   * @param serviceUUID - The UUID of the service containing the characteristic
   * @param characteristicUUID - The UUID of the characteristic to read
   *
   * @returns A promise resolving to the characteristic value as an array of bytes
   *
   * @throws Error if device is not found
   * @throws Error if device is not connected
   * @throws Error if characteristic read fails
   *
   * @example
   * ```typescript
   * const value = await bleManager.readCharacteristic(
   *   'device-id',
   *   '180D', // Heart Rate Service
   *   '2A37'  // Heart Rate Measurement
   * );
   * console.log('Heart rate:', value[1]);
   * ```
   */
  async readCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string
  ): Promise<number[]> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw BleError.deviceNotFound(deviceId);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw BleError.deviceDisconnected(deviceId, 'Device is not connected');
    }

    const value = await ExpoBleModule.readCharacteristic(
      deviceId,
      serviceUUID,
      characteristicUUID
    );
    return value;
  }

  /**
   * Writes a value to a characteristic.
   *
   * The device must be connected and services must be discovered before writing.
   * Ensure the characteristic has the 'write' or 'writeWithoutResponse' property.
   *
   * @param deviceId - The unique identifier of the connected device
   * @param serviceUUID - The UUID of the service containing the characteristic
   * @param characteristicUUID - The UUID of the characteristic to write to
   * @param value - The value to write as an array of bytes
   * @param options - Optional write configuration
   * @param options.type - Write type: 'withResponse' or 'withoutResponse'
   *
   * @returns A promise that resolves when the write completes
   *
   * @throws Error if device is not found
   * @throws Error if device is not connected
   * @throws Error if characteristic write fails
   *
   * @example
   * ```typescript
   * // Write with response (default)
   * await bleManager.writeCharacteristic(
   *   'device-id',
   *   '180D',
   *   '2A39',
   *   [0x01, 0x02, 0x03]
   * );
   *
   * // Write without response (faster, no confirmation)
   * await bleManager.writeCharacteristic(
   *   'device-id',
   *   '180D',
   *   '2A39',
   *   [0x01],
   *   { type: CharacteristicWriteType.WithoutResponse }
   * );
   * ```
   */
  async writeCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string,
    value: number[],
    options?: CharacteristicWriteOptions
  ): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw BleError.deviceNotFound(deviceId);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw BleError.deviceDisconnected(deviceId, 'Device is not connected');
    }

    await ExpoBleModule.writeCharacteristic(
      deviceId,
      serviceUUID,
      characteristicUUID,
      value,
      options
    );
  }

  /**
   * Subscribes to notifications or indications from a characteristic.
   *
   * After subscribing, value updates will be emitted via the 'characteristicValueUpdate' event.
   * Use `onCharacteristicValueUpdate()` to listen for updates.
   * The characteristic must have the 'notify' or 'indicate' property.
   *
   * @param deviceId - The unique identifier of the connected device
   * @param serviceUUID - The UUID of the service containing the characteristic
   * @param characteristicUUID - The UUID of the characteristic to subscribe to
   *
   * @returns A promise that resolves when the subscription is established
   *
   * @throws Error if device is not found
   * @throws Error if device is not connected
   * @throws Error if characteristic subscription fails
   *
   * @example
   * ```typescript
   * // Subscribe to heart rate notifications
   * bleManager.onCharacteristicValueUpdate((update) => {
   *   if (update.characteristicUUID === '2A37') {
   *     console.log('Heart rate:', update.value[1]);
   *   }
   * });
   *
   * await bleManager.subscribeToCharacteristic(
   *   'device-id',
   *   '180D', // Heart Rate Service
   *   '2A37'  // Heart Rate Measurement
   * );
   * ```
   */
  async subscribeToCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string
  ): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw BleError.deviceNotFound(deviceId);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw BleError.deviceDisconnected(deviceId, 'Device is not connected');
    }

    await ExpoBleModule.subscribeToCharacteristic(
      deviceId,
      serviceUUID,
      characteristicUUID
    );
  }

  /**
   * Unsubscribes from notifications or indications from a characteristic.
   *
   * After unsubscribing, no more value updates will be received for this characteristic.
   *
   * @param deviceId - The unique identifier of the connected device
   * @param serviceUUID - The UUID of the service containing the characteristic
   * @param characteristicUUID - The UUID of the characteristic to unsubscribe from
   *
   * @returns A promise that resolves when the unsubscription is complete
   *
   * @throws Error if device is not found
   * @throws Error if unsubscription fails
   *
   * @example
   * ```typescript
   * await bleManager.unsubscribeFromCharacteristic(
   *   'device-id',
   *   '180D',
   *   '2A37'
   * );
   * ```
   */
  async unsubscribeFromCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string
  ): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw BleError.deviceNotFound(deviceId);
    }

    await ExpoBleModule.unsubscribeFromCharacteristic(
      deviceId,
      serviceUUID,
      characteristicUUID
    );
  }

  /**
   * Enables Bluetooth on Android devices.
   *
   * On Android, this shows the system dialog to enable Bluetooth if it's disabled.
   * On iOS, this method does nothing as Bluetooth cannot be programmatically enabled.
   *
   * @returns A promise that resolves when the enable request completes
   *
   * @example
   * ```typescript
   * if (Platform.OS === 'android' && bleManager.state === BleState.PoweredOff) {
   *   await bleManager.enable();
   * }
   * ```
   */
  async enable(): Promise<void> {
    if (Platform.OS === "android") {
      await ExpoBleModule.enableBluetooth();
    }
  }

  /**
   * Registers a listener for Bluetooth state changes.
   *
   * The listener will be called whenever the Bluetooth adapter state changes
   * (e.g., PoweredOn, PoweredOff, Unauthorized, etc.).
   *
   * @param listener - Callback function that receives the new BLE state
   *
   * @returns A function to unsubscribe the listener
   *
   * @example
   * ```typescript
   * const unsubscribe = bleManager.onStateChange((state) => {
   *   console.log('BLE state changed:', state);
   *   if (state === BleState.PoweredOn) {
   *     console.log('Bluetooth is ready');
   *   }
   * });
   *
   * // Later, to unsubscribe:
   * unsubscribe();
   * ```
   */
  onStateChange(listener: EventListener<BleState>): UnsubscribeFn {
    return this.addEventListener(BLE_EVENTS.STATE_CHANGE, listener);
  }

  /**
   * Registers a listener for device discovery events.
   *
   * The listener will be called for each device found during a scan.
   * Devices are discovered continuously while scanning is active.
   *
   * @param listener - Callback function that receives discovered device information
   *
   * @returns A function to unsubscribe the listener
   *
   * @example
   * ```typescript
   * const unsubscribe = bleManager.onDeviceFound((device) => {
   *   console.log('Found device:', device.name, 'RSSI:', device.rssi);
   *   if (device.name === 'MyDevice') {
   *     bleManager.stopScan();
   *     bleManager.connect(device.id);
   *   }
   * });
   *
   * await bleManager.startScan();
   * ```
   */
  onDeviceFound(listener: EventListener<NativeDevice>): UnsubscribeFn {
    return this.addEventListener(BLE_EVENTS.DEVICE_FOUND, listener);
  }

  /**
   * Registers a listener for characteristic value updates.
   *
   * The listener will be called whenever a subscribed characteristic
   * sends a notification or indication with a new value.
   *
   * @param listener - Callback function that receives characteristic value updates
   *
   * @returns A function to unsubscribe the listener
   *
   * @example
   * ```typescript
   * const unsubscribe = bleManager.onCharacteristicValueUpdate((update) => {
   *   console.log('Device:', update.deviceId);
   *   console.log('Service:', update.serviceUUID);
   *   console.log('Characteristic:', update.characteristicUUID);
   *   console.log('Value:', update.value);
   * });
   *
   * await bleManager.subscribeToCharacteristic('device-id', 'service-uuid', 'char-uuid');
   * ```
   */
  onCharacteristicValueUpdate(listener: EventListener<CharacteristicValueUpdate>): UnsubscribeFn {
    return this.addEventListener(BLE_EVENTS.CHARACTERISTIC_VALUE_UPDATE, listener);
  }

  /**
   * Registers a listener for a specific event.
   *
   * This is a generic method for subscribing to any BLE event.
   * For most use cases, prefer the specific event methods like
   * `onStateChange()`, `onDeviceFound()`, etc.
   *
   * @param event - The event name to listen for
   * @param listener - Callback function to be called when the event occurs
   *
   * @returns A function to unsubscribe the listener
   *
   * @example
   * ```typescript
   * const unsubscribe = bleManager.addEventListener('deviceConnected', (data) => {
   *   console.log('Device connected:', data.device);
   * });
   * ```
   */
  addEventListener<K extends keyof BleEventMap>(
    event: K,
    listener: EventListener<BleEventMap[K]>
  ): UnsubscribeFn {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener as EventListener);

    return () => {
      this.listeners.get(event)?.delete(listener as EventListener);
    };
  }

  /**
   * Removes all listeners for a specific event or all events.
   *
   * @param event - Optional event name. If provided, only listeners for this event
   *                are removed. If omitted, all listeners for all events are removed.
   *
   * @example
   * ```typescript
   * // Remove all device found listeners
   * bleManager.removeAllListeners('deviceFound');
   *
   * // Remove all listeners for all events
   * bleManager.removeAllListeners();
   * ```
   */
  removeAllListeners(event?: keyof BleEventMap): void {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  /**
   * Cleans up all resources and stops all BLE operations.
   *
   * This method should be called when you're done using the BLE manager,
   * such as when unmounting a component or closing the application.
   * It stops scanning, removes all listeners, clears device cache, and
   * removes native event subscriptions.
   *
   * @returns A promise that resolves when cleanup is complete
   *
   * @example
   * ```typescript
   * // In a React component
   * useEffect(() => {
   *   bleManager.initialize();
   *
   *   return () => {
   *     bleManager.destroy();
   *   };
   * }, []);
   * ```
   */
  async destroy(): Promise<void> {
    await this.stopScan();
    this.removeAllListeners();
    this.devices.clear();
    this.nativeSubscriptions.forEach((sub) => sub.remove());
    this.nativeSubscriptions = [];
  }

  /**
   * Initializes native event listeners for BLE events.
   * @private
   */
  private initializeEventListeners(): void {
    this.nativeSubscriptions.push(
      this.emitter.addListener(NATIVE_EVENTS.ON_STATE_CHANGE, (state: BleState) => {
        this._state = state;
        this.emit(BLE_EVENTS.STATE_CHANGE, state);
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener(
        NATIVE_EVENTS.ON_DEVICE_FOUND,
        (nativeDevice: NativeDevice) => {
          this.devices.set(nativeDevice.id, nativeDevice);
          this.emit(BLE_EVENTS.DEVICE_FOUND, nativeDevice);
        }
      )
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener(NATIVE_EVENTS.ON_DEVICE_DISCONNECTED, (event: { deviceId: string; reason?: string }) => {
        const device = this.devices.get(event.deviceId);
        if (device) {
          device.connectionState = ConnectionState.Disconnected;
          this.emit(BLE_EVENTS.DEVICE_DISCONNECTED, { device });
        }
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener(NATIVE_EVENTS.ON_SCAN_STARTED, () => {
        this._isScanning = true;
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener(NATIVE_EVENTS.ON_SCAN_STOPPED, () => {
        this._isScanning = false;
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener(NATIVE_EVENTS.ON_CHARACTERISTIC_VALUE_UPDATE, (update: CharacteristicValueUpdate) => {
        this.emit(BLE_EVENTS.CHARACTERISTIC_VALUE_UPDATE, update);
      })
    );
  }

/**
 * Emits an event to all registered listeners.
 * @private
 * @param event - The event name to emit
 * @param data - The data to pass to the listeners
 */
private emit<K extends keyof BleEventMap>(event: K, data: BleEventMap[K]): void {
    const listeners = this.listeners.get(event);
    if (listeners) {
      listeners.forEach((listener) => listener(data));
    }
  }
}
