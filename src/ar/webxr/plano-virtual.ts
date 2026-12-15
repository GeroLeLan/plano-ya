// Plano virtual: medir en el piso, el techo o una pared aunque ARCore no los vea
// (T1.12, R1.9). Si sabemos en qué plano marca el usuario, cortamos el rayo del
// centro de la pantalla con ese plano en cada cuadro: es geometría con la pose
// del celu, que ARCore sigue bien aunque la superficie no tenga textura.
// Ver design.md, "Elegir piso, techo o pared". Lógica pura: se testea sin celular.
import type { Punto3 } from '../ArSession';
import type { Cuaternion } from './calidad';
import type { Vector3 } from './superficie';

/** Dónde marca el usuario. 'auto' = como antes (hit-test, R1.5). */
export type SuperficieTrabajo = 'auto' | 'piso' | 'techo' | 'pared';

/** Plano n·(p − punto) = 0, con n unitaria. */
export interface PlanoVirtual {
  normal: Vector3;
  punto: Punto3;
}

/** Más lejos que esto (m) no se corta: el rayo casi paralelo al plano se iría lejísimo. */
export const ALCANCE_MAXIMO = 8;
/**
 * Coseno mínimo entre el rayo y la normal del plano (unos 85°). Más rasante, un
 * temblor mínimo del celu mueve el punto metros.
 */
export const COSENO_MINIMO_RAYO = Math.cos((85 * Math.PI) / 180);

export const ARRIBA: Vector3 = { x: 0, y: 1, z: 0 };
export const ABAJO: Vector3 = { x: 0, y: -1, z: 0 };

/** El rayo del centro de la pantalla: posición del visor y su eje −Z (el mismo del hit-test). */
export function rayoDelVisor(pos: Punto3, q: Cuaternion): { origen: Punto3; dir: Vector3 } {
  const { x, y, z, w } = q;
  // Tercera columna de la matriz de rotación (eje Z), con el signo cambiado.
  const dir = { x: -2 * (x * z + w * y), y: -2 * (y * z - w * x), z: -(1 - 2 * (x * x + y * y)) };
  return { origen: { x: pos.x, y: pos.y, z: pos.z }, dir };
}

/** Punto donde el rayo corta el plano, o null si es paralelo, va hacia atrás o queda muy lejos. */
export function cortarRayo(
  origen: Punto3,
  dir: Vector3,
  plano: PlanoVirtual,
  alcance = ALCANCE_MAXIMO,
): Punto3 | null {
  const largo = Math.hypot(dir.x, dir.y, dir.z);
  if (largo === 0) return null;
  const d = { x: dir.x / largo, y: dir.y / largo, z: dir.z / largo };
  const n = plano.normal;
  const den = n.x * d.x + n.y * d.y + n.z * d.z;
  if (Math.abs(den) < COSENO_MINIMO_RAYO) return null;
  const t =
    (n.x * (plano.punto.x - origen.x) + n.y * (plano.punto.y - origen.y) + n.z * (plano.punto.z - origen.z)) / den;
  if (t <= 0 || t > alcance) return null;
  return { x: origen.x + d.x * t, y: origen.y + d.y * t, z: origen.z + d.z * t };
}

/**
 * Cuaternión que lleva +Y a `n`: en WebXR el eje Y de la pose de una superficie
 * es su normal, así la retícula y las anclas quedan apoyadas en el plano.
 */
export function orientacionDeNormal(n: Vector3): Cuaternion {
  const largo = Math.hypot(n.x, n.y, n.z);
  const u = { x: n.x / largo, y: n.y / largo, z: n.z / largo };
  if (u.y > 1 - 1e-9) return { x: 0, y: 0, z: 0, w: 1 };
  if (u.y < -1 + 1e-9) return { x: 1, y: 0, z: 0, w: 0 }; // media vuelta alrededor de X
  // Eje = Y × n, y el truco del medio ángulo: (eje, 1 + Y·n) normalizado.
  const q = { x: u.z, y: 0, z: -u.x, w: 1 + u.y };
  const m = Math.hypot(q.x, q.y, q.z, q.w);
  return { x: q.x / m, y: q.y / m, z: q.z / m, w: q.w / m };
}

/** Un impacto de puntos sueltos cuenta para el techo si está al menos esto por encima del celu (m). */
export const ALTURA_MINIMA_SOBRE_CELU = 0.3;
/** Impactos de techo detectado (plano hacia abajo) que alcanzan para confiar en él. */
export const MINIMO_PLANOS_TECHO = 5;
/** Impactos de puntos sueltos que hacen falta en la franja ganadora. */
export const MINIMO_PUNTOS_TECHO = 15;
/** Ancho de franja para agrupar alturas (m). */
export const FRANJA_TECHO = 0.02;
/**
 * Un punto suelto nuevo cuenta solo si está a más de esto (m) del último que contó:
 * con el celu quieto mirando una pared alta, cada cuadro da el mismo punto y
 * llenaría una franja sola (falso techo).
 */
export const SEPARACION_MINIMA_PUNTOS = 0.05;
/** Los puntos de la franja ganadora tienen que abarcar al menos esto en planta (m). */
export const EXTENSION_MINIMA_TECHO = 0.3;
/** Tope de impactos guardados (los más viejos se descartan). */
const MAXIMO_GUARDADOS = 2000;

