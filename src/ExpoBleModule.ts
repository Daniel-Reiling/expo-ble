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

export interface ExpoBleModuleEvents {
  onStateChange: (state: BleState) => void;
  onDeviceFound: (device: NativeDevice) => void;
  onDeviceDisconnected: (event: { deviceId: string; reason?: string }) => void;
  onDeviceConnected: (event: { deviceId: string }) => void;
  onScanStarted: () => void;
  onScanStopped: () => void;
  onCharacteristicValueUpdate: (update: CharacteristicValueUpdate) => void;
  [key: string]: any;
}

declare class ExpoBleModule extends NativeModule<ExpoBleModuleEvents> {
  initialize(): Promise<void>;
  getState(): Promise<BleState>;
  requestPermissions(): Promise<PermissionResponse>;
  checkPermissions(): Promise<PermissionStatus>;
  startScan(options: ScanOptions): Promise<void>;
  stopScan(): Promise<void>;
  connect(deviceId: string, options: ConnectionOptions): Promise<void>;
  disconnect(deviceId: string): Promise<void>;
  discoverServices(deviceId: string): Promise<ServiceInfo[]>;
  getConnectedDevices(serviceUUIDs?: string[]): Promise<NativeDevice[]>;
  enableBluetooth(): Promise<void>;
  readCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string): Promise<number[]>;
  writeCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string, value: number[], options?: CharacteristicWriteOptions): Promise<void>;
  subscribeToCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string): Promise<void>;
  unsubscribeFromCharacteristic(deviceId: string, serviceUUID: string, characteristicUUID: string): Promise<void>;
}

export default requireNativeModule<ExpoBleModule>('ExpoBle');