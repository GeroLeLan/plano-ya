// Etiqueta de la retícula (T1.11, R1.7): proyección a la pantalla.
import { describe, expect, it } from 'vitest';
import { anilloEnPantalla, proyectarAPantalla } from './pantalla';
import { DIAMETRO_ANILLO, RADIO_EXTERNO, verticesDisco } from './reticula';

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Perspectiva simple: fov 90°, aspecto 1, cerca 0,1, lejos 100 (column-major). */
const P = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -100.1 / 99.9, -1, 0, 0, -20 / 99.9, 0];

describe('proyectarAPantalla (R1.7)', () => {
  it('un punto adelante en el eje queda en el centro de la pantalla', () => {
    const c = proyectarAPantalla(P, I, { x: 0, y: 0, z: -2 })!;
    expect(c.x).toBeCloseTo(0.5, 9);
    expect(c.y).toBeCloseTo(0.5, 9);
  });

  it('arriba a la derecha en el mundo es arriba a la derecha en pantalla (y hacia abajo)', () => {
    const c = proyectarAPantalla(P, I, { x: 1, y: 1, z: -2 })!;
    expect(c.x).toBeCloseTo(0.75, 9);
    expect(c.y).toBeCloseTo(0.25, 9);
  });

  it('atrás de la cámara o fuera de la pantalla: null', () => {
    expect(proyectarAPantalla(P, I, { x: 0, y: 0, z: 2 })).toBeNull();
    expect(proyectarAPantalla(P, I, { x: 5, y: 0, z: -2 })).toBeNull();
  });

  it('usa la matriz de vista: la cámara corrida 1 m a la derecha ve el punto a la izquierda', () => {
    const vista = [...I];
    vista[12] = -1; // mundo → cámara con la cámara en x = 1
    const c = proyectarAPantalla(P, vista, { x: 0, y: 0, z: -2 })!;
    expect(c.x).toBeCloseTo(0.25, 9);
  });
});

describe('anilloEnPantalla (R1.7)', () => {
  it('el radio en pantalla se achica con la distancia', () => {
    const cerca = anilloEnPantalla(P, I, I, { x: 0, y: 0, z: -1 }, RADIO_EXTERNO)!;
    const lejos = anilloEnPantalla(P, I, I, { x: 0, y: 0, z: -2 }, RADIO_EXTERNO)!;
    expect(cerca.radio).toBeCloseTo(RADIO_EXTERNO / 2, 9);
    expect(lejos.radio).toBeCloseTo(cerca.radio / 2, 9);
  });

  it('el anillo mide 18 cm y el punto central 1 cm', () => {
    expect(DIAMETRO_ANILLO).toBeCloseTo(0.18, 12);
    const v = verticesDisco();
    expect(Math.hypot(v[2], v[3]) * 2).toBeCloseTo(0.01, 9);
  });
});
