import { describe, expect, it } from 'vitest';
import { area } from './poligono';
import { proyectarAlPiso, proyectarEsquinas } from './proyeccion';

describe('proyección al piso (R1.2, R1.3)', () => {
  it('descarta la altura: (x, y, z) → (x, z)', () => {
    expect(proyectarAlPiso({ x: 1.5, y: -1.2, z: -3 })).toEqual({ x: 1.5, y: -3 });
  });

  it('esquinas marcadas a distintas alturas (ruido del hit-test) dan el mismo plano', () => {
    const marcadas = [
      { x: 0, y: -1.31, z: 0 },
      { x: 4, y: -1.29, z: 0 },
      { x: 4, y: -1.3, z: -3 },
      { x: 0, y: -1.32, z: -3 },
    ];
    const piso = proyectarEsquinas(marcadas);
    expect(piso).toHaveLength(4);
    expect(area(piso)).toBeCloseTo(12, 7);
  });
});
