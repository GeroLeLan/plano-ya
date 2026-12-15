// Operaciones del modelo (T1.2): crear proyecto/ambiente, renombrar,
// corregir un lado y recalcular (R3.1, R3.2).
//
// Todas las funciones son puras: no modifican lo que reciben, devuelven
// objetos nuevos. Así la UI puede guardar el estado anterior (deshacer) y
// los tests no dependen del orden en que se llaman.

import { area } from '../geometry/poligono';
import { ortogonalizar } from '../geometry/ortogonalizar';
import type { Ambiente, Correccion, Proyecto, Punto2, TipoFigura, Ubicacion } from './types';

/** Genera ids únicos. Se puede inyectar en los tests para que sean deterministas. */
export type CrearId = () => string;

const idAleatorio: CrearId = () => globalThis.crypto.randomUUID();

const UBICACION_INICIAL: Ubicacion = { x: 0, y: 0, rotacion: 0 };

/** Error de validación del modelo (datos que no tienen sentido físico). */
export class ErrorModelo extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorModelo';
  }
}

function nombreValido(nombre: string): string {
  const limpio = nombre.trim();
  if (limpio === '') throw new ErrorModelo('El nombre no puede estar vacío.');
  return limpio;
}

function numeroValido(valor: number, que: string, { permitirCero = false } = {}): number {
  if (!Number.isFinite(valor) || valor < 0 || (!permitirCero && valor === 0)) {
    throw new ErrorModelo(`${que} tiene que ser un número ${permitirCero ? 'mayor o igual a' : 'mayor que'} 0.`);
  }
  return valor;
}

// Distancia mínima local: la geometría completa es de T1.1 (src/core/geometry).
// Cuando se mergee, esto se puede reemplazar por la función de ese módulo.
function distancia(a: Punto2, b: Punto2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// ---------------------------------------------------------------- Proyecto

/** Crea un proyecto vacío (R2.1). */
export function crearProyecto(nombre: string, crearId: CrearId = idAleatorio): Proyecto {
  return { id: crearId(), nombre: nombreValido(nombre), version: 1, ambientes: [] };
}

/** Cambia el nombre del proyecto. */
export function renombrarProyecto(proyecto: Proyecto, nombre: string): Proyecto {
  return { ...proyecto, nombre: nombreValido(nombre) };
}

/** Agrega un ambiente al final del proyecto (R2.1). */
export function agregarAmbiente(proyecto: Proyecto, ambiente: Ambiente): Proyecto {
  if (proyecto.ambientes.some((a) => a.id === ambiente.id)) {
    throw new ErrorModelo(`Ya hay un ambiente con id ${ambiente.id}.`);
  }
  return { ...proyecto, ambientes: [...proyecto.ambientes, ambiente] };
}

/** Aplica `cambio` al ambiente con ese id y devuelve el proyecto actualizado. */
export function actualizarAmbiente(
  proyecto: Proyecto,
  id: string,
  cambio: (ambiente: Ambiente) => Ambiente,
): Proyecto {
  const i = proyecto.ambientes.findIndex((a) => a.id === id);
  if (i === -1) throw new ErrorModelo(`No existe el ambiente ${id}.`);
  const ambientes = [...proyecto.ambientes];
  ambientes[i] = cambio(ambientes[i]);
  return { ...proyecto, ambientes };
}

// ---------------------------------------------------------------- Ambiente

export interface DatosAmbiente {
  nombre: string;
  /** Esquinas en orden, en metros (salen del escaneo ya proyectadas al piso). */
  esquinas: Punto2[];
  /** Alto en metros; 0 si todavía no se midió. */
  alto: number;
  ubicacion?: Ubicacion;
  /** Habitación u objeto (R2.3). Si no se pasa, el campo no se guarda y vale 'ambiente'. */
  tipo?: TipoFigura;
  /** "Todos los ángulos son rectos" (R3.4). Si no se pasa, el campo no se guarda y vale false. */
  angulosRectos?: boolean;
}

/** Crea un ambiente a partir de las esquinas marcadas (R1.2, R3.1). */
export function crearAmbiente(datos: DatosAmbiente, crearId: CrearId = idAleatorio): Ambiente {
  if (datos.esquinas.length < 3) {
    throw new ErrorModelo('Un ambiente necesita al menos 3 esquinas.');
  }
  for (const p of datos.esquinas) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new ErrorModelo('Las esquinas tienen que tener coordenadas numéricas.');
    }
  }
  return {
    id: crearId(),
    nombre: nombreValido(datos.nombre),
    esquinas: datos.esquinas.map((p) => ({ x: p.x, y: p.y })),
    alto: numeroValido(datos.alto, 'El alto', { permitirCero: true }),
    correcciones: [],
    ubicacion: { ...(datos.ubicacion ?? UBICACION_INICIAL) },
    // Solo se guardan si se pidieron: los ambientes comunes quedan iguales que antes (T0.3).
    ...(datos.tipo !== undefined && { tipo: datos.tipo }),
    ...(datos.angulosRectos !== undefined && { angulosRectos: datos.angulosRectos }),
  };
}

