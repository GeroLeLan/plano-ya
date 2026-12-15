// Plano virtual: piso, techo o pared aunque ARCore no los vea (T1.12, R1.9).
import { describe, expect, it } from 'vitest';
import { normalDe } from './piso';
import {
  ABAJO,
  ARRIBA,
  EstimadorTecho,
  cortarRayo,
  orientacionDeNormal,
  rayoDelVisor,
  textoTrabajo,
} from './plano-virtual';
import { ProcesadorCuadros } from './procesador';
import { cuadro, pose, rotX, transformacion } from './fakes-xr.test-utils';
import type { XrPoseVisor, XrVector } from './xr-tipos';

const P = (x: number, y: number, z: number) => ({ x, y, z });
const rotY = (rad: number): XrVector => ({ x: 0, y: Math.sin(rad / 2), z: 0, w: Math.cos(rad / 2) });
const visor = (pos: { x: number; y: number; z: number }, q: XrVector): XrPoseVisor => {
  const t = transformacion(pos, q);
  return { transform: t, emulatedPosition: false, views: [{ projectionMatrix: t.matrix, transform: t }] };
};
const ESPACIO = {};
const PLANOS = { tipos: ['plane'], cancel: () => undefined };
const PUNTOS = { tipos: ['point'], cancel: () => undefined };
const nuevo = () => new ProcesadorCuadros(ESPACIO, PLANOS, PUNTOS);

/** Le muestra el piso (y = 0) al procesador con impactos horizontales. */
function verPiso(p: ProcesadorCuadros, desde = 0) {
  const v = visor(P(0, 1.5, 0), rotX(-Math.PI / 4));
  for (let i = 0; i < 6; i++) p.procesar(desde + i * 16, cuadro(v, pose(P(0, 0, -1.5))));
  return desde + 6 * 16;
}

/** Varios cuadros iguales; devuelve el último resultado. */
function quieto(p: ProcesadorCuadros, v: XrPoseVisor, desde: number, extras = {}, impacto = null) {
  let r = p.procesar(desde, cuadro(v, impacto, extras));
  for (let i = 1; i < 8; i++) r = p.procesar(desde + i * 16, cuadro(v, impacto, extras));
  return r;
}

describe('rayo y corte con el plano', () => {
  it('el rayo del visor sin rotar mira a −Z, y rotado hacia abajo baja', () => {
    expect(rayoDelVisor(P(0, 0, 0), { x: 0, y: 0, z: 0, w: 1 }).dir).toEqual({ x: -0, y: -0, z: -1 });
    const d = rayoDelVisor(P(0, 0, 0), rotX(-Math.PI / 4)).dir;
    expect(d.y).toBeCloseTo(-Math.SQRT1_2, 9);
    expect(d.z).toBeCloseTo(-Math.SQRT1_2, 9);
  });

  it('corta el piso y el techo; paralelo, hacia atrás o muy lejos da null', () => {
    const piso = { normal: ARRIBA, punto: P(0, 0, 0) };
    const techo = { normal: ABAJO, punto: P(0, 2.5, 0) };
    const q = cortarRayo(P(0, 1.5, 0), P(0, -1, -1), piso)!;
    expect(q.y).toBeCloseTo(0, 9);
    expect(q.z).toBeCloseTo(-1.5, 9);
    expect(cortarRayo(P(0, 1.5, 0), P(0, 1, -1), techo)!.z).toBeCloseTo(-1, 9);
    expect(cortarRayo(P(0, 1.5, 0), P(0, 0, -1), techo)).toBeNull(); // paralelo
    expect(cortarRayo(P(0, 1.5, 0), P(0, -1, -1), techo)).toBeNull(); // el techo queda atrás
    expect(cortarRayo(P(0, 1.5, 0), P(0, 0.05, -1), techo)).toBeNull(); // casi rasante: >8 m
  });

  it('orientacionDeNormal lleva +Y a la normal (piso, techo, pared, inclinada)', () => {
    for (const n of [ARRIBA, ABAJO, P(0, 0, 1), P(-1, 0, 0), P(0.6, 0, -0.8), P(0, 0.6, 0.8)]) {
      const r = normalDe(orientacionDeNormal(n));
      expect(r.x).toBeCloseTo(n.x, 9);
      expect(r.y).toBeCloseTo(n.y, 9);
      expect(r.z).toBeCloseTo(n.z, 9);
    }
  });
});

