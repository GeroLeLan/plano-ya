// Mover, rotar y encontrar figuras en el plano armable (T1.9, R2.2).
// Todas devuelven objetos nuevos: la UI puede guardar el estado anterior.

import type { Ambiente, Punto2, Ubicacion } from '../model/types';
import { area } from '../geometry';
import { centroEnPlano, esquinasEnPlano, normalizarAngulo, rotarUbicacion } from './transformar';

const GRADO = Math.PI / 180;

/** Enganche del giro libre (design.md): se pega a múltiplos de 15° si queda a menos de 3°. */
export const ENGANCHE_GIRO = { paso: 15 * GRADO, margen: 3 * GRADO } as const;

function conUbicacion(figura: Ambiente, ubicacion: Ubicacion): Ambiente {
  return { ...figura, ubicacion };
}

/** Arrastra la figura (dx, dy) metros en el plano común. */
export function moverFigura(figura: Ambiente, dx: number, dy: number): Ambiente {
  const u = figura.ubicacion;
  return conUbicacion(figura, { ...u, x: u.x + dx, y: u.y + dy });
}

/**
 * Cómo girar:
 * - `paso`: los botones ↺ ↻, de a 90° exactos (1 = horario en pantalla, -1 = antihorario).
 * - `libre`: el gesto de dos dedos, `angulo` radianes; la rotación final se pega a
 *   un múltiplo de 15° si queda a menos de 3°.
 */
export type Giro = { tipo: 'paso'; sentido: 1 | -1 } | { tipo: 'libre'; angulo: number };

/** Si `rotacion` está a menos del margen de un múltiplo del paso, devuelve ese múltiplo. */
export function engancharRotacion(rotacion: number, enganche = ENGANCHE_GIRO): number {
  const cercano = Math.round(rotacion / enganche.paso) * enganche.paso;
  return Math.abs(rotacion - cercano) < enganche.margen ? normalizarAngulo(cercano) : normalizarAngulo(rotacion);
}

/**
 * Gira la figura alrededor de su centro (el centroide del área), así no "se
 * escapa" de debajo del dedo. Con la y hacia abajo (SVG), un ángulo positivo
 * gira en sentido horario en pantalla.
 */
export function rotarFigura(figura: Ambiente, giro: Giro): Ambiente {
  const actual = figura.ubicacion.rotacion;
  const deseada =
    giro.tipo === 'paso' ? actual + giro.sentido * (Math.PI / 2) : engancharRotacion(actual + giro.angulo);
  // Delta real (con el enganche incluido), para girar alrededor del centro.
  const delta = deseada - actual;
  const u = rotarUbicacion(figura.ubicacion, delta, centroEnPlano(figura));
  return conUbicacion(figura, u);
}

/** Punto dentro de un polígono (regla par-impar). Los bordes cuentan como afuera o adentro indistintamente. */
export function puntoEnPoligono(p: Punto2, poligono: readonly Punto2[]): boolean {
  let adentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i];
    const b = poligono[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      adentro = !adentro;
    }
  }
  return adentro;
}

/** Distancia de un punto a un segmento. */
export function distanciaPuntoSegmento(p: Punto2, a: Punto2, b: Punto2): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const largo2 = vx * vx + vy * vy;
  const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / largo2));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

function distanciaAlBorde(p: Punto2, poligono: readonly Punto2[]): number {
  let min = Infinity;
  for (let i = 0; i < poligono.length; i++) {
    min = Math.min(min, distanciaPuntoSegmento(p, poligono[i], poligono[(i + 1) % poligono.length]));
  }
  return min;
}

/**
 * La figura que está bajo el dedo (`punto`, en el plano común), o null.
 * Si hay varias (un objeto adentro de una habitación), gana la de menor
 * superficie: así se puede agarrar la mesa sin mover la habitación.
 * `tolerancia` (metros) deja tocar apenas afuera del borde, para dedos gordos;
 * solo se usa si el punto no cae adentro de ninguna figura.
 */
export function figuraEnPunto(figuras: readonly Ambiente[], punto: Punto2, tolerancia = 0): Ambiente | null {
  let mejor: { figura: Ambiente; area: number } | null = null;
  const enPlano = figuras.map((f) => ({ figura: f, esquinas: esquinasEnPlano(f) }));
  for (const { figura, esquinas } of enPlano) {
    if (!puntoEnPoligono(punto, esquinas)) continue;
    const a = area(esquinas);
    if (!mejor || a < mejor.area) mejor = { figura, area: a };
  }
  if (mejor) return mejor.figura;
  if (tolerancia <= 0) return null;
  let cercana: { figura: Ambiente; d: number } | null = null;
  for (const { figura, esquinas } of enPlano) {
    const d = distanciaAlBorde(punto, esquinas);
    if (d <= tolerancia && (!cercana || d < cercana.d)) cercana = { figura, d };
  }
  return cercana?.figura ?? null;
}
