// Sesión AR real con WebXR (T1.4): immersive-ar + hit-test + dom-overlay.
// Req: R1.1 (cámara con overlay), R1.2 (retícula y piso), R1.4 (calidad), R4.4 (soporte).
//
// Las piezas que dependen del navegador (navigator.xr, WebGL, XRWebGLLayer) se
// inyectan con valores por defecto reales, así los tests corren en Node con fakes.
import type { ArSession, CalidadSeguimiento, Punto3 } from '../ArSession';
import { ProcesadorCuadros, type ResultadoCuadro } from './procesador';
import { Lineas, segmentosDe, verticesSegmentos } from './lineas';
import { Reticula } from './reticula';
import { diagnosticarSoporte, entornoDelNavegador, type EntornoSoporte } from './soporte';
import type {
  XrCapaWebGL,
  XrConstructorCapaWebGL,
  XrCuadro,
  XrEspacio,
  XrFuenteHitTest,
  XrSesion,
} from './xr-tipos';

type GL = WebGLRenderingContext | WebGL2RenderingContext;
type CallbackReticula = (punto: Punto3 | null, calidad: CalidadSeguimiento) => void;

/** Lo que hay que dibujar en un cuadro. */
export interface Escena {
  /** Matriz de la superficie apuntada para la retícula, o null si no hay. */
  reticula: Float32Array | null;
  /** Triángulos de las líneas fijas y de la línea en vivo (ver lineas.ts). */
  lineasFijas: Float32Array;
  lineaEnVivo: Float32Array;
  calidad: CalidadSeguimiento;
}

/** Dibuja la escena en una vista. En producción es WebGL (retícula + líneas). */
export interface Dibujante {
  dibujar(proyeccion: Float32Array, vista: Float32Array, escena: Escena): void;
  liberar(): void;
}

function dibujantePorDefecto(gl: GL): Dibujante {
  const reticula = new Reticula(gl);
  const lineas = new Lineas(gl);
  return {
    dibujar(proyeccion, vista, e) {
      lineas.dibujar(proyeccion, vista, e.lineasFijas, e.lineaEnVivo, e.calidad);
      if (e.reticula) reticula.dibujar(proyeccion, vista, e.reticula, e.calidad);
    },
    liberar() {
      lineas.liberar();
      reticula.liberar();
    },
  };
}

export interface OpcionesWebXr {
  entorno?: EntornoSoporte;
  /** Crea un contexto WebGL compatible con XR. */
  crearGL?: () => GL;
  /** Constructor de XRWebGLLayer. */
  CapaWebGL?: XrConstructorCapaWebGL;
  crearDibujante?: (gl: GL) => Dibujante;
}

export const MODO = 'immersive-ar';
export const FUNCIONES_REQUERIDAS = ['hit-test'];
export const FUNCIONES_OPCIONALES = ['dom-overlay', 'local-floor'];

function crearGLPorDefecto(): GL {
  const canvas = document.createElement('canvas');
  // xrCompatible evita tener que llamar a makeXRCompatible() después.
  const attrs = { alpha: true, antialias: true, xrCompatible: true } as WebGLContextAttributes;
  const gl = canvas.getContext('webgl2', attrs) ?? canvas.getContext('webgl', attrs);
  if (!gl) throw new Error('Este navegador no tiene WebGL');
  return gl;
}

function capaPorDefecto(): XrConstructorCapaWebGL {
  const C = (globalThis as { XRWebGLLayer?: XrConstructorCapaWebGL }).XRWebGLLayer;
  if (!C) throw new Error('Este navegador no tiene XRWebGLLayer');
  return C;
}

interface Activa {
  sesion: XrSesion;
  gl: GL;
  capa: XrCapaWebGL;
  fuente: XrFuenteHitTest;
  procesador: ProcesadorCuadros;
  dibujante: Dibujante;
  idCuadro: number;
}

export class WebXrArSession implements ArSession {
  private readonly entorno: EntornoSoporte;
  private readonly crearGL: () => GL;
  private readonly CapaWebGL: () => XrConstructorCapaWebGL;
  private readonly crearDibujante: (gl: GL) => Dibujante;

  private readonly callbacks: CallbackReticula[] = [];
  private activa: Activa | null = null;
  /** true desde que arranca iniciar(): un doble toque no abre dos sesiones. */
  private ocupada = false;
  private ultimo: Punto3 | null = null;
  private piso: number | null = null;
  private lineasFijas: Float32Array = new Float32Array(0);
  private inicioEnVivo: Punto3 | null = null;

  constructor(opciones: OpcionesWebXr = {}) {
    this.entorno = opciones.entorno ?? entornoDelNavegador();
    this.crearGL = opciones.crearGL ?? crearGLPorDefecto;
    this.CapaWebGL = opciones.CapaWebGL ? () => opciones.CapaWebGL! : capaPorDefecto;
    this.crearDibujante = opciones.crearDibujante ?? dibujantePorDefecto;
  }

  async soportado(): Promise<boolean> {
    return (await diagnosticarSoporte(this.entorno)) === 'ok';
  }

