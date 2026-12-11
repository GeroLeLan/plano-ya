// Formato guardado de un Proyecto y su migración entre versiones (T1.6, R4.1).
// Todo dato que se lee del disco (o de un JSON importado) pasa por `migrar`,
// así el resto de la app solo ve Proyectos con la versión actual.
import type { Ambiente, Proyecto } from '../core/model/types';

/** Versión del formato que escribe esta app. Coincide con `Proyecto['version']`. */
export const VERSION_ACTUAL: Proyecto['version'] = 1;

/** Error de datos guardados que no se pueden leer (corruptos o de una versión más nueva). */
export class ErrorDeFormato extends Error {
  override name = 'ErrorDeFormato';
}

/**
 * Una migración lleva un objeto de la versión `n` a la `n + 1`.
 * Se registran por versión de origen: `{ 1: deV1aV2 }`.
 */
export type Migracion = (datos: Record<string, unknown>) => Record<string, unknown>;

/** Migraciones de la app. Hoy hay una sola versión, así que está vacío. */
export const MIGRACIONES: Readonly<Record<number, Migracion>> = {};

/**
 * Convierte datos leídos (de cualquier versión conocida) a un Proyecto de la versión actual.
 * Aplica las migraciones en cadena y valida la forma final.
 */
export function migrar(
  datos: unknown,
  migraciones: Readonly<Record<number, Migracion>> = MIGRACIONES,
  versionActual: number = VERSION_ACTUAL,
): Proyecto {
  if (!esObjeto(datos)) throw new ErrorDeFormato('El proyecto guardado no es un objeto.');
  let actual = datos;
  const v = actual.version;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    throw new ErrorDeFormato(`Versión de proyecto inválida: ${String(v)}.`);
  }
  let version: number = v;
  if (version > versionActual) {
    throw new ErrorDeFormato(
      `El proyecto es de una versión más nueva (${version}) que la que entiende esta app (${versionActual}).`,
    );
  }
  while (version < versionActual) {
    const paso = migraciones[version];
    if (!paso) throw new ErrorDeFormato(`Falta la migración desde la versión ${version}.`);
    actual = paso(actual);
    if (actual.version !== version + 1) {
      throw new ErrorDeFormato(`La migración desde la versión ${version} no dejó la versión ${version + 1}.`);
    }
    version += 1;
  }
  validarProyecto(actual);
  return actual;
}

/** Serializa un proyecto a JSON (el mismo formato que se guarda). */
export function aJson(proyecto: Proyecto): string {
  return JSON.stringify(proyecto);
}

/** Lee un proyecto desde JSON, migrándolo si es de una versión anterior. */
export function desdeJson(texto: string): Proyecto {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new ErrorDeFormato('El texto no es JSON válido.');
  }
  return migrar(datos);
}

function validarProyecto(d: Record<string, unknown>): asserts d is Record<string, unknown> & Proyecto {
  if (typeof d.id !== 'string' || d.id === '') throw new ErrorDeFormato('El proyecto no tiene id.');
  if (typeof d.nombre !== 'string') throw new ErrorDeFormato('El proyecto no tiene nombre.');
  if (!Array.isArray(d.ambientes)) throw new ErrorDeFormato('El proyecto no tiene lista de ambientes.');
  d.ambientes.forEach((a: unknown, i: number) => validarAmbiente(a, i));
}

function validarAmbiente(a: unknown, i: number): asserts a is Ambiente {
  const donde = `ambiente ${i}`;
  if (!esObjeto(a)) throw new ErrorDeFormato(`El ${donde} no es un objeto.`);
  if (typeof a.id !== 'string' || typeof a.nombre !== 'string') {
    throw new ErrorDeFormato(`El ${donde} no tiene id o nombre.`);
  }
  if (!Array.isArray(a.esquinas) || !a.esquinas.every((p) => esObjeto(p) && esNumero(p.x) && esNumero(p.y))) {
    throw new ErrorDeFormato(`El ${donde} tiene esquinas inválidas.`);
  }
  if (!esNumero(a.alto)) throw new ErrorDeFormato(`El ${donde} no tiene alto.`);
  if (
    !Array.isArray(a.correcciones) ||
    !a.correcciones.every(
      (c) => esObjeto(c) && esNumero(c.lado) && esNumero(c.largoMedido) && esNumero(c.largoCorregido),
    )
  ) {
    throw new ErrorDeFormato(`El ${donde} tiene correcciones inválidas.`);
  }
  const u = a.ubicacion;
  if (!esObjeto(u) || !esNumero(u.x) || !esNumero(u.y) || !esNumero(u.rotacion)) {
    throw new ErrorDeFormato(`El ${donde} tiene una ubicación inválida.`);
  }
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function esNumero(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
