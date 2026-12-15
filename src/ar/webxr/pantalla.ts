// Etiqueta de la retícula (T1.11, R1.7): dónde cae en la pantalla un punto del
// espacio AR, para poner al lado del anillo su medida real. Lógica pura.
import type { Punto3 } from '../ArSession';

/** Posición en la pantalla: 0–1 en x (izquierda a derecha) e y (arriba a abajo). */
export interface PuntoPantalla {
  x: number;
  y: number;
}

/** Multiplica una matriz 4x4 column-major por (x, y, z, 1). */
function aplicar(m: ArrayLike<number>, p: Punto3): [number, number, number, number] {
  return [
    m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12],
    m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13],
    m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
    m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15],
  ];
}

/**
 * Proyecta `p` con la matriz de proyección y la de vista (mundo → cámara).
 * Devuelve null si queda atrás de la cámara o fuera de la pantalla.
 */
export function proyectarAPantalla(
  proyeccion: ArrayLike<number>,
  vista: ArrayLike<number>,
  p: Punto3,
): PuntoPantalla | null {
  const [cx, cy, cz] = aplicar(vista, p);
  const [x, y, , w] = aplicar(proyeccion, { x: cx, y: cy, z: cz });
  if (w <= 1e-6) return null;
  const nx = x / w;
  const ny = y / w;
  if (Math.abs(nx) > 1 || Math.abs(ny) > 1) return null;
  return { x: (nx + 1) / 2, y: (1 - ny) / 2 };
}

/** Lo que muestra la etiqueta al lado del anillo. */
export interface EstadoReticula {
  /** Centro del anillo en la pantalla, o null si no se ve. */
  centro: PuntoPantalla | null;
  /** Radio del anillo en la pantalla, en la misma escala que x (0–1). */
  radio: number;
  /** Diámetro real del anillo (m). */
  diametro: number;
  /** Distancia del celu al punto (m). */
  distancia: number;
  /** true si el punto está pegado a una esquina (R1.8). */
  esquina: boolean;
  /** Paredes que la retícula ya vio (para la prueba manual). */
  paredes: number;
}

/**
 * Centro y radio en pantalla del anillo de radio `radioReal` en `p`. Para el radio
 * se proyecta el punto corrido `radioReal` hacia la derecha de la cámara
 * (primera columna de `camara`, la matriz cámara → mundo).
 */
export function anilloEnPantalla(
  proyeccion: ArrayLike<number>,
  vista: ArrayLike<number>,
  camara: ArrayLike<number>,
  p: Punto3,
  radioReal: number,
): { centro: PuntoPantalla; radio: number } | null {
  const centro = proyectarAPantalla(proyeccion, vista, p);
  if (!centro) return null;
  const largo = Math.hypot(camara[0], camara[1], camara[2]) || 1;
  const k = radioReal / largo;
  const borde = { x: p.x + camara[0] * k, y: p.y + camara[1] * k, z: p.z + camara[2] * k };
  const [cx, cy, cz] = aplicar(vista, borde);
  const [x, , , w] = aplicar(proyeccion, { x: cx, y: cy, z: cz });
  const radio = w > 1e-6 ? Math.abs((x / w + 1) / 2 - centro.x) : 0;
  return { centro, radio };
}
