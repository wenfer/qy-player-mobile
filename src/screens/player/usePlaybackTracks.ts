import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ISO639_1, OnLoadData, TextTrackType } from 'react-native-video';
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

function toIso639_1(lang?: string): ISO639_1 {
  const normalized = (lang || '').toLowerCase().trim();
  if (
    !normalized ||
    normalized.startsWith('zh') ||
    ['chi', 'zho', 'chs', 'cht', 'cmn'].includes(normalized)
  ) {
    return 'zh';
  }
  if (normalized.startsWith('en') || normalized === 'eng') return 'en';
  if (normalized.startsWith('ja') || normalized === 'jpn') return 'ja';
  if (normalized.startsWith('ko') || normalized === 'kor') return 'ko';
  if (normalized.startsWith('fr') || ['fre', 'fra'].includes(normalized)) return 'fr';
  if (normalized.startsWith('de') || ['ger', 'deu'].includes(normalized)) return 'de';
  if (normalized.startsWith('es') || normalized === 'spa') return 'es';
  if (normalized.startsWith('ru') || normalized === 'rus') return 'ru';
  return 'zh';
}

export interface UsePlaybackTracksParams {
  item: JellyfinItem | UnifiedMediaItem;
  itemId: string;
  seriesKey?: string;
  client: JellyfinClient | null;
  effectiveMediaSourceId: string;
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
  currentTimeRef,
  onPrepareReloadResume,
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

  // Re-resolve default subtitle & audio track when active media item changes (e.g. next episode)
  useEffect(() => {
    if (lastItemIdRef.current !== itemId) {
      lastItemIdRef.current = itemId;
      userSelectedSubtitleRef.current = false;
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

  const externalTextTracks = useMemo(() => {
    const ext = subtitles
      .filter((t) => Boolean(t.externalUri))
      .map((t) => ({
        title: t.title,
        language: toIso639_1(t.language),
        type: t.mimeType === 'text/vtt' ? TextTrackType.VTT : TextTrackType.SUBRIP,
        uri: t.externalUri!,
      }));
    return ext.length > 0 ? ext : undefined;
  }, [subtitles]);

  const syncEngineTracksOnLoad = useCallback(
    (data: OnLoadData) => {
      if (data.textTracks && data.textTracks.length > 0) {
        const baseTracks = subtitlesRef.current.length > 0 ? subtitlesRef.current : itemSubtitles;
        const merged = mergeTextTracks(data.textTracks, baseTracks);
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
    [itemSubtitles, seriesKey, subtitleSettings]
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

      if (track.externalUri && currentTimeRef.current > 0) {
        onPrepareReloadResume(Math.max(0, currentTimeRef.current));
      }
      const resolvedIndex = track.index === 999 ? base.length : track.index;
      setDynamicTextTracks([...base, { ...track, index: resolvedIndex }]);
      setSelectedSubtitleIndex(resolvedIndex);
      userSelectedSubtitleRef.current = true;
    },
    [currentTimeRef, onPrepareReloadResume]
  );

  const handleImportLocalSubtitle = useCallback(async () => {
    try {
      const file = await pickLocalSubtitleFile();
      if (!file) return;
      if (currentTimeRef.current > 0) {
        onPrepareReloadResume(Math.max(0, currentTimeRef.current));
      }
      const base = subtitlesRef.current;
      const newIndex = base.length;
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
  }, [currentTimeRef, onPrepareReloadResume, showError, showSuccess]);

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
    subtitles,
    selectedSubtitleIndex,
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
    handleApplyOnlineSubtitle,
    handleImportLocalSubtitle,
    handleSelectSecondarySubtitle,
    handleImportLocalSecondarySubtitle,
  };
}
