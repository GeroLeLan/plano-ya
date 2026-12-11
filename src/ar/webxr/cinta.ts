// Medición encadenada para la página de prueba (pedido de Rori, R1.2, R1.3, R3.3):
// cada toque fija una esquina y el tramo siguiente arranca ahí, como una polilínea.
// Se puede deshacer la última esquina y cerrar el contorno (con botón o tocando
// cerca de la primera). Es lógica pura, así se testea sin celular.
import { area, perimetro, proyectarEsquinas } from '../../core/geometry';
import type { Punto3 } from '../ArSession';

/** Tocar a menos de esto (m) de la primera esquina cierra el contorno. */
export const RADIO_CIERRE = 0.15;

export const distancia3 = (a: Punto3, b: Punto3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);

export type ResultadoMarca = 'inicio' | 'esquina' | 'cerrado' | 'ignorado';

export class CintaEncadenada {
  private esquinas: Punto3[] = [];
  private cerrado = false;

  constructor(private readonly radioCierre = RADIO_CIERRE) {}

  /** Agrega una esquina; si cae cerca de la primera (y hay al menos 3), cierra el contorno. */
  marcar(p: Punto3): ResultadoMarca {
    if (this.cerrado) return 'ignorado';
    const n = this.esquinas.length;
    if (n >= 3 && distancia3(this.esquinas[0], p) < this.radioCierre) {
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

  /** Largo de cada tramo (incluye el de cierre si está cerrado). */
  tramos(): number[] {
    const p = this.polilinea();
    return p.slice(1).map((b, i) => distancia3(p[i], b));
  }

  /** Perímetro y superficie en el plano del piso; solo con el contorno cerrado (R1.3). */
  resumen(): { perimetro: number; area: number } | null {
    if (!this.cerrado) return null;
    const plano = proyectarEsquinas(this.esquinas);
    return { perimetro: perimetro(plano), area: area(plano) };
  }
}