/** Cambia el nombre del ambiente (R3.1). */
export function renombrarAmbiente(ambiente: Ambiente, nombre: string): Ambiente {
  return { ...ambiente, nombre: nombreValido(nombre) };
}

/** Prende o apaga "Todos los ángulos son rectos" (R3.4). Las esquinas originales no se tocan. */
export function cambiarAngulosRectos(ambiente: Ambiente, si: boolean): Ambiente {
  const nuevo: Ambiente = { ...ambiente, angulosRectos: si };
  // Las correcciones se recalculan sobre el contorno nuevo: `largoMedido` pasa a ser el
  // del contorno enderezado (o el original, al apagar). El largo corregido por cinta no cambia.
  const base = contornoBase(nuevo);
  const correcciones = ambiente.correcciones.map((c) => ({ ...c, largoMedido: largoEn(base, c.lado) }));
  const resultado = { ...nuevo, correcciones };
  esquinasCorregidas(resultado); // falla con ErrorModelo si alguna cinta deforma el contorno nuevo
  return resultado;
}

// ------------------------------------------------------------ Nombres y superficie (R2.3, R3.1)

const PREFIJO: Record<TipoFigura, string> = { ambiente: 'Habitación', objeto: 'Objeto' };

/**
 * Nombre sugerido: "Habitación N" u "Objeto N", con N = uno más que el mayor número ya
 * usado para ese tipo. Usar el mayor (y no la cantidad) evita repetir un nombre si se
 * borró uno del medio. Habitaciones y objetos se cuentan por separado.
 */
export function nombrePorDefecto(proyecto: Proyecto, tipo: TipoFigura): string {
  const prefijo = PREFIJO[tipo];
  const patron = new RegExp(`^${prefijo} (\\d+)$`);
  let mayor = 0;
  for (const a of proyecto.ambientes) {
    if ((a.tipo ?? 'ambiente') !== tipo) continue;
    const m = patron.exec(a.nombre.trim());
    if (m) mayor = Math.max(mayor, Number(m[1]));
  }
  return `${prefijo} ${mayor + 1}`;
}

/** m² del proyecto: suma de las habitaciones con su geometría corregida. Los objetos no suman (R2.3). */
export function superficieTotal(proyecto: Proyecto): number {
  return proyecto.ambientes
    .filter((a) => (a.tipo ?? 'ambiente') !== 'objeto')
    .reduce((suma, a) => suma + area(esquinasCorregidas(a)), 0);
}

// ------------------------------------------------------------ Correcciones
//
// Regla (R3.2), para pasar a design.md:
// 0. (T1.8, R3.4) Si `angulosRectos` está prendido, el punto de partida no son las esquinas
//    originales sino ese mismo contorno enderezado a múltiplos de 90° (`contornoBase`). Las
//    correcciones de cinta se aplican sobre ese contorno recto, y su `largoMedido` sale de él.
// 1. `ambiente.esquinas` guarda siempre los puntos ORIGINALES del escaneo.
//    `ambiente.correcciones` es la lista de correcciones en el orden en que se
//    hicieron. La geometría corregida se calcula con `esquinasCorregidas`.
// 2. Cada corrección es una restricción: "el lado i mide L". Se aplican en orden,
//    siempre desde los puntos originales, y al final se cumplen todas.
// 3. Aplicar una corrección = trasladar una cadena de esquinas en la dirección
//    del lado. La cadena arranca en la esquina final del lado y sigue mientras
//    el lado siguiente sea perpendicular (trasladarlo no cambia su largo). El
//    primer lado no perpendicular "absorbe" el cambio:
//    - si el lado corregido no tiene paralelos (ej. la diagonal de una ochava),
//      se mueve solo su esquina final;
//    - en un rectángulo se mueven las dos esquinas del extremo y la pared de
//      enfrente también cambia, así sigue siendo un rectángulo.
// 4. Si el lado que absorbe ya tiene una corrección, se prueba la cadena hacia
//    atrás (moviendo la esquina inicial). Si las dos chocan, se prueba aplicar
//    la corrección pisada después de la nueva (puede encontrar otro lado que
//    absorba). Si igual chocan, gana la más nueva: la vieja se descarta y se
//    devuelve para que la UI avise.

