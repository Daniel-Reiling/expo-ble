import * as React from 'react';

import { ExpoBleViewProps } from './ExpoBle.types';

export default function ExpoBleView(props: ExpoBleViewProps) {
  return (
    <div>
      <iframe
        style={{ flex: 1 }}
        src={props.url}
        onLoad={() => props.onLoad({ nativeEvent: { url: props.url } })}
      />
    </div>
  );
}
