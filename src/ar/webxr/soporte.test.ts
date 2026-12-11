// Tests de detección de soporte: R4.4.
import { describe, expect, it } from 'vitest';
import { WebXrArSession } from './WebXrArSession';
import { sistemaFalso } from './fakes-xr.test-utils';
import { diagnosticarSoporte, entornoDelNavegador, mensajeSinSoporte } from './soporte';

describe('diagnosticarSoporte (R4.4)', () => {
  it('ok en Chrome Android con ARCore', async () => {
    const { xr } = sistemaFalso(true);
    expect(await diagnosticarSoporte({ isSecureContext: true, xr })).toBe('ok');
  });

  it('sin-https si la página no está en contexto seguro, aunque haya WebXR', async () => {
    const { xr } = sistemaFalso(true);
    expect(await diagnosticarSoporte({ isSecureContext: false, xr })).toBe('sin-https');
  });

  it('sin-webxr en navegadores sin navigator.xr (Safari iOS, Firefox)', async () => {
    expect(await diagnosticarSoporte({ isSecureContext: true })).toBe('sin-webxr');
  });

  it('sin-ar si hay WebXR pero no immersive-ar (Chrome de escritorio)', async () => {
    const { xr } = sistemaFalso(false);
    expect(await diagnosticarSoporte({ isSecureContext: true, xr })).toBe('sin-ar');
  });

  it('error si el navegador tira al consultar', async () => {
    const { xr } = sistemaFalso(new Error('SecurityError'));
    expect(await diagnosticarSoporte({ isSecureContext: true, xr })).toBe('error');
  });

  it('fuera del navegador (Node) se reporta sin soporte', async () => {
    expect(await diagnosticarSoporte(entornoDelNavegador())).not.toBe('ok');
  });
});

describe('mensajeSinSoporte (R4.4, NF5)', () => {
  it('cada caso sin soporte explica el motivo y ofrece ver proyectos guardados', () => {
    for (const d of ['sin-https', 'sin-webxr', 'sin-ar', 'error'] as const) {
      const m = mensajeSinSoporte(d);
      expect(m.length).toBeGreaterThan(0);
      expect(m).toContain('proyectos guardados');
    }
    expect(mensajeSinSoporte('sin-webxr')).toContain('Android');
    expect(mensajeSinSoporte('ok')).toBe('');
  });
});

describe('WebXrArSession.soportado (R4.4)', () => {
  it('true solo con contexto seguro + immersive-ar', async () => {
    const { xr } = sistemaFalso(true);
    expect(await new WebXrArSession({ entorno: { isSecureContext: true, xr } }).soportado()).toBe(true);
    expect(await new WebXrArSession({ entorno: { isSecureContext: false, xr } }).soportado()).toBe(false);
    expect(await new WebXrArSession({ entorno: { isSecureContext: true } }).soportado()).toBe(false);
  });

  it('false (sin lanzar) si el navegador tira al consultar', async () => {
    const { xr } = sistemaFalso(new Error('SecurityError'));
    await expect(new WebXrArSession({ entorno: { isSecureContext: true, xr } }).soportado()).resolves.toBe(false);
  });
});
