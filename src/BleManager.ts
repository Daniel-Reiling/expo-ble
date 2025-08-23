import { Platform } from "expo-modules-core";
import ExpoBleModule from "./ExpoBleModule";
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
} from "./ExpoBle.types";
import { EventEmitter } from "expo-modules-core/build/ts-declarations/EventEmitter";

export class BleManager {
  private static instance: BleManager;
  private emitter: EventEmitter<Record<string, any>>;
  private devices: Map<string, NativeDevice>;
  private listeners: Map<string, Set<EventListener>>;
  private _state: BleState = BleState.Unknown;
  private _isScanning: boolean = false;
  private nativeSubscriptions: any[] = [];

  private constructor() {
    this.emitter = ExpoBleModule;
    this.devices = new Map();
    this.listeners = new Map();
    this.initializeEventListeners();
  }

  static getInstance(): BleManager {
    if (!BleManager.instance) {
      BleManager.instance = new BleManager();
    }
    return BleManager.instance;
  }

  async initialize(): Promise<void> {
    await ExpoBleModule.initialize();
    this._state = await ExpoBleModule.getState();
  }

  get state(): BleState {
    return this._state;
  }

  get isScanning(): boolean {
    return this._isScanning;
  }

  get discoveredDevices(): NativeDevice[] {
    return Array.from(this.devices.values());
  }

  async requestPermissions(): Promise<PermissionResponse> {
    const response = await ExpoBleModule.requestPermissions();
    this.emit("permissionsChanged", response);
    return response;
  }

  async checkPermissions(): Promise<PermissionStatus> {
    return await ExpoBleModule.checkPermissions();
  }

  async ensurePermissions(): Promise<boolean> {
    const status = await this.checkPermissions();
    if (status.bluetooth !== "granted") {
      const response = await this.requestPermissions();
      return response.granted;
    }
    return true;
  }

  async startScan(options?: ScanOptions): Promise<void> {
    const hasPermissions = await this.ensurePermissions();
    if (!hasPermissions) {
      throw new Error("Bluetooth permission not granted");
    }

    this.devices.clear();
    await ExpoBleModule.startScan(options || {});
    this._isScanning = true;
    this.emit("scanStarted", { options });
  }

  async stopScan(): Promise<void> {
    await ExpoBleModule.stopScan();
    this._isScanning = false;
    this.emit("scanStopped", {});
  }

  async connect(
    deviceId: string,
    options?: ConnectionOptions
  ): Promise<NativeDevice> {
    console.log('BleManager: Attempting to connect to device:', deviceId);
    console.log('BleManager: Current BLE state:', this.state);
    console.log('BleManager: Available devices:', Array.from(this.devices.keys()));
    
    // Check Bluetooth state first
    if (this.state !== BleState.PoweredOn) {
      throw new Error(`Bluetooth is not ready. Current state: ${this.state}`);
    }
    
    let device = this.devices.get(deviceId);

    if (!device) {
      console.error('BleManager: Device not found in cache:', deviceId);
      console.error('BleManager: Device cache contents:', this.devices);
      throw new Error(`Device ${deviceId} not found`);
    }

    console.log('BleManager: Device found in cache:', device);
    console.log('BleManager: Calling native connect method with options:', options);

    try {
      await ExpoBleModule.connect(deviceId, options || {});
      console.log('BleManager: Native connect completed successfully');
      device.connectionState = ConnectionState.Connected;
      this.emit("deviceConnected", { device });
      return device;
    } catch (error) {
      console.error('BleManager: Native connect failed:', error);
      throw error;
    }
  }

  async disconnect(deviceId: string): Promise<void> {
    const device = this.devices.get(deviceId);
    if (device) {
      await ExpoBleModule.disconnect(deviceId);
      device.connectionState = ConnectionState.Disconnected;
      this.emit("deviceDisconnected", { device });
    }
  }

  async discoverServices(deviceId: string): Promise<ServiceInfo[]> {
    console.log('BleManager: Discovering services for device:', deviceId);
    
    const device = this.devices.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw new Error(`Device ${deviceId} is not connected`);
    }

