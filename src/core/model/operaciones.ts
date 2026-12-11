// Operaciones del modelo (T1.2): crear proyecto/ambiente, renombrar,
// corregir un lado y recalcular (R3.1, R3.2).
//
// Todas las funciones son puras: no modifican lo que reciben, devuelven
// objetos nuevos. Así la UI puede guardar el estado anterior (deshacer) y
// los tests no dependen del orden en que se llaman.

import type { Ambiente, Correccion, Proyecto, Punto2, Ubicacion } from './types';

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
  };
}

/** Cambia el nombre del ambiente (R3.1). */
export function renombrarAmbiente(ambiente: Ambiente, nombre: string): Ambiente {
  return { ...ambiente, nombre: nombreValido(nombre) };
}

/** Largo del lado `lado` (de esquinas[lado] a esquinas[lado + 1], cerrando el polígono). */
export function largoLado(ambiente: Ambiente, lado: number): number {
  const n = ambiente.esquinas.length;
  if (!Number.isInteger(lado) || lado < 0 || lado >= n) {
    throw new ErrorModelo(`El lado ${lado} no existe (el ambiente tiene ${n} lados).`);
  }
  return distancia(ambiente.esquinas[lado], ambiente.esquinas[(lado + 1) % n]);
}

/**
 * Corrige a mano el largo de un lado (ej. medido con cinta métrica) y recalcula
 * las esquinas (R3.2).
 *
 * Cómo recalcula: estira (o encoge) todo el ambiente en la dirección de ese lado,
 * tomando como fijo el inicio del lado (esquinas[lado]). Es una transformación
 * afín, así que:
 * - el lado corregido queda exactamente con `largoCorregido`;
 * - los lados paralelos se estiran igual (en un rectángulo, la pared de enfrente
 *   también queda corregida y sigue siendo un rectángulo);
 * - los lados perpendiculares no cambian;
 * - los ángulos rectos se mantienen rectos.
 *
 * Queda registrada una `Correccion` por lado. Si el lado ya estaba corregido, se
 * reemplaza y `largoMedido` sigue siendo el largo original del escaneo.
 */
export function corregirLado(ambiente: Ambiente, lado: number, largoCorregido: number): Ambiente {
  numeroValido(largoCorregido, 'El largo corregido');
  const actual = largoLado(ambiente, lado);
  if (actual === 0) {
    throw new ErrorModelo(`El lado ${lado} mide 0: no se puede corregir.`);
  }

  const n = ambiente.esquinas.length;
  const origen = ambiente.esquinas[lado];
  const fin = ambiente.esquinas[(lado + 1) % n];
  const ux = (fin.x - origen.x) / actual;
  const uy = (fin.y - origen.y) / actual;
  const factor = largoCorregido / actual;

  const esquinas = ambiente.esquinas.map((p) => {
    // Cuánto avanza el punto en la dirección del lado, medido desde el origen.
    const t = (p.x - origen.x) * ux + (p.y - origen.y) * uy;
    const extra = (factor - 1) * t;
    return { x: p.x + extra * ux, y: p.y + extra * uy };
  });

  const anterior = ambiente.correcciones.find((c) => c.lado === lado);
  const correccion: Correccion = {
    lado,
    largoMedido: anterior ? anterior.largoMedido : actual,
    largoCorregido,
  };
  const correcciones = [...ambiente.correcciones.filter((c) => c.lado !== lado), correccion].sort(
    (a, b) => a.lado - b.lado,
  );

  return { ...ambiente, esquinas, correcciones };
}
