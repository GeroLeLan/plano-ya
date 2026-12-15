// Sesión AR real con WebXR (T1.4): immersive-ar + hit-test + dom-overlay.
// Req: R1.1 (cámara con overlay), R1.2 (retícula y piso), R1.4 (calidad), R4.4 (soporte).
//
// Las piezas que dependen del navegador (navigator.xr, WebGL, XRWebGLLayer) se
// inyectan con valores por defecto reales, así los tests corren en Node con fakes.
import type { ArSession, CalidadSeguimiento, Punto3 } from '../ArSession';
import { RegistroAnclas, type PuntoAnclado } from './anclas';
import type { SuperficieTrabajo } from './plano-virtual';
import { ProcesadorCuadros, type EstadoTrabajo, type ResultadoCuadro } from './procesador';
import { Lineas, segmentosDe, verticesSegmentos } from './lineas';
import { anilloEnPantalla, type EstadoReticula } from './pantalla';
import { DIAMETRO_ANILLO, RADIO_EXTERNO, Reticula } from './reticula';
import { diagnosticarSoporte, entornoDelNavegador, type EntornoSoporte } from './soporte';
import type { Superficie } from './superficie';
import type {
  XrCapaWebGL,
  XrConstructorCapaWebGL,
  XrConstructorTransformacion,
  XrCuadro,
  XrEspacio,
  XrEspacioReferencia,
  XrFuenteHitTest,
  XrSesion,
} from './xr-tipos';

type GL = WebGLRenderingContext | WebGL2RenderingContext;
type CallbackReticula = (punto: Punto3 | null, calidad: CalidadSeguimiento) => void;

/** Lo que hay que dibujar en un cuadro. */
export interface Escena {
  /** Matriz de la retícula (en el punto que se marca), o null si no hay. */
  reticula: Float32Array | null;
  /** true si la retícula está pegada a una esquina (T1.11, R1.8): se pinta violeta. */
  esquina: boolean;
  /** Triángulos de las líneas fijas y de la línea en vivo (ver lineas.ts). */
  lineasFijas: Float32Array;
  lineaEnVivo: Float32Array;
  calidad: CalidadSeguimiento;
  /** Anillos en cada marca anclada (T1.7): matriz y si quedó dudosa tras un reinicio. */
  marcas: ReadonlyArray<{ matriz: Float32Array; dudosa: boolean }>;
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
      for (const m of e.marcas) reticula.dibujar(proyeccion, vista, m.matriz, m.dudosa ? 'dudosa' : 'marca');
      if (e.reticula) reticula.dibujar(proyeccion, vista, e.reticula, e.esquina ? 'esquina' : e.calidad);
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
  /** Constructor de XRRigidTransform para pedir anclas; null las desactiva. */
  Transformacion?: XrConstructorTransformacion | null;
}

export const MODO = 'immersive-ar';
export const FUNCIONES_REQUERIDAS = ['hit-test'];
// 'anchors' (T1.7, R1.6): si el equipo no lo tiene, las marcas quedan fijas como antes.
export const FUNCIONES_OPCIONALES = ['dom-overlay', 'local-floor', 'anchors'];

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

function transformacionPorDefecto(): XrConstructorTransformacion | null {
  return (globalThis as { XRRigidTransform?: XrConstructorTransformacion }).XRRigidTransform ?? null;
}

/** Lo que se sabe del punto apuntado en el último cuadro (extra de WebXR). */
interface Apuntado {
  punto: Punto3;
  superficie: Superficie;
  orientacion: ResultadoCuadro['orientacion'];
}

interface Activa {
  sesion: XrSesion;
  gl: GL;
  capa: XrCapaWebGL;
  espacio: XrEspacio;
  fuente: XrFuenteHitTest;
  fuentePuntos: XrFuenteHitTest | null;
  procesador: ProcesadorCuadros;
  anclas: RegistroAnclas;
  dibujante: Dibujante;
  idCuadro: number;
}

