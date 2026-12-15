// Imán de esquinas (T1.11, R1.8): la retícula se pega sola al rincón que forman
// dos paredes ya vistas con el piso (o el techo).
// Por qué así y no con plane-detection o depth: ver design.md, "Retícula de
// referencia e imán de esquinas". Lógica pura: se testea sin celular.
import type { Punto3 } from '../ArSession';
import type { Vector3 } from './superficie';

/** Dos rectas son la misma pared si difieren menos de esto (módulo 180°). */
export const ANGULO_MISMA_PARED_RAD = (5 * Math.PI) / 180;
/** …y el punto nuevo está a menos de esto de la recta guardada (m). */
export const DISTANCIA_MISMA_PARED = 0.03;
/** Tope de muestras de la media móvil: así pesa lo reciente. */
export const MUESTRAS_MAXIMAS = 30;
export const PAREDES_MAXIMAS = 12;
/** Ángulo mínimo entre las rectas de dos paredes para formar esquina (el error crece como 1/sen). */
export const ANGULO_MINIMO_ESQUINA_RAD = (45 * Math.PI) / 180;
/** El cruce se ignora si cae a más de esto del tramo visto de alguna pared (m). */
export const MARGEN_TRAMO = 3;
/** Se pega a menos de esto (en planta) y se suelta a más de RADIO_SOLTAR (histéresis). */
export const RADIO_PEGAR = 0.12;
export const RADIO_SOLTAR = 0.15;

interface P2 {
  x: number;
  z: number;
}

/** Una pared vista, como recta en planta (XZ): n·p = d. */
export interface Pared {
  readonly id: number;
  /** Normal horizontal unitaria (el signo no importa: es una recta). */
  readonly n: P2;
  readonly d: number;
  /** Punto promedio de la recta. */
  readonly centro: P2;
  /** Extremos del tramo visto (puntos sobre la pared). */
  readonly extremos: readonly [P2, P2];
  readonly muestras: number;
  readonly vistoMs: number;
}

interface ParedMutable {
  id: number;
  n: P2;
  d: number;
  centro: P2;
  extremos: [P2, P2];
  muestras: number;
  vistoMs: number;
}

/** Eje a lo largo de la pared (perpendicular a la normal). */
const eje = (n: P2): P2 => ({ x: -n.z, z: n.x });
const punto = (a: P2, b: P2) => a.x * b.x + a.z * b.z;

/** Normal proyectada a XZ y normalizada, o null si es casi vertical (no es una pared). */
function normalHorizontal(normal: Vector3): P2 | null {
  const h = Math.hypot(normal.x, normal.z);
  if (h < 1e-6) return null;
  return { x: normal.x / h, z: normal.z / h };
}

/** Recuerda las paredes que pasaron por la retícula (impactos crudos sobre planos verticales). */
export class MemoriaParedes {
  private lista: ParedMutable[] = [];
  private siguienteId = 1;

  paredes(): readonly Pared[] {
    return this.lista;
  }

  agregar(p: Punto3, normal: Vector3, tMs: number): void {
    const nNueva = normalHorizontal(normal);
    if (!nNueva) return;
    const q: P2 = { x: p.x, z: p.z };
    const cosMin = Math.cos(ANGULO_MISMA_PARED_RAD);
    for (const w of this.lista) {
      const c = punto(nNueva, w.n);
      if (Math.abs(c) < cosMin) continue;
      if (Math.abs(punto(w.n, q) - w.d) >= DISTANCIA_MISMA_PARED) continue;
      this.sumar(w, c < 0 ? { x: -nNueva.x, z: -nNueva.z } : nNueva, q, tMs);
      return;
    }
    if (this.lista.length >= PAREDES_MAXIMAS) {
      // Se descarta la que hace más tiempo que no se ve.
      let vieja = 0;
      this.lista.forEach((w, i) => {
        if (w.vistoMs < this.lista[vieja].vistoMs) vieja = i;
      });
      this.lista.splice(vieja, 1);
    }
    this.lista.push({
      id: this.siguienteId++,
      n: nNueva,
      d: punto(nNueva, q),
      centro: q,
      extremos: [q, q],
      muestras: 1,
      vistoMs: tMs,
    });
  }

  reiniciar(): void {
    this.lista = [];
  }

