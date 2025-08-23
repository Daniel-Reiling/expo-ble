import React, { useState, useEffect } from "react";
import {
  Button,
  ScrollView,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  TextInput,
} from "react-native";
import bleManager, { 
  BleState, 
  NativeDevice, 
  CharacteristicValueUpdate,
  CharacteristicWriteType 
} from "expo-ble";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

type Screen = "scan" | "connected";

interface ServiceInfo {
  uuid: string;
  isPrimary: boolean;
  characteristics: CharacteristicInfo[];
}

interface CharacteristicInfo {
  uuid: string;
  properties: {
    read: boolean;
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
    indicate: boolean;
    broadcast: boolean;
    extendedProperties: boolean;
    authenticatedSignedWrites: boolean;
  };
}

interface CharacteristicOperation {
  deviceId: string;
  serviceUUID: string;
  characteristicUUID: string;
}

export default function App() {
  const [bleState, setBleState] = useState<BleState>(BleState.Unknown);
  const [isScanning, setIsScanning] = useState(false);
  const [devices, setDevices] = useState<NativeDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<NativeDevice | null>(
    null
  );
  const [isConnecting, setIsConnecting] = useState(false);
  const [currentScreen, setCurrentScreen] = useState<Screen>("scan");
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [isDiscoveringServices, setIsDiscoveringServices] = useState(false);
  const [hasRequestedPermissions, setHasRequestedPermissions] = useState(false);
  const [selectedCharacteristic, setSelectedCharacteristic] = useState<CharacteristicOperation | null>(null);
  const [characteristicValues, setCharacteristicValues] = useState<Map<string, number[]>>(new Map());
  const [subscribedCharacteristics, setSubscribedCharacteristics] = useState<Set<string>>(new Set());
  const [writeValue, setWriteValue] = useState("");

  useEffect(() => {
    if (hasRequestedPermissions) {
      // Initialize BLE Manager only after permissions are requested
      bleManager.initialize();

      // Subscribe to state changes
      const unsubscribeState = bleManager.onStateChange((state) => {
        setBleState(state);
      });

      // Subscribe to device discovery
      const unsubscribeDevice = bleManager.onDeviceFound((device) => {
        setDevices((prev) => {
          const existingIndex = prev.findIndex((d) => d.id === device.id);
          let updatedDevices;

          if (existingIndex >= 0) {
            // Update existing device
            updatedDevices = [...prev];
            updatedDevices[existingIndex] = device;
          } else {
            // Add new device
            updatedDevices = [...prev, device];
          }

          // Sort by RSSI (strongest signal first - highest RSSI values)
          return updatedDevices.sort((a, b) => {
            const rssiA = a.rssi ?? -999;
            const rssiB = b.rssi ?? -999;
            return rssiB - rssiA; // Descending order (strongest first)
          });
        });
      });

      // Subscribe to characteristic value updates
      const unsubscribeCharUpdate = bleManager.onCharacteristicValueUpdate(
        (update: CharacteristicValueUpdate) => {
          const key = `${update.serviceUUID}-${update.characteristicUUID}`;
          setCharacteristicValues((prev) => {
            const newMap = new Map(prev);
            newMap.set(key, update.value);
            return newMap;
          });
        }
      );

      // Clean up
      return () => {
        unsubscribeState();
        unsubscribeDevice();
        unsubscribeCharUpdate();
        bleManager.destroy();
      };
    }
  }, [hasRequestedPermissions]);

  const requestPermissions = async () => {
    try {
      const result = await bleManager.requestPermissions();

      if (!result.granted) {
        Alert.alert(
          "Permissions Required",
          "Bluetooth permissions are required to use this app. Please grant permissions in the app settings if needed."
        );
      }

      setHasRequestedPermissions(true);
    } catch (error) {
      console.error("Permission request failed:", error);
      setHasRequestedPermissions(true);
    }
  };

  const startScan = async () => {
    try {
      setDevices([]);
      setIsScanning(true);
      await bleManager.startScan({
        timeout: 10000,
      });

      // Auto stop after timeout
      setTimeout(() => {
        setIsScanning(false);
      }, 10000);
    } catch (error) {
      setIsScanning(false);
      Alert.alert("Scan Failed", (error as Error).message);
    }
  };

  const stopScan = async () => {
    try {
      await bleManager.stopScan();
      setIsScanning(false);
    } catch (error) {
      console.error("Stop scan failed:", error);
    }
  };

  const connectToDevice = async (device: NativeDevice) => {
    try {
      setIsConnecting(true);

      // Stop scanning when connecting
      if (isScanning) {
        await stopScan();
      }

      await bleManager.connect(device.id, {
        timeout: 5000,
      });
      setConnectedDevice(device);
      setCurrentScreen("connected");
      setServices([]);
    } catch (error) {
      Alert.alert("Connection Failed", (error as Error).message);
    } finally {
      setIsConnecting(false);
    }
  };

  const disconnectDevice = async () => {
    if (connectedDevice) {
      try {
        await bleManager.disconnect(connectedDevice.id);
        setConnectedDevice(null);
        setCurrentScreen("scan");
        setServices([]);
      } catch (error) {
        console.error("Disconnect failed:", error);
      }
    }
  };

  const discoverServices = async () => {
    if (!connectedDevice) return;

    try {
      setIsDiscoveringServices(true);
      const discoveredServices = await bleManager.discoverServices(
        connectedDevice.id
      );
      setServices(discoveredServices as ServiceInfo[]);
    } catch (error) {
      Alert.alert("Service Discovery Failed", (error as Error).message);
    } finally {
      setIsDiscoveringServices(false);
    }
  };

  const readCharacteristic = async (serviceUUID: string, characteristicUUID: string) => {
    if (!connectedDevice) return;

    try {
      const value = await bleManager.readCharacteristic(
        connectedDevice.id,
        serviceUUID,
        characteristicUUID
      );
      
      const key = `${serviceUUID}-${characteristicUUID}`;
      setCharacteristicValues((prev) => {
        const newMap = new Map(prev);
        newMap.set(key, value);
        return newMap;
      });
      
      Alert.alert("Success", `Read value: [${value.join(", ")}]`);
    } catch (error) {
      Alert.alert("Error", `Failed to read characteristic: ${error}`);
    }
  };

  const writeCharacteristic = async (
    serviceUUID: string, 
    characteristicUUID: string,
    withResponse: boolean
  ) => {
    if (!connectedDevice || !writeValue) return;

    try {
      // Convert hex string to byte array
      const bytes = writeValue.match(/.{1,2}/g)?.map(byte => parseInt(byte, 16)) || [];
      
      await bleManager.writeCharacteristic(
        connectedDevice.id,
        serviceUUID,
        characteristicUUID,
        bytes,
        { withResponse }
      );
      
      Alert.alert("Success", `Wrote value to characteristic`);
    } catch (error) {
      Alert.alert("Error", `Failed to write characteristic: ${error}`);
    }
  };

  const subscribeToCharacteristic = async (serviceUUID: string, characteristicUUID: string) => {
    if (!connectedDevice) return;

    try {
      await bleManager.subscribeToCharacteristic(
        connectedDevice.id,
        serviceUUID,
        characteristicUUID
      );
      
      const key = `${serviceUUID}-${characteristicUUID}`;
      setSubscribedCharacteristics((prev) => {
        const newSet = new Set(prev);
        newSet.add(key);
        return newSet;
      });
      
      Alert.alert("Success", "Subscribed to characteristic notifications");
    } catch (error) {
      Alert.alert("Error", `Failed to subscribe: ${error}`);
    }
  };

  const unsubscribeFromCharacteristic = async (serviceUUID: string, characteristicUUID: string) => {
    if (!connectedDevice) return;

    try {
      await bleManager.unsubscribeFromCharacteristic(
        connectedDevice.id,
        serviceUUID,
        characteristicUUID
      );
      
      const key = `${serviceUUID}-${characteristicUUID}`;
      setSubscribedCharacteristics((prev) => {
        const newSet = new Set(prev);
        newSet.delete(key);
        return newSet;
      });
      
      Alert.alert("Success", "Unsubscribed from characteristic notifications");
    } catch (error) {
      Alert.alert("Error", `Failed to unsubscribe: ${error}`);
    }
  };

  const enableBluetooth = async () => {
    if (Platform.OS === "android") {
      try {
        await bleManager.enable();
      } catch (error) {
        console.error("Enable bluetooth failed:", error);
      }
    }
  };

  const renderCharacteristic = (char: CharacteristicInfo, serviceUUID: string, index: number) => {
    const enabledProperties = Object.entries(char.properties)
      .filter(([_, enabled]) => enabled)
      .map(([name, _]) => name);

    const key = `${serviceUUID}-${char.uuid}`;
    const currentValue = characteristicValues.get(key);
    const isSubscribed = subscribedCharacteristics.has(key);

    return (
      <View key={index} style={styles.characteristicContainer}>
        <Text style={styles.characteristicUuid}>
          Characteristic: {char.uuid}
        </Text>
        <View style={styles.propertiesContainer}>
          <Text style={styles.propertiesTitle}>Properties:</Text>
          <View style={styles.propertiesRow}>
            {enabledProperties.length > 0 ? (
              enabledProperties.map((prop) => (
                <Text key={prop} style={styles.property}>
                  {prop}
                </Text>
              ))
            ) : (
              <Text style={styles.property}>None</Text>
            )}
          </View>
        </View>
        
        {currentValue && (
          <View style={styles.valueContainer}>
            <Text style={styles.valueTitle}>Current Value:</Text>
            <Text style={styles.valueText}>[{currentValue.join(", ")}]</Text>
            <Text style={styles.valueHex}>
              Hex: {currentValue.map(b => b.toString(16).padStart(2, '0')).join(' ')}
            </Text>
          </View>
        )}

        <View style={styles.buttonContainer}>
          {char.properties.read && (
            <TouchableOpacity 
              style={styles.actionButton}
              onPress={() => readCharacteristic(serviceUUID, char.uuid)}
            >
              <Text style={styles.buttonText}>Read</Text>
            </TouchableOpacity>
          )}
          
          {(char.properties.write || char.properties.writeWithoutResponse) && (
            <View style={styles.writeContainer}>
              <TextInput
                style={styles.writeInput}
                placeholder="Enter hex (e.g., 01ff)"
                value={writeValue}
                onChangeText={setWriteValue}
                maxLength={20}
              />
              {char.properties.write && (
                <TouchableOpacity 
                  style={styles.actionButton}
                  onPress={() => writeCharacteristic(serviceUUID, char.uuid, true)}
                >
                  <Text style={styles.buttonText}>Write</Text>
                </TouchableOpacity>
              )}
              {char.properties.writeWithoutResponse && (
                <TouchableOpacity 
                  style={styles.actionButton}
                  onPress={() => writeCharacteristic(serviceUUID, char.uuid, false)}
                >
                  <Text style={styles.buttonText}>Write No Resp</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          
          {(char.properties.notify || char.properties.indicate) && (
            <TouchableOpacity 
              style={[styles.actionButton, isSubscribed && styles.activeButton]}
              onPress={() => 
                isSubscribed 
                  ? unsubscribeFromCharacteristic(serviceUUID, char.uuid)
                  : subscribeToCharacteristic(serviceUUID, char.uuid)
              }
            >
              <Text style={styles.buttonText}>
                {isSubscribed ? 'Unsubscribe' : 'Subscribe'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderService = (service: ServiceInfo, index: number) => {
    return (
      <View key={index} style={styles.serviceContainer}>
        <Text style={styles.serviceUuid}>Service: {service.uuid}</Text>
        <Text style={styles.serviceType}>
          {service.isPrimary ? "Primary" : "Secondary"}
        </Text>
        <Text style={styles.characteristicsCount}>
          {service.characteristics.length} characteristic(s)
        </Text>
        {service.characteristics.map((char, charIndex) =>
          renderCharacteristic(char, service.uuid, charIndex)
        )}
      </View>
    );
  };

  const renderWelcomeScreen = () => (
    <View style={styles.section}>
      <Text style={styles.welcomeTitle}>Welcome to Expo BLE</Text>
      <Text style={styles.welcomeText}>
        This app demonstrates Bluetooth Low Energy functionality using the
        expo-ble module.
        {"\n\n"}To get started, we need to request Bluetooth permissions.
      </Text>
      <Button
        title="Request Permissions & Start"
        onPress={requestPermissions}
      />
    </View>
  );

  const renderScanScreen = () => (
    <>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Bluetooth State</Text>
        <View style={styles.stateContainer}>
          <Text style={styles.stateText}>Status: {bleState}</Text>
          {bleState === BleState.PoweredOff && Platform.OS === "android" && (
            <Button title="Enable Bluetooth" onPress={enableBluetooth} />
          )}
          {bleState === BleState.Unauthorized && (
            <Button title="Request Permissions" onPress={requestPermissions} />
          )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Scanner</Text>
        <View style={styles.scannerControls}>
          <Button
            title={isScanning ? "Stop Scan" : "Start Scan"}
            onPress={isScanning ? stopScan : startScan}
            disabled={bleState !== BleState.PoweredOn}
          />
          {isScanning && <ActivityIndicator style={styles.spinner} />}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          Discovered Devices ({devices.length})
        </Text>
        {devices.length === 0 ? (
          <Text style={styles.emptyText}>
            No devices found. Start scanning to discover devices.
          </Text>
        ) : (
          devices.map((device) => (
            <TouchableOpacity
              key={device.id}
              style={styles.deviceItem}
              onPress={() => connectToDevice(device)}
              disabled={isConnecting}
            >
              <View style={styles.deviceInfo}>
                <Text style={styles.deviceName}>
                  {device.name || "Unknown Device"}
                </Text>
                <Text style={styles.deviceId}>{device.id}</Text>
                {device.rssi && (
                  <Text style={styles.rssi}>RSSI: {device.rssi} dBm</Text>
                )}
              </View>
              {isConnecting ? (
                <ActivityIndicator />
              ) : (
                <Button
                  title="Connect"
                  onPress={() => connectToDevice(device)}
                />
              )}
            </TouchableOpacity>
          ))
        )}
      </View>
    </>
  );

  const renderConnectedScreen = () => (
    <>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Connected Device</Text>
        {connectedDevice && (
          <View style={styles.connectedDeviceInfo}>
            <Text style={styles.deviceName}>
              {connectedDevice.name || "Unknown Device"}
            </Text>
            <Text style={styles.deviceId}>{connectedDevice.id}</Text>
            <View style={styles.actionButtons}>
              <Button
                title="Discover Services"
                onPress={discoverServices}
                disabled={isDiscoveringServices}
              />
              <View style={styles.buttonSpacer} />
              <Button
                title="Disconnect"
                onPress={disconnectDevice}
                color="#ff4444"
              />
            </View>
            {isDiscoveringServices && (
              <View style={styles.loadingContainer}>
                <ActivityIndicator />
                <Text style={styles.loadingText}>Discovering services...</Text>
              </View>
            )}
          </View>
        )}
      </View>

      {services.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Services ({services.length})</Text>
          <ScrollView style={styles.servicesScrollView}>
            {services.map((service, index) => renderService(service, index))}
          </ScrollView>
        </View>
      )}
    </>
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <ScrollView style={styles.scrollView}>
          <Text style={styles.header}>Expo BLE Example</Text>

          {!hasRequestedPermissions
            ? renderWelcomeScreen()
            : currentScreen === "scan"
              ? renderScanScreen()
              : renderConnectedScreen()}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = {
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  scrollView: {
    flex: 1,
  },
  header: {
    fontSize: 28,
    fontWeight: "bold" as const,
    textAlign: "center" as const,
    marginVertical: 20,
    color: "#333",
  },
  section: {
    backgroundColor: "#fff",
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 16,
    borderRadius: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600" as const,
    marginBottom: 12,
    color: "#333",
  },
  stateContainer: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "center" as const,
  },
  stateText: {
    fontSize: 16,
    color: "#666",
  },
  scannerControls: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  spinner: {
    marginLeft: 16,
  },
  deviceItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "center" as const,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    fontSize: 16,
    fontWeight: "500" as const,
    color: "#333",
  },
  deviceId: {
    fontSize: 14,
    color: "#666",
    marginTop: 2,
  },
  rssi: {
    fontSize: 12,
    color: "#999",
    marginTop: 4,
  },
  connectedDeviceInfo: {
    padding: 12,
    backgroundColor: "#e8f4f8",
    borderRadius: 4,
  },
  actionButtons: {
    flexDirection: "row" as const,
    marginTop: 12,
  },
  buttonSpacer: {
    width: 12,
  },
  loadingContainer: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    marginTop: 12,
  },
  loadingText: {
    marginLeft: 8,
    color: "#666",
  },
  emptyText: {
    textAlign: "center" as const,
    color: "#999",
    fontStyle: "italic" as const,
  },
  servicesScrollView: {
    maxHeight: 400,
  },
  serviceContainer: {
    backgroundColor: "#f9f9f9",
    padding: 12,
    marginBottom: 8,
    borderRadius: 4,
    borderLeftWidth: 3,
    borderLeftColor: "#4CAF50",
  },
  serviceUuid: {
    fontSize: 16,
    fontWeight: "600" as const,
    color: "#333",
    marginBottom: 4,
  },
  serviceType: {
    fontSize: 14,
    color: "#666",
    marginBottom: 4,
  },
  characteristicsCount: {
    fontSize: 12,
    color: "#999",
    marginBottom: 8,
  },
  characteristicContainer: {
    backgroundColor: "#fff",
    padding: 8,
    marginTop: 4,
    borderRadius: 4,
  },
  characteristicUuid: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: "#333",
    marginBottom: 4,
  },
  propertiesContainer: {
    marginTop: 4,
  },
  propertiesTitle: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: "#666",
    marginBottom: 4,
  },
  propertiesRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
  },
  property: {
    backgroundColor: "#e3f2fd",
    color: "#1976d2",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    fontSize: 10,
    marginRight: 4,
    marginBottom: 2,
  },
  welcomeTitle: {
    fontSize: 24,
    fontWeight: "bold" as const,
    textAlign: "center" as const,
    marginBottom: 16,
    color: "#333",
  },
  welcomeText: {
    fontSize: 16,
    lineHeight: 24,
    color: "#666",
    marginBottom: 24,
    textAlign: "center" as const,
  },
  valueContainer: {
    backgroundColor: "#f5f5f5",
    padding: 8,
    marginTop: 8,
    borderRadius: 4,
  },
  valueTitle: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: "#666",
    marginBottom: 4,
  },
  valueText: {
    fontSize: 14,
    fontFamily: "monospace",
    color: "#333",
    marginBottom: 2,
  },
  valueHex: {
    fontSize: 12,
    fontFamily: "monospace",
    color: "#666",
  },
  buttonContainer: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    marginTop: 8,
    gap: 8,
  },
  actionButton: {
    backgroundColor: "#2196F3",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    minWidth: 80,
  },
  activeButton: {
    backgroundColor: "#4CAF50",
  },
  buttonText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "500" as const,
    textAlign: "center" as const,
  },
  writeContainer: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    flex: 1,
  },
  writeInput: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
    fontFamily: "monospace",
    minWidth: 100,
    backgroundColor: "#fff",
  },
};
