module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          strict: true,
          types: ['jest', 'node'],
          jsx: 'react-jsx',
        },
      },
    ],
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^react-native$': '<rootDir>/src/__mocks__/react-native.ts',
    '^expo-file-system$': '<rootDir>/src/__mocks__/expo-file-system.ts',
    '^expo-file-system/(.*)$': '<rootDir>/src/__mocks__/expo-file-system.ts',
    '^expo-document-picker$': '<rootDir>/src/__mocks__/expo-document-picker.ts',
    '^expo-media-library$': '<rootDir>/src/__mocks__/expo-media-library.ts',
    '^expo-media-library/(.*)$': '<rootDir>/src/__mocks__/expo-media-library.ts',
    '\\.(png|jpg|jpeg|webp|svg)$': '<rootDir>/src/__mocks__/asset-mock.ts',
    '^react-native-webview$': '<rootDir>/src/__mocks__/react-native-webview.ts',
    '^@preeternal/react-native-cookie-manager$': '<rootDir>/src/__mocks__/cookie-manager.ts',
  },
};
