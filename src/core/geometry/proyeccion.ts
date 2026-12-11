// Del espacio AR (3D) al plano del piso (2D) (T1.1, R1.2, R1.3).
//
// WebXR usa un sistema "y hacia arriba": el piso es el plano XZ. Vista desde arriba,
// x queda igual y z pasa a ser la y del plano. Con esa elección el plano sale igual
// que en pantalla (SVG tiene la y hacia abajo y z apunta hacia el usuario).

import type { Punto3 } from '../../ar/ArSession';
import type { Punto2 } from '../model/types';

/** Proyecta un punto AR al piso descartando la altura. */
export function proyectarAlPiso(p: Punto3): Punto2 {
  return { x: p.x, y: p.z };
}

/** Proyecta una lista de puntos marcados (esquinas) al piso. */
export function proyectarEsquinas(puntos: readonly Punto3[]): Punto2[] {
  return puntos.map(proyectarAlPiso);
}
