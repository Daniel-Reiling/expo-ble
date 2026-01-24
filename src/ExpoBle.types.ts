/**
 * Bluetooth adapter state enumeration.
 *
 * Represents the current state of the device's Bluetooth adapter.
 *
 * @example
 * ```typescript
 * if (bleManager.state === BleState.PoweredOn) {
 *   await bleManager.startScan();
 * }
 * ```
 */
export enum BleState {
  /** Bluetooth state is currently unknown */
  Unknown = 'unknown',
  /** Bluetooth adapter is resetting */
  Resetting = 'resetting',
  /** Bluetooth is not supported on this device */
  Unsupported = 'unsupported',
  /** Bluetooth permission has not been granted */
  Unauthorized = 'unauthorized',
  /** Bluetooth is turned off */
  PoweredOff = 'poweredOff',
  /** Bluetooth is turned on and ready for use */
  PoweredOn = 'poweredOn'
}

/**
 * BLE device connection state enumeration.
 *
 * Represents the connection status of a BLE device.
 */
export enum ConnectionState {
  /** Device is disconnected */
  Disconnected = 'disconnected',
  /** Device is in the process of connecting */
  Connecting = 'connecting',
  /** Device is connected and ready for operations */
  Connected = 'connected',
  /** Device is in the process of disconnecting */
  Disconnecting = 'disconnecting'
}

/**
 * BLE error code enumeration.
 *
 * Standard error codes that can be thrown during BLE operations.
 * Use these codes to handle specific error scenarios in your application.
 */
export enum BleErrorCode {
  /** Bluetooth permission has not been granted */
  BluetoothUnauthorized = 'BLUETOOTH_UNAUTHORIZED',
  /** Bluetooth is powered off */
  BluetoothPoweredOff = 'BLUETOOTH_POWERED_OFF',
  /** Bluetooth is not supported on this device */
  BluetoothUnsupported = 'BLUETOOTH_UNSUPPORTED',
  /** Requested device was not found */
  DeviceNotFound = 'DEVICE_NOT_FOUND',
  /** Device was disconnected during operation */
  DeviceDisconnected = 'DEVICE_DISCONNECTED',
  /** Provided UUID is invalid */
  InvalidUUID = 'INVALID_UUID',
  /** Operation was cancelled */
  OperationCancelled = 'OPERATION_CANCELLED',
  /** Operation timed out */
  OperationTimeout = 'OPERATION_TIMEOUT',
  /** An unknown error occurred */
  UnknownError = 'UNKNOWN_ERROR',
  /** Requested characteristic was not found */
  CharacteristicNotFound = 'CHARACTERISTIC_NOT_FOUND',
  /** Requested service was not found */
  ServiceNotFound = 'SERVICE_NOT_FOUND',
  /** Requested descriptor was not found */
  DescriptorNotFound = 'DESCRIPTOR_NOT_FOUND',
  /** Characteristic does not support read operations */
  CharacteristicNotReadable = 'CHARACTERISTIC_NOT_READABLE',
  /** Characteristic does not support write operations */
  CharacteristicNotWritable = 'CHARACTERISTIC_NOT_WRITABLE',
  /** Characteristic does not support notifications or indications */
  CharacteristicNotNotifiable = 'CHARACTERISTIC_NOT_NOTIFIABLE'
}

/**
 * Characteristic write type enumeration.
 *
 * Determines whether a write operation should wait for a response from the device.
 */
export enum CharacteristicWriteType {
  /** Write with response - waits for device acknowledgment (slower but reliable) */
  WithResponse = 'withResponse',
  /** Write without response - no acknowledgment (faster but no confirmation) */
  WithoutResponse = 'withoutResponse'
}

/**
 * Configuration options for BLE device scanning.
 */
export interface ScanOptions {
  /** Filter devices by service UUIDs - only devices advertising these services will be reported */
  serviceUUIDs?: string[];
  /** Allow reporting the same device multiple times during a scan (default: false) */
  allowDuplicates?: boolean;
  /** Scan mode (Android only): 'lowPower' for battery saving, 'balanced' for mixed, 'lowLatency' for fastest */
  scanMode?: 'lowPower' | 'balanced' | 'lowLatency';
  /** Callback type (Android only): when to report discovered devices */
  callbackType?: 'allMatches' | 'firstMatch' | 'matchLost';
  /** Use legacy scanning mode (Android only) */
  legacy?: boolean;
  /** Automatically stop scanning after this duration in milliseconds */
  timeout?: number;
}

/**
 * Configuration options for connecting to a BLE device.
 */
