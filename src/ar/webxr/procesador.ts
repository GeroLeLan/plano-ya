// Lógica de cada cuadro AR, separada del dibujo y del navegador
// para poder testearla con cuadros falsos (CLAUDE.md, regla 6).
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { EvaluadorCalidad, type Cuaternion } from './calidad';
import { ImanEsquinas } from './esquinas';
import { Estabilizador } from './estabilizador';
import { EstimadorPiso, TOLERANCIA_PISO, esHorizontalHaciaArriba, normalDe } from './piso';
import { clasificarSuperficie, type Superficie, type Vector3 } from './superficie';
import type { XrCuadro, XrEspacio, XrFuenteHitTest, XrPose, XrPoseVisor } from './xr-tipos';

export interface ResultadoCuadro {
  /**
   * Punto apuntado, estabilizado, pegado al piso y a una esquina si corresponde.
   * Es el que se marca y donde se dibuja la retícula (T1.11, R1.7).
   */
  punto: Punto3 | null;
  calidad: CalidadSeguimiento;
  /** Pose del celular (para dibujar), o null si el navegador no la dio. */
  poseVisor: XrPoseVisor | null;
  /** Matriz para dibujar la retícula: orientación de la superficie, posición en `punto`. O null. */
  matrizImpacto: Float32Array | null;
  /** Superficie apuntada (R1.5): 'punto' si no hay plano detectado ahí. */
  superficie: Superficie | null;
  /** Normal de la superficie apuntada, o null si es un punto suelto o no hay impacto. */
  normal: Vector3 | null;
  /** Orientación del impacto (para anclar la marca), o null. */
  orientacion: Cuaternion | null;
  /** true si `punto` quedó pegado a una esquina (T1.11, R1.8). */
  esquina: boolean;
}

/** Copia de una matriz 4x4 column-major con otra traslación. */
export function conTraslacion(m: Float32Array, p: Punto3): Float32Array {
  const r = new Float32Array(m);
  r[12] = p.x;
  r[13] = p.y;
  r[14] = p.z;
  return r;
}

const SIN_IMPACTO = { superficie: null, normal: null, orientacion: null, esquina: false } as const;

export class ProcesadorCuadros {
  private readonly calidad = new EvaluadorCalidad();
  private readonly piso = new EstimadorPiso();
  private readonly estabilizador = new Estabilizador();
  /** Memoria de paredes e imán de esquinas (T1.11, R1.8). */
  readonly iman = new ImanEsquinas();

  /**
   * `fuentePuntos` es un hit-test opcional contra puntos sueltos (T1.7, R1.5): se
   * usa solo si el de planos no encuentra nada, para medir objetos o techos sin plano.
   */
  constructor(
    private readonly espacio: XrEspacio,
    private readonly fuente: XrFuenteHitTest,
    private readonly fuentePuntos: XrFuenteHitTest | null = null,
  ) {}

  /** El sistema reinició la referencia: los números viejos (piso, suavizado) ya no sirven (R1.6). */
  reiniciar(): void {
    this.piso.reiniciar();
    this.estabilizador.reiniciar();
    this.calidad.reiniciar();
    this.iman.reiniciar();
  }

  procesar(tiempoMs: number, cuadro: XrCuadro): ResultadoCuadro {
    const poseVisor = cuadro.getViewerPose(this.espacio) ?? null;
    if (!poseVisor) {
      this.estabilizador.agregar(null, tiempoMs);
      return { punto: null, calidad: 'mala', poseVisor: null, matrizImpacto: null, ...SIN_IMPACTO };
    }
    const t = poseVisor.transform;

    const enPlano = cuadro.getHitTestResults(this.fuente)[0]?.getPose(this.espacio) ?? null;
    let enPunto: XrPose | null = null;
    if (!enPlano && this.fuentePuntos) {
      enPunto = cuadro.getHitTestResults(this.fuentePuntos)[0]?.getPose(this.espacio) ?? null;
    }
    const impacto = enPlano ?? enPunto;
    let crudo: Punto3 | null = null;
    let horizontal = false;
    let distanciaImpacto: number | undefined;
    let incidencia: number | undefined;
    let normal: Vector3 | null = null;
    let orientacion: Cuaternion | null = null;
    if (impacto) {
      const p = impacto.transform.position;
      crudo = { x: p.x, y: p.y, z: p.z };
      const dx = p.x - t.position.x;
      const dy = p.y - t.position.y;
      const dz = p.z - t.position.z;
      distanciaImpacto = Math.hypot(dx, dy, dz);
      // La orientación de un punto suelto no es la de una superficie: solo usamos la de planos.
      if (enPlano) {
        const o = enPlano.transform.orientation;
        orientacion = { x: o.x, y: o.y, z: o.z, w: o.w };
        normal = normalDe(o);
        horizontal = esHorizontalHaciaArriba(o);
        if (horizontal) this.piso.agregar(p.y);
        // Las paredes se recuerdan con el impacto crudo (design.md, imán de esquinas).
        if (clasificarSuperficie(normal) === 'vertical') this.iman.memoria.agregar(crudo, normal, tiempoMs);
        if (distanciaImpacto > 0) {
          incidencia = Math.abs(normal.x * dx + normal.y * dy + normal.z * dz) / distanciaImpacto;
        }
      }
    }
    this.estabilizador.agregar(crudo, tiempoMs);

    let punto = this.estabilizador.punto();
    // Pegar al piso: los puntos del piso quedan todos a la misma altura,
    // así un tramo medido en el piso no suma error vertical.
    const piso = this.piso.altura();
    if (punto && horizontal && piso !== null && Math.abs(punto.y - piso) < TOLERANCIA_PISO) {
      punto = { ...punto, y: piso };
    }
    // Después, pegar a una esquina si hay un rincón cerca (piso o techo).
    const superficie = impacto ? clasificarSuperficie(normal) : null;
    let esquina = false;
    if (punto) {
      const r = this.iman.procesar(punto, superficie === 'horizontal');
      punto = r.punto;
      esquina = r.esquina;
    }

    const calidad = this.calidad.evaluar({
      hayImpacto: punto !== null,
      posicionEmulada: poseVisor.emulatedPosition,
      posicion: { x: t.position.x, y: t.position.y, z: t.position.z },
      orientacion: {
        x: t.orientation.x,
        y: t.orientation.y,
        z: t.orientation.z,
        w: t.orientation.w,
      },
      tiempoMs,
      distanciaImpacto,
      incidencia,
    });

    return {
      punto,
      calidad,
      poseVisor,
      matrizImpacto: impacto && punto ? conTraslacion(impacto.transform.matrix, punto) : null,
      superficie,
      normal,
      orientacion,
      esquina,
    };
  }

  alturaPiso(): number | null {
    return this.piso.altura();
  }
}
