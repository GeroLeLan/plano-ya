import { describe, expect, it } from 'vitest';
import { VERSION } from './version';

// Test de humo: confirma que Vitest corre en CI. Los tests reales llegan con cada módulo.
describe('esqueleto', () => {
  it('expone una versión semver', () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
