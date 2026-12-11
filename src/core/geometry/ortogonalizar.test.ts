import { describe, expect, it } from 'vitest';
import type { Punto2 } from '../model/types';
import { ortogonalizar } from './ortogonalizar';
import { area, perimetro } from './poligono';

const P = 7; // error < 1e-6 (T1.1)

/** Ángulo interior en la esquina i, en grados (sin signo). */
function anguloEn(ps: Punto2[], i: number): number {
  const n = ps.length;
  const a = ps[(i - 1 + n) % n];
  const b = ps[i];
  const c = ps[(i + 1) % n];
  const u = { x: a.x - b.x, y: a.y - b.y };
  const v = { x: c.x - b.x, y: c.y - b.y };
  const cos = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

function rotar(ps: Punto2[], ang: number): Punto2[] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return ps.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
}

describe('ortogonalizar (R1.3, mitiga error del hit-test)', () => {
  it('un rectángulo exacto queda igual', () => {
    const r = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ];
    const o = ortogonalizar(r);
    o.forEach((p, i) => {
      expect(p.x).toBeCloseTo(r[i].x, P);
      expect(p.y).toBeCloseTo(r[i].y, P);
    });
  });

  it('un rectángulo con ruido de unos cm queda con 4 ángulos de 90° y área cercana', () => {
    const conRuido = [
      { x: 0.02, y: -0.01 },
      { x: 4.03, y: 0.04 },
      { x: 3.98, y: 3.02 },
      { x: -0.03, y: 2.97 },
    ];
    const o = ortogonalizar(conRuido);
    for (let i = 0; i < 4; i++) expect(anguloEn(o, i)).toBeCloseTo(90, P);
    expect(area(o)).toBeCloseTo(12, 0); // ±0.5 m²: solo verifica que no se deforma
  });

  it('funciona aunque el ambiente esté girado en el espacio AR', () => {
    const girado = rotar(
      [
        { x: 0, y: 0 },
        { x: 4, y: 0.05 },
        { x: 4.02, y: 3 },
        { x: 0, y: 3.01 },
      ],
      0.6,
    );
    const o = ortogonalizar(girado);
    for (let i = 0; i < 4; i++) expect(anguloEn(o, i)).toBeCloseTo(90, P);
  });

  it('una L con ruido queda con todos sus ángulos en 90° o 270°', () => {
    const lConRuido = [
      { x: 0, y: 0 },
      { x: 5.01, y: 0.03 },
      { x: 5, y: 2.52 },
      { x: 3.02, y: 2.49 },
      { x: 2.99, y: 4.01 },
      { x: 0.02, y: 3.98 },
    ];
    const o = ortogonalizar(lConRuido);
    for (let i = 0; i < o.length; i++) expect(anguloEn(o, i)).toBeCloseTo(90, P);
    expect(area(o)).toBeCloseTo(17, 0);
  });

  it('una L exacta conserva área y perímetro (17 m², 18 m)', () => {
    const l = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 2.5 },
      { x: 3, y: 2.5 },
      { x: 3, y: 4 },
      { x: 0, y: 4 },
    ];
    const o = ortogonalizar(l);
    expect(area(o)).toBeCloseTo(17, P);
    expect(perimetro(o)).toBeCloseTo(18, P);
  });

  it('respeta una ochava a 45° (no es casi recta) y endereza el resto', () => {
    // Rectángulo 4×3 con la esquina (4,3) cortada por una ochava de (4,2) a (3,3).
    const conOchava = [
      { x: 0, y: 0 },
      { x: 4, y: 0.03 },
      { x: 4.02, y: 2 },
      { x: 3, y: 3 },
      { x: 0.01, y: 2.98 },
    ];
    const o = ortogonalizar(conOchava);
    expect(anguloEn(o, 0)).toBeCloseTo(90, P);
    expect(anguloEn(o, 1)).toBeCloseTo(90, P);
    expect(anguloEn(o, 4)).toBeCloseTo(90, P);
    // La ochava queda cerca de 45° respecto de las paredes (135° interiores).
    expect(Math.abs(anguloEn(o, 2) - 135)).toBeLessThan(2);
    expect(Math.abs(anguloEn(o, 3) - 135)).toBeLessThan(2);
  });

  it('un polígono irregular sin ángulos casi rectos no cambia', () => {
    const irregular = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 5, y: 3 },
      { x: 3, y: 5 },
      { x: 1, y: 3 },
    ];
    // Ningún lado está a menos de 5° de los ejes dominantes: las esquinas no se mueven.
    const o = ortogonalizar(irregular, { toleranciaGrados: 5 });
    o.forEach((p, i) => {
      expect(p.x).toBeCloseTo(irregular[i].x, P);
      expect(p.y).toBeCloseTo(irregular[i].y, P);
    });
    expect(area(o)).toBeCloseTo(19, P);
  });

  it('con tolerancia 0 no endereza nada', () => {
    const conRuido = [
      { x: 0, y: 0 },
      { x: 4, y: 0.05 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ];
    const o = ortogonalizar(conRuido, { toleranciaGrados: 0 });
    o.forEach((p, i) => {
      expect(p.x).toBeCloseTo(conRuido[i].x, P);
      expect(p.y).toBeCloseTo(conRuido[i].y, P);
    });
  });

  it('no modifica la entrada y tolera casos chicos', () => {
    const entrada = [
      { x: 0, y: 0 },
      { x: 4, y: 0.05 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ];
    const copia = JSON.parse(JSON.stringify(entrada));
    ortogonalizar(entrada);
    expect(entrada).toEqual(copia);
    expect(ortogonalizar([])).toEqual([]);
    expect(ortogonalizar([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  });
});
