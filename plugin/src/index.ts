import { ConfigPlugin } from '@expo/config-plugins';
import { withBleAndroid } from './withBleAndroid';
import { withBleIOS } from './withBleIOS';

export interface ExpoBlePluginOptions {
  /**
   * iOS usage description for NSBluetoothAlwaysUsageDescription
   * @default "This app uses Bluetooth to connect to nearby devices."
   */
  bluetoothAlwaysUsageDescription?: string;
  
  /**
   * iOS usage description for NSBluetoothPeripheralUsageDescription (deprecated but still used by some apps)
   * @default undefined
   */
  bluetoothPeripheralUsageDescription?: string;
  
  /**
   * Android: Whether to add location permission for BLE scanning on Android 11 and below
   * @default true
   */
  androidNeedsLocationPermission?: boolean;
  
  /**
   * iOS: Enable background modes for BLE
   * @default false
   */
  iosBackgroundModes?: boolean;
}

const withExpoBle: ConfigPlugin<ExpoBlePluginOptions | undefined> = (config, options = {}) => {
  const {
    bluetoothAlwaysUsageDescription = "This app uses Bluetooth to connect to nearby devices.",
    bluetoothPeripheralUsageDescription,
    androidNeedsLocationPermission = true,
    iosBackgroundModes = false,
  } = options;

  // Apply Android configuration
  config = withBleAndroid(config, {
    androidNeedsLocationPermission,
  });

  // Apply iOS configuration
  config = withBleIOS(config, {
    bluetoothAlwaysUsageDescription,
    bluetoothPeripheralUsageDescription,
    iosBackgroundModes,
  });

  return config;
};

export default withExpoBle;