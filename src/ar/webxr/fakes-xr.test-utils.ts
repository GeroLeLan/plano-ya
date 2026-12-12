// Objetos WebXR falsos para los tests de este módulo (no se usan en producción).
import type {
  XrAncla,
  XrCuadro,
  XrPose,
  XrPoseVisor,
  XrResultadoHitTest,
  XrSesion,
  XrSistema,
  XrTransformacion,
  XrVector,
} from './xr-tipos';

const IDENTIDAD = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function transformacion(
  pos: { x: number; y: number; z: number },
  q: { x: number; y: number; z: number; w: number } = { x: 0, y: 0, z: 0, w: 1 },
): XrTransformacion {
  const position: XrVector = { ...pos, w: 1 };
  const t: XrTransformacion = {
    position,
    orientation: q,
    matrix: IDENTIDAD,
    get inverse() {
      return t;
    },
  };
  return t;
}

export function pose(pos: { x: number; y: number; z: number }, q?: XrVector, emulada = false): XrPose {
  return { transform: transformacion(pos, q), emulatedPosition: emulada };
}

export function poseVisor(pos = { x: 0, y: 1.5, z: 0 }, emulada = false): XrPoseVisor {
  const t = transformacion(pos);
  return { transform: t, emulatedPosition: emulada, views: [{ projectionMatrix: IDENTIDAD, transform: t }] };
}

/** XRRigidTransform falso: guarda lo que recibe. */
export class TransformacionFalsa {
  constructor(
    public position: { x: number; y: number; z: number },
    public orientation: { x: number; y: number; z: number; w: number },
  ) {}
}

/**
 * Lo que ARCore sabe de las anclas: dónde está cada una. Los tests las mueven
 * (como cuando ARCore corrige el mapa) o las pierden.
 */
export class MundoAnclas {
  readonly posiciones: Array<{ x: number; y: number; z: number }> = [];
  readonly borradas: number[] = [];
  readonly perdidas = new Set<number>();
  /** Si es true, createAnchor rechaza. */
  fallar = false;
  private anclas: XrAncla[] = [];

  crear = async (pose: object): Promise<XrAncla> => {
    if (this.fallar) throw new Error('No se pudo crear el ancla');
    const i = this.posiciones.length;
    this.posiciones.push({ ...(pose as TransformacionFalsa).position });
    const ancla: XrAncla = { anchorSpace: { ancla: i }, delete: () => this.borradas.push(i) };
    this.anclas.push(ancla);
    return ancla;
  };

  mover(i: number, pos: { x: number; y: number; z: number }) {
    this.posiciones[i] = pos;
  }

  /** Lo que agrega un cuadro con anclas. */
  delCuadro(): Pick<XrCuadro, 'createAnchor' | 'getPose' | 'trackedAnchors'> {
    return {
      createAnchor: (p) => this.crear(p),
      getPose: (esp) => {
        const i = (esp as { ancla?: number }).ancla;
        return i === undefined ? null : pose(this.posiciones[i]);
      },
      trackedAnchors: { has: (a) => !this.perdidas.has(this.anclas.indexOf(a)) },
    };
  }
}

/** Cuadro con la pose del visor y, opcionalmente, un impacto sobre un plano, uno sobre un punto suelto y anclas. */
export function cuadro(
  visor: XrPoseVisor | null,
  impacto: XrPose | null,
  extras: { puntos?: XrPose | null; anclas?: MundoAnclas } = {},
): XrCuadro {
  const resultados: XrResultadoHitTest[] = impacto ? [{ getPose: () => impacto }] : [];
  const puntos: XrResultadoHitTest[] = extras.puntos ? [{ getPose: () => extras.puntos! }] : [];
  return {
    getViewerPose: () => visor,
    getHitTestResults: (f) => ((f as { tipos?: string[] }).tipos?.includes('point') ? puntos : resultados),
    ...(extras.anclas?.delCuadro() ?? {}),
  };
}

/** Deja correr las promesas pendientes (p. ej. createAnchor). */
export const esperar = () => new Promise((r) => setTimeout(r, 0));

/** Cuaternión de una rotación alrededor de X (inclina la normal Y). */
export function rotX(rad: number): XrVector {
  return { x: Math.sin(rad / 2), y: 0, z: 0, w: Math.cos(rad / 2) };
}

export class SesionFalsa implements XrSesion {
  callbacks = new Map<number, (t: number, c: XrCuadro) => void>();
  private sig = 1;
  terminada = false;
  fuenteCancelada = false;
  espaciosPedidos: string[] = [];
  sinLocalFloor = false;
  fuentesPedidas: string[][] = [];
  fuentesCanceladas = 0;
  sinPuntos = false;
  private alReiniciar: Array<() => void> = [];
  private alTerminar: Array<() => void> = [];
  baseLayer: unknown = null;

  async requestReferenceSpace(tipo: string) {
    this.espaciosPedidos.push(tipo);
    if (tipo === 'local-floor' && this.sinLocalFloor) throw new Error('NotSupportedError');
    return { tipo, addEventListener: (_t: 'reset', cb: () => void) => this.alReiniciar.push(cb) };
  }
  async requestHitTestSource(opciones: { entityTypes?: string[] }) {
    const tipos = opciones.entityTypes ?? [];
    if (tipos.includes('point') && this.sinPuntos) throw new Error('NotSupportedError');
    this.fuentesPedidas.push(tipos);
    return {
      tipos,
      cancel: () => {
        this.fuentesCanceladas++;
        if (tipos.includes('plane')) this.fuenteCancelada = true;
      },
    };
  }
  /** Simula el evento 'reset' del espacio de referencia (perdió la referencia). */
  reiniciarReferencia() {
    this.alReiniciar.forEach((f) => f());
  }
  requestAnimationFrame(cb: (t: number, c: XrCuadro) => void) {
    const id = this.sig++;
    this.callbacks.set(id, cb);
    return id;
  }
  cancelAnimationFrame(id: number) {
    this.callbacks.delete(id);
  }
  updateRenderState(estado: { baseLayer?: unknown }) {
    this.baseLayer = estado.baseLayer;
  }
  async end() {
    if (this.terminada) return;
    this.terminada = true;
    this.alTerminar.forEach((f) => f());
  }
  addEventListener(_tipo: 'end', cb: () => void) {
    this.alTerminar.push(cb);
  }
  /** Simula que el navegador entrega un cuadro. */
  entregar(t: number, c: XrCuadro) {
    const pendientes = [...this.callbacks.values()];
    this.callbacks.clear();
    pendientes.forEach((cb) => cb(t, c));
  }
}

export function sistemaFalso(soporta: boolean | Error, sesion = new SesionFalsa()) {
  const pedidos: Array<{ modo: string; opciones: unknown }> = [];
  const xr: XrSistema = {
    async isSessionSupported(modo) {
      if (soporta instanceof Error) throw soporta;
      return modo === 'immersive-ar' && soporta;
    },
    async requestSession(modo, opciones) {
      pedidos.push({ modo, opciones });
      return sesion;
    },
  };
  return { xr, sesion, pedidos };
}
