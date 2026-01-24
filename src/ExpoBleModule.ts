import { NativeModule, requireNativeModule } from 'expo';
import {
  BleState,
  PermissionResponse,
  PermissionStatus,
  ScanOptions,
  ConnectionOptions,
  NativeDevice,
  ServiceInfo,
  CharacteristicValueUpdate,
  CharacteristicWriteOptions
} from './ExpoBle.types';

/**
 * Native event handlers for the Expo BLE module.
 *
 * These events are emitted by the native platform (iOS/Android)
 * and received by the JavaScript layer.
 */
export interface ExpoBleModuleEvents {
  /** Emitted when the Bluetooth adapter state changes */
  onStateChange: (state: BleState) => void;
  /** Emitted when a BLE device is discovered during scanning */
  onDeviceFound: (device: NativeDevice) => void;
  /** Emitted when a connected device disconnects */
  onDeviceDisconnected: (event: { deviceId: string; reason?: string }) => void;
  /** Emitted when a device successfully connects */
  onDeviceConnected: (event: { deviceId: string }) => void;
  /** Emitted when a scan starts */
  onScanStarted: () => void;
  /** Emitted when a scan stops */
  onScanStopped: () => void;
  /** Emitted when a subscribed characteristic sends a new value */
  onCharacteristicValueUpdate: (update: CharacteristicValueUpdate) => void;
  /** Allow additional event types for extensibility */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Required for compatibility with expo-modules-core EventsMap
  [key: string]: (...args: any[]) => void;
}

/**
 * Native module interface for Expo BLE.
 *
 * This class defines the JavaScript interface to the native BLE implementations
 * on iOS (Swift/CoreBluetooth) and Android (Kotlin/BluetoothAdapter).
 *
 * @remarks
 * This is a type declaration only. The actual implementation is provided
 * by the native module loaded via `requireNativeModule`.
 */
declare class ExpoBleModule extends NativeModule<ExpoBleModuleEvents> {
  /** Initialize the native BLE module */
  initialize(): Promise<void>;
  /** Get the current Bluetooth adapter state */
  getState(): Promise<BleState>;
  /** Request Bluetooth permissions from the user */
  requestPermissions(): Promise<PermissionResponse>;
  /** Check current Bluetooth permission status */
  checkPermissions(): Promise<PermissionStatus>;
  /** Start scanning for BLE devices with the given options */
  startScan(options: ScanOptions): Promise<void>;
  /** Stop the current BLE scan */
  stopScan(): Promise<void>;
  /** Connect to a BLE device */
  connect(deviceId: string, options: ConnectionOptions): Promise<void>;
  /** Disconnect from a BLE device */
  disconnect(deviceId: string): Promise<void>;
  /** Discover services and characteristics for a connected device */
  discoverServices(deviceId: string): Promise<ServiceInfo[]>;
  /** Get a list of currently connected devices, optionally filtered by service UUIDs */
  getConnectedDevices(serviceUUIDs?: string[]): Promise<NativeDevice[]>;
  /** Enable Bluetooth (Android only) */
  enableBluetooth(): Promise<void>;
  /** Read the value of a characteristic */
  readCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string): Promise<number[]>;
  /** Write a value to a characteristic */
  writeCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string, value: number[], options?: CharacteristicWriteOptions): Promise<void>;
  /** Subscribe to notifications/indications from a characteristic */
  subscribeToCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string): Promise<void>;
  /** Unsubscribe from notifications/indications from a characteristic */
  unsubscribeFromCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string): Promise<void>;
}

/**
 * Loads and exports the native BLE module.
 *
 * This uses Expo's JSI-based module loading to connect the TypeScript
 * interface with the native implementations.
 */
export default requireNativeModule<ExpoBleModule>('ExpoBle');