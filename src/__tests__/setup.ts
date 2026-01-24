/**
 * Jest setup file for expo-ble tests.
 */

// Mock console methods to suppress output in tests
jest.spyOn(console, 'warn').mockImplementation(() => {});
jest.spyOn(console, 'error').mockImplementation(() => {});
