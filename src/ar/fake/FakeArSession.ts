// ArSession simulada (T1.3): reproduce una secuencia fija de cuadros, sin cámara ni WebXR.
// Sirve para testear todo lo que use ArSession en la compu (CLAUDE.md, regla 6)
// y para desarrollar la pantalla de medición sin celular (T2.1, T3.1).
import type { ArSession, CalidadSeguimiento, Punto3 } from '../ArSession';

/** Un cuadro de la simulación: lo que "ve" la retícula en ese momento (R1.2, R1.4). */
export interface CuadroSimulado {
  /** Punto apuntado, o null si no hay superficie. */
  punto: Punto3 | null;
  /** Calidad del seguimiento. Por defecto 'buena'. */
  calidad?: CalidadSeguimiento;
}

export interface OpcionesFakeArSession {
  /** Cuadros que se reproducen en orden, uno por cada `avanzar()`. */
  cuadros: CuadroSimulado[];
  /** Lo que responde `soportado()` (R4.4). Por defecto true. */
  soportado?: boolean;
  /**
   * Altura del piso que se informa una vez "detectado".
   * Por defecto, la `y` del primer cuadro que trae un punto.
   */
  alturaPiso?: number;
}

type Escucha = (punto: Punto3 | null, calidad: CalidadSeguimiento) => void;

export class FakeArSession implements ArSession {
  private readonly cuadros: CuadroSimulado[];
  private readonly esSoportado: boolean;
  private readonly alturaPisoConfigurada: number | undefined;

  private escuchas: Escucha[] = [];
  private indice = -1;
  private activa = false;
  private piso: number | null = null;
  private overlayActual: HTMLElement | null = null;

  constructor(opciones: OpcionesFakeArSession) {
    this.cuadros = opciones.cuadros.map((c) => ({ ...c, punto: c.punto && { ...c.punto } }));
    this.esSoportado = opciones.soportado ?? true;
    this.alturaPisoConfigurada = opciones.alturaPiso;
  }

  async soportado(): Promise<boolean> {
    return this.esSoportado;
  }

  async iniciar(overlay: HTMLElement): Promise<void> {
    if (!this.esSoportado) {
      throw new Error('AR no soportada en este navegador');
    }
    if (this.activa) {
      throw new Error('La sesión AR ya está iniciada');
    }
    this.activa = true;
    this.overlayActual = overlay;
    this.indice = -1;
    this.piso = null;
  }

  onReticula(cb: Escucha): void {
    this.escuchas.push(cb);
  }

  /** Punto del cuadro actual, o null si no hay superficie, no arrancó o ya terminó. */
  marcarPunto(): Punto3 | null {
    const cuadro = this.cuadroActual();
    return cuadro?.punto ? { ...cuadro.punto } : null;
  }

  alturaPiso(): number | null {
    return this.activa ? this.piso : null;
  }

  async terminar(): Promise<void> {
    this.activa = false;
    this.overlayActual = null;
    this.escuchas = [];
  }

  // --- Controles de la simulación (no son parte de ArSession) ---

  /**
   * Pasa al siguiente cuadro y avisa a los `onReticula`, como haría un cuadro de WebXR.
   * Devuelve false si la sesión no está activa o ya no quedan cuadros.
   */
  avanzar(): boolean {
    if (!this.activa || this.indice + 1 >= this.cuadros.length) {
      return false;
    }
    this.indice++;
    const cuadro = this.cuadros[this.indice];
    if (cuadro.punto && this.piso === null) {
      this.piso = this.alturaPisoConfigurada ?? cuadro.punto.y;
    }
    const calidad = cuadro.calidad ?? 'buena';
    for (const cb of [...this.escuchas]) {
      cb(cuadro.punto ? { ...cuadro.punto } : null, calidad);
    }
    return true;
  }

  /** Avanza hasta el final. Devuelve cuántos cuadros se emitieron. */
  reproducirTodo(): number {
    let n = 0;
    while (this.avanzar()) n++;
    return n;
  }

  /** Cuántos cuadros faltan reproducir. */
  get restantes(): number {
    return this.cuadros.length - (this.indice + 1);
  }

  get iniciada(): boolean {
    return this.activa;
  }

  /** El overlay que recibió `iniciar`, para que los tests puedan revisarlo. */
  get overlay(): HTMLElement | null {
    return this.overlayActual;
  }

  private cuadroActual(): CuadroSimulado | null {
    if (!this.activa || this.indice < 0) return null;
    return this.cuadros[this.indice];
  }
}

/**
 * Arma cuadros que recorren esquinas del piso, una por cuadro, a la altura `y` dada.
 * Las esquinas van en (x, z) del espacio AR, que es el plano del piso.
 * Ej.: `cuadrosDeEsquinas([[0, 0], [4, 0], [4, 3], [0, 3]])` para un ambiente de 4 × 3 m.
 */
export function cuadrosDeEsquinas(
  esquinas: ReadonlyArray<readonly [number, number]>,
  y = 0,
): CuadroSimulado[] {
  return esquinas.map(([x, z]) => ({ punto: { x, y, z }, calidad: 'buena' }));
}
