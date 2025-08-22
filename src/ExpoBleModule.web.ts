import { registerWebModule, NativeModule } from 'expo';

import { ExpoBleModuleEvents } from './ExpoBle.types';

class ExpoBleModule extends NativeModule<ExpoBleModuleEvents> {
  PI = Math.PI;
  async setValueAsync(value: string): Promise<void> {
    this.emit('onChange', { value });
  }
  hello() {
    return 'Hello world! 👋';
  }
}

export default registerWebModule(ExpoBleModule, 'ExpoBleModule');