export interface ConnectionOptions {
  /** Auto-connect when device becomes available (Android only) */
  autoConnect?: boolean;
  /** Connection timeout in milliseconds */
  timeout?: number;
  /** Request a specific MTU (Maximum Transmission Unit) size in bytes (Android only) */
  requestMTU?: number;
  /** Connection priority: 'high' for low latency, 'balanced' for mixed, 'lowPower' for battery saving */
  priority?: 'high' | 'balanced' | 'lowPower';
}

/**
 * Response from a permission request.
 */
export interface PermissionResponse {
  /** Whether all required permissions were granted */
  granted: boolean;
  /** Whether the user can be asked again for permissions */
  canAskAgain: boolean;
  /** Detailed permission status for each permission type */
  status: PermissionStatus;
}

/**
 * Current status of Bluetooth permissions.
 */
export interface PermissionStatus {
  /** Bluetooth permission status */
  bluetooth: 'granted' | 'denied' | 'undetermined';
  /** Location permission status (required for BLE scanning on Android < 12) */
  location?: 'granted' | 'denied' | 'undetermined';
}

/**
 * Advertisement data broadcasted by a BLE device.
 *
 * Contains information that the device broadcasts in its advertisement packets.
 */
export interface AdvertisementData {
  /** The local name advertised by the device */
  localName?: string;
  /** Manufacturer-specific data, keyed by company identifier code */
  manufacturerData?: { [key: number]: number[] };
  /** UUIDs of services advertised by the device */
  serviceUUIDs?: string[];
  /** Service-specific data, keyed by service UUID */
  serviceData?: { [key: string]: number[] };
  /** Transmit power level in dBm */
  txPowerLevel?: number;
  /** Whether the device is connectable */
  isConnectable?: boolean;
}

/**
 * Represents a discovered or connected BLE device.
 */
export interface NativeDevice {
  /** Unique device identifier (MAC address on Android, UUID on iOS) */
  readonly id: string;
  /** Device name, if available */
  readonly name?: string;
  /** Signal strength in dBm (Received Signal Strength Indicator) */
  rssi?: number;
  /** Advertisement data broadcasted by the device */
  readonly advertisementData?: AdvertisementData;
  /** Current connection state of the device */
  connectionState?: ConnectionState;
}

/**
 * BLE characteristic properties.
 *
 * Indicates which operations are supported by a characteristic.
 */
export interface CharacteristicProperties {
  /** Characteristic can be read */
  read: boolean;
  /** Characteristic can be written with response */
  write: boolean;
  /** Characteristic can be written without response */
  writeWithoutResponse: boolean;
  /** Characteristic supports notifications */
  notify: boolean;
  /** Characteristic supports indications */
  indicate: boolean;
  /** Characteristic supports broadcast */
  broadcast: boolean;
  /** Characteristic has extended properties */
  extendedProperties: boolean;
  /** Characteristic supports authenticated signed writes */
  authenticatedSignedWrites: boolean;
}

/**
 * Information about a BLE characteristic.
 */
export interface CharacteristicInfo {
  /** Unique characteristic UUID */
  readonly uuid: string;
  /** Operations supported by this characteristic */
  readonly properties: CharacteristicProperties;
}

/**
 * Information about a BLE service.
 */
export interface ServiceInfo {
  /** Unique service UUID */
  readonly uuid: string;
  /** Whether this is a primary or secondary service */
  readonly isPrimary: boolean;
  /** Characteristics belonging to this service */
  readonly characteristics: CharacteristicInfo[];
}

/**
 * Notification/indication value update from a characteristic.
 *
 * Emitted when a subscribed characteristic sends a new value.
 */
export interface CharacteristicValueUpdate {
  /** ID of the device that sent the update */
  readonly deviceId: string;
  /** UUID of the service containing the characteristic */
  readonly serviceUUID: string;
  /** UUID of the characteristic that was updated */
  readonly characteristicUUID: string;
  /** The new value as an array of bytes */
  readonly value: number[];
}

/**
 * Options for writing to a characteristic.
 */
export interface CharacteristicWriteOptions {
  /** Write type (with or without response) */
  type?: CharacteristicWriteType;
  /** Whether to wait for a response from the device (deprecated, use type instead) */
  withResponse?: boolean;
}

/**
 * Type union of all possible BLE event names.
 */
export type BleEventType =
  | 'stateChange'
  | 'deviceFound'
  | 'deviceDisconnected'
  | 'deviceConnected'
  | 'scanStarted'
  | 'scanStopped'
  | 'characteristicValueUpdate';

