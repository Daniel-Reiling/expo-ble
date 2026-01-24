/**
 * Mock implementation of the native ExpoBle module for testing.
 *
 * This mock provides a controllable implementation of all native BLE operations
 * for use in unit tests.
 */

import {
  BleState,
  PermissionResponse,
  PermissionStatus,
  ScanOptions,
  ConnectionOptions,
  NativeDevice,
  ServiceInfo,
  CharacteristicValueUpdate,
  CharacteristicWriteOptions,
  ConnectionState
} from '../ExpoBle.types';

/**
 * Mock event emitter implementation for testing.
 */
class MockEventEmitter {
  private listeners: Map<string, Set<(...args: any[]) => void>> = new Map();

  addListener<EventName extends string>(
    eventName: EventName,
    listener: (...args: any[]) => void
  ): { remove: () => void } {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, new Set());
    }
    this.listeners.get(eventName)!.add(listener);

    return {
      remove: () => {
        this.listeners.get(eventName)?.delete(listener);
      },
    };
  }

  removeListener(eventName: string, listener: (...args: any[]) => void): void {
    this.listeners.get(eventName)?.delete(listener);
  }

  removeAllListeners(eventName: string): void {
    this.listeners.delete(eventName);
  }

  removeSubscription(subscription: { remove: () => void }): void {
    subscription.remove();
  }

  listenerCount(eventName: string): number {
    return this.listeners.get(eventName)?.size || 0;
  }

  emit(eventName: string, ...args: any[]): void {
    const eventListeners = this.listeners.get(eventName);
    if (eventListeners) {
      eventListeners.forEach((listener) => listener(...args));
    }
  }
}

/**
 * Mock ExpoBle module state and configuration.
 */
export const mockState = {
  bleState: BleState.PoweredOn,
  permissions: {
    bluetooth: 'granted' as 'granted' | 'denied' | 'undetermined',
    location: 'granted' as 'granted' | 'denied' | 'undetermined',
  },
  connectedDevices: new Map<string, NativeDevice>(),
  discoveredDevices: new Map<string, NativeDevice>(),
  isScanning: false,
  services: new Map<string, ServiceInfo[]>(),
};

/**
 * Mock native module implementation.
 */
const mockModule = new MockEventEmitter();

/**
 * Helper to emit device found event.
 */
export const emitDeviceFound = (device: NativeDevice): void => {
  mockState.discoveredDevices.set(device.id, device);
  mockModule.emit('onDeviceFound', device);
};

/**
 * Helper to emit state change event.
 */
export const emitStateChange = (state: BleState): void => {
  mockState.bleState = state;
  mockModule.emit('onStateChange', state);
};

/**
 * Helper to emit device disconnected event.
 */
export const emitDeviceDisconnected = (deviceId: string, reason?: string): void => {
  mockState.connectedDevices.delete(deviceId);
  mockModule.emit('onDeviceDisconnected', { deviceId, reason });
};

/**
 * Helper to emit characteristic value update.
 */
export const emitCharacteristicValueUpdate = (update: CharacteristicValueUpdate): void => {
  mockModule.emit('onCharacteristicValueUpdate', update);
};

/**
 * Reset the mock state to defaults.
 */
export const resetMockState = (): void => {
  mockState.bleState = BleState.PoweredOn;
  mockState.permissions = {
    bluetooth: 'granted',
    location: 'granted',
  };
  mockState.connectedDevices.clear();
  mockState.discoveredDevices.clear();
  mockState.isScanning = false;
  mockState.services.clear();
};

// Add native module methods
Object.assign(mockModule, {
  async initialize(): Promise<void> {
    // Mock initialization
  },

  async getState(): Promise<BleState> {
    return mockState.bleState;
  },

  async requestPermissions(): Promise<PermissionResponse> {
    return {
      granted: mockState.permissions.bluetooth === 'granted',
      canAskAgain: mockState.permissions.bluetooth !== 'denied',
      status: mockState.permissions,
    };
  },

  async checkPermissions(): Promise<PermissionStatus> {
    return mockState.permissions;
  },

  async startScan(_options: ScanOptions): Promise<void> {
    mockState.isScanning = true;
    mockModule.emit('onScanStarted');
  },

  async stopScan(): Promise<void> {
    mockState.isScanning = false;
    mockModule.emit('onScanStopped');
  },

  async connect(deviceId: string, _options: ConnectionOptions): Promise<void> {
    const device = mockState.discoveredDevices.get(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found`);
    }
    device.connectionState = ConnectionState.Connected;
    mockState.connectedDevices.set(deviceId, device);
    mockModule.emit('onDeviceConnected', { deviceId });
  },

  async disconnect(deviceId: string): Promise<void> {
    const device = mockState.connectedDevices.get(deviceId);
    if (device) {
      device.connectionState = ConnectionState.Disconnected;
      mockState.connectedDevices.delete(deviceId);
      mockModule.emit('onDeviceDisconnected', { deviceId });
    }
  },

  async discoverServices(deviceId: string): Promise<ServiceInfo[]> {
    const services = mockState.services.get(deviceId) || [];
    return services;
  },

  async getConnectedDevices(_serviceUUIDs?: string[]): Promise<NativeDevice[]> {
    return Array.from(mockState.connectedDevices.values());
  },

  async enableBluetooth(): Promise<void> {
    mockState.bleState = BleState.PoweredOn;
  },

  async readCharacteristic(
    _deviceId: string,
    _serviceUUID: string,
    _characteristicUUID: string
  ): Promise<number[]> {
    return [0x01, 0x02, 0x03]; // Mock value
  },

  async writeCharacteristic(
    _deviceId: string,
    _serviceUUID: string,
    _characteristicUUID: string,
    _value: number[],
    _options?: CharacteristicWriteOptions
  ): Promise<void> {
    // Mock write
  },

  async subscribeToCharacteristic(
    _deviceId: string,
    _serviceUUID: string,
    _characteristicUUID: string
  ): Promise<void> {
    // Mock subscription
  },

  async unsubscribeFromCharacteristic(
    _deviceId: string,
    _serviceUUID: string,
    _characteristicUUID: string
  ): Promise<void> {
    // Mock unsubscription
  },

  // Expose test helpers on the mock module itself
  __mockHelpers: {
    emitDeviceFound,
    emitStateChange,
    emitDeviceDisconnected,
    emitCharacteristicValueUpdate,
    resetMockState,
    mockState,
  },
});

export default mockModule as any;
