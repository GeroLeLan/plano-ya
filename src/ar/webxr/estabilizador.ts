// Estabiliza el punto apuntado para mejorar la precisión de cada marca (NF1, R1.2).
// Un solo cuadro del hit-test tiembla unos centímetros, y al tocar el botón el
// celu se mueve. Por eso, si el celu estuvo quieto en el último instante,
// usamos la mediana de los impactos recientes en vez del último cuadro.
import type { Punto3 } from '../ArSession';

/** Cuánto hacia atrás mirar (ms). */
export const VENTANA_MS = 400;
/** Si los impactos recientes se dispersan más que esto (m), el usuario está apuntando a otro lado. */
export const DISPERSION_MAXIMA = 0.03;
/** Mínimo de impactos para promediar. */
export const MINIMO_MUESTRAS = 5;

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export class Estabilizador {
  private muestras: Array<{ p: Punto3; t: number }> = [];

  constructor(
    private readonly ventanaMs = VENTANA_MS,
    private readonly dispersionMaxima = DISPERSION_MAXIMA,
  ) {}

  /** Agrega el impacto de un cuadro, o null si no hubo superficie (corta la serie). */
  agregar(p: Punto3 | null, tMs: number): void {
    if (!p) {
      this.muestras = [];
      return;
    }
    this.muestras.push({ p, t: tMs });
    this.muestras = this.muestras.filter((m) => tMs - m.t <= this.ventanaMs);
  }

  /** Punto estabilizado, o null si no hay superficie. */
  punto(): Punto3 | null {
    const n = this.muestras.length;
    if (n === 0) return null;
    const ultimo = this.muestras[n - 1].p;
    if (n < MINIMO_MUESTRAS) return { ...ultimo };
    const xs = this.muestras.map((m) => m.p.x);
    const ys = this.muestras.map((m) => m.p.y);
    const zs = this.muestras.map((m) => m.p.z);
    const med = { x: mediana(xs), y: mediana(ys), z: mediana(zs) };
    // Si el último impacto está lejos de la mediana, el celu se está moviendo: seguir sin retraso.
    const lejos = Math.hypot(ultimo.x - med.x, ultimo.y - med.y, ultimo.z - med.z) > this.dispersionMaxima;
    return lejos ? { ...ultimo } : med;
  }

  reiniciar(): void {
    this.muestras = [];
  }
}