describe('EstimadorTecho (R1.9)', () => {
  it('sin datos suficientes no inventa', () => {
    const e = new EstimadorTecho();
    for (let i = 0; i < 10; i++) e.agregarPunto(P(i * 0.1, 2.6, 0));
    expect(e.estimar()).toBeNull();
  });

  it('con el celu quieto mirando una pared alta no inventa un techo (el mismo punto no suma)', () => {
    const e = new EstimadorTecho();
    for (let i = 0; i < 200; i++) e.agregarPunto(P(0, 2.2 + (i % 2) * 0.001, -2));
    expect(e.estimar()).toBeNull();
  });

  it('una moldura vista desde un solo lugar (franja angosta en planta) tampoco alcanza', () => {
    const e = new EstimadorTecho();
    for (let i = 0; i < 40; i++) e.agregarPunto(P((i % 4) * 0.06, 2.6, Math.floor(i / 4) * 0.0));
    expect(e.estimar()).toBeNull();
  });

  it('con un techo detectado como plano usa ese dato', () => {
    const e = new EstimadorTecho();
    for (let i = 0; i < 40; i++) e.agregarPunto(P(i * 0.1, 2.7, 0));
    [2.55, 2.56, 2.54, 2.55, 2.55].forEach((y) => e.agregarPlano(y));
    expect(e.estimar()).toEqual({ altura: expect.closeTo(2.55, 9), origen: 'detectado' });
  });

  it('con puntos sueltos encuentra la franja del techo aunque haya una pared con puntos en toda la altura', () => {
    const e = new EstimadorTecho();
    // Pared: puntos repartidos de 1,8 a 2,5 m.
    for (let i = 0; i < 70; i++) e.agregarPunto(P((i % 7) * 0.1, 1.8 + i * 0.01, -2));
    // Techo a 2,60 m con ruido de ±1,5 cm (determinístico), visto en distintos lugares.
    for (let i = 0; i < 40; i++) e.agregarPunto(P((i % 8) * 0.15, 2.6 + Math.sin(i * 1.7) * 0.015, -(i >> 3) * 0.15));
    const r = e.estimar()!;
    expect(r.origen).toBe('estimado');
    expect(Math.abs(r.altura - 2.6)).toBeLessThan(0.01);
  });
});