    try {
      const services = await ExpoBleModule.discoverServices(deviceId);
      console.log('BleManager: Services discovered:', services);
      return services;
    } catch (error) {
      console.error('BleManager: Service discovery failed:', error);
      throw error;
    }
  }

  async readCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string
  ): Promise<number[]> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw new Error(`Device ${deviceId} is not connected`);
    }

    try {
      const value = await ExpoBleModule.readCharacteristic(
        deviceId,
        serviceUUID,
        characteristicUUID
      );
      return value;
    } catch (error) {
      console.error('BleManager: Read characteristic failed:', error);
      throw error;
    }
  }

  async writeCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string,
    value: number[],
    options?: CharacteristicWriteOptions
  ): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw new Error(`Device ${deviceId} is not connected`);
    }

    try {
      await ExpoBleModule.writeCharacteristic(
        deviceId,
        serviceUUID,
        characteristicUUID,
        value,
        options
      );
    } catch (error) {
      console.error('BleManager: Write characteristic failed:', error);
      throw error;
    }
  }

  async subscribeToCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string
  ): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    if (device.connectionState !== ConnectionState.Connected) {
      throw new Error(`Device ${deviceId} is not connected`);
    }

    try {
      await ExpoBleModule.subscribeToCharacteristic(
        deviceId,
        serviceUUID,
        characteristicUUID
      );
    } catch (error) {
      console.error('BleManager: Subscribe to characteristic failed:', error);
      throw error;
    }
  }

  async unsubscribeFromCharacteristic(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string
  ): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }

    try {
      await ExpoBleModule.unsubscribeFromCharacteristic(
        deviceId,
        serviceUUID,
        characteristicUUID
      );
    } catch (error) {
      console.error('BleManager: Unsubscribe from characteristic failed:', error);
      throw error;
    }
  }

  async enable(): Promise<void> {
    if (Platform.OS === "android") {
      await ExpoBleModule.enableBluetooth();
    }
  }

  onStateChange(listener: EventListener<BleState>): UnsubscribeFn {
    return this.addEventListener("stateChange", listener);
  }

  onDeviceFound(listener: EventListener<NativeDevice>): UnsubscribeFn {
    return this.addEventListener("deviceFound", listener);
  }

  onCharacteristicValueUpdate(listener: EventListener<CharacteristicValueUpdate>): UnsubscribeFn {
    return this.addEventListener("characteristicValueUpdate", listener);
  }

  addEventListener(event: string, listener: EventListener): UnsubscribeFn {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);

    return () => {
      this.listeners.get(event)?.delete(listener);
    };
  }

  removeAllListeners(event?: string): void {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  async destroy(): Promise<void> {
    await this.stopScan();
    this.removeAllListeners();
    this.devices.clear();
    this.nativeSubscriptions.forEach((sub) => sub.remove());
    this.nativeSubscriptions = [];
  }

  private initializeEventListeners(): void {
    this.nativeSubscriptions.push(
      this.emitter.addListener("onStateChange", (event: any) => {
        const state = event.state || event;
        this._state = state;
        this.emit("stateChange", state);
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener(
        "onDeviceFound",
        (nativeDevice: NativeDevice) => {
          this.devices.set(nativeDevice.id, nativeDevice);
          this.emit("deviceFound", nativeDevice);
        }
      )
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener("onDeviceDisconnected", (event: any) => {
        const device = this.devices.get(event.deviceId);
        if (device) {
          device.connectionState = ConnectionState.Disconnected;
          this.emit("deviceDisconnected", device);
        }
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener("onScanStarted", () => {
        this._isScanning = true;
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener("onScanStopped", () => {
        this._isScanning = false;
      })
    );

    this.nativeSubscriptions.push(
      this.emitter.addListener("onCharacteristicValueUpdate", (update: CharacteristicValueUpdate) => {
        this.emit("characteristicValueUpdate", update);
      })
    );
  }

  private emit(event: string, data: any): void {
    const listeners = this.listeners.get(event);
    if (listeners) {
      listeners.forEach((listener) => listener(data));
    }
  }
}
