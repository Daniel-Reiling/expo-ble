import { BleManager } from './BleManager';

const bleManager = BleManager.getInstance();

export { 
  BleManager,
  bleManager
};

export * from './ExpoBle.types';

export default bleManager;