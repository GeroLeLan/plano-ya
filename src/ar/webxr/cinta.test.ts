// Tests de la medición encadenada (R1.2, R1.3, R3.3).
import { describe, expect, it } from 'vitest';
import { CintaEncadenada, contornoSeCruza, distanciaPiso } from './cinta';

const p = (x: number, z: number, y = 0) => ({ x, y, z });
// Normal del piso: estos tests miden en planta, como hasta T1.4.
const ARRIBA = { x: 0, y: 1, z: 0 };

describe('CintaEncadenada', () => {
  it('cada toque fija una esquina y el tramo siguiente arranca en la anterior', () => {
    const c = new CintaEncadenada();
    expect(c.marcar(p(0, 0), ARRIBA)).toBe('inicio');
    expect(c.inicioEnVivo()).toEqual(p(0, 0));
    expect(c.marcar(p(4, 0), ARRIBA)).toBe('esquina');
    expect(c.inicioEnVivo()).toEqual(p(4, 0));
    expect(c.marcar(p(4, 3), ARRIBA)).toBe('esquina');
    expect(c.tramos()).toEqual([4, 3]);
    expect(c.polilinea()).toEqual([p(0, 0), p(4, 0), p(4, 3)]);
  });

  it('cierra al tocar cerca de la primera esquina y calcula perímetro y m² (R1.3)', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(4, 0), p(4, 3), p(0, 3)].forEach((q) => c.marcar(q, ARRIBA));
    expect(c.marcar(p(0.05, 0.05), ARRIBA)).toBe('cerrado');
    expect(c.estaCerrado).toBe(true);
    expect(c.inicioEnVivo()).toBeNull();
    expect(c.tramos()).toEqual([4, 3, 4, 3]);
    expect(c.resumen()!.perimetro).toBeCloseTo(14, 9);
    expect(c.resumen()!.area).toBeCloseTo(12, 9);
    expect(c.marcar(p(9, 9), ARRIBA)).toBe('ignorado');
  });

  it('no cierra por cercanía con menos de 3 esquinas', () => {
    const c = new CintaEncadenada();
    c.marcar(p(0, 0), ARRIBA);
    c.marcar(p(1, 0), ARRIBA);
    expect(c.marcar(p(0.05, 0), ARRIBA)).toBe('esquina');
    expect(c.estaCerrado).toBe(false);
  });

  it('cerrar con botón necesita al menos 3 esquinas', () => {
    const c = new CintaEncadenada();
    c.marcar(p(0, 0), ARRIBA);
    c.marcar(p(2, 0), ARRIBA);
    expect(c.cerrar()).toBe(false);
    c.marcar(p(2, 2), ARRIBA);
    expect(c.cerrar()).toBe(true);
    expect(c.polilinea().at(-1)).toEqual(p(0, 0));
    expect(c.resumen()!.area).toBeCloseTo(2, 9);
  });

  it('deshacer reabre el contorno y después quita esquinas', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(2, 0), p(2, 2)].forEach((q) => c.marcar(q, ARRIBA));
    c.cerrar();
    c.deshacer();
    expect(c.estaCerrado).toBe(false);
    expect(c.puntos).toHaveLength(3);
    c.deshacer();
    expect(c.puntos).toHaveLength(2);
    expect(c.inicioEnVivo()).toEqual(p(2, 0));
    c.deshacer();
    c.deshacer();
    c.deshacer(); // vacío: no rompe
    expect(c.puntos).toHaveLength(0);
    expect(c.resumen()).toBeNull();
  });
});

describe('Medición sobre el piso (R1.3)', () => {
  it('los tramos ignoran la diferencia de altura entre marcas', () => {
    const c = new CintaEncadenada();
    c.marcar(p(0, 0, 0), ARRIBA);
    c.marcar(p(3, 0, 0.4), ARRIBA); // esquina marcada 40 cm más arriba
    c.marcar(p(3, 4, -0.02), ARRIBA);
    expect(c.tramos()[0]).toBeCloseTo(3, 9);
    expect(c.tramos()[1]).toBeCloseTo(4, 9);
    expect(distanciaPiso(p(0, 0, 0), p(0, 1, 2))).toBeCloseTo(1, 9);
  });

  it('el cierre por cercanía mide en planta: una marca justo encima de la primera cierra', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(2, 0), p(2, 2)].forEach((q) => c.marcar(q, ARRIBA));
    expect(c.marcar(p(0.05, 0, 0.5), ARRIBA)).toBe('cerrado');
  });

  it('perímetro y área con esquinas a distintas alturas son los de la planta', () => {
    const c = new CintaEncadenada();
    [p(0, 0, 0), p(4, 0, 0.03), p(4, 3, -0.02), p(0, 3, 0.01)].forEach((q) => c.marcar(q, ARRIBA));
    c.cerrar();
    expect(c.resumen()!.perimetro).toBeCloseTo(14, 9);
    expect(c.resumen()!.area).toBeCloseTo(12, 9);
  });
});

