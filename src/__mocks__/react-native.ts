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
