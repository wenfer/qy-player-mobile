import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { debugLogger } from '../../services/diagnostics/debug-logger';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

export interface DebugLogModalProps {
  visible: boolean;
  onClose: () => void;
  onLogsCleared?: () => void;
}

export const DebugLogModal: React.FC<DebugLogModalProps> = ({
  visible,
  onClose,
  onLogsCleared,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError, showInfo } = useToast();

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [reportText, setReportText] = useState('');
  const [lineCount, setLineCount] = useState(0);
  const [hasCrash, setHasCrash] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await debugLogger.buildDebugReport();
      setReportText(res.report);
      setLineCount(res.lineCount);
      setHasCrash(res.hasCrashLogs);
    } catch {
      showError('读取调试日志失败');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    debugLogger
      .buildDebugReport()
      .then((res) => {
        if (!active) return;
        setReportText(res.report);
        setLineCount(res.lineCount);
        setHasCrash(res.hasCrashLogs);
      })
      .catch(() => {
        if (active) showError('读取调试日志失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, showError]);

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await debugLogger.exportDebugLogs();
      if (res.shared) {
        showSuccess('调试日志已调起分享导出');
      } else if (res.filePath) {
        showInfo('已生成本地日志文件');
      } else {
        showError('未能调起系统分享');
      }
    } catch {
      showError('导出调试日志失败');
    } finally {
      setExporting(false);
    }
  };

  const handleClear = () => {
    Alert.alert('清空调试日志', '确定清空已记录的运行日志和崩溃记录吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确定清空',
        style: 'destructive',
        onPress: async () => {
          await debugLogger.clearAllLogs();
          onLogsCleared?.();
          showInfo('已清空调试日志');
          await loadReport();
        },
      },
    ]);
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <MaterialCommunityIcons name="bug-outline" size={22} color={colors.primary} />
            <View style={styles.headerTextWrap}>
              <Text style={styles.headerTitle}>调试日志预览</Text>
              <Text style={styles.headerSub}>
                共 {lineCount} 行 · 已自动脱敏{hasCrash ? ' · 含崩溃堆栈' : ''}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <MaterialCommunityIcons name="close" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <View style={styles.actionBar}>
          <TouchableOpacity
            style={[styles.primaryBtn, exporting && styles.disabledBtn]}
            onPress={handleExport}
            disabled={exporting || loading}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="export-variant" size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>
              {exporting ? '导出中...' : '导出 / 分享'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => void loadReport()}
            disabled={loading}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="refresh" size={16} color={colors.textPrimary} />
            <Text style={styles.secondaryBtnText}>刷新</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dangerBtn}
            onPress={handleClear}
            disabled={loading}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="trash-can-outline" size={16} color="#EF4444" />
            <Text style={styles.dangerBtnText}>清空</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>正在收集运行日志与诊断信息...</Text>
          </View>
        ) : (
          <ScrollView
            style={styles.logScroll}
            contentContainerStyle={styles.logScrollContent}
            showsVerticalScrollIndicator
          >
            <Text selectable style={styles.logText}>
              {reportText}
            </Text>
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: 12,
    },
    headerTextWrap: {
      marginLeft: 10,
      flex: 1,
    },
    headerTitle: {
      color: colors.textPrimary,
      fontSize: 17,
      fontWeight: '700',
    },
    headerSub: {
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    closeBtn: {
      padding: 6,
    },
    actionBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      gap: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 10,
      gap: 6,
    },
    disabledBtn: {
      opacity: 0.6,
    },
    primaryBtnText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '600',
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      gap: 5,
    },
    secondaryBtnText: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '500',
    },
    dangerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(239, 68, 68, 0.08)',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      gap: 5,
      marginLeft: 'auto',
    },
    dangerBtnText: {
      color: '#EF4444',
      fontSize: 13,
      fontWeight: '600',
    },
    loadingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    loadingText: {
      color: colors.textSecondary,
      fontSize: 13,
    },
    logScroll: {
      flex: 1,
    },
    logScrollContent: {
      padding: 14,
    },
    logText: {
      color: colors.textPrimary,
      fontSize: 11.5,
      lineHeight: 17,
      fontFamily: Platform.select({
        ios: 'Menlo',
        android: 'monospace',
        default: 'monospace',
      }),
    },
  });
