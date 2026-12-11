import { describe, expect, it } from 'vitest';
import type { Punto2 } from '../model/types';
import { area, areaConSigno, distancia, largosLados, perimetro } from './poligono';

// T1.1 pide error < 1e-6: toBeCloseTo(x, 7) exige |error| < 5e-8.
const P = 7;

const rectangulo: Punto2[] = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 3 },
  { x: 0, y: 3 },
];

// Ambiente en L: 5×4 al que le falta un rectángulo de 2×1.5 arriba a la derecha.
const enL: Punto2[] = [
  { x: 0, y: 0 },
  { x: 5, y: 0 },
  { x: 5, y: 2.5 },
  { x: 3, y: 2.5 },
  { x: 3, y: 4 },
  { x: 0, y: 4 },
];

// Irregular conocido: trapecio (0,0)(6,0)(5,3)(1,3) con un triángulo arriba hasta (3,5).
const irregular: Punto2[] = [
  { x: 0, y: 0 },
  { x: 6, y: 0 },
  { x: 5, y: 3 },
  { x: 3, y: 5 },
  { x: 1, y: 3 },
];

function rotar(ps: Punto2[], ang: number, dx = 0, dy = 0): Punto2[] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return ps.map((p) => ({ x: p.x * c - p.y * s + dx, y: p.x * s + p.y * c + dy }));
}

describe('distancia y lados (R1.3)', () => {
  it('distancia 3-4-5', () => {
    expect(distancia({ x: 1, y: 1 }, { x: 4, y: 5 })).toBeCloseTo(5, P);
  });

  it('lado i va de esquinas[i] a esquinas[i+1], el último cierra (convención de Correccion.lado, R3.2)', () => {
    const l = largosLados(rectangulo);
    expect(l).toHaveLength(4);
    [4, 3, 4, 3].forEach((v, i) => expect(l[i]).toBeCloseTo(v, P));
  });

  it('menos de 2 esquinas no tiene lados', () => {
    expect(largosLados([])).toEqual([]);
    expect(largosLados([{ x: 1, y: 1 }])).toEqual([]);
  });
});

describe('perímetro (R1.3)', () => {
  it('rectángulo 4×3 = 14 m', () => {
    expect(perimetro(rectangulo)).toBeCloseTo(14, P);
  });

  it('L = mismo perímetro que su rectángulo envolvente 5×4 = 18 m', () => {
    expect(perimetro(enL)).toBeCloseTo(18, P);
  });

  it('irregular: 6 + √10 + √8 + √8 + √10', () => {
    expect(perimetro(irregular)).toBeCloseTo(6 + 2 * Math.sqrt(10) + 2 * Math.sqrt(8), P);
  });

  it('con menos de 3 esquinas no hay polígono: 0', () => {
    expect(perimetro([{ x: 0, y: 0 }, { x: 1, y: 0 }])).toBe(0);
  });
});

describe('área (R1.3, R2.3)', () => {
  it('rectángulo 4×3 = 12 m²', () => {
    expect(area(rectangulo)).toBeCloseTo(12, P);
  });

  it('L = 5·4 − 2·1.5 = 17 m²', () => {
    expect(area(enL)).toBeCloseTo(17, P);
  });

  it('irregular: trapecio (6+4)/2·3 = 15 más triángulo 4·2/2 = 4 → 19 m²', () => {
    expect(area(irregular)).toBeCloseTo(19, P);
  });

  it('no depende del sentido en que se marcaron las esquinas', () => {
    const horario = [...enL].reverse();
    expect(areaConSigno(enL)).toBeGreaterThan(0);
    expect(areaConSigno(horario)).toBeLessThan(0);
    expect(area(horario)).toBeCloseTo(17, P);
  });

  it('no depende de rotar ni trasladar el ambiente (coordenadas AR arbitrarias)', () => {
    const movido = rotar(enL, 0.7, -12.3, 45.6);
    expect(area(movido)).toBeCloseTo(17, P);
    expect(perimetro(movido)).toBeCloseTo(18, P);
  });

  it('no depende de la esquina por la que se empezó', () => {
    const empezandoEn3 = [...irregular.slice(3), ...irregular.slice(0, 3)];
    expect(area(empezandoEn3)).toBeCloseTo(19, P);
  });

  it('con menos de 3 esquinas el área es 0', () => {
    expect(area([])).toBe(0);
    expect(area([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBe(0);
  });
});
