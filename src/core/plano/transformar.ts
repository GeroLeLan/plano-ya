// Transformaciones del plano armable (T1.9, R2.2). Puro: sin DOM.
//
// Una figura (habitación u objeto) vive en sus coordenadas locales y su
// `ubicacion` la lleva al plano común: primero se rota `rotacion` radianes
// alrededor del origen local y después se corre (x, y). Es la misma cuenta
// que `aPlanoGeneral` de plan2d; se repite acá porque core no puede depender
// de plan2d (plan2d depende de core, no al revés).

import { areaConSigno } from '../geometry';
import { esquinasCorregidas } from '../model/operaciones';
import type { Ambiente, Punto2, Ubicacion } from '../model/types';

/** Lleva un punto local de la figura al plano común. */
export function aPlano(p: Punto2, u: Ubicacion): Punto2 {
  const c = Math.cos(u.rotacion);
  const s = Math.sin(u.rotacion);
  return { x: p.x * c - p.y * s + u.x, y: p.x * s + p.y * c + u.y };
}

/** Esquinas de la figura en el plano común, con las correcciones ya aplicadas. */
export function esquinasEnPlano(figura: Ambiente): Punto2[] {
  return esquinasCorregidas(figura).map((p) => aPlano(p, figura.ubicacion));
}

/**
 * Centro de la figura en coordenadas locales: el centroide del área (para una
 * L cae donde "pesa" la figura, no en el medio del rectángulo que la encierra).
 * Si el área es casi cero, el promedio de las esquinas.
 */
export function centroLocal(esquinas: readonly Punto2[]): Punto2 {
  const a = areaConSigno(esquinas);
  const n = esquinas.length;
  if (Math.abs(a) < 1e-12) {
    const sx = esquinas.reduce((s, p) => s + p.x, 0);
    const sy = esquinas.reduce((s, p) => s + p.y, 0);
    return { x: sx / n, y: sy / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const p = esquinas[i];
    const q = esquinas[(i + 1) % n];
    const cruz = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * cruz;
    cy += (p.y + q.y) * cruz;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

/** Centro de la figura en el plano común. */
export function centroEnPlano(figura: Ambiente): Punto2 {
  return aPlano(centroLocal(esquinasCorregidas(figura)), figura.ubicacion);
}

/** Lleva un ángulo a (-π, π]. Así la rotación guardada no crece sin fin. */
export function normalizarAngulo(a: number): number {
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

/**
 * Gira la ubicación `delta` radianes alrededor de `pivote` (un punto del plano
 * común): el pivote queda quieto y todo lo demás gira a su alrededor.
 */
export function rotarUbicacion(u: Ubicacion, delta: number, pivote: Punto2): Ubicacion {
  const c = Math.cos(delta);
  const s = Math.sin(delta);
  const dx = u.x - pivote.x;
  const dy = u.y - pivote.y;
  return {
    x: pivote.x + dx * c - dy * s,
    y: pivote.y + dx * s + dy * c,
    rotacion: normalizarAngulo(u.rotacion + delta),
  };
}