const EPS_LARGO = 1e-9;
/** |cos| por debajo de esto se considera perpendicular (≈ 6°). */
const TOL_PERPENDICULAR = 0.1;

function largoEn(esquinas: Punto2[], lado: number): number {
  return distancia(esquinas[lado], esquinas[(lado + 1) % esquinas.length]);
}

function validarLado(n: number, lado: number): void {
  if (!Number.isInteger(lado) || lado < 0 || lado >= n) {
    throw new ErrorModelo(`El lado ${lado} no existe (el ambiente tiene ${n} lados).`);
  }
}

interface Cadena {
  /** Esquinas que se trasladan. */
  mover: number[];
  /** Lado que absorbe el cambio de largo. */
  absorbe: number;
  /** Hacia dónde se trasladan (múltiplo de la dirección del lado). */
  signo: 1 | -1;
}

function esPerpendicular(esquinas: Punto2[], lado: number, ux: number, uy: number): boolean {
  const n = esquinas.length;
  const a = esquinas[lado];
  const b = esquinas[(lado + 1) % n];
  const largo = distancia(a, b);
  if (largo < EPS_LARGO) return true;
  return Math.abs(((b.x - a.x) * ux + (b.y - a.y) * uy) / largo) < TOL_PERPENDICULAR;
}

function cadenaAdelante(esquinas: Punto2[], lado: number, ux: number, uy: number): Cadena {
  const n = esquinas.length;
  const mover: number[] = [];
  let v = (lado + 1) % n;
  while (true) {
    mover.push(v);
    if (!esPerpendicular(esquinas, v, ux, uy) || mover.length >= n - 1) {
      return { mover, absorbe: v, signo: 1 };
    }
    v = (v + 1) % n;
  }
}

function cadenaAtras(esquinas: Punto2[], lado: number, ux: number, uy: number): Cadena {
  const n = esquinas.length;
  const mover: number[] = [];
  let v = lado;
  while (true) {
    mover.push(v);
    const anterior = (v - 1 + n) % n;
    if (!esPerpendicular(esquinas, anterior, ux, uy) || mover.length >= n - 1) {
      return { mover, absorbe: anterior, signo: -1 };
    }
    v = anterior;
  }
}

/** Aplica una corrección sobre `esquinas`. Devuelve las esquinas nuevas y qué lado absorbió el cambio. */
function aplicarUna(
  esquinas: Punto2[],
  c: Correccion,
  protegidos: Set<number>,
): { esquinas: Punto2[]; absorbe: number } {
  const n = esquinas.length;
  const actual = largoEn(esquinas, c.lado);
  if (actual < EPS_LARGO) throw new ErrorModelo(`El lado ${c.lado} mide 0: no se puede corregir.`);
  const delta = c.largoCorregido - actual;
  if (Math.abs(delta) < EPS_LARGO) return { esquinas, absorbe: -1 };

  const a = esquinas[c.lado];
  const b = esquinas[(c.lado + 1) % n];
  const ux = (b.x - a.x) / actual;
  const uy = (b.y - a.y) / actual;

  const adelante = cadenaAdelante(esquinas, c.lado, ux, uy);
  const atras = cadenaAtras(esquinas, c.lado, ux, uy);
  const cadena =
    !protegidos.has(adelante.absorbe) || protegidos.has(atras.absorbe) ? adelante : atras;

  const nuevas = esquinas.map((p) => ({ ...p }));
  for (const v of cadena.mover) {
    nuevas[v] = { x: nuevas[v].x + cadena.signo * delta * ux, y: nuevas[v].y + cadena.signo * delta * uy };
  }

  // El lado que absorbe no puede quedar en 0 ni darse vuelta (el ambiente quedaría cruzado).
  const k = cadena.absorbe;
  const viejo = { x: esquinas[(k + 1) % n].x - esquinas[k].x, y: esquinas[(k + 1) % n].y - esquinas[k].y };
  const nuevo = { x: nuevas[(k + 1) % n].x - nuevas[k].x, y: nuevas[(k + 1) % n].y - nuevas[k].y };
  if (Math.hypot(nuevo.x, nuevo.y) < EPS_LARGO || viejo.x * nuevo.x + viejo.y * nuevo.y <= 0) {
    throw new ErrorModelo(
      `Corregir el lado ${c.lado} a ${c.largoCorregido} m deforma el ambiente (el lado ${k} quedaría invertido).`,
    );
  }
  return { esquinas: nuevas, absorbe: k };
}

