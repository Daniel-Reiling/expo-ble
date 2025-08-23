export enum BleState {
  Unknown = 'unknown',
  Resetting = 'resetting',
  Unsupported = 'unsupported',
  Unauthorized = 'unauthorized',
  PoweredOff = 'poweredOff',
  PoweredOn = 'poweredOn'
}

export enum ConnectionState {
  Disconnected = 'disconnected',
  Connecting = 'connecting',
  Connected = 'connected',
  Disconnecting = 'disconnecting'
}

export enum BleErrorCode {
  BluetoothUnauthorized = 'BLUETOOTH_UNAUTHORIZED',
  BluetoothPoweredOff = 'BLUETOOTH_POWERED_OFF',
  BluetoothUnsupported = 'BLUETOOTH_UNSUPPORTED',
  DeviceNotFound = 'DEVICE_NOT_FOUND',
  DeviceDisconnected = 'DEVICE_DISCONNECTED',
  InvalidUUID = 'INVALID_UUID',
  OperationCancelled = 'OPERATION_CANCELLED',
  OperationTimeout = 'OPERATION_TIMEOUT',
  UnknownError = 'UNKNOWN_ERROR',
  CharacteristicNotFound = 'CHARACTERISTIC_NOT_FOUND',
  ServiceNotFound = 'SERVICE_NOT_FOUND',
  DescriptorNotFound = 'DESCRIPTOR_NOT_FOUND',
  CharacteristicNotReadable = 'CHARACTERISTIC_NOT_READABLE',
  CharacteristicNotWritable = 'CHARACTERISTIC_NOT_WRITABLE',
  CharacteristicNotNotifiable = 'CHARACTERISTIC_NOT_NOTIFIABLE'
}

export enum CharacteristicWriteType {
  WithResponse = 'withResponse',
  WithoutResponse = 'withoutResponse'
}

export interface ScanOptions {
  serviceUUIDs?: string[];
  allowDuplicates?: boolean;
  scanMode?: 'lowPower' | 'balanced' | 'lowLatency';
  callbackType?: 'allMatches' | 'firstMatch' | 'matchLost';
  legacy?: boolean;
  timeout?: number;
}

export interface ConnectionOptions {
  autoConnect?: boolean;
  timeout?: number;
  requestMTU?: number;
  priority?: 'high' | 'balanced' | 'lowPower';
}

export interface PermissionResponse {
  granted: boolean;
  canAskAgain: boolean;
  status: PermissionStatus;
}

export interface PermissionStatus {
  bluetooth: 'granted' | 'denied' | 'undetermined';
  location?: 'granted' | 'denied' | 'undetermined';
}

export interface AdvertisementData {
  localName?: string;
  manufacturerData?: { [key: number]: number[] };
  serviceUUIDs?: string[];
  serviceData?: { [key: string]: number[] };
  txPowerLevel?: number;
  isConnectable?: boolean;
}

export interface NativeDevice {
  id: string;
  name?: string;
  rssi?: number;
  advertisementData?: AdvertisementData;
  connectionState?: ConnectionState;
}

export interface CharacteristicProperties {
  read: boolean;
  write: boolean;
  writeWithoutResponse: boolean;
  notify: boolean;
  indicate: boolean;
  broadcast: boolean;
  extendedProperties: boolean;
  authenticatedSignedWrites: boolean;
}

export interface CharacteristicInfo {
  uuid: string;
  properties: CharacteristicProperties;
}

export interface ServiceInfo {
  uuid: string;
  isPrimary: boolean;
  characteristics: CharacteristicInfo[];
}

export interface CharacteristicValueUpdate {
  deviceId: string;
  serviceUUID: string;
  characteristicUUID: string;
  value: number[];
}

export interface CharacteristicWriteOptions {
  type?: CharacteristicWriteType;
  withResponse?: boolean;
}

export type BleEventType = 
  | 'stateChange' 
  | 'deviceFound' 
  | 'deviceDisconnected'
  | 'deviceConnected'
  | 'scanStarted'
  | 'scanStopped'
  | 'characteristicValueUpdate';

export interface BleEvent<T = any> {
  type: BleEventType;
  data: T;
  timestamp: number;
}

export type EventListener<T = any> = (event: T) => void;
export type UnsubscribeFn = () => void;