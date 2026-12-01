import { SETTINGS_TABS, SettingsTabKey } from '../screens/settings/settings-tabs';

describe('Settings Screen Tabbed Navigation', () => {
  it('defines 4 distinct balanced setting tabs covering storage, playback, library, and diagnostics', () => {
    const keys: SettingsTabKey[] = SETTINGS_TABS.map((t) => t.key);
    expect(keys).toEqual(['storage', 'playback', 'library', 'about']);
    expect(new Set(keys).size).toBe(4);
    expect(
      SETTINGS_TABS.every((t) => t.label.trim().length > 0 && t.icon.trim().length > 0),
    ).toBe(true);
    expect(new Set(SETTINGS_TABS.map((t) => t.label)).size).toBe(4);
  });
});
