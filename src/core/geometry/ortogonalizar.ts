// Ortogonalizar esquinas casi rectas (T1.1, R1.3; mitiga el error del hit-test, design.md "Riesgos").
//
// Idea: la mayoría de las paredes de una casa son paralelas o perpendiculares entre sí.
// 1. Se busca la orientación dominante del ambiente (promedio de las direcciones de los
//    lados, módulo 90°, pesado por largo).
// 2. Cada lado que está a menos de `toleranciaGrados` de esos ejes se endereza al eje;
//    los demás (una ochava a 45°, por ejemplo) quedan como estaban.
// 3. Cada lado se representa como una recta que pasa por su punto medio, y cada esquina
//    nueva es la intersección de las rectas de sus dos lados. Anclar en el punto medio
//    reparte el error en vez de cargarlo en una sola esquina.

import type { Punto2 } from '../model/types';

export interface OpcionesOrtogonalizar {
  /** Cuánto se puede desviar un lado de los ejes para enderezarlo. Por defecto 5°. */
  toleranciaGrados?: number;
}

const TOLERANCIA_POR_DEFECTO = 5;
const EPS = 1e-12;

interface Recta {
  /** Punto por el que pasa (el punto medio del lado original). */
  p: Punto2;
  /** Dirección unitaria. */
  d: Punto2;
}

/** Diferencia entre dos ángulos, normalizada a [-π, π). */
function difAngulo(a: number, b: number): number {
  const d = (a - b) % (2 * Math.PI);
  if (d < -Math.PI) return d + 2 * Math.PI;
  if (d >= Math.PI) return d - 2 * Math.PI;
  return d;
}

/** Orientación dominante en [-π/4, π/4]: promedio de los ángulos ×4 (así 0°, 90°, 180° y 270° coinciden). */
function orientacionDominante(esquinas: readonly Punto2[]): number {
  const n = esquinas.length;
  let s = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    const a = esquinas[i];
    const b = esquinas[(i + 1) % n];
    const largo = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    s += largo * Math.sin(4 * ang);
    c += largo * Math.cos(4 * ang);
  }
  return Math.atan2(s, c) / 4;
}

function interseccion(r1: Recta, r2: Recta): Punto2 | null {
  const cruz = r1.d.x * r2.d.y - r1.d.y * r2.d.x;
  if (Math.abs(cruz) < 1e-9) return null; // paralelas: no hay esquina que corregir
  const dx = r2.p.x - r1.p.x;
  const dy = r2.p.y - r1.p.y;
  const t = (dx * r2.d.y - dy * r2.d.x) / cruz;
  return { x: r1.p.x + t * r1.d.x, y: r1.p.y + t * r1.d.y };
}

/**
 * Devuelve una copia de las esquinas con los ángulos casi rectos llevados a 90° exactos.
 * No modifica la entrada. Con menos de 3 esquinas devuelve una copia sin cambios.
 */
export function ortogonalizar(
  esquinas: readonly Punto2[],
  opciones: OpcionesOrtogonalizar = {},
): Punto2[] {
  const n = esquinas.length;
  const copia = esquinas.map((p) => ({ x: p.x, y: p.y }));
  if (n < 3) return copia;

  const tolerancia = ((opciones.toleranciaGrados ?? TOLERANCIA_POR_DEFECTO) * Math.PI) / 180;
  const base = orientacionDominante(esquinas);

  const rectas: (Recta | null)[] = esquinas.map((a, i) => {
    const b = esquinas[(i + 1) % n];
    const largo = Math.hypot(b.x - a.x, b.y - a.y);
    if (largo < EPS) return null; // esquina repetida: no define dirección
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    // Eje más cercano: base + k·90°.
    const k = Math.round(difAngulo(ang, base) / (Math.PI / 2));
    const eje = base + (k * Math.PI) / 2;
    const final = Math.abs(difAngulo(ang, eje)) <= tolerancia ? eje : ang;
    return {
      p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      d: { x: Math.cos(final), y: Math.sin(final) },
    };
  });

  // La esquina i está entre el lado i-1 y el lado i.
  return copia.map((original, i) => {
    const antes = rectas[(i - 1 + n) % n];
    const despues = rectas[i];
    if (!antes || !despues) return original;
    return interseccion(antes, despues) ?? original;
  });
}
