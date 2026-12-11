// Estimación de la altura del piso a partir de los impactos del hit-test (R1.2).
import type { XrVector } from './xr-tipos';

/** Tolerancia para considerar horizontal una superficie: 15°. */
export const TOLERANCIA_HORIZONTAL_RAD = (15 * Math.PI) / 180;

/** Normal de la superficie: el eje Y de la pose de un impacto, rotado por el cuaternión. */
export function normalDe(q: Pick<XrVector, 'x' | 'y' | 'z' | 'w'>): { x: number; y: number; z: number } {
  const { x, y, z, w } = q;
  return { x: 2 * (x * y - w * z), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + w * x) };
}

/** Si un punto horizontal está a menos de esto del piso, se lo pega al piso (m). */
export const TOLERANCIA_PISO = 0.03;

/**
 * true si la pose de un impacto corresponde a una superficie horizontal mirando hacia arriba.
 * En hit-test el eje Y de la pose es la normal de la superficie; acá calculamos
 * la componente vertical de ese eje rotado por el cuaternión.
 */
export function esHorizontalHaciaArriba(
  orientacion: Pick<XrVector, 'x' | 'y' | 'z' | 'w'>,
  tolerancia = TOLERANCIA_HORIZONTAL_RAD,
): boolean {
  const { x, z } = orientacion;
  const normalY = 1 - 2 * (x * x + z * z);
  return normalY >= Math.cos(tolerancia);
}

/**
 * Agrupa las alturas de impactos horizontales en franjas de 2 cm y toma como piso
 * la franja más baja que tenga suficientes impactos. Así una mesa (más alta) no
 * se confunde con el piso, y un impacto suelto con ruido no lo baja.
 */
export class EstimadorPiso {
  private readonly cuentas = new Map<number, { n: number; suma: number }>();

  constructor(
    private readonly franja = 0.02,
    private readonly minimoImpactos = 5,
  ) {}

  agregar(y: number): void {
    const clave = Math.floor(y / this.franja);
    const c = this.cuentas.get(clave) ?? { n: 0, suma: 0 };
    c.n += 1;
    c.suma += y;
    this.cuentas.set(clave, c);
  }

  /** Promedio de la franja más baja con suficientes impactos, o null si todavía no hay. */
  altura(): number | null {
    let mejor: number | null = null;
    for (const [clave, c] of this.cuentas) {
      if (c.n >= this.minimoImpactos && (mejor === null || clave < mejor)) mejor = clave;
    }
    if (mejor === null) return null;
    const c = this.cuentas.get(mejor)!;
    return c.suma / c.n;
  }

  reiniciar(): void {
    this.cuentas.clear();
  }
}
