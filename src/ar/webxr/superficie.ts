// Plano de medición (T1.7, R1.5): no siempre se mide sobre el piso.
// La primera marca define en qué plano se mide, según la superficie donde cayó:
// horizontal (piso, techo, mesa) → en planta; vertical (pared) → sobre la pared;
// inclinada o sin plano (puntos sueltos de un objeto) → distancia 3D directa.
// Lógica pura: se testea sin celular.
import type { Punto2 } from '../../core/model/types';
import type { Punto3 } from '../ArSession';

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

/** Tipo de superficie de un impacto. 'punto' = sin plano detectado (normal desconocida). */
export type Superficie = 'horizontal' | 'vertical' | 'inclinada' | 'punto';

/** 'auto' usa la superficie de la primera marca; las otras dos fuerzan el plano. */
export type ModoMedicion = 'auto' | 'horizontal' | '3d';

/** Margen para llamar horizontal o vertical a una superficie: 15°. */
export const TOLERANCIA_PLANO_RAD = (15 * Math.PI) / 180;

export function clasificarSuperficie(normal: Vector3 | null, tolerancia = TOLERANCIA_PLANO_RAD): Superficie {
  if (!normal) return 'punto';
  const largo = Math.hypot(normal.x, normal.y, normal.z);
  if (largo === 0) return 'punto';
  // |ny| sirve igual para el piso (normal hacia arriba) y el techo (hacia abajo).
  const ny = Math.abs(normal.y) / largo;
  if (ny >= Math.cos(tolerancia)) return 'horizontal';
  if (ny <= Math.sin(tolerancia)) return 'vertical';
  return 'inclinada';
}

export type PlanoMedicion =
  | { tipo: 'horizontal' }
  | { tipo: 'vertical'; origen: Punto3; u: Vector3 }
  | { tipo: '3d' };

/** Elige el plano a partir de la primera marca y del modo elegido. */
export function planoDeMedicion(modo: ModoMedicion, origen: Punto3, normal: Vector3 | null): PlanoMedicion {
  if (modo === '3d') return { tipo: '3d' };
  if (modo === 'horizontal') return { tipo: 'horizontal' };
  const s = clasificarSuperficie(normal);
  if (s === 'horizontal') return { tipo: 'horizontal' };
  if (s === 'vertical' && normal) {
    // Eje horizontal a lo largo de la pared: perpendicular a la normal, con y = 0.
    const h = Math.hypot(normal.x, normal.z);
    return { tipo: 'vertical', origen: { ...origen }, u: { x: -normal.z / h, y: 0, z: normal.x / h } };
  }
  return { tipo: '3d' };
}

/**
 * Punto en 2D dentro del plano, o null si se mide en 3D.
 * Horizontal: (x, z), la convención del piso de siempre.
 * Pared: x a lo largo de la pared, y hacia abajo (como en SVG), desde la primera marca.
 */
export function proyectarEnPlano(plano: PlanoMedicion, p: Punto3): Punto2 | null {
  switch (plano.tipo) {
    case 'horizontal':
      return { x: p.x, y: p.z };
    case 'vertical': {
      const dx = p.x - plano.origen.x;
      const dz = p.z - plano.origen.z;
      return { x: dx * plano.u.x + dz * plano.u.z, y: -(p.y - plano.origen.y) };
    }
    case '3d':
      return null;
  }
}

export function distanciaEnPlano(plano: PlanoMedicion, a: Punto3, b: Punto3): number {
  const pa = proyectarEnPlano(plano, a);
  const pb = proyectarEnPlano(plano, b);
  if (!pa || !pb) return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}

/**
 * Área de un polígono en 3D (método de Newell): la mitad del largo de la suma
 * de productos cruz. Para un polígono plano da su área sin importar cómo esté
 * orientado, así sirve para un contorno medido en 3D (p. ej. un techo con puntos sueltos).
 */
export function area3d(puntos: readonly Punto3[]): number {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < puntos.length; i++) {
    const a = puntos[i];
    const b = puntos[(i + 1) % puntos.length];
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  return Math.hypot(nx, ny, nz) / 2;
}