export type OrigenTecho = 'escrito' | 'detectado' | 'estimado';

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/**
 * Altura del techo a partir de lo poco que ARCore ve arriba.
 * Un techo detectado como plano (raro) es el mejor dato. Si no, puntos sueltos:
 * una pared da puntos repartidos en toda la altura, el techo los concentra en una
 * franja; tomamos la franja que (con sus dos vecinas) junta más y su mediana.
 */
export class EstimadorTecho {
  private planos: number[] = [];
  private puntos: Punto3[] = [];
  /** Resultado guardado hasta que llegue un dato nuevo (se consulta varias veces por cuadro). */
  private cache: { altura: number; origen: 'detectado' | 'estimado' } | null | undefined;

  agregarPlano(y: number): void {
    this.planos.push(y);
    if (this.planos.length > MAXIMO_GUARDADOS) this.planos.shift();
    this.cache = undefined;
  }

  agregarPunto(p: Punto3): void {
    const u = this.puntos.at(-1);
    if (u && Math.hypot(p.x - u.x, p.y - u.y, p.z - u.z) < SEPARACION_MINIMA_PUNTOS) return;
    this.puntos.push({ x: p.x, y: p.y, z: p.z });
    if (this.puntos.length > MAXIMO_GUARDADOS) this.puntos.shift();
    this.cache = undefined;
  }

  estimar(): { altura: number; origen: 'detectado' | 'estimado' } | null {
    if (this.cache === undefined) this.cache = this.calcular();
    return this.cache;
  }

  private calcular(): { altura: number; origen: 'detectado' | 'estimado' } | null {
    if (this.planos.length >= MINIMO_PLANOS_TECHO) {
      return { altura: this.planos.reduce((a, b) => a + b, 0) / this.planos.length, origen: 'detectado' };
    }
    const cuentas = new Map<number, number>();
    for (const { y } of this.puntos) {
      const k = Math.floor(y / FRANJA_TECHO);
      cuentas.set(k, (cuentas.get(k) ?? 0) + 1);
    }
    let mejor: number | null = null;
    let mejorCuenta = 0;
    for (const k of cuentas.keys()) {
      const c = (cuentas.get(k - 1) ?? 0) + cuentas.get(k)! + (cuentas.get(k + 1) ?? 0);
      // A igual cuenta gana la más alta: debajo del techo solo hay paredes y muebles.
      if (c > mejorCuenta || (c === mejorCuenta && mejor !== null && k > mejor)) {
        mejor = k;
        mejorCuenta = c;
      }
    }
    if (mejor === null || mejorCuenta < MINIMO_PUNTOS_TECHO) return null;
    const k = mejor;
    const elegidos = this.puntos.filter((p) => Math.abs(Math.floor(p.y / FRANJA_TECHO) - k) <= 1);
    // Un techo se ve repartido en planta; un borde o una moldura vistos desde un solo lugar, no.
    const xs = elegidos.map((p) => p.x);
    const zs = elegidos.map((p) => p.z);
    const extension = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    if (extension < EXTENSION_MINIMA_TECHO) return null;
    return { altura: mediana(elegidos.map((p) => p.y)), origen: 'estimado' };
  }

  reiniciar(): void {
    this.planos = [];
    this.puntos = [];
    this.cache = undefined;
  }
}

/** Lo que se sabe del plano elegido (T1.12, R1.9), para avisar en pantalla. */
export interface EstadoTrabajo {
  superficie: SuperficieTrabajo;
  /** Altura (y) del piso, o null. */
  piso: number | null;
  /** Altura (y) del techo, o null si todavía no se sabe. */
  techo: number | null;
  origenTecho: OrigenTecho | null;
  /** Si el usuario escribió el alto del techo. */
  altoEscrito: boolean;
  /** Con 'pared': si ya se fijó la pared. */
  pared: boolean;
  /** true si ya hay un plano para cortar el rayo (con 'auto' siempre true). */
  listo: boolean;
}

const metros = (m: number) => `${m.toFixed(2).replace('.', ',')} m`;

/**
 * Texto para el panel: qué falta para poder marcar, o de dónde salió la altura
 * del techo (así el usuario sabe cuánto confiar, ver design.md). null si no hay nada que decir.
 */
export function textoTrabajo(e: EstadoTrabajo): string | null {
  switch (e.superficie) {
    case 'auto':
      return null;
    case 'piso':
      return e.listo ? null : 'Apuntá al piso y mové el celu despacio hasta que aparezca el anillo.';
    case 'pared':
      return e.listo
        ? null
        : 'Apuntá a la pared donde vas a medir y mové el celu despacio hasta que la reconozca (mejor si tiene algún detalle: un enchufe, un cuadro).';
    case 'techo': {
      if (e.techo !== null && e.piso !== null) {
        const alto = metros(e.techo - e.piso);
        if (e.origenTecho === 'escrito') return `Techo a ${alto} (escrito).`;
        if (e.origenTecho === 'detectado') return `Techo detectado a ${alto} del piso.`;
        return `Techo estimado a ${alto} del piso. Si sabés el alto exacto, escribilo: mide mejor.`;
      }
      if (e.techo !== null) {
        return e.origenTecho === 'detectado' ? 'Techo detectado.' : 'Techo estimado. Si sabés el alto exacto, escribilo: mide mejor.';
      }
      if (e.altoEscrito) return 'Apuntá primero al piso: el techo se ubica sumando el alto que escribiste.';
      return 'Buscando el techo: apuntá arriba unos segundos, mejor cerca de una lámpara o una moldura, o escribí el alto.';
    }
  }
}
