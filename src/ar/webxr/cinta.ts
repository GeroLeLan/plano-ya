// Medición encadenada para la página de prueba (pedido de Rori, R1.2, R1.3, R3.3):
// cada toque fija una esquina y el tramo siguiente arranca ahí, como una polilínea.
// Se puede deshacer la última esquina y cerrar el contorno (con botón o tocando
// cerca de la primera). Es lógica pura, así se testea sin celular.
import { area, distancia, perimetro, proyectarAlPiso, proyectarEsquinas } from '../../core/geometry';
import type { Punto2 } from '../../core/model/types';
import type { Punto3 } from '../ArSession';

/** Tocar a menos de esto (m) de la primera esquina cierra el contorno. */
export const RADIO_CIERRE = 0.15;

/**
 * Distancia sobre el plano del piso: un ambiente se mide en planta, así que la
 * diferencia de altura entre dos marcas (ruido, o una esquina marcada sobre un
 * zócalo) no tiene que sumar al largo del tramo.
 */
export const distanciaPiso = (a: Punto3, b: Punto3) => distancia(proyectarAlPiso(a), proyectarAlPiso(b));

function orientacion(a: Punto2, b: Punto2, c: Punto2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** true si los segmentos ab y cd se cruzan (sin contar compartir un extremo). */
function seCruzan(a: Punto2, b: Punto2, c: Punto2, d: Punto2): boolean {
  const o1 = orientacion(a, b, c);
  const o2 = orientacion(a, b, d);
  const o3 = orientacion(c, d, a);
  const o4 = orientacion(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/** true si algún par de lados no consecutivos del polígono cerrado se cruza. */
export function contornoSeCruza(esquinas: readonly Punto2[]): boolean {
  const n = esquinas.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // lados vecinos por el cierre
      if (seCruzan(esquinas[i], esquinas[(i + 1) % n], esquinas[j], esquinas[(j + 1) % n])) return true;
    }
  }
  return false;
}

export type ResultadoMarca = 'inicio' | 'esquina' | 'cerrado' | 'ignorado';

export class CintaEncadenada {
  private esquinas: Punto3[] = [];
  private cerrado = false;

  constructor(private readonly radioCierre = RADIO_CIERRE) {}

  /** Agrega una esquina; si cae cerca de la primera (y hay al menos 3), cierra el contorno. */
  marcar(p: Punto3): ResultadoMarca {
    if (this.cerrado) return 'ignorado';
    const n = this.esquinas.length;
    if (n >= 3 && distanciaPiso(this.esquinas[0], p) < this.radioCierre) {
      this.cerrado = true;
      return 'cerrado';
    }
    this.esquinas.push({ ...p });
    return n === 0 ? 'inicio' : 'esquina';
  }

  /** Cierra con el botón. Hace falta al menos un triángulo. */
  cerrar(): boolean {
    if (this.cerrado || this.esquinas.length < 3) return false;
    this.cerrado = true;
    return true;
  }

  /** Deshace lo último: primero reabre el contorno si estaba cerrado, si no quita la última esquina. */
  deshacer(): void {
    if (this.cerrado) this.cerrado = false;
    else this.esquinas.pop();
  }

  reiniciar(): void {
    this.esquinas = [];
    this.cerrado = false;
  }

  get puntos(): readonly Punto3[] {
    return this.esquinas;
  }

  get estaCerrado(): boolean {
    return this.cerrado;
  }

  /** Desde dónde sale la línea en vivo (la última esquina), o null si no hay o ya se cerró. */
  inicioEnVivo(): Punto3 | null {
    return this.cerrado ? null : (this.esquinas.at(-1) ?? null);
  }

  /** Polilínea a dibujar fija: las esquinas, más el lado de cierre si está cerrado. */
  polilinea(): Punto3[] {
    return this.cerrado ? [...this.esquinas, this.esquinas[0]] : [...this.esquinas];
  }

  /** Largo de cada tramo sobre el piso (incluye el de cierre si está cerrado). */
  tramos(): number[] {
    const p = this.polilinea();
    return p.slice(1).map((b, i) => distanciaPiso(p[i], b));
  }

  /**
   * Perímetro y superficie en el plano del piso; solo con el contorno cerrado (R1.3).
   * Si el contorno se cruza, el área no tiene sentido: `area` es null y `seCruza` true.
   */
  resumen(): { perimetro: number; area: number | null; seCruza: boolean } | null {
    if (!this.cerrado) return null;
    const plano = proyectarEsquinas(this.esquinas);
    const seCruza = contornoSeCruza(plano);
    return { perimetro: perimetro(plano), area: seCruza ? null : area(plano), seCruza };
  }
}
