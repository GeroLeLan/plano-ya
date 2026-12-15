// Imán de esquinas (T1.11, R1.8): memoria de paredes, esquinas candidatas y pegado con histéresis.
import { describe, expect, it } from 'vitest';
import {
  ImanEsquinas,
  MemoriaParedes,
  PAREDES_MAXIMAS,
  esquinasCandidatas,
} from './esquinas';

const rad = (g: number) => (g * Math.PI) / 180;

/** Impactos sobre una pared que pasa por `p0` con dirección `grados` (en planta), de `desde` a `hasta` m. */
function verPared(m: MemoriaParedes, p0: { x: number; z: number }, grados: number, desde = -0.5, hasta = 0.5, t = 0, signo = 1) {
  const u = { x: Math.cos(rad(grados)), z: Math.sin(rad(grados)) };
  const n = { x: -u.z * signo, y: 0, z: u.x * signo };
  for (let s = desde; s <= hasta + 1e-9; s += 0.1) {
    m.agregar({ x: p0.x + u.x * s, y: 1, z: p0.z + u.z * s }, n, t);
  }
}

/** Rincón en (0, 0): una pared a lo largo de X (z = 0) y otra a lo largo de Z (x = 0), a `grados` entre sí. */
function rincon(grados = 90) {
  const iman = new ImanEsquinas();
  verPared(iman.memoria, { x: 1, z: 0 }, 0);
  const u = { x: Math.cos(rad(grados)), z: Math.sin(rad(grados)) };
  verPared(iman.memoria, { x: u.x, z: u.z }, grados);
  return iman;
}