  /**
   * Abre la cámara en AR. Tiene que llamarse desde un toque del usuario
   * (Chrome rechaza requestSession sin gesto).
   */
  async iniciar(overlay: HTMLElement): Promise<void> {
    if (this.ocupada) throw new Error('La sesión AR ya está iniciada');
    const xr = this.entorno.xr;
    if (!xr) throw new Error('Este navegador no tiene WebXR');
    this.ocupada = true;

    let sesion: XrSesion;
    try {
      // Sin await antes: Chrome exige que requestSession salga del gesto del usuario.
      sesion = await xr.requestSession(MODO, {
        requiredFeatures: FUNCIONES_REQUERIDAS,
        optionalFeatures: FUNCIONES_OPCIONALES,
        domOverlay: { root: overlay },
      });
    } catch (e) {
      this.ocupada = false;
      throw e;
    }

    let dibujante: Dibujante | null = null;
    try {
      const gl = this.crearGL();
      const capa = new (this.CapaWebGL())(sesion, gl);
      await sesion.updateRenderState({ baseLayer: capa });
      const espacio = await pedirEspacio(sesion);
      const visor = await sesion.requestReferenceSpace('viewer');
      // Solo planos detectados: los "puntos sueltos" de ARCore tiemblan más.
      const fuente = await sesion.requestHitTestSource({ space: visor, entityTypes: ['plane'] });
      dibujante = this.crearDibujante(gl);

      this.ultimo = null;
      this.piso = null;
      const activa: Activa = {
        sesion,
        gl,
        capa,
        fuente,
        procesador: new ProcesadorCuadros(espacio, fuente),
        dibujante,
        idCuadro: 0,
      };
      this.activa = activa;
      // Si el usuario sale con "atrás" el navegador termina la sesión por su cuenta.
      sesion.addEventListener('end', () => this.limpiar(activa));
      activa.idCuadro = sesion.requestAnimationFrame((t, c) => this.cuadro(activa, t, c));
    } catch (e) {
      dibujante?.liberar();
      this.activa = null;
      this.ocupada = false;
      await sesion.end().catch(() => undefined);
      throw e;
    }
  }

  onReticula(cb: CallbackReticula): void {
    this.callbacks.push(cb);
  }

  marcarPunto(): Punto3 | null {
    return this.ultimo ? { ...this.ultimo } : null;
  }

  alturaPiso(): number | null {
    return this.piso;
  }

  // --- Feedback visual (extra de WebXR, fuera del contrato ArSession) ---

  /** Dibuja líneas fijas en el espacio AR: cada elemento es una polilínea (p. ej. tramos ya medidos). */
  mostrarLineas(lineas: ReadonlyArray<readonly Punto3[]>): void {
    this.lineasFijas = verticesSegmentos(lineas.flatMap((l) => segmentosDe(l)));
  }

  /** Dibuja una línea que va de `desde` a la retícula y se estira en vivo; null la oculta. */
  mostrarLineaEnVivo(desde: Punto3 | null): void {
    this.inicioEnVivo = desde ? { ...desde } : null;
  }

  /** Al terminar se comporta como la FakeArSession: borra los onReticula y olvida el piso. */
  async terminar(): Promise<void> {
    const activa = this.activa;
    if (!activa) return;
    this.limpiar(activa);
    await activa.sesion.end().catch(() => undefined);
  }

  private cuadro(activa: Activa, tiempo: number, cuadro: XrCuadro): void {
    if (this.activa !== activa) return;
    activa.idCuadro = activa.sesion.requestAnimationFrame((t, c) => this.cuadro(activa, t, c));

    const r = activa.procesador.procesar(tiempo, cuadro);
    this.ultimo = r.punto;
    this.piso = activa.procesador.alturaPiso();
    this.dibujar(activa, r);

    for (const cb of this.callbacks) {
      try {
        cb(r.punto ? { ...r.punto } : null, r.calidad);
      } catch (e) {
        // Un error de la UI no tiene que cortar el loop de AR.
        console.error(e);
      }
    }
  }

  private dibujar(activa: Activa, r: ResultadoCuadro): void {
    const { gl, capa, dibujante } = activa;
    gl.bindFramebuffer(gl.FRAMEBUFFER, capa.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!r.poseVisor) return;
    const escena: Escena = {
      reticula: r.matrizImpacto,
      lineasFijas: this.lineasFijas,
      lineaEnVivo:
        this.inicioEnVivo && r.punto ? verticesSegmentos([[this.inicioEnVivo, r.punto]]) : new Float32Array(0),
      calidad: r.calidad,
    };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const vista of r.poseVisor.views) {
      const vp = capa.getViewport(vista);
      if (!vp) continue;
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      dibujante.dibujar(vista.projectionMatrix, vista.transform.inverse.matrix, escena);
    }
  }

  private limpiar(activa: Activa): void {
    if (this.activa !== activa) return;
    this.activa = null;
    this.ocupada = false;
    activa.sesion.cancelAnimationFrame(activa.idCuadro);
    activa.fuente.cancel();
    activa.dibujante.liberar();
    this.ultimo = null;
    this.piso = null;
    this.callbacks.length = 0;
    this.lineasFijas = new Float32Array(0);
    this.inicioEnVivo = null;
  }
}

/** 'local-floor' da Y = 0 cerca del piso; si el equipo no lo tiene, 'local' alcanza. */
async function pedirEspacio(sesion: XrSesion): Promise<XrEspacio> {
  try {
    return await sesion.requestReferenceSpace('local-floor');
  } catch {
    return await sesion.requestReferenceSpace('local');
  }
}
