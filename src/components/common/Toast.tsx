import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../theme';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastOptions {
  type?: ToastType;
  duration?: number;
}

interface ToastContextValue {
  showToast: (message: string, options?: ToastOptions) => void;
  showError: (message: string) => void;
  showSuccess: (message: string) => void;
  showInfo: (message: string) => void;
  showWarning: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const topOffset = Math.max((insets?.top ?? 0) + 8, 54);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    type: ToastType;
  } | null>(null);

  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [translateYAnim] = useState(() => new Animated.Value(-20));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideToast = useCallback(() => {
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(translateYAnim, {
        toValue: -20,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setToast(null);
    });
  }, [opacityAnim, translateYAnim]);

  const showToast = useCallback(
    (message: string, options?: ToastOptions) => {
      const type = options?.type || 'info';
      const duration = options?.duration || 3200;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      setToast({ id: Date.now(), message, type });

      Animated.parallel([
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.spring(translateYAnim, {
          toValue: 0,
          friction: 8,
          useNativeDriver: true,
        }),
      ]).start();

      timerRef.current = setTimeout(() => {
        hideToast();
      }, duration);
    },
    [hideToast, opacityAnim, translateYAnim]
  );

  const showError = useCallback((msg: string) => showToast(msg, { type: 'error' }), [showToast]);
  const showSuccess = useCallback((msg: string) => showToast(msg, { type: 'success' }), [showToast]);
  const showInfo = useCallback((msg: string) => showToast(msg, { type: 'info' }), [showToast]);
  const showWarning = useCallback((msg: string) => showToast(msg, { type: 'warning' }), [showToast]);

  const getToastConfig = (type: ToastType) => {
    const bgColor = isDark ? colors.surface : colors.surfaceGlass;
    switch (type) {
      case 'success':
        return {
          icon: 'check-circle-outline' as const,
          bgColor,
          borderColor: isDark ? 'rgba(48, 209, 88, 0.35)' : 'rgba(52, 199, 89, 0.35)',
          iconColor: colors.success,
        };
      case 'error':
        return {
          icon: 'alert-circle-outline' as const,
          bgColor,
          borderColor: isDark ? 'rgba(255, 69, 58, 0.35)' : 'rgba(255, 59, 48, 0.35)',
          iconColor: colors.error,
        };
      case 'warning':
        return {
          icon: 'alert-outline' as const,
          bgColor,
          borderColor: isDark ? 'rgba(255, 159, 10, 0.35)' : 'rgba(255, 149, 0, 0.35)',
          iconColor: colors.warning,
        };
      case 'info':
      default:
        return {
          icon: 'information-outline' as const,
          bgColor,
          borderColor: colors.borderOpaque,
          iconColor: colors.primary,
        };
    }
  };

  return (
    <ToastContext.Provider
      value={{ showToast, showError, showSuccess, showInfo, showWarning }}
    >
      {children}
      {toast && (
        <Animated.View
          style={[
            styles.toastContainer,
            {
              top: topOffset,
              opacity: opacityAnim,
              transform: [{ translateY: translateYAnim }],
            },
          ]}
        >
          {(() => {
            const config = getToastConfig(toast.type);
            return (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={hideToast}
                style={[
                  styles.toastBox,
                  {
                    backgroundColor: config.bgColor,
                    borderColor: config.borderColor,
                    shadowOpacity: isDark ? 0.4 : 0.14,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={config.icon}
                  size={20}
                  color={config.iconColor}
                  style={styles.icon}
                />
                <Text style={[styles.toastText, { color: colors.textPrimary }]} numberOfLines={2}>
                  {toast.message}
                </Text>
              </TouchableOpacity>
            );
          })()}
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextValue => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

const styles = StyleSheet.create({
  toastContainer: {
    position: 'absolute',
    top: 54,
    left: 20,
    right: 20,
    zIndex: 9999,
    alignItems: 'center',
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    maxWidth: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  icon: {
    marginRight: 8,
  },
  toastText: {
    color: '#eef0f5',
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
});
