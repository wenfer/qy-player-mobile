import { Linking, Share } from 'react-native';
import {
  EXTERNAL_PLAYER_APPS,
  getAvailableExternalPlayers,
  launchExternalPlayer,
  shareExternalStreamUrl,
} from '../services/playback/external-player-helper';

describe('External Player Launcher & URL Scheme Builder', () => {
  const sampleUrl = 'https://emby.example.com/Videos/movie_1/stream?Static=true&api_key=tok123';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('filters external players accurately by platform (iOS vs Android)', () => {
    const iosPlayers = getAvailableExternalPlayers('ios').map((p) => p.id);
    expect(iosPlayers).toContain('infuse');
    expect(iosPlayers).toContain('senplayer');
    expect(iosPlayers).toContain('outplayer');
    expect(iosPlayers).toContain('vidhub');
    expect(iosPlayers).toContain('vlc');
    expect(iosPlayers).not.toContain('mxplayer');

    const androidPlayers = getAvailableExternalPlayers('android').map((p) => p.id);
    expect(androidPlayers).toContain('mxplayer');
    expect(androidPlayers).toContain('vlc');
    expect(androidPlayers).toContain('vidhub');
    expect(androidPlayers).toContain('nplayer');
    expect(androidPlayers).not.toContain('infuse');
  });

  it('constructs valid URL schemes for Infuse, VidHub, SenPlayer, VLC, and MX Player', () => {
    const infuse = EXTERNAL_PLAYER_APPS.find((p) => p.id === 'infuse')!;
    expect(infuse.buildLaunchUrl({ streamUrl: sampleUrl })).toBe(
      `infuse://x-callback-url/play?url=${encodeURIComponent(sampleUrl)}`
    );

    const vidhub = EXTERNAL_PLAYER_APPS.find((p) => p.id === 'vidhub')!;
    expect(vidhub.buildLaunchUrl({ streamUrl: sampleUrl })).toBe(
      `open-vidhub://x-callback-url/open?url=${encodeURIComponent(sampleUrl)}`
    );

    const vlcIos = EXTERNAL_PLAYER_APPS.find((p) => p.id === 'vlc')!;
    expect(vlcIos.buildLaunchUrl({ streamUrl: sampleUrl, platformOS: 'ios' })).toBe(
      `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(sampleUrl)}`
    );
    expect(vlcIos.buildLaunchUrl({ streamUrl: sampleUrl, platformOS: 'android' })).toBe(
      `vlc://${sampleUrl}`
    );

    const mx = EXTERNAL_PLAYER_APPS.find((p) => p.id === 'mxplayer')!;
    expect(mx.buildLaunchUrl({ streamUrl: sampleUrl, title: '奥本海默' })).toContain(
      `intent:${sampleUrl}#Intent;package=com.mxtech.videoplayer.ad;S.title=${encodeURIComponent('奥本海默')};end`
    );
  });

  it('launches installed player cleanly via Linking.canOpenURL + Linking.openURL', async () => {
    (Linking.canOpenURL as jest.Mock).mockResolvedValueOnce(true);
    (Linking.openURL as jest.Mock).mockResolvedValueOnce(undefined);

    const res = await launchExternalPlayer('infuse', {
      streamUrl: sampleUrl,
      title: 'Dune',
      platformOS: 'ios',
    });

    expect(res.launched).toBe(true);
    expect(Linking.canOpenURL).toHaveBeenCalledWith(
      `infuse://x-callback-url/play?url=${encodeURIComponent(sampleUrl)}`
    );
    expect(Linking.openURL).toHaveBeenCalled();
  });

  it('handles un-installed target player gracefully without throwing', async () => {
    (Linking.canOpenURL as jest.Mock).mockResolvedValueOnce(false);

    const res = await launchExternalPlayer('senplayer', {
      streamUrl: sampleUrl,
      platformOS: 'ios',
    });

    expect(res.launched).toBe(false);
    expect(res.reason).toBe('not_installed');
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('exports stream URL via React Native Share API', async () => {
    const ok = await shareExternalStreamUrl({
      streamUrl: sampleUrl,
      title: '星际穿越',
    });
    expect(ok).toBe(true);
    expect(Share.share).toHaveBeenCalledWith(
      expect.objectContaining({
        url: sampleUrl,
      })
    );
  });
});
