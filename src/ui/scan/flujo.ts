// Lógica pura de la pantalla de medición (T2.1): qué se guarda al terminar.
// Sin DOM ni WebXR, así se testea en la compu (CLAUDE.md, regla 6).
//
// Recorrido (design.md, "Antes y después de medir"):
// 1. Antes: qué se mide (habitación u objeto) y "Todos los ángulos son rectos".
// 2. Se marcan las esquinas con la cinta encadenada y se cierra el contorno.
// 3. Al terminar: nombre (o "Más tarde" → nombre por defecto) y la figura entra
//    al proyecto a la derecha de lo que ya hay, lista para acomodarla en el plano.
import { esquinasNoRectas } from '../../core/geometry';
import { crearAmbiente, ErrorModelo, esquinasCorregidas, nombrePorDefecto, type CrearId } from '../../core/model/operaciones';
import type { Ambiente, Proyecto, Punto2, TipoFigura } from '../../core/model/types';
import { ubicacionInicial } from '../../core/plano';
import type { Punto3 } from '../../ar/ArSession';
import { contornoSeCruza } from '../../ar/webxr/cinta';
import type { SuperficieTrabajo } from '../../ar/webxr/plano-virtual';
import { proyectarEnPlano, type ModoMedicion, type PlanoMedicion } from '../../ar/webxr/superficie';

/** Lo que se elige antes de medir (R3.4, R1.9). */
export interface OpcionesMedicion {
  tipo: TipoFigura;
  angulosRectos: boolean;
  /** Dónde se marcan las esquinas (R1.9, T2.7). */
  superficie: SuperficieTrabajo;
  /** Alto del techo escrito (m), solo con superficie 'techo'; null = que lo estime. */
  altoTecho: number | null;
}

export const OPCIONES_POR_DEFECTO: OpcionesMedicion = {
  tipo: 'ambiente',
  angulosRectos: false,
  superficie: 'piso',
  altoTecho: null,
};

/** Una habitación se mide en el piso; un objeto (mesa, placard), sobre su propia superficie. */
export function superficiePorDefecto(tipo: TipoFigura): SuperficieTrabajo {
  return tipo === 'objeto' ? 'auto' : 'piso';
}

/** Con piso o techo se mide en planta; con pared u otra superficie, según la primera marca (R1.5). */
export function modoCinta(superficie: SuperficieTrabajo): ModoMedicion {
  return superficie === 'piso' || superficie === 'techo' ? 'horizontal' : 'auto';
}

/** Alto de techo razonable (m). */
export const ALTO_MINIMO = 1.5;
export const ALTO_MAXIMO = 6;

/**
 * Lee el alto del techo escrito ("2,60", "2.6" o vacío). Vacío → null (que lo estime).
 * Si no es un número razonable devuelve un motivo para mostrar.
 */
export function leerAltoTecho(texto: string): { ok: true; alto: number | null } | { ok: false; motivo: string } {
  const limpio = texto.trim().replace(',', '.').replace(/\s*m$/i, '');
  if (limpio === '') return { ok: true, alto: null };
  const v = Number(limpio);
  if (!Number.isFinite(v) || v < ALTO_MINIMO || v > ALTO_MAXIMO) {
    return { ok: false, motivo: `El alto del techo tiene que ser un número entre ${String(ALTO_MINIMO).replace('.', ',')} y ${ALTO_MAXIMO} m (por ejemplo 2,60), o dejalo vacío.` };
  }
  return { ok: true, alto: v };
}

/** Sugerencias de nombre según lo que se midió (R3.1). */
export const SUGERENCIAS: Readonly<Record<TipoFigura, readonly string[]>> = {
  ambiente: ['Living', 'Cocina', 'Dormitorio', 'Baño', 'Comedor', 'Balcón'],
  objeto: ['Mesa', 'Placard', 'Cama', 'Sillón', 'Escritorio', 'Mesada'],
};

/** Ángulo (grados) a partir del cual se avisa que una esquina quizás no es recta (R3.4). */
export const TOLERANCIA_RECTA = 10;

export type ResultadoContorno = { ok: true; esquinas: Punto2[] } | { ok: false; motivo: string };

/**
 * Pasa las marcas de la cinta a esquinas 2D para el modelo.
 * Se guardan en el plano en que se midió (R1.5): en planta (x, z) si fue piso,
 * techo o mesa; sobre la pared si fue una pared. En 3D libre no hay un plano,
 * así que no se puede dibujar como figura.
 */
export function contornoParaGuardar(
  puntos: readonly Punto3[],
  plano: PlanoMedicion | null,
  cerrado: boolean,
): ResultadoContorno {
  if (!cerrado || puntos.length < 3 || !plano) {
    return { ok: false, motivo: 'Falta cerrar el contorno: marcá al menos 3 esquinas y tocá Cerrar.' };
  }
  if (plano.tipo === '3d') {
    return {
      ok: false,
      motivo: 'Se midió en 3D libre y eso no se puede dibujar en el plano. Volvé a medir apoyando en el piso, el techo o una superficie plana.',
    };
  }
  const esquinas = puntos.map((p) => proyectarEnPlano(plano, p)!);
  if (contornoSeCruza(esquinas)) {
    return { ok: false, motivo: 'El contorno se cruza: volvé a medir marcando las esquinas en orden.' };
  }
  return { ok: true, esquinas };
}

/**
 * Aviso de esquinas que se alejan más de 10° de 90° (R3.4), para mostrar antes
 * de guardar con "ángulos rectos" prendido. null si no hay nada que avisar.
 */
export function avisoAngulos(esquinas: readonly Punto2[], angulosRectos: boolean): string | null {
  if (!angulosRectos) return null;
  const raras = esquinasNoRectas(esquinas, TOLERANCIA_RECTA);
  if (raras.length === 0) return null;
  const partes = raras.map((e) => `${e.indice + 1} (${Math.round(e.grados)}°)`);
  const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
  const sujeto = raras.length === 1 ? `la esquina ${lista} no parece recta` : `las esquinas ${lista} no parecen rectas`;
  return `Ojo: ${sujeto}. Si no es recta de verdad, apagá "Todos los ángulos son rectos".`;
}

export type ResultadoFigura = { ok: true; figura: Ambiente } | { ok: false; motivo: string };

/**
 * Arma la figura nueva (R3.1, R3.4, R2.2): con el nombre escrito o, si queda
 * vacío ("Más tarde"), con el nombre por defecto; y ubicada en el plano a la
 * derecha de lo que ya hay. Un ErrorModelo (datos sin sentido, o el contorno
 * enderezado no se puede calcular) vuelve como motivo para mostrar, no como excepción.
 */
export function armarFigura(
  proyecto: Proyecto,
  esquinas: readonly Punto2[],
  opciones: Pick<OpcionesMedicion, 'tipo' | 'angulosRectos'>,
  nombre: string,
  crearId?: CrearId,
): ResultadoFigura {
  try {
    const limpio = nombre.trim();
    const figura = crearAmbiente(
      {
        nombre: limpio === '' ? nombrePorDefecto(proyecto, opciones.tipo) : limpio,
        esquinas: [...esquinas],
        alto: 0,
        tipo: opciones.tipo,
        angulosRectos: opciones.angulosRectos,
      },
      crearId,
    );
    esquinasCorregidas(figura); // valida que la geometría corregida se pueda calcular
    return { ok: true, figura: { ...figura, ubicacion: ubicacionInicial(proyecto, figura) } };
  } catch (e) {
    if (e instanceof ErrorModelo) return { ok: false, motivo: e.message };
    throw e;
  }
}
