import axios from 'axios';
import { AccessibilityInfo } from 'react-native';
import { SubsonicClient } from '../services/music-source/subsonic-client';
import { md5Hex } from '../services/music-source/lx-crypto-utils';
import { useMusicSourceStore } from '../services/music-source/music-source-store';
import { SyncSettingsStorageService } from '../services/storage/sync-settings';
import { LocalMusicStorageService } from '../services/music-source/local-music-store';
import { storageService, AuthStorageService } from '../services/storage/storage-service';
import { sanitizeLogData } from '../services/storage/credential-security';
import { sanitizeLogString } from '../services/diagnostics/debug-logger';
import { pan115Client } from '../services/pan115/pan115-client';
import { usePan115Store } from '../stores/pan115-store';
import { useAuthStore } from '../stores/auth-store';
import {
  initAccessibilityPrefs,
  resetAccessibilityPrefsForTests,
} from '../theme/useTheme';

describe('Phase 2 Performance & Security Hardening', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    storageService.preferences.clearAll();
    AuthStorageService.clearAuth();
    resetAccessibilityPrefsForTests();
  });

  describe('Subsonic token+salt authentication', () => {
    it('uses s + md5(password + salt) token params and never puts plaintext password in URL', () => {
      const client = new SubsonicClient({
        id: 'sub_sec_1',
        url: 'https://music.example.com',
        username: 'alice',
        password: 'MySuperSecretPassword!',
      });

      const streamUrl = client.getStreamUrl('song-99');
      const parsed = new URL(streamUrl);
      const salt = parsed.searchParams.get('s');
      const token = parsed.searchParams.get('t');

      expect(parsed.searchParams.get('p')).toBeNull();
      expect(streamUrl).not.toContain('MySuperSecretPassword!');
      expect(salt).toBeTruthy();
      expect(token).toBe(md5Hex(`MySuperSecretPassword!${salt}`));
    });
  });

  describe('Credential encryption at rest for Subsonic, Sync, and LocalMusic', () => {
    it('encrypts Subsonic password in storage and restores it in memory', () => {
      useMusicSourceStore.setState({ sources: [], activeSourceId: 'emby' });
      const added = useMusicSourceStore.getState().addSubsonicSource({
        name: 'Navidrome',
        url: 'https://nav.example.com',
        username: 'bob',
        password: 'subsonic_secret_pw',
      });

      const raw = storageService.preferences.getString('@qy_imported_music_sources_v1') || '';
      expect(raw).not.toContain('subsonic_secret_pw');
      expect(raw).toContain('enc3:');
      expect(added.password).toBe('subsonic_secret_pw');
    });

    it('encrypts Trakt credentials in SyncSettingsStorageService', () => {
      SyncSettingsStorageService.saveSettings({
        trakt: {
          enabled: true,
          clientId: 'cid_1',
          accessToken: 'trakt_secret_token_abc',
          autoScrobble: true,
          scrobbleThresholdPercent: 80,
        },
      });

      const raw = storageService.preferences.getString('sync_trakt_douban_settings') || '';
      expect(raw).not.toContain('trakt_secret_token_abc');
      expect(raw).toContain('enc3:');

      const restored = SyncSettingsStorageService.getSettings();
      expect(restored.trakt.accessToken).toBe('trakt_secret_token_abc');
    });

    it('strips sensitive auth headers when persisting LocalMusic entries', () => {
      LocalMusicStorageService.saveEntries([
        {
          id: 'song_1',
          track: {
            Id: 'song_1',
            Name: 'Track 1',
            Type: 'Audio',
            ExternalHeaders: {
              'X-Emby-Token': 'emby_secret_tok',
              Referer: 'https://cdn.example.com/',
            },
          },
          headers: {
            Authorization: 'Bearer secret_jwt',
            Cookie: 'UID=123; SEID=456',
            'User-Agent': 'QYPlayer/1.0',
          },
          origin: 'cached',
          downloadStatus: 'completed',
          progress: 1,
          addedAt: Date.now(),
          lastPlayedAt: Date.now(),
        },
      ]);

      const raw = storageService.preferences.getString('@qy_local_music_playlist_v1') || '';
      expect(raw).not.toContain('emby_secret_tok');
      expect(raw).not.toContain('secret_jwt');
      expect(raw).not.toContain('SEID=456');
      expect(raw).toContain('QYPlayer/1.0');
      expect(raw).toContain('https://cdn.example.com/');
    });
  });

  describe('Log sanitization coverage', () => {
    it('recursively masks sensitive fields inside arrays of objects', () => {
      const payload = {
        servers: [
          { name: 'Home', accessToken: 'abcdef1234567890' },
          { name: 'Office', password: 'office_password_99' },
        ],
      };

      const sanitized = sanitizeLogData(payload);
      const servers = sanitized.servers as Record<string, unknown>[];
      expect(servers[0].accessToken).toBe('abcd...7890');
      expect(servers[1].password).toBe('offi...d_99');
    });

    it('redacts Subsonic p=/t=, 115 cookie keys, embedded URL creds, and X-Emby-Authorization', () => {
      const raw =
        'GET https://alice:secret12345@sub.example.com/rest/ping.view?u=alice&p=legacy_pw_999&t=deadbeef123456 ' +
        'Cookie: UID=100200300; CID=abc123456789; SEID=xyz987654321; KID=k000111222 ' +
        'X-Emby-Authorization: MediaBrowser Client="QY", Token="secret_xyz"';

      const cleaned = sanitizeLogString(raw);
      expect(cleaned).not.toContain('secret12345');
      expect(cleaned).not.toContain('legacy_pw_999');
      expect(cleaned).not.toContain('deadbeef123456');
      expect(cleaned).not.toContain('100200300');
      expect(cleaned).not.toContain('abc123456789');
      expect(cleaned).not.toContain('xyz987654321');
      expect(cleaned).not.toContain('k000111222');
      expect(cleaned).not.toContain('secret_xyz');
    });
  });

  describe('Pan115 & Auth host-change security guards', () => {
    it('clears unverified Pan115 cookies when checkLoginStatus times out or throws', async () => {
      jest.spyOn(pan115Client, 'checkLoginStatus').mockRejectedValueOnce(new Error('请求超时'));

      const ok = await usePan115Store.getState().loginWithCookies('UID=111; CID=222; SEID=333;');
      expect(ok).toBe(false);
      expect(pan115Client.getCookies()).toBe('');
      expect(usePan115Store.getState().isLoggedIn).toBe(false);
    });

    it('rejects host change in updateServer without password re-authentication', async () => {
      const existing = {
        id: 'srv_host_1',
        name: 'Home Jellyfin',
        url: 'http://192.168.1.10:8096',
        serverType: 'jellyfin' as const,
        username: 'admin',
        userId: 'u_1',
        accessToken: 'secret_home_token',
        lastConnectedAt: Date.now(),
      };
      AuthStorageService.saveServers([existing]);
      useAuthStore.setState({
        servers: [existing],
        activeServerId: existing.id,
        activeServer: existing,
        isAuthenticated: true,
      });

      const getSpy = jest.spyOn(axios, 'get').mockResolvedValue({
        data: { Id: 'new_id', ServerName: 'Evil Host', ProductName: 'Jellyfin', Version: '10.9.11' },
      });

      await expect(
        useAuthStore.getState().updateServer({
          id: existing.id,
          name: 'Home Jellyfin',
          url: 'http://evil-host.example.com:8096',
          username: 'admin',
          serverType: 'jellyfin',
        })
      ).rejects.toThrow('服务器主机地址已变更');

      expect(getSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Singleton AccessibilityInfo initialization', () => {
    it('registers AccessibilityInfo listeners only once across multiple calls', () => {
      const addListenerSpy = jest.fn(() => ({ remove: jest.fn() }));
      const origAdd = AccessibilityInfo.addEventListener;
      const origTrans = AccessibilityInfo.isReduceTransparencyEnabled;
      const origMotion = AccessibilityInfo.isReduceMotionEnabled;

      (AccessibilityInfo as any).addEventListener = addListenerSpy;
      (AccessibilityInfo as any).isReduceTransparencyEnabled = jest.fn().mockResolvedValue(false);
      (AccessibilityInfo as any).isReduceMotionEnabled = jest.fn().mockResolvedValue(false);

      try {
        initAccessibilityPrefs();
        initAccessibilityPrefs();
        initAccessibilityPrefs();

        expect(addListenerSpy).toHaveBeenCalledTimes(2);
      } finally {
        (AccessibilityInfo as any).addEventListener = origAdd;
        (AccessibilityInfo as any).isReduceTransparencyEnabled = origTrans;
        (AccessibilityInfo as any).isReduceMotionEnabled = origMotion;
      }
    });
  });
});