describe('MemoriaParedes (R1.8)', () => {
  it('junta los impactos de una misma pared en una sola recta', () => {
    const m = new MemoriaParedes();
    verPared(m, { x: 0, z: -2 }, 0);
    expect(m.paredes()).toHaveLength(1);
    const w = m.paredes()[0];
    expect(Math.abs(w.n.z)).toBeCloseTo(1, 9);
    expect(Math.abs(w.d)).toBeCloseTo(2, 9);
  });

  it('una pared vista desde los dos lados (normales opuestas) es una sola', () => {
    const m = new MemoriaParedes();
    verPared(m, { x: 0, z: -2 }, 0, -0.5, 0.5, 0, 1);
    verPared(m, { x: 0, z: -2 }, 0, -0.5, 0.5, 0, -1);
    expect(m.paredes()).toHaveLength(1);
  });

  it('dos paredes paralelas separadas son distintas y no forman esquina', () => {
    const m = new MemoriaParedes();
    verPared(m, { x: 0, z: 0 }, 0);
    verPared(m, { x: 0, z: -1 }, 0);
    expect(m.paredes()).toHaveLength(2);
    expect(esquinasCandidatas(m.paredes())).toHaveLength(0);
  });

  it(`guarda hasta ${PAREDES_MAXIMAS} paredes y descarta la que hace más que no se ve`, () => {
    const m = new MemoriaParedes();
    for (let i = 0; i <= PAREDES_MAXIMAS; i++) verPared(m, { x: 0, z: i }, 0, -0.5, 0.5, i * 1000);
    expect(m.paredes()).toHaveLength(PAREDES_MAXIMAS);
    expect(m.paredes().some((w) => Math.abs(Math.abs(w.d) - 0) < 1e-9)).toBe(false);
  });

  it('ignora una normal vertical (no es pared)', () => {
    const m = new MemoriaParedes();
    m.agregar({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 0);
    expect(m.paredes()).toHaveLength(0);
  });
});

describe('Esquinas candidatas (R1.8)', () => {
  it('rincón a 90°: la esquina cae en el cruce', () => {
    const [e] = esquinasCandidatas(rincon(90).memoria.paredes());
    expect(e.x).toBeCloseTo(0, 9);
    expect(e.z).toBeCloseTo(0, 9);
  });

  it('rincón a 100°: también', () => {
    const [e] = esquinasCandidatas(rincon(100).memoria.paredes());
    expect(e.x).toBeCloseTo(0, 9);
    expect(e.z).toBeCloseTo(0, 9);
  });

  it('paredes a 30° no forman esquina (el cruce sería muy impreciso)', () => {
    expect(esquinasCandidatas(rincon(30).memoria.paredes())).toHaveLength(0);
  });

  it('pared de 4 m apuntada solo en el medio: pega en la esquina a 2 m', () => {
    const iman = new ImanEsquinas();
    verPared(iman.memoria, { x: 2, z: 0 }, 0, -0.3, 0.3); // tramo visto cerca de x = 2
    verPared(iman.memoria, { x: 0, z: 1.5 }, 90, -0.3, 0.3); // tramo visto cerca de z = 1,5
    const r = iman.procesar({ x: 0.05, y: 0, z: 0.05 }, true);
    expect(r.esquina).toBe(true);
    expect(r.punto.x).toBeCloseTo(0, 9);
    expect(r.punto.z).toBeCloseTo(0, 9);
  });

  it('ignora un cruce a más de 3 m de lo visto de una pared', () => {
    const m = new MemoriaParedes();
    verPared(m, { x: 5, z: 0 }, 0, -0.3, 0.3);
    verPared(m, { x: 0, z: 1 }, 90, -0.3, 0.3);
    expect(esquinasCandidatas(m.paredes())).toHaveLength(0);
  });
});

describe('ImanEsquinas: pegado e histéresis (R1.8)', () => {
  it('pega a 10 cm y no a 14 cm, conservando la altura del punto', () => {
    const iman = rincon();
    const lejos = iman.procesar({ x: 0.1, y: 0, z: 0.1 }, true); // 14,1 cm
    expect(lejos.esquina).toBe(false);
    expect(lejos.punto).toEqual({ x: 0.1, y: 0, z: 0.1 });
    const cerca = iman.procesar({ x: 0.06, y: 0.02, z: 0.08 }, true); // 10 cm
    expect(cerca.esquina).toBe(true);
    expect(cerca.punto.x).toBeCloseTo(0, 9);
    expect(cerca.punto.y).toBe(0.02);
    expect(cerca.punto.z).toBeCloseTo(0, 9);
  });

  it('pegada sigue a 14 cm y se suelta a 16 cm', () => {
    const iman = rincon();
    expect(iman.procesar({ x: 0.05, y: 0, z: 0 }, true).esquina).toBe(true);
    expect(iman.procesar({ x: 0.14, y: 0, z: 0 }, true).esquina).toBe(true);
    expect(iman.procesar({ x: 0.16, y: 0, z: 0 }, true).esquina).toBe(false);
    expect(iman.procesar({ x: 0.14, y: 0, z: 0 }, true).esquina).toBe(false);
  });

  it('solo pega en piso o techo (superficie horizontal)', () => {
    const iman = rincon();
    expect(iman.procesar({ x: 0.05, y: 0, z: 0 }, false).esquina).toBe(false);
  });

  it('apagado o sin paredes el punto no cambia', () => {
    const iman = rincon();
    iman.activo = false;
    const p = { x: 0.05, y: 0, z: 0 };
    expect(iman.procesar(p, true)).toEqual({ punto: p, esquina: false });
    expect(new ImanEsquinas().procesar(p, true)).toEqual({ punto: p, esquina: false });
  });

  it('elige la esquina más cercana', () => {
    const iman = rincon();
    verPared(iman.memoria, { x: 0.15, z: 0.5 }, 90); // otra pared en x = 0,15
    const r = iman.procesar({ x: 0.1, y: 0, z: 0 }, true);
    expect(r.punto.x).toBeCloseTo(0.15, 9);
  });

  it('reset: olvida paredes y esquina', () => {
    const iman = rincon();
    expect(iman.procesar({ x: 0.05, y: 0, z: 0 }, true).esquina).toBe(true);
    iman.reiniciar();
    expect(iman.memoria.paredes()).toHaveLength(0);
    expect(iman.procesar({ x: 0.05, y: 0, z: 0 }, true).esquina).toBe(false);
  });
});
