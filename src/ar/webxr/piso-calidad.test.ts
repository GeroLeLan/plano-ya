// Tests de piso (R1.2) y calidad del seguimiento (R1.4).
import { describe, expect, it } from 'vitest';
import { EvaluadorCalidad, anguloEntre, type MuestraSeguimiento } from './calidad';
import { EstimadorPiso, esHorizontalHaciaArriba } from './piso';
import { rotX } from './fakes-xr.test-utils';

describe('esHorizontalHaciaArriba (R1.2)', () => {
  it('acepta el piso y pequeñas inclinaciones, rechaza paredes y techos', () => {
    expect(esHorizontalHaciaArriba(rotX(0))).toBe(true);
    expect(esHorizontalHaciaArriba(rotX((10 * Math.PI) / 180))).toBe(true);
    expect(esHorizontalHaciaArriba(rotX((30 * Math.PI) / 180))).toBe(false);
    expect(esHorizontalHaciaArriba(rotX(Math.PI / 2))).toBe(false); // pared
    expect(esHorizontalHaciaArriba(rotX(Math.PI))).toBe(false); // techo
  });
});

describe('EstimadorPiso (R1.2)', () => {
  it('null hasta tener suficientes impactos', () => {
    const e = new EstimadorPiso();
    for (let i = 0; i < 4; i++) e.agregar(-1.4);
    expect(e.altura()).toBeNull();
    e.agregar(-1.4);
    expect(e.altura()).toBeCloseTo(-1.4, 6);
  });

  it('elige la superficie más baja (piso) y no una mesa', () => {
    const e = new EstimadorPiso();
    for (let i = 0; i < 20; i++) e.agregar(-0.65); // mesa
    for (let i = 0; i < 6; i++) e.agregar(-1.405); // piso
    expect(e.altura()).toBeCloseTo(-1.405, 6);
  });

  it('ignora impactos sueltos con ruido', () => {
    const e = new EstimadorPiso();
    e.agregar(-3); // ruido
    for (let i = 0; i < 6; i++) e.agregar(-1.4);
    expect(e.altura()).toBeCloseTo(-1.4, 6);
  });
});

function muestra(t: number, x: number, extra: Partial<MuestraSeguimiento> = {}): MuestraSeguimiento {
  return {
    hayImpacto: true,
    posicionEmulada: false,
    posicion: { x, y: 1.5, z: 0 },
    orientacion: { x: 0, y: 0, z: 0, w: 1 },
    tiempoMs: t,
    ...extra,
  };
}

describe('EvaluadorCalidad (R1.4)', () => {
  it('buena si se mueve despacio y hay superficie', () => {
    const e = new EvaluadorCalidad();
    let c = 'buena';
    for (let i = 0; i < 30; i++) c = e.evaluar(muestra(i * 16, i * 0.003)); // ~0.2 m/s
    expect(c).toBe('buena');
  });

  it('mala si no hay superficie bajo la retícula', () => {
    expect(new EvaluadorCalidad().evaluar(muestra(0, 0, { hayImpacto: false }))).toBe('mala');
  });

  it('mala si se perdió el seguimiento (posición emulada)', () => {
    expect(new EvaluadorCalidad().evaluar(muestra(0, 0, { posicionEmulada: true }))).toBe('mala');
  });

  it('mala si se mueve rápido, y vuelve a buena al frenar', () => {
    const e = new EvaluadorCalidad();
    let c = 'buena';
    let x = 0;
    for (let i = 0; i < 30; i++) c = e.evaluar(muestra(i * 16, (x += 0.032))); // 2 m/s
    expect(c).toBe('mala');
    for (let i = 30; i < 90; i++) c = e.evaluar(muestra(i * 16, x));
    expect(c).toBe('buena');
  });

  it('mala si gira rápido', () => {
    const e = new EvaluadorCalidad();
    let c = 'buena';
    for (let i = 0; i < 30; i++) {
      c = e.evaluar(muestra(i * 16, 0, { orientacion: rotX(i * 0.08) })); // 5 rad/s
    }
    expect(c).toBe('mala');
  });

  it('anguloEntre da el ángulo de la rotación', () => {
    expect(anguloEntre(rotX(0), rotX(0.5))).toBeCloseTo(0.5, 6);
  });
});