  private sumar(w: ParedMutable, n: P2, q: P2, tMs: number): void {
    w.muestras = Math.min(w.muestras + 1, MUESTRAS_MAXIMAS);
    const k = 1 / w.muestras;
    const nx = w.n.x + (n.x - w.n.x) * k;
    const nz = w.n.z + (n.z - w.n.z) * k;
    const largo = Math.hypot(nx, nz);
    w.n = { x: nx / largo, z: nz / largo };
    w.centro = { x: w.centro.x + (q.x - w.centro.x) * k, z: w.centro.z + (q.z - w.centro.z) * k };
    w.d = punto(w.n, w.centro);
    const u = eje(w.n);
    if (punto(u, q) < punto(u, w.extremos[0])) w.extremos[0] = q;
    if (punto(u, q) > punto(u, w.extremos[1])) w.extremos[1] = q;
    w.vistoMs = tMs;
  }
}

/** Rincón candidato: el cruce en planta de dos paredes. */
export interface Esquina {
  /** Ids de las dos paredes (a < b): identifican la esquina aunque se mueva. */
  a: number;
  b: number;
  x: number;
  z: number;
}

/** Cruce de las rectas de dos paredes si forman esquina (45°–135°) y cae cerca de lo visto de cada una. */
export function cruce(p: Pared, q: Pared): Esquina | null {
  if (Math.abs(punto(p.n, q.n)) > Math.cos(ANGULO_MINIMO_ESQUINA_RAD) + 1e-12) return null;
  const det = p.n.x * q.n.z - p.n.z * q.n.x;
  const x = (p.d * q.n.z - q.d * p.n.z) / det;
  const z = (p.n.x * q.d - q.n.x * p.d) / det;
  for (const w of [p, q]) {
    const u = eje(w.n);
    const t = punto(u, { x, z });
    const t0 = punto(u, w.extremos[0]);
    const t1 = punto(u, w.extremos[1]);
    if (t < Math.min(t0, t1) - MARGEN_TRAMO || t > Math.max(t0, t1) + MARGEN_TRAMO) return null;
  }
  return { a: Math.min(p.id, q.id), b: Math.max(p.id, q.id), x, z };
}

export function esquinasCandidatas(paredes: readonly Pared[]): Esquina[] {
  const r: Esquina[] = [];
  for (let i = 0; i < paredes.length; i++) {
    for (let j = i + 1; j < paredes.length; j++) {
      const e = cruce(paredes[i], paredes[j]);
      if (e) r.push(e);
    }
  }
  return r;
}

export interface ResultadoIman {
  punto: Punto3;
  /** true si el punto quedó pegado a una esquina. */
  esquina: boolean;
}

/** Decide en cada cuadro si el punto apuntado se pega a un rincón (con histéresis). */
export class ImanEsquinas {
  readonly memoria = new MemoriaParedes();
  /** El usuario puede apagarlo; apagado, el punto no cambia. */
  activo = true;
  private pegada: { a: number; b: number } | null = null;

  /**
   * `antes` es el punto ya estabilizado y pegado al piso; `horizontal` dice si
   * la superficie apuntada es piso o techo. Devuelve el punto final.
   */
  procesar(antes: Punto3, horizontal: boolean): ResultadoIman {
    if (!this.activo || !horizontal) {
      this.pegada = null;
      return { punto: antes, esquina: false };
    }
    const candidatas = esquinasCandidatas(this.memoria.paredes());
    const dist = (e: Esquina) => Math.hypot(e.x - antes.x, e.z - antes.z);
    if (this.pegada) {
      const { a, b } = this.pegada;
      const e = candidatas.find((c) => c.a === a && c.b === b);
      if (e && dist(e) <= RADIO_SOLTAR) return { punto: { x: e.x, y: antes.y, z: e.z }, esquina: true };
      this.pegada = null;
    }
    let mejor: Esquina | null = null;
    for (const e of candidatas) {
      if (dist(e) < RADIO_PEGAR && (!mejor || dist(e) < dist(mejor))) mejor = e;
    }
    if (!mejor) return { punto: antes, esquina: false };
    this.pegada = { a: mejor.a, b: mejor.b };
    return { punto: { x: mejor.x, y: antes.y, z: mejor.z }, esquina: true };
  }

  /** El sistema reinició la referencia: las paredes quedaron en el sistema viejo (R1.6). */
  reiniciar(): void {
    this.memoria.reiniciar();
    this.pegada = null;
  }
}
