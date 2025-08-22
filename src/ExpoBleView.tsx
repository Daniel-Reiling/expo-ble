import { requireNativeView } from 'expo';
import * as React from 'react';

import { ExpoBleViewProps } from './ExpoBle.types';

const NativeView: React.ComponentType<ExpoBleViewProps> =
  requireNativeView('ExpoBle');

export default function ExpoBleView(props: ExpoBleViewProps) {
  return <NativeView {...props} />;
}
