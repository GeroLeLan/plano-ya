// Lógica de cada cuadro AR, separada del dibujo y del navegador
// para poder testearla con cuadros falsos (CLAUDE.md, regla 6).
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { EvaluadorCalidad, type Cuaternion } from './calidad';
import { ImanEsquinas } from './esquinas';
import { Estabilizador } from './estabilizador';
import { matrizDe } from './anclas';
import { EstimadorPiso, TOLERANCIA_PISO, TOLERANCIA_HORIZONTAL_RAD, esHorizontalHaciaArriba, normalDe } from './piso';
import {
  ABAJO,
  ALTURA_MINIMA_SOBRE_CELU,
  ARRIBA,
  EstimadorTecho,
  cortarRayo,
  orientacionDeNormal,
  rayoDelVisor,
  type EstadoTrabajo,
  type OrigenTecho,
  type PlanoVirtual,
  type SuperficieTrabajo,
} from './plano-virtual';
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

export type { EstadoTrabajo } from './plano-virtual';

/** Normal de un plano que mira hacia abajo (techo): componente y muy negativa. */
const COS_HORIZONTAL = Math.cos(TOLERANCIA_HORIZONTAL_RAD);

export class ProcesadorCuadros {
  private readonly calidad = new EvaluadorCalidad();
  private readonly piso = new EstimadorPiso();
  private readonly estabilizador = new Estabilizador();
  /** Memoria de paredes e imán de esquinas (T1.11, R1.8). */
  readonly iman = new ImanEsquinas();
  private readonly techo = new EstimadorTecho();
  /** Dónde marca el usuario (T1.12, R1.9). */
  private trabajo: SuperficieTrabajo = 'auto';
  /** Alto del techo escrito por el usuario (m sobre el piso), o null. */
  private alto: number | null = null;
  /** Con 'pared': id de la pared fijada en la memoria y su último plano conocido. */
  private pared: { id: number; plano: PlanoVirtual } | null = null;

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
    this.techo.reiniciar();
    this.pared = null;
  }

  /** Elige dónde se marca (R1.9). Cambiar de superficie suelta la pared fijada. */
  superficieTrabajo(s: SuperficieTrabajo): void {
    if (s !== this.trabajo) {
      this.pared = null;
      this.estabilizador.reiniciar();
    }
    this.trabajo = s;
  }

  /** Alto del techo medido con cinta (m sobre el piso); null para estimarlo. */
  altoTecho(m: number | null): void {
    this.alto = m !== null && Number.isFinite(m) && m > 0 ? m : null;
  }

  /** Altura (y) del techo y de dónde salió: escrita (necesita el piso), techo detectado o estimada. */
  alturaTecho(): { altura: number; origen: OrigenTecho } | null {
    if (this.alto !== null) {
      const piso = this.piso.altura();
      return piso === null ? null : { altura: piso + this.alto, origen: 'escrito' };
    }
    return this.techo.estimar();
  }

  estadoTrabajo(): EstadoTrabajo {
    const techo = this.alturaTecho();
    return {
      superficie: this.trabajo,
      piso: this.piso.altura(),
      techo: techo?.altura ?? null,
      origenTecho: techo?.origen ?? null,
      altoEscrito: this.alto !== null,
      pared: this.pared !== null,
      listo: this.trabajo === 'auto' || this.planoVirtual() !== null,
    };
  }

  /** El plano elegido, si ya se conoce. */
  private planoVirtual(): PlanoVirtual | null {
    switch (this.trabajo) {
      case 'auto':
        return null;
      case 'piso': {
        const y = this.piso.altura();
        return y === null ? null : { normal: ARRIBA, punto: { x: 0, y, z: 0 } };
      }
      case 'techo': {
        const t = this.alturaTecho();
        return t === null ? null : { normal: ABAJO, punto: { x: 0, y: t.altura, z: 0 } };
      }
      case 'pared': {
        if (!this.pared) return null;
        // La recta de la pared se sigue ajustando con cada impacto: usar la última.
        const w = this.iman.memoria.paredes().find((x) => x.id === this.pared!.id);
        if (w) {
          this.pared.plano = {
            normal: { x: w.n.x, y: 0, z: w.n.z },
            punto: { x: w.n.x * w.d, y: 0, z: w.n.z * w.d },
          };
        }
        return this.pared.plano;
      }
    }
  }

  /** Con 'pared', fija la pared de la memoria que contiene este impacto (la primera que se toca). */
  private fijarPared(p: Punto3): void {
    if (this.trabajo !== 'pared' || this.pared) return;
    const w = this.iman.memoria
      .paredes()
      .find((x) => Math.abs(x.n.x * p.x + x.n.z * p.z - x.d) < 0.03);
    if (!w) return;
    this.pared = {
      id: w.id,
      plano: { normal: { x: w.n.x, y: 0, z: w.n.z }, punto: { x: w.n.x * w.d, y: 0, z: w.n.z * w.d } },
    };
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
    // Con 'techo' los puntos sueltos sirven para estimar su altura aunque haya un plano (una pared) adelante.
    if ((!enPlano || this.trabajo === 'techo') && this.fuentePuntos) {
      enPunto = cuadro.getHitTestResults(this.fuentePuntos)[0]?.getPose(this.espacio) ?? null;
    }
    if (enPunto && enPunto.transform.position.y > t.position.y + ALTURA_MINIMA_SOBRE_CELU) {
      const q = enPunto.transform.position;
      this.techo.agregarPunto({ x: q.x, y: q.y, z: q.z });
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
        if (clasificarSuperficie(normal) === 'vertical') {
          this.iman.memoria.agregar(crudo, normal, tiempoMs);
          this.fijarPared(crudo);
        }
        if (normal.y <= -COS_HORIZONTAL) this.techo.agregarPlano(p.y); // techo detectado (raro)
        if (distanciaImpacto > 0) {
          incidencia = Math.abs(normal.x * dx + normal.y * dy + normal.z * dz) / distanciaImpacto;
        }
      }
    }
    if (this.trabajo !== 'auto') return this.procesarVirtual(tiempoMs, poseVisor);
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

  /**
   * Con piso, techo o pared elegidos (R1.9): el punto es el corte del rayo del
   * centro con ese plano, no el impacto del hit-test. Lo que se cruce se ignora.
   */
  private procesarVirtual(tiempoMs: number, poseVisor: XrPoseVisor): ResultadoCuadro {
    const t = poseVisor.transform;
    const plano = this.planoVirtual();
    const rayo = rayoDelVisor(t.position, t.orientation);
    const crudo = plano ? cortarRayo(rayo.origen, rayo.dir, plano) : null;
    this.estabilizador.agregar(crudo, tiempoMs);
    let punto = this.estabilizador.punto();

    let esquina = false;
    if (punto) {
      const r = this.iman.procesar(punto, this.trabajo !== 'pared');
      punto = r.punto;
      esquina = r.esquina;
    }

    let distanciaImpacto: number | undefined;
    let incidencia: number | undefined;
    if (crudo && plano) {
      distanciaImpacto = Math.hypot(crudo.x - t.position.x, crudo.y - t.position.y, crudo.z - t.position.z);
      const d = rayo.dir;
      const n = plano.normal;
      incidencia = Math.abs(n.x * d.x + n.y * d.y + n.z * d.z) / Math.hypot(d.x, d.y, d.z);
    }
    const calidad = this.calidad.evaluar({
      hayImpacto: punto !== null,
      posicionEmulada: poseVisor.emulatedPosition,
      posicion: { x: t.position.x, y: t.position.y, z: t.position.z },
      orientacion: { x: t.orientation.x, y: t.orientation.y, z: t.orientation.z, w: t.orientation.w },
      tiempoMs,
      distanciaImpacto,
      incidencia,
    });

    if (!punto || !plano) {
      return { punto: null, calidad, poseVisor, matrizImpacto: null, ...SIN_IMPACTO };
    }
    const orientacion = orientacionDeNormal(plano.normal);
    return {
      punto,
      calidad,
      poseVisor,
      matrizImpacto: matrizDe(punto, orientacion),
      superficie: clasificarSuperficie(plano.normal),
      normal: { ...plano.normal },
      orientacion,
      esquina,
    };
  }

  alturaPiso(): number | null {
    return this.piso.altura();
  }
}
