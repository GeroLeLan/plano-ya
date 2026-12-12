// Tipos mínimos de WebXR que usa este módulo (T1.4).
// TypeScript no trae los tipos de WebXR en lib.dom y agregar @types/webxr
// implica tocar package.json, que no es parte de esta tarea. Por eso se
// declaran acá solo los pedazos que usamos, sin ensuciar el espacio global.
// Referencias: https://immersive-web.github.io/webxr/ y .../hit-test/

export interface XrVector {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface XrTransformacion {
  readonly position: XrVector;
  readonly orientation: XrVector;
  /** Matriz 4x4 column-major. */
  readonly matrix: Float32Array;
  readonly inverse: XrTransformacion;
}

export interface XrPose {
  readonly transform: XrTransformacion;
  /** true cuando el seguimiento de posición se perdió y la pose es estimada. */
  readonly emulatedPosition: boolean;
}

export interface XrVista {
  readonly projectionMatrix: Float32Array;
  readonly transform: XrTransformacion;
}

export interface XrPoseVisor extends XrPose {
  readonly views: readonly XrVista[];
}

// Marca opaca: el navegador nos da estos objetos y se los devolvemos tal cual.
export type XrEspacio = object;

/**
 * Espacio de referencia ('local' o 'local-floor'). Emite 'reset' cuando el sistema
 * perdió la referencia y reacomodó el origen (T1.7, R1.6).
 */
export interface XrEspacioReferencia {
  addEventListener?(tipo: 'reset', cb: () => void): void;
}

/** Ancla del módulo "anchors": ARCore la mueve cuando corrige su mapa (T1.7, R1.6). */
export interface XrAncla {
  readonly anchorSpace: XrEspacio;
  delete(): void;
}

/** Pose rígida para crear un ancla (XRRigidTransform). */
export type XrConstructorTransformacion = new (
  posicion: { x: number; y: number; z: number },
  orientacion: { x: number; y: number; z: number; w: number },
) => object;

export interface XrResultadoHitTest {
  getPose(base: XrEspacio): XrPose | undefined | null;
}

export interface XrFuenteHitTest {
  cancel(): void;
}

export interface XrCuadro {
  getViewerPose(espacio: XrEspacio): XrPoseVisor | undefined | null;
  getHitTestResults(fuente: XrFuenteHitTest): readonly XrResultadoHitTest[];
  /** Pose de un espacio (p. ej. el de un ancla) relativa a otro. */
  getPose?(espacio: XrEspacio, base: XrEspacio): XrPose | undefined | null;
  /** Solo si se pidió 'anchors' y el equipo lo soporta. */
  createAnchor?(pose: object, espacio: XrEspacio): Promise<XrAncla>;
  /** Anclas que el sistema sigue ahora; si una no está, se perdió para siempre. */
  readonly trackedAnchors?: { has(ancla: XrAncla): boolean };
}

export interface XrViewport {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface XrCapaWebGL {
  readonly framebuffer: WebGLFramebuffer | null;
  getViewport(vista: XrVista): XrViewport | undefined | null;
}

export type XrCallbackCuadro = (tiempo: number, cuadro: XrCuadro) => void;

export interface XrSesion {
  requestReferenceSpace(tipo: string): Promise<XrEspacio>;
  requestHitTestSource(opciones: { space: XrEspacio; entityTypes?: string[] }): Promise<XrFuenteHitTest>;
  requestAnimationFrame(cb: XrCallbackCuadro): number;
  cancelAnimationFrame(id: number): void;
  updateRenderState(estado: { baseLayer?: XrCapaWebGL }): void | Promise<void>;
  end(): Promise<void>;
  addEventListener(tipo: 'end', cb: () => void): void;
}

export interface XrOpcionesSesion {
  requiredFeatures?: string[];
  optionalFeatures?: string[];
  domOverlay?: { root: Element };
}

export interface XrSistema {
  isSessionSupported(modo: string): Promise<boolean>;
  requestSession(modo: string, opciones?: XrOpcionesSesion): Promise<XrSesion>;
}

export type XrConstructorCapaWebGL = new (
  sesion: XrSesion,
  gl: WebGLRenderingContext | WebGL2RenderingContext,
) => XrCapaWebGL;
