// Imán entre paredes del plano armable (T1.9, R2.2).
//
// Al soltar una figura, si una de sus paredes quedó cerca (< 10 cm) y casi
// paralela (< 5°) a una pared de otra figura, se gira y se corre lo mínimo para
// que las dos queden sobre la misma línea. Si hay varios pares, gana el más
// cercano (y, a igual distancia, el más paralelo).

import type { Ambiente, Punto2 } from '../model/types';
import { distanciaPuntoSegmento } from './figura';
import { esquinasEnPlano, rotarUbicacion } from './transformar';

export interface OpcionesIman {
  /** Distancia máxima entre paredes, en metros. */
  distancia: number;
  /** Diferencia máxima de ángulo entre paredes, en radianes. */
  angulo: number;
}

/** Valores de design.md: 10 cm y 5°. */
export const IMAN_POR_DEFECTO: OpcionesIman = { distancia: 0.1, angulo: (5 * Math.PI) / 180 };

/** Las paredes que se pegaron (índices de lado, como en `Correccion.lado`). */
export interface Pegado {
  /** Id de la otra figura. */
  con: string;
  ladoPropio: number;
  ladoOtro: number;
}

export interface ResultadoIman {
  figura: Ambiente;
  /** null si no había ninguna pared lo bastante cerca: la figura vuelve igual. */
  pegado: Pegado | null;
}

// Paredes más cortas que esto (esquinas repetidas) no tienen dirección: se ignoran.
const LARGO_MINIMO = 1e-6;

interface Pared {
  a: Punto2;
  b: Punto2;
  lado: number;
}

function paredes(esquinas: readonly Punto2[]): Pared[] {
  const r: Pared[] = [];
  for (let i = 0; i < esquinas.length; i++) {
    const a = esquinas[i];
    const b = esquinas[(i + 1) % esquinas.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) > LARGO_MINIMO) r.push({ a, b, lado: i });
  }
  return r;
}

function direccion(p: Pared): number {
  return Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x);
}

/**
 * Cuánto hay que girar la pared `p` para que quede paralela a `q`, en (-π/2, π/2].
 * Las paredes son líneas: da igual hacia dónde apunta cada una (una habitación
 * al lado de otra tiene las paredes enfrentadas, recorridas en sentido contrario).
 */
function giroParaAlinear(p: Pared, q: Pared): number {
  let d = (direccion(q) - direccion(p)) % Math.PI;
  if (d <= -Math.PI / 2) d += Math.PI;
  if (d > Math.PI / 2) d -= Math.PI;
  return d;
}

function segmentosSeCruzan(p: Pared, q: Pared): boolean {
  const cruz = (o: Punto2, a: Punto2, b: Punto2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cruz(q.a, q.b, p.a);
  const d2 = cruz(q.a, q.b, p.b);
  const d3 = cruz(p.a, p.b, q.a);
  const d4 = cruz(p.a, p.b, q.b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Distancia mínima entre dos segmentos (0 si se cruzan). */
function distanciaEntreParedes(p: Pared, q: Pared): number {
  if (segmentosSeCruzan(p, q)) return 0;
  return Math.min(
    distanciaPuntoSegmento(p.a, q.a, q.b),
    distanciaPuntoSegmento(p.b, q.a, q.b),
    distanciaPuntoSegmento(q.a, p.a, p.b),
    distanciaPuntoSegmento(q.b, p.a, p.b),
  );
}

/**
 * Pega `figura` a la pared más cercana de `otras` si está a menos de
 * `opciones.distancia` y a menos de `opciones.angulo` de ser paralela.
 * `otras` puede incluir a la propia figura (se ignora por id).
 *
 * Cómo se corre "lo mínimo":
 * 1. Se gira alrededor del punto medio de la pared propia (así esa pared no se
 *    desliza a lo largo de sí misma).
 * 2. Se corre solo en perpendicular a la otra pared, hasta quedar sobre su línea.
 */
export function imanar(
  figura: Ambiente,
  otras: readonly Ambiente[],
  opciones: OpcionesIman = IMAN_POR_DEFECTO,
): ResultadoIman {
  const propias = paredes(esquinasEnPlano(figura));
  let mejor: { propia: Pared; otra: Pared; con: string; distancia: number; giro: number } | null = null;

  for (const otraFigura of otras) {
    if (otraFigura.id === figura.id) continue;
    for (const otra of paredes(esquinasEnPlano(otraFigura))) {
      for (const propia of propias) {
        const giro = giroParaAlinear(propia, otra);
        if (Math.abs(giro) >= opciones.angulo) continue;
        const d = distanciaEntreParedes(propia, otra);
        if (d >= opciones.distancia) continue;
        if (
          !mejor ||
          d < mejor.distancia - 1e-12 ||
          (Math.abs(d - mejor.distancia) <= 1e-12 && Math.abs(giro) < Math.abs(mejor.giro))
        ) {
          mejor = { propia, otra, con: otraFigura.id, distancia: d, giro };
        }
      }
    }
  }

  if (!mejor) return { figura, pegado: null };

  // 1. Girar alrededor del medio de la pared propia.
  const medio = { x: (mejor.propia.a.x + mejor.propia.b.x) / 2, y: (mejor.propia.a.y + mejor.propia.b.y) / 2 };
  const girada = rotarUbicacion(figura.ubicacion, mejor.giro, medio);

  // 2. Correr en perpendicular a la otra pared hasta su línea. El medio no se
  //    movió al girar, así que alcanza con medir su distancia con signo a la línea.
  const { a, b } = mejor.otra;
  const largo = Math.hypot(b.x - a.x, b.y - a.y);
  const nx = -(b.y - a.y) / largo;
  const ny = (b.x - a.x) / largo;
  const desvio = (medio.x - a.x) * nx + (medio.y - a.y) * ny;

  return {
    figura: { ...figura, ubicacion: { ...girada, x: girada.x - desvio * nx, y: girada.y - desvio * ny } },
    pegado: { con: mejor.con, ladoPropio: mejor.propia.lado, ladoOtro: mejor.otra.lado },
  };
}
