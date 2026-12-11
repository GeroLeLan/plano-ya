// Medidas de un polígono en el plano del piso (T1.1, R1.3, R2.3).
// Funciones puras: reciben esquinas en orden (polígono cerrado implícito) y no las modifican.
// Unidades: metros y m².

import type { Punto2 } from '../model/types';

/** Distancia entre dos puntos del piso, en metros. */
export function distancia(a: Punto2, b: Punto2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Largo de cada lado. El lado `i` va de esquinas[i] a esquinas[(i + 1) % n],
 * la misma convención que `Correccion.lado` en types.ts (R3.2).
 */
export function largosLados(esquinas: readonly Punto2[]): number[] {
  const n = esquinas.length;
  if (n < 2) return [];
  return esquinas.map((p, i) => distancia(p, esquinas[(i + 1) % n]));
}

/** Perímetro del polígono cerrado, en metros (R1.3). */
export function perimetro(esquinas: readonly Punto2[]): number {
  if (esquinas.length < 3) return 0;
  return largosLados(esquinas).reduce((suma, l) => suma + l, 0);
}

/**
 * Área con signo (fórmula del cordón / shoelace): positiva si las esquinas van
 * en sentido antihorario, negativa si van en sentido horario.
 */
export function areaConSigno(esquinas: readonly Punto2[]): number {
  const n = esquinas.length;
  if (n < 3) return 0;
  let doble = 0;
  for (let i = 0; i < n; i++) {
    const a = esquinas[i];
    const b = esquinas[(i + 1) % n];
    doble += a.x * b.y - b.x * a.y;
  }
  return doble / 2;
}

/**
 * Superficie del polígono en m² (R1.3, R2.3). No depende del sentido en que
 * el usuario marcó las esquinas. Supone un polígono simple (sin lados que se crucen).
 */
export function area(esquinas: readonly Punto2[]): number {
  return Math.abs(areaConSigno(esquinas));
}
