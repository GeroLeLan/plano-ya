// Esquinas que no son rectas (T1.8, R3.4): para avisarle al usuario antes de que
// active "Todos los ángulos son rectos" en un ambiente que en realidad no lo es.

import type { Punto2 } from '../model/types';

export interface EsquinaNoRecta {
  /** Índice de la esquina en el arreglo recibido. */
  indice: number;
  /** La esquina tal cual vino (no se copia el arreglo entero, solo este punto). */
  punto: Punto2;
  /** Ángulo entre sus dos lados, en grados, de 0 a 180. */
  grados: number;
}

/**
 * Devuelve las esquinas cuyo ángulo se aleja más de `gradosTolerancia` de 90°.
 * El ángulo es el que forman los dos lados que llegan a la esquina (de 0° a 180°),
 * así que una esquina hacia adentro de una L (270° por dentro) también cuenta como 90°.
 * Las esquinas repetidas (lado de largo 0) no definen ángulo y se saltean.
 */
export function esquinasNoRectas(
  esquinas: readonly Punto2[],
  gradosTolerancia = 10,
): EsquinaNoRecta[] {
  const n = esquinas.length;
  const resultado: EsquinaNoRecta[] = [];
  if (n < 3) return resultado;
  for (let i = 0; i < n; i++) {
    const p = esquinas[i];
    const antes = esquinas[(i - 1 + n) % n];
    const despues = esquinas[(i + 1) % n];
    const ax = antes.x - p.x;
    const ay = antes.y - p.y;
    const bx = despues.x - p.x;
    const by = despues.y - p.y;
    const largos = Math.hypot(ax, ay) * Math.hypot(bx, by);
    if (largos < 1e-12) continue;
    const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / largos));
    const grados = (Math.acos(cos) * 180) / Math.PI;
    if (Math.abs(grados - 90) > gradosTolerancia) resultado.push({ indice: i, punto: p, grados });
  }
  return resultado;
}
