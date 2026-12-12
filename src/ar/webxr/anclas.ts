// Anclas por marca (T1.7, R1.6): que la esquina inicial no "se pierda".
//
// Un punto guardado como número queda fijo en las coordenadas del celu, pero
// ARCore va corrigiendo su mapa mientras uno camina, y al volver el número ya no
// cae sobre la esquina real. Un ancla (XRAnchor) es un punto que ARCore mismo
// sigue y corrige junto con el mapa: en cada cuadro leemos dónde quedó.
//
// El ancla solo se puede pedir dentro de un cuadro (XRFrame.createAnchor), y el
// toque llega fuera del cuadro; por eso el pedido queda pendiente hasta el próximo.
// Si el equipo no soporta anclas, la marca queda fija (como antes de T1.7).
import type { Punto3 } from '../ArSession';
import type { Cuaternion } from './calidad';
import { normalDe } from './piso';
import type { Vector3 } from './superficie';
import type { XrAncla, XrConstructorTransformacion, XrCuadro, XrEspacio } from './xr-tipos';

/**
 * pendiente: se pidió y todavía no llegó. anclada: ARCore la sigue.
 * fija: sin ancla (equipo sin soporte o falló), no se corrige.
 * perdida: ARCore dejó de seguirla; queda en la última posición conocida.
 */
export type EstadoAncla = 'pendiente' | 'anclada' | 'fija' | 'perdida';

export interface PuntoAnclado {
  posicion(): Punto3;
  /** Normal de la superficie donde se marcó (eje Y de la pose), o null si no había plano. */
  normal(): Vector3 | null;
  estado(): EstadoAncla;
  /**
   * true si hubo un reinicio de referencia mientras la marca no estaba anclada:
   * sus coordenadas quedaron en el sistema viejo y no son confiables.
   */
  dudosa(): boolean;
  /** Matriz 4x4 (column-major) para dibujar la marca. */
  matriz(): Float32Array;
  /** Borra el ancla (al deshacer o terminar). */
  liberar(): void;
}

const ORIENTACION_NEUTRA: Cuaternion = { x: 0, y: 0, z: 0, w: 1 };

/** Matriz 4x4 column-major de una posición y un cuaternión. */
export function matrizDe(p: Punto3, q: Cuaternion): Float32Array {
  const { x, y, z, w } = q;
  return new Float32Array([
    1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0,
    2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0,
    2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0,
    p.x, p.y, p.z, 1,
  ]);
}

class Entrada implements PuntoAnclado {
  ancla: XrAncla | null = null;
  pedida = false;
  liberada = false;
  esDudosa = false;
  est: EstadoAncla = 'pendiente';

  constructor(
    public punto: Punto3,
    public orientacion: Cuaternion | null,
    private readonly alLiberar: (e: Entrada) => void,
  ) {}

  posicion(): Punto3 {
    return { ...this.punto };
  }
  normal(): Vector3 | null {
    return this.orientacion ? normalDe(this.orientacion) : null;
  }
  estado(): EstadoAncla {
    return this.est;
  }
  dudosa(): boolean {
    return this.esDudosa;
  }
  matriz(): Float32Array {
    return matrizDe(this.punto, this.orientacion ?? ORIENTACION_NEUTRA);
  }
  liberar(): void {
    if (this.liberada) return;
    this.liberada = true;
    this.ancla?.delete();
    this.ancla = null;
    this.alLiberar(this);
  }
}

export class RegistroAnclas {
  private entradas: Entrada[] = [];

  /** `Transformacion` es XRRigidTransform; sin él (o sin createAnchor) las marcas quedan fijas. */
  constructor(private readonly Transformacion: XrConstructorTransformacion | null) {}

  /** Registra una marca; el ancla se pide en el próximo cuadro. */
  pedir(punto: Punto3, orientacion: Cuaternion | null): PuntoAnclado {
    const e = new Entrada({ ...punto }, orientacion ? { ...orientacion } : null, (x) => {
      this.entradas = this.entradas.filter((y) => y !== x);
    });
    this.entradas.push(e);
    return e;
  }

  /** Marcas vivas (sin liberar), en orden de creación. */
  activas(): readonly PuntoAnclado[] {
    return this.entradas;
  }

  /**
   * Por cada cuadro: pide las anclas pendientes y mueve las marcas a donde ARCore
   * dice que están sus anclas ahora. Devuelve true si alguna se movió.
   */
  procesar(cuadro: XrCuadro, espacio: XrEspacio): boolean {
    let cambio = false;
    for (const e of this.entradas) {
      if (!e.pedida) this.pedirAncla(e, cuadro, espacio);
      if (e.est !== 'anclada' || !e.ancla) continue;
      if (cuadro.trackedAnchors && !cuadro.trackedAnchors.has(e.ancla)) {
        e.est = 'perdida';
        continue;
      }
      const pose = cuadro.getPose?.(e.ancla.anchorSpace, espacio);
      if (!pose) continue; // no se ve ahora: queda donde estaba
      const p = pose.transform.position;
      const o = pose.transform.orientation;
      if (p.x !== e.punto.x || p.y !== e.punto.y || p.z !== e.punto.z) cambio = true;
      e.punto = { x: p.x, y: p.y, z: p.z };
      if (e.orientacion) e.orientacion = { x: o.x, y: o.y, z: o.z, w: o.w };
    }
    return cambio;
  }

  /**
   * El sistema reinició la referencia: las marcas que no tienen ancla quedaron
   * con números del sistema viejo. Las ancladas se reubican solas.
   */
  avisarReinicio(): void {
    for (const e of this.entradas) if (e.est !== 'anclada') e.esDudosa = true;
  }

  liberarTodas(): void {
    for (const e of [...this.entradas]) e.liberar();
  }

  private pedirAncla(e: Entrada, cuadro: XrCuadro, espacio: XrEspacio): void {
    e.pedida = true;
    if (!this.Transformacion || !cuadro.createAnchor) {
      e.est = 'fija';
      return;
    }
    let promesa: Promise<XrAncla>;
    try {
      const pose = new this.Transformacion(e.punto, e.orientacion ?? ORIENTACION_NEUTRA);
      promesa = cuadro.createAnchor(pose, espacio);
    } catch {
      e.est = 'fija';
      return;
    }
    promesa.then(
      (ancla) => {
        if (e.liberada) {
          ancla.delete();
          return;
        }
        e.ancla = ancla;
        e.est = 'anclada';
      },
      () => {
        if (!e.liberada) e.est = 'fija';
      },
    );
  }
}
