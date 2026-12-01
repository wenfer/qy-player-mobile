export const Platform = {
  OS: 'android',
  Version: 33,
  select: <T>(objs: Record<string, T>): T => {
    return (objs.android ?? objs.default) as T;
  },
};

export const StyleSheet = {
  create: <T extends Record<string, unknown>>(styles: T): T => styles,
  absoluteFill: {},
  absoluteFillObject: {},
};

export const View = 'View';
export const Text = 'Text';
export const TouchableOpacity = 'TouchableOpacity';
export const FlatList = 'FlatList';
export const ScrollView = 'ScrollView';
export const ActivityIndicator = 'ActivityIndicator';
export const StatusBar = 'StatusBar';
export const useWindowDimensions = () => ({ width: 390, height: 844 });
export const Dimensions = {
  get: () => ({ width: 390, height: 844 }),
};

export const Linking = {
  openURL: jest.fn().mockResolvedValue(true),
  canOpenURL: jest.fn().mockResolvedValue(true),
  addEventListener: jest.fn(),
  removeEventListener: jest.fn(),
};

export const Switch = 'Switch';
export const TextInput = 'TextInput';
export const Alert = {
  alert: jest.fn(),
};

export const Share = {
  share: jest.fn().mockResolvedValue({ action: 'sharedAction' }),
};

export const PanResponder = {
  create: jest.fn(() => ({ panHandlers: {} })),
};

export const NativeModules: Record<string, unknown> = {};
