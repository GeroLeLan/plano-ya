// Dónde aparece una figura nueva en el plano armable (T1.9, R2.2).

import { esquinasCorregidas } from '../model/operaciones';
import type { Ambiente, Proyecto, Punto2, Ubicacion } from '../model/types';
import { esquinasEnPlano } from './transformar';

/**
 * Espacio libre entre la figura nueva y lo que ya está, en metros. Es mayor que
 * la distancia del imán (10 cm), así la figura nueva no se pega sola.
 */
export const SEPARACION_INICIAL = 0.5;

interface Caja {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function caja(puntos: readonly Punto2[]): Caja {
  return {
    minX: Math.min(...puntos.map((p) => p.x)),
    minY: Math.min(...puntos.map((p) => p.y)),
    maxX: Math.max(...puntos.map((p) => p.x)),
    maxY: Math.max(...puntos.map((p) => p.y)),
  };
}

/**
 * Ubicación de una figura recién medida: sin girar, a la derecha de todo lo que
 * ya hay en el proyecto (con `SEPARACION_INICIAL` de aire) y alineada arriba con
 * lo existente. Como queda entera a la derecha de la caja que encierra al resto,
 * no se superpone con nada. Con el proyecto vacío, queda en el origen.
 * Si `nueva` ya está en el proyecto (mismo id), no se cuenta a sí misma.
 */
export function ubicacionInicial(proyecto: Proyecto, nueva: Ambiente): Ubicacion {
  const otras = proyecto.ambientes.filter((a) => a.id !== nueva.id);
  if (otras.length === 0) return { x: 0, y: 0, rotacion: 0 };
  const existente = caja(otras.flatMap(esquinasEnPlano));
  const propia = caja(esquinasCorregidas(nueva));
  return {
    x: existente.maxX + SEPARACION_INICIAL - propia.minX,
    y: existente.minY - propia.minY,
    rotacion: 0,
  };
}
