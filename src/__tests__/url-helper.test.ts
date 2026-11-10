import {
  normalizeServerUrl,
  isValidServerUrl,
  maskIpAddress,
  maskSensitiveData,
} from '../services/api/url-helper';

describe('url-helper (AC-AUTH-01 & Security Compliance)', () => {
  describe('normalizeServerUrl', () => {
    it('prepends http:// if scheme is missing', () => {
      expect(normalizeServerUrl('192.168.1.100:8096')).toBe('http://192.168.1.100:8096');
    });

    it('strips trailing slashes correctly', () => {
      expect(normalizeServerUrl('http://192.168.1.100:8096/')).toBe('http://192.168.1.100:8096');
      expect(normalizeServerUrl('http://192.168.1.100:8096///')).toBe('http://192.168.1.100:8096');
    });

    it('preserves ports and subpaths (e.g. /emby)', () => {
      expect(normalizeServerUrl('http://192.168.1.100:8096/emby')).toBe(
        'http://192.168.1.100:8096/emby'
      );
      expect(normalizeServerUrl('192.168.1.100:8096/emby/')).toBe(
        'http://192.168.1.100:8096/emby'
      );
    });

    it('preserves https:// protocol', () => {
      expect(normalizeServerUrl('https://media.myserver.com:8920/')).toBe(
        'https://media.myserver.com:8920'
      );
    });

    it('trims extraneous whitespaces', () => {
      expect(normalizeServerUrl('   http://10.0.0.5:8096   ')).toBe('http://10.0.0.5:8096');
    });

    it('returns empty string for empty input', () => {
      expect(normalizeServerUrl('')).toBe('');
      expect(normalizeServerUrl('   ')).toBe('');
    });
  });

  describe('isValidServerUrl', () => {
    it('returns true for valid IP and port', () => {
      expect(isValidServerUrl('192.168.1.100:8096')).toBe(true);
      expect(isValidServerUrl('http://10.0.0.1:8096')).toBe(true);
    });

    it('returns true for domain names', () => {
      expect(isValidServerUrl('https://emby.example.com')).toBe(true);
      expect(isValidServerUrl('http://jellyfin.local:8096/emby')).toBe(true);
    });

    it('returns false for empty or gibberish input', () => {
      expect(isValidServerUrl('')).toBe(false);
      expect(isValidServerUrl('   ')).toBe(false);
    });
  });

  describe('maskIpAddress (CODING_STANDARDS.md)', () => {
    it('masks IPv4 address keeping first two segments', () => {
      expect(maskIpAddress('192.168.1.100')).toBe('192.168.***.***');
      expect(maskIpAddress('http://192.168.31.240:8096/emby')).toBe(
        'http://192.168.***.***:8096/emby'
      );
      expect(maskIpAddress('10.0.2.15')).toBe('10.0.***.***');
    });

    it('handles empty input gracefully', () => {
      expect(maskIpAddress('')).toBe('');
    });
  });

  describe('maskSensitiveData (CODING_STANDARDS.md)', () => {
    it('masks sensitive auth properties', () => {
      const payload = {
        Username: 'admin',
        Pw: 'secret_password_123',
        AccessToken: 'token_abc_xyz_789',
        nested: {
          token: 'jwt_token_val',
          publicInfo: 'visible',
        },
      };

      const masked = maskSensitiveData(payload) as any;
      expect(masked.Username).toBe('admin');
      expect(masked.Pw).toBe('***');
      expect(masked.AccessToken).toBe('***');
      expect(masked.nested.token).toBe('***');
      expect(masked.nested.publicInfo).toBe('visible');
    });
  });
});
