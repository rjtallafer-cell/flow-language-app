import { describe, expect, test } from 'vitest';
import { manifest } from '../../src/manifest';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("App shell").
describe('App shell', () => {
  test('When the app is added to a home screen, then it is named Flow and opens full-screen with its own icon', () => {
    expect(manifest.name).toBe('Flow');
    expect(manifest.short_name).toBe('Flow');
    expect(manifest.display).toBe('standalone');
    const sizes = (manifest.icons ?? []).map((i) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect((manifest.icons ?? []).some((i) => i.purpose === 'maskable')).toBe(true);
  });
});
