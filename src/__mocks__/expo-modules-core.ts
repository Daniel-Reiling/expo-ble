/**
 * Mock for expo-modules-core module.
 */

export const Platform = {
  OS: 'ios' as 'ios' | 'android',
};

export class EventEmitter {
  private listeners: Map<string, Set<(...args: any[]) => void>> = new Map();

  addListener(eventName: string, listener: (...args: any[]) => void) {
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

  removeAllListeners(eventName?: string) {
    if (eventName) {
      this.listeners.delete(eventName);
    } else {
      this.listeners.clear();
    }
  }

  emit(eventName: string, ...args: any[]) {
    const eventListeners = this.listeners.get(eventName);
    if (eventListeners) {
      eventListeners.forEach((listener) => listener(...args));
    }
  }
}

export function requireNativeModule(_moduleName: string) {
  // This will be mocked per test
  return {};
}
