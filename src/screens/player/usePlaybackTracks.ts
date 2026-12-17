import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { OnLoadData } from 'react-native-video';
import { JellyfinClient, JellyfinItem } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { SubtitleTrackOption } from '../../components/player/PlayerControls';
import {
  extractSubtitlesFromMediaItem,
  mergeTextTracks,
} from '../../services/playback/subtitle-helper';
import {
  AudioTrackOption,
  extractAudioTracksFromMediaItem,
} from '../../services/playback/audio-helper';
import {
  resolveSmartAudioTrack,
  resolveSmartSubtitleTrack,
} from '../../services/playback/track-matcher';
import { useTrackMemoryStore } from '../../services/storage/track-memory-store';
import { useSubtitleSettingsStore } from '../../services/storage/subtitle-settings';
import { useAudioSettingsStore } from '../../services/storage/audio-settings';
import { parseSubtitleCues, SubtitleCue } from '../../services/playback/srt-parser';
import {
  pickLocalSubtitleFile,
  readLocalSubtitleContent,
} from '../../services/playback/local-subtitle-helper';
import { guardProFeature } from '../../stores/license-store';

function isSameOrigin(targetUrl: string, baseUrl?: string): boolean {
  if (!baseUrl) return false;
  try {
    return new URL(targetUrl).origin.toLowerCase() === new URL(baseUrl).origin.toLowerCase();
  } catch {
    return false;
  }
}

export interface UsePlaybackTracksParams {
  item: JellyfinItem | UnifiedMediaItem;
  itemId: string;
  seriesKey?: string;
  client: JellyfinClient | null;
  effectiveMediaSourceId: string;
  customHeaders?: Record<string, string>;
  currentTimeRef: React.MutableRefObject<number>;
  onPrepareReloadResume: (resumeAtSeconds: number) => void;
  showInfo: (msg: string) => void;
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
}

/**
 * Manages subtitle, audio, dual-subtitle, and track-memory selection for VideoPlayerScreen.
 */
