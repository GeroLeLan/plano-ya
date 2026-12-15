// Lógica pura de la vista "Plano" (T2.3, R2.2): pasar de la pantalla a metros,
// traducir dos dedos a un giro y aplicar los cambios al proyecto. Sin DOM, con tests.
// Mover, rotar e imán son de src/core/plano (T1.9); acá solo se combinan.
import {
  actualizarAmbiente,
  cambiarAngulosRectos,
  ErrorModelo,
  renombrarAmbiente,
} from '../../core/model/operaciones';
import type { Ambiente, Proyecto, Punto2 } from '../../core/model/types';
import { esquinasEnPlano, imanar, moverFigura, rotarFigura, type Pegado } from '../../core/plano';

/** Píxeles por metro y margen con los que se pide el SVG (los mismos de plan2d). */
export const ESCALA_SVG = 100;
export const MARGEN_SVG = 40;

/**
 * Esquina de arriba a la izquierda del dibujo, en metros: lo que plan2d resta
 * para que el dibujo arranque en (margen, margen). Se calcula igual que plan2d
 * (mínimos de las esquinas corregidas ya ubicadas).
 */
export function origenDelDibujo(proyecto: Proyecto): Punto2 {
  const ps = proyecto.ambientes.flatMap(esquinasEnPlano);
  if (ps.length === 0) return { x: 0, y: 0 };
  return { x: Math.min(...ps.map((p) => p.x)), y: Math.min(...ps.map((p) => p.y)) };
}

/**
 * Punto del SVG (en sus unidades, px de plan2d) a metros del plano común.
 * `origen` es el de `origenDelDibujo` del proyecto que se dibujó.
 */
export function svgAPlano(p: Punto2, origen: Punto2, escala = ESCALA_SVG, margen = MARGEN_SVG): Punto2 {
  return { x: (p.x - margen) / escala + origen.x, y: (p.y - margen) / escala + origen.y };
}

/**
 * Giro entre dos posiciones de dos dedos (radianes; positivo = horario en
 * pantalla, porque la y va hacia abajo como en el plano).
 */
export function giroDedos(a0: Punto2, b0: Punto2, a1: Punto2, b1: Punto2): number {
  const antes = Math.atan2(b0.y - a0.y, b0.x - a0.x);
  const ahora = Math.atan2(b1.y - a1.y, b1.x - a1.x);
  let d = ahora - antes;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Reemplaza la figura en el proyecto (por id). */
export function conFigura(proyecto: Proyecto, figura: Ambiente): Proyecto {
  return actualizarAmbiente(proyecto, figura.id, () => figura);
}

/**
 * Arrastre en curso: la figura como estaba al apoyar el dedo, más lo que se
 * movió (metros) y giró (radianes) desde entonces. Se parte siempre de la
 * figura inicial, así el enganche a 15° mira el giro total y no se acumula error.
 */
export function figuraArrastrada(inicial: Ambiente, dx: number, dy: number, giro: number): Ambiente {
  const girada = giro === 0 ? inicial : rotarFigura(inicial, { tipo: 'libre', angulo: giro });
  return moverFigura(girada, dx, dy);
}

/** Al soltar: se aplica el imán contra las otras figuras (R2.2). */
export function soltar(proyecto: Proyecto, figura: Ambiente): { proyecto: Proyecto; pegado: Pegado | null } {
  const { figura: pegada, pegado } = imanar(figura, proyecto.ambientes);
  return { proyecto: conFigura(proyecto, pegada), pegado };
}

/** Botones ↺ ↻: 90° alrededor del centro, y después el imán. */
export function girar90(proyecto: Proyecto, id: string, sentido: 1 | -1): { proyecto: Proyecto; pegado: Pegado | null } {
  const f = proyecto.ambientes.find((a) => a.id === id);
  if (!f) return { proyecto, pegado: null };
  return soltar(proyecto, rotarFigura(f, { tipo: 'paso', sentido }));
}

export type Resultado = { ok: true; proyecto: Proyecto } | { ok: false; motivo: string };

function capturar(fn: () => Proyecto): Resultado {
  try {
    return { ok: true, proyecto: fn() };
  } catch (e) {
    if (e instanceof ErrorModelo) return { ok: false, motivo: e.message };
    throw e;
  }
}

/** Prende o apaga "Todos los ángulos son rectos" sin volver a medir (R3.4). */
export function cambiarRectos(proyecto: Proyecto, id: string, si: boolean): Resultado {
  return capturar(() => actualizarAmbiente(proyecto, id, (a) => cambiarAngulosRectos(a, si)));
}

/** Cambia el nombre de una figura (R3.1). */
export function renombrar(proyecto: Proyecto, id: string, nombre: string): Resultado {
  return capturar(() => actualizarAmbiente(proyecto, id, (a) => renombrarAmbiente(a, nombre)));
}

/** Saca una figura del proyecto. */
export function borrar(proyecto: Proyecto, id: string): Proyecto {
  return { ...proyecto, ambientes: proyecto.ambientes.filter((a) => a.id !== id) };
}