describe('Contorno que se cruza', () => {
  it('avisa en vez de calcular mal el área (moño)', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(2, 2), p(2, 0), p(0, 2)].forEach((q) => c.marcar(q, ARRIBA));
    c.cerrar();
    expect(c.resumen()).toMatchObject({ seCruza: true, area: null });
  });

  it('un rectángulo o una L no se cruzan', () => {
    const r = [p(0, 0), p(4, 0), p(4, 3), p(0, 3)].map(({ x, z }) => ({ x, y: z }));
    const l = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]].map(([x, y]) => ({ x, y }));
    expect(contornoSeCruza(r)).toBe(false);
    expect(contornoSeCruza(l)).toBe(false);
    expect(contornoSeCruza([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }])).toBe(false);
  });
});

describe('Medición en cualquier superficie (R1.5)', () => {
  const PARED = { x: 0, y: 0, z: 1 };

  it('en una pared mide alto y ancho sobre la pared', () => {
    const c = new CintaEncadenada();
    // Ventana de 1,2 x 1 en la pared z = -2 (con ruido de profundidad).
    [p(0, -2, 1), p(1.2, -1.97, 1), p(1.2, -2.02, 2), p(0, -2, 2)].forEach((q) => c.marcar(q, PARED));
    expect(c.plano?.tipo).toBe('vertical');
    c.cerrar();
    const t = c.tramos();
    [1.2, 1, 1.2, 1].forEach((e, i) => expect(t[i]).toBeCloseTo(e, 9));
    expect(c.resumen()!.area).toBeCloseTo(1.2, 9);
  });

  it('en el techo (normal hacia abajo) mide en planta, igual que en el piso', () => {
    const c = new CintaEncadenada();
    const TECHO = { x: 0, y: -1, z: 0 };
    [p(0, 0, 2.6), p(4, 0, 2.62), p(4, 3, 2.58)].forEach((q) => c.marcar(q, TECHO));
    expect(c.tramos()).toEqual([4, 3]);
  });

  it('sin plano (puntos de un objeto) mide en 3D, y el área sale igual', () => {
    const c = new CintaEncadenada();
    c.marcar(p(0, 0, 0));
    c.marcar(p(0, 0, 1)); // 1 m hacia arriba
    expect(c.plano?.tipo).toBe('3d');
    expect(c.tramos()).toEqual([1]);
    c.reiniciar();
    [p(0, 0, 1), p(2, 0, 1), p(2, 1, 1), p(0, 1, 1)].forEach((q) => c.marcar(q));
    c.cerrar();
    expect(c.resumen()).toMatchObject({ perimetro: 6, seCruza: false });
    expect(c.resumen()!.area).toBeCloseTo(2, 9);
  });

  it('cambiar el modo recalcula los tramos ya marcados', () => {
    const c = new CintaEncadenada();
    c.marcar(p(0, 0, 0), ARRIBA);
    c.marcar(p(3, 0, 4), ARRIBA); // 4 m más arriba (p. ej. el techo)
    expect(c.tramos()).toEqual([3]);
    c.cambiarModo('3d');
    expect(c.tramos()).toEqual([5]);
    expect(c.modoMedicion).toBe('3d');
  });
});

describe('Anclas y error de cierre (R1.6)', () => {
  it('reubicar mueve las esquinas y avisa solo si se movieron', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(4, 0), p(4, 3)].forEach((q) => c.marcar(q, ARRIBA));
    expect(c.reubicar([p(0, 0), p(4, 0.0005), p(4, 3)])).toBe(false);
    expect(c.reubicar([p(0.02, 0), p(4, 0), p(4, 3)])).toBe(true);
    expect(c.puntos[0]).toEqual(p(0.02, 0));
    expect(c.tramos()[0]).toBeCloseTo(3.98, 9);
    expect(() => c.reubicar([p(0, 0)])).toThrow();
  });

  it('al cerrar tocando cerca de la primera guarda cuánto faltaba; deshacer lo borra', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(4, 0), p(4, 3), p(0, 3)].forEach((q) => c.marcar(q, ARRIBA));
    expect(c.errorCierre).toBeNull();
    c.marcar(p(0.06, 0.08), ARRIBA);
    expect(c.errorCierre).toBeCloseTo(0.1, 9);
    c.deshacer();
    expect(c.errorCierre).toBeNull();
    c.cerrar();
    expect(c.errorCierre).toBeNull(); // con el botón no hay toque final para comparar
  });
});