export function usePlaybackTracks({
  item,
  itemId,
  seriesKey,
  client,
  effectiveMediaSourceId,
  customHeaders,
  showInfo,
  showSuccess,
  showError,
}: UsePlaybackTracksParams) {
  const {
    autoLoadSubtitles,
    preferChinese,
    preferBilingual,
    fontSize: subtitleFontSize,
    bottomPadding: subtitleBottomPadding,
    opacity: subtitleOpacity,
    backgroundStyle: subtitleBackgroundStyle,
    subtitlesFollowVideo,
  } = useSubtitleSettingsStore();

  const subtitleSettings = useMemo(
    () => ({ autoLoadSubtitles, preferChinese, preferBilingual }),
    [autoLoadSubtitles, preferChinese, preferBilingual]
  );

  const subtitleStyle = useMemo(
    () => ({
      fontSize: subtitleFontSize,
      paddingBottom: subtitleBottomPadding,
      opacity: subtitleOpacity,
      subtitlesFollowVideo,
    }),
    [subtitleFontSize, subtitleBottomPadding, subtitleOpacity, subtitlesFollowVideo]
  );

  const itemSubtitles: SubtitleTrackOption[] = useMemo(
    () => extractSubtitlesFromMediaItem(item),
    [item]
  );
  const [dynamicTextTracks, setDynamicTextTracks] = useState<SubtitleTrackOption[]>([]);

  const subtitles: SubtitleTrackOption[] = useMemo(
    () => (dynamicTextTracks.length > 0 ? dynamicTextTracks : itemSubtitles),
    [dynamicTextTracks, itemSubtitles]
  );
  const subtitlesRef = useRef<SubtitleTrackOption[]>(subtitles);
  useEffect(() => {
    subtitlesRef.current = subtitles;
  }, [subtitles]);

  const userSelectedSubtitleRef = useRef(false);
  const lastItemIdRef = useRef(itemId);

  const [selectedSubtitleIndex, setSelectedSubtitleIndex] = useState<number>(() => {
    const seriesPref = seriesKey
      ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
      : undefined;
    return resolveSmartSubtitleTrack(itemSubtitles, {
      seriesPref,
      subtitleSettings,
    });
  });

  const handleSelectSubtitle = useCallback(
    (index: number) => {
      userSelectedSubtitleRef.current = true;
      setSelectedSubtitleIndex(index);
      if (seriesKey) {
        if (index < 0) {
          useTrackMemoryStore.getState().saveSeriesSubtitlePreference(seriesKey, {
            isDisabled: true,
          });
        } else {
          const selectedTrack = subtitles.find((t) => t.index === index);
          if (selectedTrack) {
            useTrackMemoryStore.getState().saveSeriesSubtitlePreference(seriesKey, {
              language: selectedTrack.language,
              title: selectedTrack.title,
              isDisabled: false,
            });
          }
        }
      }
    },
    [seriesKey, subtitles]
  );

  const itemAudioTracks: AudioTrackOption[] = useMemo(
    () => extractAudioTracksFromMediaItem(item),
    [item]
  );
  const [dynamicAudioTracks, setDynamicAudioTracks] = useState<AudioTrackOption[]>([]);
  const audioTracks: AudioTrackOption[] = useMemo(
    () => (dynamicAudioTracks.length > 0 ? dynamicAudioTracks : itemAudioTracks),
    [dynamicAudioTracks, itemAudioTracks]
  );

  const [selectedAudioTrackIndex, setSelectedAudioTrackIndex] = useState<number>(() => {
    const seriesPref = seriesKey
      ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
      : undefined;
    const { preferAudioLanguage } = useAudioSettingsStore.getState();
    return resolveSmartAudioTrack(itemAudioTracks, {
      seriesPref,
      globalPref: preferAudioLanguage,
    });
  });

  const handleSelectAudioTrack = useCallback(
    (index: number) => {
      setSelectedAudioTrackIndex(index);
      showInfo('已切换音轨');
      if (seriesKey) {
        const selectedTrack = audioTracks.find((t) => t.index === index);
        if (selectedTrack) {
          useTrackMemoryStore.getState().saveSeriesAudioPreference(seriesKey, {
            language: selectedTrack.language,
            title: selectedTrack.title,
          });
        }
      }
    },
    [showInfo, seriesKey, audioTracks]
  );

  const [subtitleDelay, setSubtitleDelay] = useState(0);
  const handleAdjustSubtitleDelay = useCallback(
    (delta: number) => {
      setSubtitleDelay((prev) => {
        const next = Math.round((prev + delta) * 10) / 10;
        showInfo(`字幕同步: ${next > 0 ? '+' : ''}${next.toFixed(1)}s`);
        return next;
      });
    },
    [showInfo]
  );

  const [selectedSecondarySubtitleIndex, setSelectedSecondarySubtitleIndex] = useState<number>(-1);
  const [secondarySubtitleCues, setSecondarySubtitleCues] = useState<SubtitleCue[]>([]);
  const [secondarySubtitleLabel, setSecondarySubtitleLabel] = useState<string | undefined>(undefined);

  // Primary Subtitle Overlay fallback (external / local / undetected server text tracks)
  const [engineReportedForItemId, setEngineReportedForItemId] = useState<string | null>(null);
  const [primaryCueState, setPrimaryCueState] = useState<{ key: string; cues: SubtitleCue[] }>({
    key: '',
    cues: [],
  });
  const primarySubtitleReqIdRef = useRef(0);

  const selectedSubtitleTrack = useMemo(
    () => (selectedSubtitleIndex >= 0 ? subtitles.find((t) => t.index === selectedSubtitleIndex) : undefined),
    [subtitles, selectedSubtitleIndex]
  );

  const primaryTrackLoadKey = useMemo(() => {
    if (
      selectedSubtitleIndex < 0 ||
      !selectedSubtitleTrack ||
      selectedSubtitleTrack.nativeIndex !== undefined
    ) {
      return null;
    }

    const isExplicitExternal = Boolean(
      selectedSubtitleTrack.externalUri ||
        selectedSubtitleTrack.externalUrl ||
        selectedSubtitleTrack.isExternal
    );
    if (!isExplicitExternal && engineReportedForItemId !== itemId) {
      return null;
    }

    const codec = (selectedSubtitleTrack.codec || '').toLowerCase();
    const isImageSubtitle = ['pgssub', 'dvdsub', 'dvbsub', 'vobsub', 'hdmv_pgs_subtitle'].includes(
      codec
    );
    if (isImageSubtitle && !selectedSubtitleTrack.externalUri && !selectedSubtitleTrack.externalUrl) {
      return null;
    }

    return `${itemId}:${selectedSubtitleTrack.index}:${selectedSubtitleTrack.externalUri || selectedSubtitleTrack.externalUrl || selectedSubtitleTrack.streamIndex || ''}`;
  }, [engineReportedForItemId, itemId, selectedSubtitleIndex, selectedSubtitleTrack]);

  const primarySubtitleCues =
    primaryTrackLoadKey && primaryCueState.key === primaryTrackLoadKey ? primaryCueState.cues : [];

  useEffect(() => {
    const reqId = ++primarySubtitleReqIdRef.current;
    if (!primaryTrackLoadKey || !selectedSubtitleTrack) {
      return;
    }

    const loadPrimarySubtitle = async () => {
      try {
        let rawText = '';
        let formatHint = selectedSubtitleTrack.codec || 'srt';

        if (selectedSubtitleTrack.externalUri) {
          rawText = await readLocalSubtitleContent(selectedSubtitleTrack.externalUri);
          formatHint = selectedSubtitleTrack.title || 'srt';
        } else if (selectedSubtitleTrack.externalUrl) {
          const url = selectedSubtitleTrack.externalUrl.startsWith('http')
            ? selectedSubtitleTrack.externalUrl
            : client?.baseUrl
              ? `${client.baseUrl}${selectedSubtitleTrack.externalUrl.startsWith('/') ? '' : '/'}${selectedSubtitleTrack.externalUrl}`
              : selectedSubtitleTrack.externalUrl;
          const headers: Record<string, string> = {
            ...(customHeaders || {}),
            ...(client?.accessToken && isSameOrigin(url, client.baseUrl)
              ? { 'X-Emby-Token': client.accessToken }
              : {}),
          };
          const resp = await fetch(url, {
            headers: Object.keys(headers).length > 0 ? headers : undefined,
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          rawText = await resp.text();
          formatHint = selectedSubtitleTrack.codec || url;
        } else if (selectedSubtitleTrack.streamIndex !== undefined && client) {
          const subUrl = client.getSubtitleStreamUrl(
            itemId,
            effectiveMediaSourceId,
            selectedSubtitleTrack.streamIndex,
            'srt'
          );
          const resp = await fetch(subUrl, {
            headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          rawText = await resp.text();
          formatHint = 'srt';
        }

        if (reqId !== primarySubtitleReqIdRef.current) return;
        if (!rawText) {
          setPrimaryCueState({ key: primaryTrackLoadKey, cues: [] });
          return;
        }
        const parsed = parseSubtitleCues(rawText, formatHint);
        if (reqId !== primarySubtitleReqIdRef.current) return;
        setPrimaryCueState({ key: primaryTrackLoadKey, cues: parsed });
      } catch {
        if (reqId === primarySubtitleReqIdRef.current) {
          setPrimaryCueState({ key: primaryTrackLoadKey, cues: [] });
        }
      }
    };

    void loadPrimarySubtitle();
  }, [
    primaryTrackLoadKey,
    selectedSubtitleTrack,
    client,
    itemId,
    effectiveMediaSourceId,
    customHeaders,
  ]);

  // Re-resolve default subtitle & audio track when active media item changes (e.g. next episode)
  useEffect(() => {
    if (lastItemIdRef.current !== itemId) {
      lastItemIdRef.current = itemId;
      userSelectedSubtitleRef.current = false;
      primarySubtitleReqIdRef.current += 1;
      setDynamicTextTracks([]);
      setDynamicAudioTracks([]);
      setSubtitleDelay(0);
      setSelectedSecondarySubtitleIndex(-1);
      setSecondarySubtitleCues([]);
      setSecondarySubtitleLabel(undefined);

      const seriesPref = seriesKey
        ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
        : undefined;
      const { preferAudioLanguage } = useAudioSettingsStore.getState();

      setSelectedSubtitleIndex(
        resolveSmartSubtitleTrack(itemSubtitles, {
          seriesPref,
          subtitleSettings,
        })
      );
      setSelectedAudioTrackIndex(
        resolveSmartAudioTrack(itemAudioTracks, {
          seriesPref,
          globalPref: preferAudioLanguage,
        })
      );
    }
  }, [itemId, itemSubtitles, subtitleSettings, itemAudioTracks, seriesKey]);

  // All external/local subtitles are rendered via DualSubtitleOverlay (primary) without reloading <Video>
  const externalTextTracks = undefined;

  const syncEngineTextTracks = useCallback(
    (detected?: { index?: number; title?: string; language?: string; selected?: boolean }[]) => {
      setEngineReportedForItemId(itemId);
      if (!detected || detected.length === 0) return;
      const baseTracks = subtitlesRef.current.length > 0 ? subtitlesRef.current : itemSubtitles;
      const merged = mergeTextTracks(detected, baseTracks);
      setDynamicTextTracks(merged);
      if (!userSelectedSubtitleRef.current) {
        const seriesPref = seriesKey
          ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
          : undefined;
        const bestIdx = resolveSmartSubtitleTrack(merged, {
          seriesPref,
          subtitleSettings,
        });
        if (bestIdx >= 0) {
          setSelectedSubtitleIndex(bestIdx);
        }
      }
    },
    [itemId, itemSubtitles, seriesKey, subtitleSettings]
  );

  const syncEngineTracksOnLoad = useCallback(
    (data: OnLoadData) => {
      setEngineReportedForItemId(itemId);
      if (data.textTracks && data.textTracks.length > 0) {
        syncEngineTextTracks(data.textTracks);
      }

      if (data.audioTracks && data.audioTracks.length > 0) {
        const dynamicAudios: AudioTrackOption[] = data.audioTracks.map((t) => ({
          index: t.index,
          title: t.title || t.language || `音频轨 #${t.index + 1}`,
          language: t.language,
          codec: t.type,
        }));
        setDynamicAudioTracks(dynamicAudios);

        const seriesPref = seriesKey
          ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
          : undefined;
        const { preferAudioLanguage } = useAudioSettingsStore.getState();
        const bestAudioIdx = resolveSmartAudioTrack(dynamicAudios, {
          seriesPref,
          globalPref: preferAudioLanguage,
        });
        if (bestAudioIdx >= 0) {
          setSelectedAudioTrackIndex(bestAudioIdx);
        }
      }
    },
    [itemId, syncEngineTextTracks, seriesKey]
  );

  const handleApplyOnlineSubtitle = useCallback(
    (track: SubtitleTrackOption) => {
      const base = subtitlesRef.current;
      const existing = base.find(
        (t) =>
          t.index === track.index ||
          (track.externalUri && t.externalUri === track.externalUri)
      );
      if (existing) {
        setSelectedSubtitleIndex(existing.index);
        userSelectedSubtitleRef.current = true;
        return;
      }

      const nextIndex = base.reduce((max, t) => Math.max(max, t.index), -1) + 1;
      const resolvedIndex = track.index === 999 ? nextIndex : track.index;
      setDynamicTextTracks([...base, { ...track, index: resolvedIndex }]);
      setSelectedSubtitleIndex(resolvedIndex);
      userSelectedSubtitleRef.current = true;
    },
    []
  );

  const handleImportLocalSubtitle = useCallback(async () => {
    try {
      const file = await pickLocalSubtitleFile();
      if (!file) return;
      const base = subtitlesRef.current;
      const newIndex = base.reduce((max, t) => Math.max(max, t.index), -1) + 1;
      const newOption: SubtitleTrackOption = {
        index: newIndex,
        title: `[本地] ${file.name}`,
        language: 'chi',
        isDefault: false,
        isForced: false,
        externalUri: file.uri,
        mimeType: file.type,
      };
      setDynamicTextTracks([...base, newOption]);
      setSelectedSubtitleIndex(newIndex);
      userSelectedSubtitleRef.current = true;
      showSuccess(`已载入本地字幕: ${file.name}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '选择字幕失败';
      showError(msg);
    }
  }, [showError, showSuccess]);

  const handleSelectSecondarySubtitle = useCallback(
    async (index: number) => {
      if (index < 0) {
        setSelectedSecondarySubtitleIndex(-1);
        setSecondarySubtitleCues([]);
        setSecondarySubtitleLabel(undefined);
        showInfo('已关闭双语副字幕');
        return;
      }
      if (!guardProFeature('dual-subtitles')) return;

      const targetTrack = subtitles.find((t) => t.index === index);
      if (!targetTrack || targetTrack.streamIndex === undefined || !client) {
        showError('该字幕轨不支持提取，请导入本地文件');
        return;
      }

      try {
        const subUrl = client.getSubtitleStreamUrl(
          itemId,
          effectiveMediaSourceId,
          targetTrack.streamIndex,
          'srt'
        );
        const resp = await fetch(subUrl, {
          headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const rawText = await resp.text();
        let parsedCues = parseSubtitleCues(rawText, 'srt');
        if (parsedCues.length === 0 && targetTrack.codec) {
          parsedCues = parseSubtitleCues(rawText, targetTrack.codec);
        }
        if (parsedCues.length === 0) {
          showError('未能解析字幕文本（可能为图形字幕）');
          return;
        }
        setSelectedSecondarySubtitleIndex(index);
        setSecondarySubtitleCues(parsedCues);
        setSecondarySubtitleLabel(
          targetTrack.title || targetTrack.language || `字幕轨 #${index + 1}`
        );
        showSuccess(`已开启双语副字幕: ${targetTrack.title} (${parsedCues.length} 条)`);
      } catch {
        showError('加载服务器副字幕文本失败');
      }
    },
    [subtitles, client, itemId, effectiveMediaSourceId, showError, showInfo, showSuccess]
  );

  const handleImportLocalSecondarySubtitle = useCallback(async () => {
    if (!guardProFeature('dual-subtitles')) return;
    try {
      const file = await pickLocalSubtitleFile();
      if (!file) return;
      const content = await readLocalSubtitleContent(file.uri);
      const parsedCues = parseSubtitleCues(content, file.name);
      if (parsedCues.length === 0) {
        showError('未能从本地字幕文件中解析出有效时间轴对白');
        return;
      }
      setSelectedSecondarySubtitleIndex(9999);
      setSecondarySubtitleCues(parsedCues);
      setSecondarySubtitleLabel(`[本地] ${file.name}`);
      showSuccess(`已开启双语副字幕: ${file.name} (${parsedCues.length} 条)`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '载入副字幕失败';
      showError(msg);
    }
  }, [showError, showSuccess]);

  return {
    subtitleStyle,
    subtitleFontSize,
    subtitleBottomPadding,
    subtitleOpacity,
    subtitleBackgroundStyle,
    subtitles,
    selectedSubtitleIndex,
    selectedSubtitleTrack,
    primarySubtitleCues,
    handleSelectSubtitle,
    externalTextTracks,
    subtitleDelay,
    setSubtitleDelay,
    handleAdjustSubtitleDelay,
    audioTracks,
    selectedAudioTrackIndex,
    handleSelectAudioTrack,
    selectedSecondarySubtitleIndex,
    secondarySubtitleCues,
    secondarySubtitleLabel,
    syncEngineTracksOnLoad,
    syncEngineTextTracks,
    handleApplyOnlineSubtitle,
    handleImportLocalSubtitle,
    handleSelectSecondarySubtitle,
    handleImportLocalSecondarySubtitle,
  };
}