export class WebXrArSession implements ArSession {
  private readonly entorno: EntornoSoporte;
  private readonly crearGL: () => GL;
  private readonly CapaWebGL: () => XrConstructorCapaWebGL;
  private readonly crearDibujante: (gl: GL) => Dibujante;
  private readonly Transformacion: () => XrConstructorTransformacion | null;

  private readonly callbacks: CallbackReticula[] = [];
  private readonly alReiniciar: Array<() => void> = [];
  private apuntado: Apuntado | null = null;
  private activa: Activa | null = null;
  /** true desde que arranca iniciar(): un doble toque no abre dos sesiones. */
  private ocupada = false;
  private ultimo: Punto3 | null = null;
  private piso: number | null = null;
  private lineasFijas: Float32Array = new Float32Array(0);
  private inicioEnVivo: Punto3 | null = null;
  private estado: EstadoReticula | null = null;
  /** Se recuerda entre sesiones: lo elige el usuario (T1.11, R1.8). */
  private imanActivo = true;
  private trabajo: SuperficieTrabajo = 'auto';
  private alto: number | null = null;

  constructor(opciones: OpcionesWebXr = {}) {
    this.entorno = opciones.entorno ?? entornoDelNavegador();
    this.crearGL = opciones.crearGL ?? crearGLPorDefecto;
    this.CapaWebGL = opciones.CapaWebGL ? () => opciones.CapaWebGL! : capaPorDefecto;
    this.crearDibujante = opciones.crearDibujante ?? dibujantePorDefecto;
    this.Transformacion =
      opciones.Transformacion !== undefined ? () => opciones.Transformacion! : transformacionPorDefecto;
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
      // Respaldo para objetos o techos sin plano detectado (T1.7, R1.5). Si no hay, seguimos sin él.
      const fuentePuntos = await sesion
        .requestHitTestSource({ space: visor, entityTypes: ['point'] })
        .catch(() => null);
      dibujante = this.crearDibujante(gl);

      this.ultimo = null;
      this.piso = null;
      this.apuntado = null;
      const activa: Activa = {
        sesion,
        gl,
        capa,
        espacio,
        fuente,
        fuentePuntos,
        procesador: new ProcesadorCuadros(espacio, fuente, fuentePuntos),
        anclas: new RegistroAnclas(this.Transformacion()),
        dibujante,
        idCuadro: 0,
      };
      activa.procesador.iman.activo = this.imanActivo;
      activa.procesador.superficieTrabajo(this.trabajo);
      activa.procesador.altoTecho(this.alto);
      this.activa = activa;
      // Si el sistema pierde la referencia y reacomoda el origen (R1.6).
      (espacio as XrEspacioReferencia).addEventListener?.('reset', () => this.reinicio(activa));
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

  // --- Anclas y superficie (T1.7, extras de WebXR fuera del contrato ArSession) ---

  /**
   * Como marcarPunto, pero la marca queda anclada (R1.6): su posición se corrige
   * sola cuando ARCore ajusta el mapa. Devuelve null si no hay punto apuntado.
   * Hay que llamar a `liberar()` al deshacerla.
   */
  marcarAnclado(): PuntoAnclado | null {
    const a = this.activa;
    const ap = this.apuntado;
    if (!a || !ap) return null;
    return a.anclas.pedir(ap.punto, ap.orientacion);
  }

  /** Superficie del punto apuntado ahora (R1.5), o null si no hay. */
  superficieActual(): Superficie | null {
    return this.apuntado?.superficie ?? null;
  }

  /** Se llama si el sistema reinicia la referencia (perdió el seguimiento y reacomodó el origen). */
  onReinicio(cb: () => void): void {
    this.alReiniciar.push(cb);
  }

  // --- Retícula de referencia e imán de esquinas (T1.11, extras fuera del contrato) ---

  /** Prende o apaga el imán de esquinas (R1.8). Viene prendido. */
  imanEsquinas(si: boolean): void {
    this.imanActivo = si;
    if (this.activa) this.activa.procesador.iman.activo = si;
  }

  /** Si el imán de esquinas está prendido. */
  imanEsquinasActivo(): boolean {
    return this.imanActivo;
  }

  /**
   * Lo que hace falta para la etiqueta `⌀ 18 cm · a 1,4 m` al lado del anillo (R1.7),
   * del último cuadro. null si no hay punto apuntado.
   */
  estadoReticula(): EstadoReticula | null {
    return this.estado ? { ...this.estado } : null;
  }

  // --- Piso, techo o pared: plano virtual (T1.12, R1.9, extras fuera del contrato) ---

  /**
   * Dónde va a marcar el usuario. Con piso, techo o pared la retícula es el corte
   * del rayo del centro con ese plano, aunque ARCore no lo vea. 'auto' = como antes.
   * Se puede llamar antes de iniciar.
   */
  superficieTrabajo(s: SuperficieTrabajo): void {
    this.trabajo = s;
    this.activa?.procesador.superficieTrabajo(s);
  }

  /** Alto del techo medido con cinta (m sobre el piso), o null para que lo estime. */
  altoTecho(m: number | null): void {
    this.alto = m;
    this.activa?.procesador.altoTecho(m);
  }

  /** Qué se sabe del plano elegido (altura del techo y de dónde salió, pared fijada…), o null sin sesión. */
  estadoTrabajo(): EstadoTrabajo | null {
    return this.activa?.procesador.estadoTrabajo() ?? null;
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
    this.apuntado =
      r.punto && r.superficie ? { punto: r.punto, superficie: r.superficie, orientacion: r.orientacion } : null;
    this.piso = activa.procesador.alturaPiso();
    this.estado = estadoDe(r, activa.procesador.iman.memoria.paredes().length);
    activa.anclas.procesar(cuadro, activa.espacio);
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
      esquina: r.esquina,
      lineasFijas: this.lineasFijas,
      lineaEnVivo:
        this.inicioEnVivo && r.punto ? verticesSegmentos([[this.inicioEnVivo, r.punto]]) : new Float32Array(0),
      calidad: r.calidad,
      marcas: activa.anclas.activas().map((m) => ({ matriz: m.matriz(), dudosa: m.dudosa() })),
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
    activa.fuentePuntos?.cancel();
    activa.anclas.liberarTodas();
    activa.dibujante.liberar();
    this.ultimo = null;
    this.apuntado = null;
    this.piso = null;
    this.estado = null;
    this.callbacks.length = 0;
    this.alReiniciar.length = 0;
    this.lineasFijas = new Float32Array(0);
    this.inicioEnVivo = null;
  }

  /** Se llama desde el evento 'reset' del espacio. */
  private reinicio(activa: Activa): void {
    if (this.activa !== activa) return;
    activa.procesador.reiniciar();
    activa.anclas.avisarReinicio();
    this.piso = null;
    for (const cb of this.alReiniciar) {
      try {
        cb();
      } catch (e) {
        console.error(e);
      }
    }
  }
}

/** Estado de la etiqueta de la retícula a partir de un cuadro (R1.7). Usa la primera vista. */
export function estadoDe(r: ResultadoCuadro, paredes = 0): EstadoReticula | null {
  if (!r.punto || !r.poseVisor) return null;
  const c = r.poseVisor.transform.position;
  const distancia = Math.hypot(r.punto.x - c.x, r.punto.y - c.y, r.punto.z - c.z);
  const vista = r.poseVisor.views[0];
  const enPantalla = vista
    ? anilloEnPantalla(vista.projectionMatrix, vista.transform.inverse.matrix, vista.transform.matrix, r.punto, RADIO_EXTERNO)
    : null;
  return {
    centro: enPantalla?.centro ?? null,
    radio: enPantalla?.radio ?? 0,
    diametro: DIAMETRO_ANILLO,
    distancia,
    esquina: r.esquina,
    paredes,
  };
}

/** 'local-floor' da Y = 0 cerca del piso; si el equipo no lo tiene, 'local' alcanza. */
async function pedirEspacio(sesion: XrSesion): Promise<XrEspacio> {
  try {
    return await sesion.requestReferenceSpace('local-floor');
  } catch {
    return await sesion.requestReferenceSpace('local');
  }
}
