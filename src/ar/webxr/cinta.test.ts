// Tests de la medición encadenada (R1.2, R1.3, R3.3).
import { describe, expect, it } from 'vitest';
import { CintaEncadenada } from './cinta';

const p = (x: number, z: number) => ({ x, y: 0, z });

describe('CintaEncadenada', () => {
  it('cada toque fija una esquina y el tramo siguiente arranca en la anterior', () => {
    const c = new CintaEncadenada();
    expect(c.marcar(p(0, 0))).toBe('inicio');
    expect(c.inicioEnVivo()).toEqual(p(0, 0));
    expect(c.marcar(p(4, 0))).toBe('esquina');
    expect(c.inicioEnVivo()).toEqual(p(4, 0));
    expect(c.marcar(p(4, 3))).toBe('esquina');
    expect(c.tramos()).toEqual([4, 3]);
    expect(c.polilinea()).toEqual([p(0, 0), p(4, 0), p(4, 3)]);
  });

  it('cierra al tocar cerca de la primera esquina y calcula perímetro y m² (R1.3)', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(4, 0), p(4, 3), p(0, 3)].forEach((q) => c.marcar(q));
    expect(c.marcar(p(0.05, 0.05))).toBe('cerrado');
    expect(c.estaCerrado).toBe(true);
    expect(c.inicioEnVivo()).toBeNull();
    expect(c.tramos()).toEqual([4, 3, 4, 3]);
    expect(c.resumen()!.perimetro).toBeCloseTo(14, 9);
    expect(c.resumen()!.area).toBeCloseTo(12, 9);
    expect(c.marcar(p(9, 9))).toBe('ignorado');
  });

  it('no cierra por cercanía con menos de 3 esquinas', () => {
    const c = new CintaEncadenada();
    c.marcar(p(0, 0));
    c.marcar(p(1, 0));
    expect(c.marcar(p(0.05, 0))).toBe('esquina');
    expect(c.estaCerrado).toBe(false);
  });

  it('cerrar con botón necesita al menos 3 esquinas', () => {
    const c = new CintaEncadenada();
    c.marcar(p(0, 0));
    c.marcar(p(2, 0));
    expect(c.cerrar()).toBe(false);
    c.marcar(p(2, 2));
    expect(c.cerrar()).toBe(true);
    expect(c.polilinea().at(-1)).toEqual(p(0, 0));
    expect(c.resumen()!.area).toBeCloseTo(2, 9);
  });

  it('deshacer reabre el contorno y después quita esquinas', () => {
    const c = new CintaEncadenada();
    [p(0, 0), p(2, 0), p(2, 2)].forEach((q) => c.marcar(q));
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
