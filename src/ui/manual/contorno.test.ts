// Tests de la carga a mano (T2.6, R3.5). Ver design.md, "Cargar medidas a mano".
import { describe, expect, it } from 'vitest';
import { area, esquinasNoRectas, perimetro } from '../../core/geometry';
import { avisoCierre, contornoPorParedes, contornoRectangulo, leerNumero, type ParedManual } from './contorno';

const der = (largo: number, angulo = 90): ParedManual => ({ largo, doblar: 'derecha', angulo });
const izq = (largo: number, angulo = 90): ParedManual => ({ largo, doblar: 'izquierda', angulo });

function ok(r: ReturnType<typeof contornoPorParedes>) {
  if (!r.ok) throw new Error(r.motivo);
  return r;
}

describe('leerNumero (R3.5)', () => {
  it('acepta coma o punto', () => {
    expect(leerNumero('3,45')).toBe(3.45);
    expect(leerNumero(' 3.45 ')).toBe(3.45);
    expect(leerNumero('4')).toBe(4);
    expect(leerNumero(',5')).toBe(0.5);
  });
  it('rechaza lo que no es un número', () => {
    for (const t of ['', 'abc', '3,4,5', '-2', '3 m', '1e3']) expect(leerNumero(t)).toBeNull();
  });
});

describe('contornoRectangulo (R3.5)', () => {
  it('arma un rectángulo de largo × ancho con ángulos rectos', () => {
    const r = contornoRectangulo(4, 3);
    if (!r.ok) throw new Error(r.motivo);
    expect(area(r.esquinas)).toBeCloseTo(12, 9);
    expect(perimetro(r.esquinas)).toBeCloseTo(14, 9);
    expect(r.angulosRectos).toBe(true);
    expect(r.cierre).toBe(0);
  });
  it('rechaza largos fuera de rango', () => {
    expect(contornoRectangulo(0, 3).ok).toBe(false);
    expect(contornoRectangulo(4, -1).ok).toBe(false);
    const cm = contornoRectangulo(400, 300);
    expect(cm.ok).toBe(false);
    if (!cm.ok) expect(cm.motivo).toMatch(/metros/);
  });
});

describe('contornoPorParedes (R3.5)', () => {
  it('rectángulo pared por pared, doblando a la derecha', () => {
    const r = ok(contornoPorParedes([der(4), der(3), der(4), der(3)]));
    expect(area(r.esquinas)).toBeCloseTo(12, 9);
    expect(r.cierre).toBeCloseTo(0, 9);
    expect(r.angulosRectos).toBe(true);
    expect(r.esquinas[0]).toEqual({ x: 0, y: 0 });
  });

  it('L con un giro a la izquierda', () => {
    // 5×4 con un rincón de 2×2 menos: 20 − 4 = 16 m².
    const r = ok(contornoPorParedes([der(5), der(2), izq(2), der(2), der(3), der(4)]));
    expect(area(r.esquinas)).toBeCloseTo(16, 9);
    expect(perimetro(r.esquinas)).toBeCloseTo(18, 9);
    expect(esquinasNoRectas(r.esquinas, 1e-6)).toHaveLength(0);
    expect(r.angulosRectos).toBe(true);
  });

  it('chanfle a 135°: no queda con ángulos rectos', () => {
    const c = Math.SQRT2; // la diagonal del chanfle de 1 m × 1 m
    const r = ok(contornoPorParedes([der(4, 135), der(c, 135), der(2), der(5), der(3)]));
    expect(area(r.esquinas)).toBeCloseTo(5 * 3 - 0.5, 9);
    expect(r.angulosRectos).toBe(false);
  });

  it('reparte un cierre de 3 cm y la primera esquina no se mueve', () => {
    const r = ok(contornoPorParedes([der(4.03), der(3), der(4), der(3)]));
    expect(r.cierre).toBeCloseTo(0.03, 9);
    expect(r.esquinas[0]).toEqual({ x: 0, y: 0 });
    expect(area(r.esquinas)).toBeCloseTo(12, 1);
    expect(avisoCierre(r.cierre)).toBe('No cerraba por 3 cm: lo repartí entre las paredes.');
  });

  it('en el reparto cada esquina se corre más cuanto más lejos está en el recorrido', () => {
    const r = ok(contornoPorParedes([der(4.03), der(3), der(4), der(3)]));
    // Recorrido sin repartir: termina en (0,03; 0), 3 cm después del inicio.
    const crudo = [{ x: 0, y: 0 }, { x: 4.03, y: 0 }, { x: 4.03, y: 3 }, { x: 0.03, y: 3 }];
    const corrimiento = r.esquinas.map((e, i) => Math.hypot(e.x - crudo[i].x, e.y - crudo[i].y));
    expect(corrimiento[0]).toBe(0);
    expect(corrimiento[3]).toBeCloseTo((0.03 * 11.03) / 14.03, 9);
    for (let i = 1; i < corrimiento.length; i++) expect(corrimiento[i]).toBeGreaterThan(corrimiento[i - 1] - 1e-12);
  });

  it('acepta ángulos de 1° a 179° y rechaza largos de más de 100 m', () => {
    const borde = contornoPorParedes([der(4), der(3, 179), der(4), der(3)]);
    expect(borde.ok || !/ángulo/.test(borde.motivo)).toBe(true);
    const uno = contornoPorParedes([der(4, 1), der(3), der(4), der(3)]);
    expect(uno.ok || !/ángulo/.test(uno.motivo)).toBe(true);
    const r = contornoPorParedes([der(400), der(300), der(400), der(300)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/metros/);
  });

  it('rechaza un cierre de 50 cm y dice cuánto falta', () => {
    const r = contornoPorParedes([der(4.5), der(3), der(4), der(3)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/50 cm/);
  });

  it('rechaza un contorno que se cruza', () => {
    // Moño: cierra en el inicio pero los lados se cruzan.
    const d = Math.hypot(3, 4);
    const ang = (Math.atan2(4, 3) * 180) / Math.PI; // ángulo entre la diagonal y el lado horizontal
    const r = contornoPorParedes([der(3, ang), izq(d, ang), izq(3, ang), izq(d)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/cruza/);
  });

  it('pide al menos 3 paredes', () => {
    expect(contornoPorParedes([der(1), der(1)]).ok).toBe(false);
  });

  it('rechaza largos y ángulos fuera de rango', () => {
    expect(contornoPorParedes([der(4), der(0), der(4), der(3)]).ok).toBe(false);
    expect(contornoPorParedes([der(4), der(3, 180), der(4), der(3)]).ok).toBe(false);
    expect(contornoPorParedes([der(4), der(3, 0), der(4), der(3)]).ok).toBe(false);
    expect(contornoPorParedes([der(4), der(3, Number.NaN), der(4), der(3)]).ok).toBe(false);
  });

  it('el giro de la última pared no cuenta', () => {
    const r = ok(contornoPorParedes([der(4), der(3), der(4), izq(3, 30)]));
    expect(area(r.esquinas)).toBeCloseTo(12, 9);
    expect(r.angulosRectos).toBe(true);
  });

  it('triángulo rectángulo 3-4-5', () => {
    const a = (Math.atan2(4, 3) * 180) / Math.PI;
    const r = ok(contornoPorParedes([der(3, 90), der(4, 90 - a), der(5, a)]));
    expect(area(r.esquinas)).toBeCloseTo(6, 9);
    expect(r.angulosRectos).toBe(false);
  });
});

describe('avisoCierre', () => {
  it('no avisa si cerraba', () => expect(avisoCierre(0.001)).toBeNull());
});
