// Objetos WebXR falsos para los tests de este módulo (no se usan en producción).
import type {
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

/** Cuadro con la pose del visor y, opcionalmente, un impacto. */
export function cuadro(visor: XrPoseVisor | null, impacto: XrPose | null): XrCuadro {
  const resultados: XrResultadoHitTest[] = impacto ? [{ getPose: () => impacto }] : [];
  return { getViewerPose: () => visor, getHitTestResults: () => resultados };
}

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
  private alTerminar: Array<() => void> = [];
  baseLayer: unknown = null;

  async requestReferenceSpace(tipo: string) {
    this.espaciosPedidos.push(tipo);
    if (tipo === 'local-floor' && this.sinLocalFloor) throw new Error('NotSupportedError');
    return { tipo };
  }
  async requestHitTestSource() {
    return { cancel: () => (this.fuenteCancelada = true) };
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
