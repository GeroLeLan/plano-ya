// Helpers geométricos mínimos y locales del plano 2D.
// La geometría "oficial" es T1.1 (src/core/geometry). Estos se duplican a propósito
// para que T1.5 no dependa de una tarea paralela; cuando T1.1 esté mergeada se pueden
// reemplazar por los de core/geometry sin cambiar la salida del SVG.
import type { Punto2, Ubicacion } from '../core/model/types';

/** Área con signo (shoelace). Positiva si las esquinas giran en sentido antihorario (eje y hacia arriba). */
export function areaConSigno(esquinas: readonly Punto2[]): number {
  let suma = 0;
  for (let i = 0; i < esquinas.length; i++) {
    const a = esquinas[i]!;
    const b = esquinas[(i + 1) % esquinas.length]!;
    suma += a.x * b.y - b.x * a.y;
  }
  return suma / 2;
}

/** Superficie en m² (R1.3). */
export function area(esquinas: readonly Punto2[]): number {
  return Math.abs(areaConSigno(esquinas));
}

/** Largo del lado i, que va de esquinas[i] a esquinas[(i + 1) % n]. */
export function largoLado(esquinas: readonly Punto2[], i: number): number {
  const a = esquinas[i]!;
  const b = esquinas[(i + 1) % esquinas.length]!;
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Perímetro en metros (R1.3). Con menos de 3 esquinas no hay polígono cerrado. */
export function perimetro(esquinas: readonly Punto2[]): number {
  if (esquinas.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < esquinas.length; i++) total += largoLado(esquinas, i);
  return total;
}

/** Pasa una esquina de coordenadas locales del ambiente al plano general (rotar y después trasladar, R2.2). */
export function aPlanoGeneral(p: Punto2, u: Ubicacion): Punto2 {
  const c = Math.cos(u.rotacion);
  const s = Math.sin(u.rotacion);
  return { x: p.x * c - p.y * s + u.x, y: p.x * s + p.y * c + u.y };
}