/**
 * Aplica `correcciones` (en el orden en que se hicieron) a los puntos originales.
 * Si una corrección pisa a otra, primero prueba aplicar la pisada después
 * (puede encontrar otro lado que absorba). Si igual chocan, descarta la más
 * vieja de las dos y vuelve a empezar.
 */
function resolver(
  originales: Punto2[],
  correcciones: Correccion[],
): { esquinas: Punto2[]; aplicadas: Correccion[]; descartadas: Correccion[] } {
  const edad = new Map(correcciones.map((c, i) => [c, i]));
  let orden = [...correcciones];
  const descartadas: Correccion[] = [];
  let probados = new Set<string>();
  reintento: while (true) {
    probados.add(orden.map((c) => edad.get(c)).join(','));
    let esquinas = originales;
    const protegidos = new Map<number, Correccion>();
    for (const c of orden) {
      const r = aplicarUna(esquinas, c, new Set(protegidos.keys()));
      esquinas = r.esquinas;
      const pisada = protegidos.get(r.absorbe);
      if (pisada) {
        const reordenado = orden.filter((x) => x !== pisada);
        reordenado.splice(reordenado.indexOf(c) + 1, 0, pisada);
        if (!probados.has(reordenado.map((x) => edad.get(x)).join(','))) {
          orden = reordenado;
        } else {
          const vieja = edad.get(pisada)! < edad.get(c)! ? pisada : c;
          descartadas.push(vieja);
          orden = orden.filter((x) => x !== vieja);
          probados = new Set();
        }
        continue reintento;
      }
      protegidos.set(c.lado, c);
    }
    return { esquinas, aplicadas: correcciones.filter((c) => orden.includes(c)), descartadas };
  }
}

/**
 * Contorno sobre el que se aplican las correcciones: las esquinas originales o, con
 * `angulosRectos`, esas mismas enderezadas (tolerancia 45°: todas las paredes quedan a
 * 0° o 90° de la orientación dominante). Si el contorno es degenerado queda sin cambios.
 */
function contornoBase(ambiente: Ambiente): Punto2[] {
  return ambiente.angulosRectos
    ? ortogonalizar(ambiente.esquinas, { toleranciaGrados: 45 })
    : ambiente.esquinas;
}

/** Esquinas con todas las correcciones aplicadas: lo que hay que dibujar y medir (R1.3, R3.2, R3.4). */
export function esquinasCorregidas(ambiente: Ambiente): Punto2[] {
  return resolver(contornoBase(ambiente), ambiente.correcciones).esquinas;
}

/** Largo actual (corregido) del lado `lado`, de esquinas[lado] a esquinas[lado + 1]. */
export function largoLado(ambiente: Ambiente, lado: number): number {
  validarLado(ambiente.esquinas.length, lado);
  return largoEn(esquinasCorregidas(ambiente), lado);
}

export interface ResultadoCorreccion {
  ambiente: Ambiente;
  /** Correcciones viejas que chocaban con la nueva y se sacaron. La UI tiene que avisarlas. */
  descartadas: Correccion[];
}

/**
 * Corrige a mano el largo de un lado (ej. medido con cinta métrica) y recalcula
 * (R3.2). Ver la regla completa arriba. `largoMedido` es el largo del escaneo
 * original. Si el lado ya tenía una corrección, se reemplaza y pasa a ser la más nueva.
 */
export function corregirLado(ambiente: Ambiente, lado: number, largoCorregido: number): ResultadoCorreccion {
  numeroValido(largoCorregido, 'El largo corregido');
  validarLado(ambiente.esquinas.length, lado);
  const base = contornoBase(ambiente);
  const largoMedido = largoEn(base, lado);
  if (largoMedido < EPS_LARGO) {
    throw new ErrorModelo(`El lado ${lado} mide 0: no se puede corregir.`);
  }

  const nueva: Correccion = { lado, largoMedido, largoCorregido };
  const pedidas = [...ambiente.correcciones.filter((c) => c.lado !== lado), nueva];
  const { aplicadas, descartadas } = resolver(base, pedidas);
  return { ambiente: { ...ambiente, correcciones: aplicadas }, descartadas };
}
