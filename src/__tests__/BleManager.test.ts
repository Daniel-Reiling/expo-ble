/**
 * Unit tests for BleManager class.
 */

import { BleManager } from '../BleManager';
import { BleState, ConnectionState } from '../ExpoBle.types';
import {
  createMockDevice,
  createMockDevices,
  createMockServiceInfo,
  MOCK_UUIDS,
} from './test-utils';
import ExpoBleModule from '../ExpoBleModule';

// Mock the ExpoBleModule
jest.mock('../ExpoBleModule');

// Get test helpers from the mocked module instance
const {
  mockState,
  resetMockState,
  emitDeviceFound,
  emitStateChange,
  emitCharacteristicValueUpdate,
} = (ExpoBleModule as any).__mockHelpers;

describe('BleManager', () => {
  let bleManager: BleManager;

  beforeEach(async () => {
    resetMockState();
    jest.clearAllMocks();

    // Get the singleton instance
    bleManager = BleManager.getInstance();

    // Clean up any existing state
    await bleManager.destroy();

    // Re-initialize to set up fresh event listeners
    await bleManager.initialize();
  });

  afterEach(() => {
    // Cleanup is handled in beforeEach
  });

  describe('Singleton Pattern', () => {
    it('should return the same instance', () => {
      const instance1 = BleManager.getInstance();
      const instance2 = BleManager.getInstance();
      expect(instance1).toBe(instance2);
    });

    it('should maintain state across getInstance calls', async () => {
      const instance1 = BleManager.getInstance();
      await instance1.initialize();

      const instance2 = BleManager.getInstance();
      expect(instance2.state).toBe(instance1.state);
    });
  });

  describe('initialize()', () => {
    it('should initialize successfully', async () => {
      await expect(bleManager.initialize()).resolves.toBeUndefined();
    });

    it('should update state after initialization', async () => {
      await bleManager.initialize();
      expect(bleManager.state).toBe(BleState.PoweredOn);
    });
  });

  describe('State Management', () => {
    it('should return current BLE state', async () => {
      await bleManager.initialize();
      expect(bleManager.state).toBe(BleState.PoweredOn);
    });

    it('should update state when native state changes', async () => {
      await bleManager.initialize();

      emitStateChange(BleState.PoweredOff);

      // Give event time to propagate
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(bleManager.state).toBe(BleState.PoweredOff);
    });

    it('should notify listeners on state change', async () => {
      const listener = jest.fn();
      bleManager.onStateChange(listener);

      emitStateChange(BleState.PoweredOff);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(listener).toHaveBeenCalledWith(BleState.PoweredOff);
    });
  });

  describe('Permissions', () => {
    it('should request permissions successfully', async () => {
      const response = await bleManager.requestPermissions();
      expect(response.granted).toBe(true);
    });

    it('should check permissions', async () => {
      const status = await bleManager.checkPermissions();
      expect(status.bluetooth).toBe('granted');
    });

    it('should ensure permissions are granted', async () => {
      const granted = await bleManager.ensurePermissions();
      expect(granted).toBe(true);
    });

    it('should request permissions if not granted', async () => {
      mockState.permissions.bluetooth = 'denied';
      const granted = await bleManager.ensurePermissions();
      expect(granted).toBe(false);
    });
  });

  describe('Device Scanning', () => {
    it('should start scanning successfully', async () => {
      await bleManager.startScan();
      expect(bleManager.isScanning).toBe(true);
    });

    it('should throw error if permissions not granted', async () => {
      mockState.permissions.bluetooth = 'denied';
      await expect(bleManager.startScan()).rejects.toThrow('permission not granted');
    });

    it('should clear devices when starting new scan', async () => {
      const device = createMockDevice();
      emitDeviceFound(device);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(bleManager.discoveredDevices).toHaveLength(1);

      await bleManager.startScan();
      expect(bleManager.discoveredDevices).toHaveLength(0);
    });

    it('should stop scanning successfully', async () => {
      await bleManager.startScan();
      await bleManager.stopScan();
      expect(bleManager.isScanning).toBe(false);
    });

    it('should accept scan options', async () => {
      await bleManager.startScan({
        serviceUUIDs: [MOCK_UUIDS.HEART_RATE_SERVICE],
        scanMode: 'lowLatency',
      });
      expect(bleManager.isScanning).toBe(true);
    });
  });

  describe('Device Discovery', () => {
    it('should add discovered devices to cache', async () => {
      const device = createMockDevice();
      emitDeviceFound(device);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(bleManager.discoveredDevices).toHaveLength(1);
      expect(bleManager.discoveredDevices[0].id).toBe(device.id);
    });

    it('should notify listeners when device is found', async () => {
      const listener = jest.fn();
      bleManager.onDeviceFound(listener);

      const device = createMockDevice();
      emitDeviceFound(device);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(listener).toHaveBeenCalledWith(device);
    });

    it('should handle multiple devices', async () => {
      const devices = createMockDevices(5);

      devices.forEach(device => emitDeviceFound(device));

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(bleManager.discoveredDevices).toHaveLength(5);
    });

    it('should update existing device in cache', async () => {
      const device = createMockDevice({ rssi: -50 });
      emitDeviceFound(device);

      await new Promise(resolve => setTimeout(resolve, 10));

      const updatedDevice = createMockDevice({ rssi: -45 });
      emitDeviceFound(updatedDevice);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(bleManager.discoveredDevices).toHaveLength(1);
      expect(bleManager.discoveredDevices[0].rssi).toBe(-45);
    });
  });

  describe('Device Connection', () => {
    beforeEach(async () => {
      // Add a device to the discovered devices cache
      const device = createMockDevice();
      emitDeviceFound(device);
      await new Promise(resolve => setTimeout(resolve, 10));
    });

    it('should connect to a discovered device', async () => {
      const device = await bleManager.connect('mock-device-id');
      expect(device.connectionState).toBe(ConnectionState.Connected);
    });

    it('should throw error if Bluetooth is not powered on', async () => {
      emitStateChange(BleState.PoweredOff);
      await new Promise(resolve => setTimeout(resolve, 10));

      await expect(bleManager.connect('mock-device-id')).rejects.toThrow(
        'Bluetooth is not ready'
      );
    });

    it('should throw error if device not found', async () => {
      await expect(bleManager.connect('unknown-device')).rejects.toThrow(
        'Device unknown-device not found'
      );
    });

    it('should accept connection options', async () => {
      const device = await bleManager.connect('mock-device-id', {
        timeout: 5000,
        priority: 'high',
      });
      expect(device.connectionState).toBe(ConnectionState.Connected);
    });

    it('should disconnect from a connected device', async () => {
      await bleManager.connect('mock-device-id');
      await bleManager.disconnect('mock-device-id');

      const device = bleManager.discoveredDevices.find(d => d.id === 'mock-device-id');
      expect(device?.connectionState).toBe(ConnectionState.Disconnected);
    });

    it('should not throw when disconnecting unknown device', async () => {
      await expect(bleManager.disconnect('unknown-device')).resolves.toBeUndefined();
    });
  });

  describe('Service Discovery', () => {
    beforeEach(async () => {
      const device = createMockDevice();
      emitDeviceFound(device);
      await new Promise(resolve => setTimeout(resolve, 10));
      await bleManager.connect('mock-device-id');
    });

    it('should discover services for connected device', async () => {
      const mockService = createMockServiceInfo();
      mockState.services.set('mock-device-id', [mockService]);

      const services = await bleManager.discoverServices('mock-device-id');
      expect(services).toHaveLength(1);
      expect(services[0].uuid).toBe(MOCK_UUIDS.HEART_RATE_SERVICE);
    });

    it('should throw error if device not found', async () => {
      await expect(bleManager.discoverServices('unknown-device')).rejects.toThrow(
        'Device unknown-device not found'
      );
    });

    it('should throw error if device not connected', async () => {
      const device = createMockDevice({ id: 'disconnected-device' });
      emitDeviceFound(device);
      await new Promise(resolve => setTimeout(resolve, 10));

      await expect(bleManager.discoverServices('disconnected-device')).rejects.toThrow(
        'is not connected'
      );
    });
  });

  describe('Characteristic Operations', () => {
    beforeEach(async () => {
      const device = createMockDevice();
      emitDeviceFound(device);
      await new Promise(resolve => setTimeout(resolve, 10));
      await bleManager.connect('mock-device-id');
    });

    describe('read', () => {
      it('should read characteristic value', async () => {
        const value = await bleManager.readCharacteristic(
          'mock-device-id',
          MOCK_UUIDS.HEART_RATE_SERVICE,
          MOCK_UUIDS.HEART_RATE_MEASUREMENT
        );
        expect(value).toEqual([0x01, 0x02, 0x03]);
      });

      it('should throw error if device not found', async () => {
        await expect(
          bleManager.readCharacteristic(
            'unknown-device',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT
          )
        ).rejects.toThrow('not found');
      });

      it('should throw error if device not connected', async () => {
        const device = createMockDevice({ id: 'disconnected-device' });
        emitDeviceFound(device);
        await new Promise(resolve => setTimeout(resolve, 10));

        await expect(
          bleManager.readCharacteristic(
            'disconnected-device',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT
          )
        ).rejects.toThrow('not connected');
      });
    });

    describe('write', () => {
      it('should write characteristic value', async () => {
        await expect(
          bleManager.writeCharacteristic(
            'mock-device-id',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT,
            [0x01, 0x02]
          )
        ).resolves.toBeUndefined();
      });

      it('should accept write options', async () => {
        await expect(
          bleManager.writeCharacteristic(
            'mock-device-id',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT,
            [0x01],
            { type: 'withoutResponse' as any }
          )
        ).resolves.toBeUndefined();
      });

      it('should throw error if device not found', async () => {
        await expect(
          bleManager.writeCharacteristic(
            'unknown-device',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT,
            [0x01]
          )
        ).rejects.toThrow('not found');
      });
    });

    describe('subscribe', () => {
      it('should subscribe to characteristic notifications', async () => {
        await expect(
          bleManager.subscribeToCharacteristic(
            'mock-device-id',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT
          )
        ).resolves.toBeUndefined();
      });

      it('should receive characteristic value updates', async () => {
        const listener = jest.fn();
        bleManager.onCharacteristicValueUpdate(listener);

        await bleManager.subscribeToCharacteristic(
          'mock-device-id',
          MOCK_UUIDS.HEART_RATE_SERVICE,
          MOCK_UUIDS.HEART_RATE_MEASUREMENT
        );

        const update = {
          deviceId: 'mock-device-id',
          serviceUUID: MOCK_UUIDS.HEART_RATE_SERVICE,
          characteristicUUID: MOCK_UUIDS.HEART_RATE_MEASUREMENT,
          value: [0x01, 0x02],
        };

        emitCharacteristicValueUpdate(update);

        await new Promise(resolve => setTimeout(resolve, 10));
        expect(listener).toHaveBeenCalledWith(update);
      });

      it('should unsubscribe from characteristic notifications', async () => {
        await bleManager.subscribeToCharacteristic(
          'mock-device-id',
          MOCK_UUIDS.HEART_RATE_SERVICE,
          MOCK_UUIDS.HEART_RATE_MEASUREMENT
        );

        await expect(
          bleManager.unsubscribeFromCharacteristic(
            'mock-device-id',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT
          )
        ).resolves.toBeUndefined();
      });

      it('should throw error if device not found', async () => {
        await expect(
          bleManager.subscribeToCharacteristic(
            'unknown-device',
            MOCK_UUIDS.HEART_RATE_SERVICE,
            MOCK_UUIDS.HEART_RATE_MEASUREMENT
          )
        ).rejects.toThrow('not found');
      });
    });
  });

  describe('Event Listeners', () => {
    it('should register event listener', () => {
      const listener = jest.fn();
      const unsubscribe = bleManager.addEventListener('deviceFound', listener);

      expect(typeof unsubscribe).toBe('function');
    });

    it('should unregister event listener', async () => {
      const listener = jest.fn();
      const unsubscribe = bleManager.onDeviceFound(listener);

      unsubscribe();

      const device = createMockDevice();
      emitDeviceFound(device);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(listener).not.toHaveBeenCalled();
    });

    it('should remove all listeners for specific event', async () => {
      const listener1 = jest.fn();
      const listener2 = jest.fn();

      bleManager.onDeviceFound(listener1);
      bleManager.onDeviceFound(listener2);

      bleManager.removeAllListeners('deviceFound');

      const device = createMockDevice();
      emitDeviceFound(device);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(listener1).not.toHaveBeenCalled();
      expect(listener2).not.toHaveBeenCalled();
    });

    it('should remove all listeners for all events', async () => {
      const deviceListener = jest.fn();
      const stateListener = jest.fn();

      bleManager.onDeviceFound(deviceListener);
      bleManager.onStateChange(stateListener);

      bleManager.removeAllListeners();

      emitDeviceFound(createMockDevice());
      emitStateChange(BleState.PoweredOff);

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(deviceListener).not.toHaveBeenCalled();
      expect(stateListener).not.toHaveBeenCalled();
    });
  });

  describe('destroy()', () => {
    beforeEach(async () => {
      await bleManager.initialize();
    });

    it('should stop scanning', async () => {
      await bleManager.startScan();
      await bleManager.destroy();
      expect(bleManager.isScanning).toBe(false);
    });

    it('should remove all listeners', async () => {
      const listener = jest.fn();
      bleManager.onDeviceFound(listener);

      await bleManager.destroy();

      emitDeviceFound(createMockDevice());

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(listener).not.toHaveBeenCalled();
    });

    it('should clear device cache', async () => {
      emitDeviceFound(createMockDevice());
      await new Promise(resolve => setTimeout(resolve, 10));

      await bleManager.destroy();
      expect(bleManager.discoveredDevices).toHaveLength(0);
    });
  });

  describe('Platform-specific features', () => {
    it('should enable Bluetooth', async () => {
      // The enable method is primarily for Android, but should not throw on any platform
      await expect(bleManager.enable()).resolves.toBeUndefined();
    });
  });
});
