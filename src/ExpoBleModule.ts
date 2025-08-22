import { NativeModule, requireNativeModule } from 'expo';

import { ExpoBleModuleEvents } from './ExpoBle.types';

declare class ExpoBleModule extends NativeModule<ExpoBleModuleEvents> {
  PI: number;
  hello(): string;
  setValueAsync(value: string): Promise<void>;
}

// This call loads the native module object from the JSI.
export default requireNativeModule<ExpoBleModule>('ExpoBle');
