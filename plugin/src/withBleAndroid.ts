import {
  ConfigPlugin,
  withAndroidManifest,
} from '@expo/config-plugins';

export interface BleAndroidOptions {
  androidNeedsLocationPermission: boolean;
}

export const withBleAndroid: ConfigPlugin<BleAndroidOptions> = (config, options) => {
  return withAndroidManifest(config, async (config) => {
    const manifest = config.modResults;
    
    if (!manifest.manifest.permission) {
      manifest.manifest.permission = [];
    }
    
    const permissions = manifest.manifest.permission;
    
    // Helper function to add permission if not exists
    const addPermission = (permission: string, attributes?: any) => {
      const existingPermission = permissions.find(
        (perm) => perm.$?.['android:name'] === permission
      );
      
      if (!existingPermission) {
        permissions.push({
          $: {
            'android:name': permission,
            ...attributes,
          },
        });
      }
    };
    
    // Add Bluetooth permissions for Android 11 and below
    addPermission('android.permission.BLUETOOTH', {
      'android:maxSdkVersion': '30',
    });
    
    addPermission('android.permission.BLUETOOTH_ADMIN', {
      'android:maxSdkVersion': '30',
    });
    
    // Add Bluetooth permissions for Android 12+
    addPermission('android.permission.BLUETOOTH_SCAN');
    addPermission('android.permission.BLUETOOTH_CONNECT');
    
    // Add location permission for BLE scanning on Android 11 and below
    if (options.androidNeedsLocationPermission) {
      addPermission('android.permission.ACCESS_FINE_LOCATION', {
        'android:maxSdkVersion': '30',
      });
    }
    
    // Add uses-feature for Bluetooth LE
    if (!manifest.manifest['uses-feature']) {
      manifest.manifest['uses-feature'] = [];
    }
    
    const features = manifest.manifest['uses-feature'];
    const bleFeature = features.find(
      (feature) => feature.$?.['android:name'] === 'android.hardware.bluetooth_le'
    );
    
    if (!bleFeature) {
      features.push({
        $: {
          'android:name': 'android.hardware.bluetooth_le',
          'android:required': 'true',
        },
      });
    }
    
    return config;
  });
};