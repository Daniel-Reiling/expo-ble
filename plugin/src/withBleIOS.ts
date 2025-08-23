import {
  ConfigPlugin,
  withInfoPlist,
  withEntitlementsPlist,
} from '@expo/config-plugins';

export interface BleIOSOptions {
  bluetoothAlwaysUsageDescription: string;
  bluetoothPeripheralUsageDescription?: string;
  iosBackgroundModes?: boolean;
}

export const withBleIOS: ConfigPlugin<BleIOSOptions> = (config, options) => {
  // Add usage descriptions to Info.plist
  config = withInfoPlist(config, (config) => {
    config.modResults.NSBluetoothAlwaysUsageDescription = options.bluetoothAlwaysUsageDescription;
    
    // Add deprecated key if provided (some older apps might still need this)
    if (options.bluetoothPeripheralUsageDescription) {
      config.modResults.NSBluetoothPeripheralUsageDescription = options.bluetoothPeripheralUsageDescription;
    }
    
    // Add background modes if requested
    if (options.iosBackgroundModes) {
      const backgroundModes = config.modResults.UIBackgroundModes || [];
      
      // Add bluetooth-central and bluetooth-peripheral if not already present
      if (!backgroundModes.includes('bluetooth-central')) {
        backgroundModes.push('bluetooth-central');
      }
      if (!backgroundModes.includes('bluetooth-peripheral')) {
        backgroundModes.push('bluetooth-peripheral');
      }
      
      config.modResults.UIBackgroundModes = backgroundModes;
    }
    
    return config;
  });

  // Add capabilities if background modes are enabled
  if (options.iosBackgroundModes) {
    config = withEntitlementsPlist(config, (config) => {
      // Ensure the app uses the correct background modes
      return config;
    });
  }

  return config;
};