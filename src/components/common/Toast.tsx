import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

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
    switch (type) {
      case 'success':
        return {
          icon: 'check-circle-outline' as const,
          bgColor: '#064E3B',
          borderColor: '#10B981',
          iconColor: '#34D399',
        };
      case 'error':
        return {
          icon: 'alert-circle-outline' as const,
          bgColor: '#451A1A',
          borderColor: '#EF4444',
          iconColor: '#F87171',
        };
      case 'warning':
        return {
          icon: 'alert-outline' as const,
          bgColor: '#452A12',
          borderColor: '#F59E0B',
          iconColor: '#FBBF24',
        };
      case 'info':
      default:
        return {
          icon: 'information-outline' as const,
          bgColor: '#1E293B',
          borderColor: '#3B82F6',
          iconColor: '#60A5FA',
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
                  { backgroundColor: config.bgColor, borderColor: config.borderColor },
                ]}
              >
                <MaterialCommunityIcons
                  name={config.icon}
                  size={20}
                  color={config.iconColor}
                  style={styles.icon}
                />
                <Text style={styles.toastText} numberOfLines={2}>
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
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  icon: {
    marginRight: 10,
  },
  toastText: {
    color: '#F9FAFB',
    fontSize: 14,
    fontWeight: '500',
    flexShrink: 1,
  },
});
