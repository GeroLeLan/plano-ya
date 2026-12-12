// Medición encadenada para la página de prueba (pedido de Rori, R1.2, R1.3, R3.3):
// cada toque fija una esquina y el tramo siguiente arranca ahí, como una polilínea.
// Se puede deshacer la última esquina y cerrar el contorno (con botón o tocando
// cerca de la primera). Es lógica pura, así se testea sin celular.
// T1.7: se mide en el plano de la primera marca (R1.5), las marcas se pueden
// reubicar cuando sus anclas se mueven (R1.6) y al cerrar se guarda el error de cierre.
import { area, distancia, perimetro, proyectarAlPiso } from '../../core/geometry';
import type { Punto2 } from '../../core/model/types';
import type { Punto3 } from '../ArSession';
import {
  area3d,
  distanciaEnPlano,
  planoDeMedicion,
  proyectarEnPlano,
  type ModoMedicion,
  type PlanoMedicion,
  type Vector3,
} from './superficie';

/** Tocar a menos de esto (m, medido en el plano) de la primera esquina cierra el contorno. */
export const RADIO_CIERRE = 0.15;

/** Si una marca se mueve menos que esto (m) al reubicarla, no cuenta como cambio. */
export const MOVIMIENTO_MINIMO = 0.001;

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

interface Marca {
  punto: Punto3;
  normal: Vector3 | null;
}

export class CintaEncadenada {
  private marcas: Marca[] = [];
  private cerrado = false;
  private cierre: number | null = null;
  private modo: ModoMedicion = 'auto';

  constructor(private readonly radioCierre = RADIO_CIERRE) {}

  /** Plano en el que se mide: lo define la primera marca y el modo (R1.5). Sin marcas, null. */
  get plano(): PlanoMedicion | null {
    const m = this.marcas[0];
    return m ? planoDeMedicion(this.modo, m.punto, m.normal) : null;
  }

  get modoMedicion(): ModoMedicion {
    return this.modo;
  }

  /** Cambia el modo; los tramos ya marcados se recalculan en el plano nuevo. */
  cambiarModo(modo: ModoMedicion): void {
    this.modo = modo;
  }

  /** Distancia entre dos puntos en el plano de medición. */
  distancia(a: Punto3, b: Punto3): number {
    const plano = this.plano;
    return plano ? distanciaEnPlano(plano, a, b) : distanciaPiso(a, b);
  }

  /**
   * Agrega una esquina; si cae cerca de la primera (y hay al menos 3), cierra el contorno.
   * `normal` es la de la superficie donde se marcó (null si no hay plano detectado).
   */
  marcar(p: Punto3, normal: Vector3 | null = null): ResultadoMarca {
    if (this.cerrado) return 'ignorado';
    const n = this.marcas.length;
    if (n >= 3) {
      const d = this.distancia(this.marcas[0].punto, p);
      if (d < this.radioCierre) {
        this.cerrado = true;
        this.cierre = d;
        return 'cerrado';
      }
    }
    this.marcas.push({ punto: { ...p }, normal: normal ? { ...normal } : null });
    return n === 0 ? 'inicio' : 'esquina';
  }

  /** Cierra con el botón. Hace falta al menos un triángulo. */
  cerrar(): boolean {
    if (this.cerrado || this.marcas.length < 3) return false;
    this.cerrado = true;
    this.cierre = null;
    return true;
  }

  /** Deshace lo último: primero reabre el contorno si estaba cerrado, si no quita la última esquina. */
  deshacer(): void {
    if (this.cerrado) {
      this.cerrado = false;
      this.cierre = null;
    } else this.marcas.pop();
  }

  reiniciar(): void {
    this.marcas = [];
    this.cerrado = false;
    this.cierre = null;
  }

  /**
   * Mueve las esquinas a donde están ahora sus anclas (R1.6). Recibe una posición
   * por esquina, en orden. Devuelve true si alguna se movió de verdad.
   */
  reubicar(puntos: readonly Punto3[]): boolean {
    if (puntos.length !== this.marcas.length) {
      throw new Error(`reubicar: ${puntos.length} puntos para ${this.marcas.length} esquinas`);
    }
    let cambio = false;
    puntos.forEach((p, i) => {
      const m = this.marcas[i];
      if (Math.hypot(p.x - m.punto.x, p.y - m.punto.y, p.z - m.punto.z) >= MOVIMIENTO_MINIMO) {
        m.punto = { ...p };
        cambio = true;
      }
    });
    return cambio;
  }

  get puntos(): readonly Punto3[] {
    return this.marcas.map((m) => m.punto);
  }

  get estaCerrado(): boolean {
    return this.cerrado;
  }

  /**
   * Al cerrar tocando cerca de la primera esquina: cuánto faltaba (m, en el plano).
   * Mide la deriva acumulada en la vuelta. null si no se cerró así.
   */
  get errorCierre(): number | null {
    return this.cierre;
  }

  /** Desde dónde sale la línea en vivo (la última esquina), o null si no hay o ya se cerró. */
  inicioEnVivo(): Punto3 | null {
    return this.cerrado ? null : (this.marcas.at(-1)?.punto ?? null);
  }

  /** Polilínea a dibujar fija: las esquinas, más el lado de cierre si está cerrado. */
  polilinea(): Punto3[] {
    const p = this.marcas.map((m) => m.punto);
    return this.cerrado ? [...p, p[0]] : p;
  }

  /** Largo de cada tramo en el plano de medición (incluye el de cierre si está cerrado). */
  tramos(): number[] {
    const p = this.polilinea();
    return p.slice(1).map((b, i) => this.distancia(p[i], b));
  }

  /**
   * Perímetro y superficie en el plano de medición; solo con el contorno cerrado (R1.3, R1.5).
   * Si el contorno se cruza, el área no tiene sentido: `area` es null y `seCruza` true.
   * En 3D el área sale por Newell y no se revisa el cruce.
   */
  resumen(): { perimetro: number; area: number | null; seCruza: boolean } | null {
    if (!this.cerrado) return null;
    const plano = this.plano!;
    const puntos = this.marcas.map((m) => m.punto);
    const en2d = puntos.map((p) => proyectarEnPlano(plano, p));
    if (en2d.some((q) => q === null)) {
      const per = this.tramos().reduce((a, b) => a + b, 0);
      return { perimetro: per, area: area3d(puntos), seCruza: false };
    }
    const plano2 = en2d as Punto2[];
    const seCruza = contornoSeCruza(plano2);
    return { perimetro: perimetro(plano2), area: seCruza ? null : area(plano2), seCruza };
  }
}
