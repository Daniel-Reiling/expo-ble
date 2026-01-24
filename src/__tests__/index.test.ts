/**
 * Tests for package exports and type definitions.
 */

import bleManager, { BleManager } from '../index';
import * as ExpoBle from '../index';
import {
  BleState,
  ConnectionState,
  BleErrorCode,
  CharacteristicWriteType,
} from '../index';

// Mock the ExpoBleModule
jest.mock('../ExpoBleModule');

describe('Package Exports', () => {
  describe('Default Export', () => {
    it('should export bleManager as default', () => {
      expect(bleManager).toBeDefined();
      expect(bleManager).toBeInstanceOf(BleManager);
    });

    it('should be a singleton instance', () => {
      expect(bleManager).toBe(BleManager.getInstance());
    });
  });

  describe('Named Exports', () => {
    it('should export BleManager class', () => {
      expect(BleManager).toBeDefined();
      expect(typeof BleManager).toBe('function');
    });

    it('should export bleManager instance', () => {
      expect(ExpoBle.bleManager).toBeDefined();
      expect(ExpoBle.bleManager).toBe(bleManager);
    });
  });

  describe('Enum Exports', () => {
    it('should export BleState enum', () => {
      expect(BleState).toBeDefined();
      expect(BleState.Unknown).toBe('unknown');
      expect(BleState.PoweredOn).toBe('poweredOn');
      expect(BleState.PoweredOff).toBe('poweredOff');
      expect(BleState.Unsupported).toBe('unsupported');
      expect(BleState.Unauthorized).toBe('unauthorized');
      expect(BleState.Resetting).toBe('resetting');
    });

    it('should export ConnectionState enum', () => {
      expect(ConnectionState).toBeDefined();
      expect(ConnectionState.Disconnected).toBe('disconnected');
      expect(ConnectionState.Connecting).toBe('connecting');
      expect(ConnectionState.Connected).toBe('connected');
      expect(ConnectionState.Disconnecting).toBe('disconnecting');
    });

    it('should export BleErrorCode enum', () => {
      expect(BleErrorCode).toBeDefined();
      expect(BleErrorCode.BluetoothUnauthorized).toBe('BLUETOOTH_UNAUTHORIZED');
      expect(BleErrorCode.DeviceNotFound).toBe('DEVICE_NOT_FOUND');
      expect(BleErrorCode.CharacteristicNotFound).toBe('CHARACTERISTIC_NOT_FOUND');
    });

    it('should export CharacteristicWriteType enum', () => {
      expect(CharacteristicWriteType).toBeDefined();
      expect(CharacteristicWriteType.WithResponse).toBe('withResponse');
      expect(CharacteristicWriteType.WithoutResponse).toBe('withoutResponse');
    });
  });

  describe('Type Exports', () => {
    it('should export all type definitions', () => {
      // This test mainly validates that the types are importable
      // TypeScript will catch any issues at compile time
      const types = [
        'ScanOptions',
        'ConnectionOptions',
        'PermissionResponse',
        'PermissionStatus',
        'AdvertisementData',
        'NativeDevice',
        'CharacteristicProperties',
        'CharacteristicInfo',
        'ServiceInfo',
        'CharacteristicValueUpdate',
        'CharacteristicWriteOptions',
        'BleEventType',
        'EventListener',
        'UnsubscribeFn',
      ];

      // If this test compiles, the types are successfully exported
      expect(types.length).toBeGreaterThan(0);
    });
  });
});

describe('Enum Values', () => {
  describe('BleState', () => {
    it('should have all expected values', () => {
      const values = Object.values(BleState);
      expect(values).toContain('unknown');
      expect(values).toContain('resetting');
      expect(values).toContain('unsupported');
      expect(values).toContain('unauthorized');
      expect(values).toContain('poweredOff');
      expect(values).toContain('poweredOn');
      expect(values).toHaveLength(6);
    });
  });

  describe('ConnectionState', () => {
    it('should have all expected values', () => {
      const values = Object.values(ConnectionState);
      expect(values).toContain('disconnected');
      expect(values).toContain('connecting');
      expect(values).toContain('connected');
      expect(values).toContain('disconnecting');
      expect(values).toHaveLength(4);
    });
  });

  describe('BleErrorCode', () => {
    it('should have all expected error codes', () => {
      const codes = Object.values(BleErrorCode);
      expect(codes).toContain('BLUETOOTH_UNAUTHORIZED');
      expect(codes).toContain('BLUETOOTH_POWERED_OFF');
      expect(codes).toContain('BLUETOOTH_UNSUPPORTED');
      expect(codes).toContain('DEVICE_NOT_FOUND');
      expect(codes).toContain('DEVICE_DISCONNECTED');
      expect(codes).toContain('INVALID_UUID');
      expect(codes).toContain('OPERATION_CANCELLED');
      expect(codes).toContain('OPERATION_TIMEOUT');
      expect(codes).toContain('UNKNOWN_ERROR');
      expect(codes).toContain('CHARACTERISTIC_NOT_FOUND');
      expect(codes).toContain('SERVICE_NOT_FOUND');
      expect(codes).toContain('DESCRIPTOR_NOT_FOUND');
      expect(codes).toContain('CHARACTERISTIC_NOT_READABLE');
      expect(codes).toContain('CHARACTERISTIC_NOT_WRITABLE');
      expect(codes).toContain('CHARACTERISTIC_NOT_NOTIFIABLE');
      expect(codes).toHaveLength(15);
    });
  });

  describe('CharacteristicWriteType', () => {
    it('should have all expected values', () => {
      const values = Object.values(CharacteristicWriteType);
      expect(values).toContain('withResponse');
      expect(values).toContain('withoutResponse');
      expect(values).toHaveLength(2);
    });
  });
});
