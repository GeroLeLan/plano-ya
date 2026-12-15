// Plano de medición según la superficie (T1.7, R1.5).
import { describe, expect, it } from 'vitest';
import {
  area3d,
  clasificarSuperficie,
  distanciaEnPlano,
  planoDeMedicion,
  proyectarEnPlano,
} from './superficie';

const v = (x: number, y: number, z: number) => ({ x, y, z });

describe('clasificarSuperficie (R1.5)', () => {
  it('piso y techo son horizontales; una pared es vertical; una rampa es inclinada', () => {
    expect(clasificarSuperficie(v(0, 1, 0))).toBe('horizontal');
    expect(clasificarSuperficie(v(0, -1, 0))).toBe('horizontal'); // techo
    expect(clasificarSuperficie(v(0.1, 0.99, 0))).toBe('horizontal');
    expect(clasificarSuperficie(v(1, 0, 0))).toBe('vertical');
    expect(clasificarSuperficie(v(0, 0.1, -0.99))).toBe('vertical');
    expect(clasificarSuperficie(v(0, 0.7, 0.7))).toBe('inclinada');
    expect(clasificarSuperficie(null)).toBe('punto');
  });
});

describe('planoDeMedicion (R1.5)', () => {
  it('auto: horizontal mide en planta e ignora la altura', () => {
    const plano = planoDeMedicion('auto', v(0, 2.5, 0), v(0, -1, 0)); // techo
    expect(plano.tipo).toBe('horizontal');
    expect(distanciaEnPlano(plano, v(0, 2.5, 0), v(3, 2.45, 4))).toBeCloseTo(5, 9);
  });

  it('auto: en una pared mide sobre la pared, sin el error de profundidad', () => {
    // Pared en z = -2 mirando hacia +z.
    const plano = planoDeMedicion('auto', v(0, 1, -2), v(0, 0, 1));
    expect(plano.tipo).toBe('vertical');
    // 3 m a lo largo y 1 m de alto; 5 cm de ruido en profundidad no suman.
    expect(distanciaEnPlano(plano, v(0, 1, -2), v(3, 2, -1.95))).toBeCloseTo(Math.hypot(3, 1), 9);
    const q = proyectarEnPlano(plano, v(0, 2, -2))!;
    expect(q.x).toBeCloseTo(0, 9);
    expect(q.y).toBeCloseTo(-1, 9); // más alto = más arriba en el dibujo (y hacia abajo)
  });

  it('auto: sin plano o inclinada mide en 3D', () => {
    expect(planoDeMedicion('auto', v(0, 0, 0), null).tipo).toBe('3d');
    expect(planoDeMedicion('auto', v(0, 0, 0), v(0, 0.7, 0.7)).tipo).toBe('3d');
    const plano = planoDeMedicion('auto', v(0, 0, 0), null);
    expect(distanciaEnPlano(plano, v(0, 0, 0), v(1, 2, 2))).toBeCloseTo(3, 9);
    expect(proyectarEnPlano(plano, v(1, 1, 1))).toBeNull();
  });

  it('el modo forzado gana sobre la superficie', () => {
    expect(planoDeMedicion('horizontal', v(0, 0, 0), null).tipo).toBe('horizontal');
    expect(planoDeMedicion('3d', v(0, 0, 0), v(0, 1, 0)).tipo).toBe('3d');
  });
});

describe('area3d', () => {
  it('da el área de un polígono plano en cualquier orientación', () => {
    // Rectángulo 4 x 3 en el techo (horizontal).
    expect(area3d([v(0, 2.5, 0), v(4, 2.5, 0), v(4, 2.5, 3), v(0, 2.5, 3)])).toBeCloseTo(12, 9);
    // Rectángulo 2 x 1 en una pared inclinada 45°.
    const s = Math.SQRT1_2;
    expect(area3d([v(0, 0, 0), v(2, 0, 0), v(2, s, s), v(0, s, s)])).toBeCloseTo(2, 9);
  });
});