describe('ProcesadorCuadros con plano virtual (T1.12, R1.9)', () => {
  it('piso: mide en el piso sin hit-test e ignora un mueble en el camino', () => {
    const p = nuevo();
    const t = verPiso(p);
    p.superficieTrabajo('piso');
    const v = visor(P(0, 1.5, 0), rotX(-Math.PI / 4));
    const mesa = pose(P(0, 0.75, -0.75)); // el rayo pega en una mesa
    const r = quieto(p, v, t, {}, mesa as never);
    expect(r.punto!.y).toBeCloseTo(0, 6);
    expect(r.punto!.z).toBeCloseTo(-1.5, 6);
    expect(r.normal).toEqual(ARRIBA);
    expect(r.superficie).toBe('horizontal');
    expect(t).toBeGreaterThan(0);
    expect(p.estadoTrabajo()).toMatchObject({ superficie: 'piso', listo: true });
  });

  it('piso: sin piso detectado no hay punto (y no se marca cualquier cosa)', () => {
    const p = nuevo();
    p.superficieTrabajo('piso');
    // El rayo pega en una pared: en 'auto' se marcaría ahí; con 'piso' no.
    const pared = pose(P(0, 0.75, -0.75), rotX(Math.PI / 2));
    const r = quieto(p, visor(P(0, 1.5, 0), rotX(-Math.PI / 4)), 0, {}, pared as never);
    expect(r.punto).toBeNull();
    expect(p.estadoTrabajo().listo).toBe(false);
  });

  it('techo con el alto escrito: hace falta el piso, después corta el techo virtual', () => {
    const p = nuevo();
    p.superficieTrabajo('techo');
    p.altoTecho(2.5);
    const arriba = visor(P(0, 1.5, 0), rotX(Math.PI / 4));
    expect(quieto(p, arriba, 0).punto).toBeNull();
    expect(p.estadoTrabajo()).toMatchObject({ techo: null, listo: false });
    const t = verPiso(p, 500);
    const r = quieto(p, arriba, t);
    expect(r.punto!.y).toBeCloseTo(2.5, 6);
    expect(r.punto!.z).toBeCloseTo(-1, 6);
    expect(r.normal).toEqual(ABAJO);
    expect(normalDe(r.orientacion!).y).toBeCloseTo(-1, 9);
    expect(p.estadoTrabajo()).toMatchObject({ techo: 2.5, origenTecho: 'escrito', listo: true });
  });

  it('techo estimado con puntos sueltos: al apuntar arriba unos segundos aparece el punto', () => {
    const p = nuevo();
    p.superficieTrabajo('techo');
    const arriba = visor(P(0, 1.5, 0), rotX(Math.PI / 4));
    let r = p.procesar(0, cuadro(arriba, null));
    expect(r.punto).toBeNull();
    for (let i = 0; i < 30; i++) {
      // El usuario barre el techo con el celu: puntos en distintos lugares.
      const y = 2.6 + Math.sin(i * 1.3) * 0.01;
      r = p.procesar(i * 16, cuadro(arriba, null, { puntos: pose(P((i % 6) * 0.12, y, -1 - (i % 5) * 0.1)) }));
    }
    expect(p.estadoTrabajo().origenTecho).toBe('estimado');
    r = quieto(p, arriba, 1000);
    expect(r.punto!.y).toBeCloseTo(p.estadoTrabajo().techo!, 6);
    expect(Math.abs(r.punto!.z + 1.1)).toBeLessThan(0.02);
  });

  it('techo: mirando derecho (paralelo) no hay punto', () => {
    const p = nuevo();
    p.superficieTrabajo('techo');
    p.altoTecho(2.5);
    verPiso(p);
    expect(quieto(p, visor(P(0, 1.5, 0), { x: 0, y: 0, z: 0, w: 1 }), 500).punto).toBeNull();
  });

  it('pared: se fija la primera pared tocada y después se mide sobre ella aunque no se vea', () => {
    const p = nuevo();
    p.superficieTrabajo('pared');
    const derecho = visor(P(0, 1.5, 0), { x: 0, y: 0, z: 0, w: 1 });
    // Pared en z = −2 mirando a +Z.
    const r0 = quieto(p, derecho, 0, {}, pose(P(0, 1.5, -2), rotX(Math.PI / 2)) as never);
    expect(p.estadoTrabajo().pared).toBe(true);
    expect(r0.punto!.z).toBeCloseTo(-2, 6);
    // Girando 20° a la izquierda y sin hit-test: sigue en el plano de la pared.
    const r = quieto(p, visor(P(0, 1.5, 0), rotY(Math.PI / 9)), 500);
    expect(r.punto!.z).toBeCloseTo(-2, 6);
    expect(r.punto!.x).toBeCloseTo(-2 * Math.tan(Math.PI / 9), 6);
    expect(r.superficie).toBe('vertical');
  });

  it("'auto' sigue como antes (usa el hit-test) y un reinicio olvida el techo y la pared", () => {
    const p = nuevo();
    const v = visor(P(0, 1.5, 0), rotX(-Math.PI / 4));
    const r = quieto(p, v, 0, {}, pose(P(0.3, 0.75, -0.75)) as never);
    expect(r.punto).toEqual(P(0.3, 0.75, -0.75));
    p.superficieTrabajo('pared');
    quieto(p, visor(P(0, 1.5, 0), { x: 0, y: 0, z: 0, w: 1 }), 500, {}, pose(P(0, 1.5, -2), rotX(Math.PI / 2)) as never);
    expect(p.estadoTrabajo().pared).toBe(true);
    p.reiniciar();
    expect(p.estadoTrabajo()).toMatchObject({ pared: false, techo: null, piso: null });
  });
});

describe('textoTrabajo (R1.9)', () => {
  const base = { superficie: 'techo' as const, piso: 0, techo: null, origenTecho: null, altoEscrito: false, pared: false, listo: false };
  it('dice qué falta y de dónde salió la altura del techo', () => {
    expect(textoTrabajo({ ...base, superficie: 'auto', listo: true })).toBeNull();
    expect(textoTrabajo({ ...base, superficie: 'piso', listo: true })).toBeNull();
    expect(textoTrabajo({ ...base, superficie: 'piso', piso: null })).toMatch(/Apuntá al piso/);
    expect(textoTrabajo({ ...base, superficie: 'pared' })).toMatch(/pared/);
    expect(textoTrabajo(base)).toMatch(/Buscando el techo/);
    expect(textoTrabajo({ ...base, piso: null, altoEscrito: true })).toMatch(/primero al piso/);
    expect(textoTrabajo({ ...base, techo: 2.6, origenTecho: 'escrito', altoEscrito: true, listo: true })).toBe('Techo a 2,60 m (escrito).');
    expect(textoTrabajo({ ...base, techo: 2.61, origenTecho: 'estimado', listo: true })).toMatch(/estimado a 2,61 m.*escribilo/);
    expect(textoTrabajo({ ...base, techo: 2.55, origenTecho: 'detectado', listo: true })).toMatch(/detectado a 2,55 m/);
  });
});