/**
 * Generic BLE event structure.
 *
 * @template T - The type of data carried by the event
 */
export interface BleEvent<T = unknown> {
  /** The type of event that occurred */
  type: BleEventType;
  /** Event-specific data */
  data: T;
  /** Timestamp when the event occurred (milliseconds since epoch) */
  timestamp: number;
}

/**
 * Event listener callback function.
 *
 * @template T - The type of event data
 */
export type EventListener<T = unknown> = (event: T) => void;

/**
 * Function to unsubscribe from an event listener.
 */
export type UnsubscribeFn = () => void;

/**
 * Custom error class for BLE operations.
 *
 * Extends the standard Error class with a BleErrorCode for better error handling.
 *
 * @example
 * ```typescript
 * try {
 *   await bleManager.connect('device-id');
 * } catch (error) {
 *   if (error instanceof BleError) {
 *     switch (error.code) {
 *       case BleErrorCode.DeviceNotFound:
 *         console.log('Device not found');
 *         break;
 *       case BleErrorCode.BluetoothPoweredOff:
 *         console.log('Please turn on Bluetooth');
 *         break;
 *     }
 *   }
 * }
 * ```
 */
export class BleError extends Error {
  /**
   * The specific BLE error code.
   */
  public readonly code: BleErrorCode;

  /**
   * Additional context or details about the error.
   */
  public readonly details?: unknown;

  /**
   * Creates a new BleError.
   *
   * @param message - Human-readable error message
   * @param code - Specific BLE error code
   * @param details - Optional additional error details
   */
  constructor(message: string, code: BleErrorCode, details?: unknown) {
    super(message);
    this.name = 'BleError';
    this.code = code;
    this.details = details;

    // Maintains proper stack trace for where our error was thrown (only available on V8)
    interface ErrorWithCaptureStackTrace {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- V8's captureStackTrace accepts any constructor
      captureStackTrace(targetObject: object, constructorOpt?: Function): void;
    }
    const ErrorConstructor = Error as unknown as ErrorWithCaptureStackTrace | undefined;
    if (typeof ErrorConstructor?.captureStackTrace === 'function') {
      ErrorConstructor.captureStackTrace(this, BleError);
    }
  }

  /**
   * Creates a BleError for Bluetooth being unauthorized.
   */
  static bluetoothUnauthorized(message: string = 'Bluetooth permission not granted'): BleError {
    return new BleError(message, BleErrorCode.BluetoothUnauthorized);
  }

  /**
   * Creates a BleError for Bluetooth being powered off.
   */
  static bluetoothPoweredOff(message: string = 'Bluetooth is powered off'): BleError {
    return new BleError(message, BleErrorCode.BluetoothPoweredOff);
  }

  /**
   * Creates a BleError for Bluetooth being unsupported.
   */
  static bluetoothUnsupported(message: string = 'Bluetooth is not supported on this device'): BleError {
    return new BleError(message, BleErrorCode.BluetoothUnsupported);
  }

  /**
   * Creates a BleError for device not found.
   */
  static deviceNotFound(deviceId: string): BleError {
    return new BleError(
      `Device ${deviceId} not found`,
      BleErrorCode.DeviceNotFound,
      { deviceId }
    );
  }

  /**
   * Creates a BleError for device disconnected.
   */
  static deviceDisconnected(deviceId: string, reason?: string): BleError {
    return new BleError(
      `Device ${deviceId} disconnected${reason ? `: ${reason}` : ''}`,
      BleErrorCode.DeviceDisconnected,
      { deviceId, reason }
    );
  }

  /**
   * Creates a BleError for invalid UUID.
   */
  static invalidUUID(uuid: string): BleError {
    return new BleError(
      `Invalid UUID: ${uuid}`,
      BleErrorCode.InvalidUUID,
      { uuid }
    );
  }

  /**
   * Creates a BleError for operation timeout.
   */
  static operationTimeout(operation: string, timeout: number): BleError {
    return new BleError(
      `Operation ${operation} timed out after ${timeout}ms`,
      BleErrorCode.OperationTimeout,
      { operation, timeout }
    );
  }

  /**
   * Creates a BleError for characteristic not found.
   */
  static characteristicNotFound(uuid: string): BleError {
    return new BleError(
      `Characteristic ${uuid} not found`,
      BleErrorCode.CharacteristicNotFound,
      { uuid }
    );
  }

  /**
   * Creates a BleError for service not found.
   */
  static serviceNotFound(uuid: string): BleError {
    return new BleError(
      `Service ${uuid} not found`,
      BleErrorCode.ServiceNotFound,
      { uuid }
    );
  }
}