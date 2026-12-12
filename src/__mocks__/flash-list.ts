import React from 'react';
import { FlatList } from 'react-native';

export const FlashList = React.forwardRef<unknown, Record<string, unknown>>((props, ref) =>
  React.createElement(FlatList as unknown as React.ComponentType<Record<string, unknown>>, {
    ...props,
    ref,
  })
);
FlashList.displayName = 'FlashList';
