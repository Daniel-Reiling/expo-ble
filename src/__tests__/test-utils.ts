/**
 * Test utilities for BLE module testing.
 *
 * Provides helper functions and mock data for testing BLE operations.
 */

import {
  NativeDevice,
  ConnectionState,
  ServiceInfo,
  CharacteristicProperties,
} from '../ExpoBle.types';

/**
 * Creates a mock BLE device for testing.
 */
export function createMockDevice(overrides?: Partial<NativeDevice>): NativeDevice {
  return {
    id: 'mock-device-id',
    name: 'Mock Device',
    rssi: -50,
    connectionState: ConnectionState.Disconnected,
    advertisementData: {
      localName: 'Mock Device',
      serviceUUIDs: ['180D'],
      isConnectable: true,
    },
    ...overrides,
  };
}

/**
 * Creates multiple mock devices for testing.
 */
export function createMockDevices(count: number): NativeDevice[] {
  return Array.from({ length: count }, (_, i) =>
    createMockDevice({
      id: `device-${i}`,
      name: `Device ${i}`,
      rssi: -50 - i * 5,
    })
  );
}

/**
 * Creates a mock characteristic properties object.
 */
export function createMockCharacteristicProperties(
  overrides?: Partial<CharacteristicProperties>
): CharacteristicProperties {
  return {
    read: true,
    write: true,
    writeWithoutResponse: false,
    notify: true,
    indicate: false,
    broadcast: false,
    extendedProperties: false,
    authenticatedSignedWrites: false,
    ...overrides,
  };
}

/**
 * Creates a mock service info object.
 */
export function createMockServiceInfo(overrides?: Partial<ServiceInfo>): ServiceInfo {
  return {
    uuid: '180D',
    isPrimary: true,
    characteristics: [
      {
        uuid: '2A37',
        properties: createMockCharacteristicProperties(),
      },
    ],
    ...overrides,
  };
}

/**
 * Creates a delay promise for async testing.
 */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wait for a condition to be true with timeout.
 */
export async function waitFor(
  condition: () => boolean,
  timeout: number = 1000
): Promise<void> {
  const startTime = Date.now();
  while (!condition()) {
    if (Date.now() - startTime > timeout) {
      throw new Error('Timeout waiting for condition');
    }
    await delay(10);
  }
}

/**
 * Mock UUIDs for testing.
 */
export const MOCK_UUIDS = {
  HEART_RATE_SERVICE: '180D',
  HEART_RATE_MEASUREMENT: '2A37',
  BODY_SENSOR_LOCATION: '2A38',
  BATTERY_SERVICE: '180F',
  BATTERY_LEVEL: '2A19',
};
