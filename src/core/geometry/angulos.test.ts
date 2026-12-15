import { describe, expect, it } from 'vitest';
import { esquinasNoRectas } from './angulos';

// T1.8 · R3.4: aviso de esquinas que se alejan de 90°.
describe('esquinasNoRectas (R3.4)', () => {
  const rect = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 3 },
    { x: 0, y: 3 },
  ];

  it('un rectángulo perfecto no tiene esquinas torcidas', () => {
    expect(esquinasNoRectas(rect, 10)).toEqual([]);
  });

  it('marca una esquina a 80° con el tope en 10° solo si se pasa', () => {
    // La esquina 2 se corre para que el ángulo ahí sea de 80° (10° justos no se marcan).
    const x = 3 / Math.tan((80 * Math.PI) / 180);
    const torcida = [rect[0], rect[1], { x: 4 + x, y: 3 }, rect[3]];
    const r = esquinasNoRectas(torcida, 9);
    expect(r.map((e) => e.indice)).toContain(2);
    expect(r.find((e) => e.indice === 2)!.grados).toBeCloseTo(80, 6);
    expect(esquinasNoRectas(torcida, 11).map((e) => e.indice)).not.toContain(2);
  });

  it('una L tiene 6 esquinas rectas: la que mira hacia adentro también vale 90°', () => {
    const L = [
      { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 4 }, { x: 0, y: 4 },
    ];
    expect(esquinasNoRectas(L, 1)).toEqual([]);
  });

  it('una ochava a 45° marca sus dos esquinas (135°)', () => {
    const ochava = [
      { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 3, y: 3 }, { x: 0, y: 3 },
    ];
    expect(esquinasNoRectas(ochava).map((e) => e.indice)).toEqual([2, 3]);
  });

  it('ignora esquinas repetidas y menos de 3 puntos', () => {
    expect(esquinasNoRectas([rect[0], rect[1]])).toEqual([]);
    expect(esquinasNoRectas([rect[0], rect[0], rect[1], rect[2], rect[3]]).length).toBeLessThanOrEqual(2);
  });
});
