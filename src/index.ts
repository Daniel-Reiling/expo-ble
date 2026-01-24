/**
 * @packageDocumentation
 * Expo BLE - Bluetooth Low Energy module for React Native applications.
 *
 * This module provides a comprehensive API for working with Bluetooth Low Energy devices,
 * including scanning, connecting, reading, writing, and subscribing to characteristics.
 *
 * @example
 * ```typescript
 * import bleManager, { BleState } from 'expo-ble';
 *
 * // Initialize the manager
 * await bleManager.initialize();
 *
 * // Listen for state changes
 * bleManager.onStateChange((state) => {
 *   if (state === BleState.PoweredOn) {
 *     bleManager.startScan();
 *   }
 * });
 *
 * // Listen for discovered devices
 * bleManager.onDeviceFound((device) => {
 *   console.log('Found:', device.name);
 * });
 * ```
 */

import { BleManager } from './BleManager';

/**
 * Singleton instance of the BLE manager.
 *
 * This is the recommended way to use the BLE module for most applications.
 * Use this instance to perform all BLE operations.
 *
 * @example
 * ```typescript
 * import bleManager from 'expo-ble';
 *
 * await bleManager.initialize();
 * await bleManager.startScan();
 * ```
 */
const bleManager = BleManager.getInstance();

export {
  /**
   * BleManager class for advanced usage.
   *
   * Export the class itself for users who need multiple instances
   * or want to extend the class (though singleton is recommended).
   */
  BleManager,
  /**
   * Default singleton instance of BleManager.
   */
  bleManager
};

/**
 * Re-export all types for convenient importing.
 *
 * Includes: BleState, ConnectionState, BleErrorCode, CharacteristicWriteType,
 * and all interface types.
 */
export * from './ExpoBle.types';

/**
 * Default export: singleton BleManager instance.
 */
export default bleManager;