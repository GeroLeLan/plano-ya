// Cargar medidas a mano (T2.6, R3.5): arma el contorno a partir de lo que se
// escribe. Lógica pura, sin DOM: se testea en la compu (CLAUDE.md, regla 6).
// Ver design.md, "Cargar medidas a mano".
import { area, distancia } from '../../core/geometry';
import type { Punto2 } from '../../core/model/types';
import { contornoSeCruza } from '../../ar/webxr/cinta';

/** Una pared cargada a mano. `doblar` y `angulo` dicen qué pasa al final de la pared. */
export interface ParedManual {
  /** Largo en metros. */
  largo: number;
  doblar: 'derecha' | 'izquierda';
  /** Ángulo entre esta pared y la siguiente, en grados (90 = esquina en escuadra). */
  angulo: number;
}

export const LARGO_MAXIMO = 100;
export const ANGULO_MINIMO = 1;
export const ANGULO_MAXIMO = 179;
/** Error de cierre que se reparte sin preguntar: máx(5 cm, 1 % del perímetro). */
export const CIERRE_MINIMO = 0.05;
export const CIERRE_PROPORCIONAL = 0.01;

export type ResultadoManual =
  | {
      ok: true;
      esquinas: Punto2[];
      /** Cuánto no cerraba antes de repartir, en metros (0 si cerraba justo). */
      cierre: number;
      /** true si todas las esquinas son de 90° (rectángulo o todo a 90°). */
      angulosRectos: boolean;
    }
  | { ok: false; motivo: string };

/** Lee un número escrito en metros: acepta coma o punto decimal. null si no es un número. */
export function leerNumero(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(limpio)) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

const cm = (m: number) => `${Math.round(m * 100)} cm`;

function largoValido(largo: number, que: string): string | null {
  if (!Number.isFinite(largo) || largo <= 0) return `${que}: el largo tiene que ser mayor que 0.`;
  if (largo > LARGO_MAXIMO) return `${que}: el largo es de más de ${LARGO_MAXIMO} m. ¿Lo escribiste en centímetros? Va en metros (ej. 3,45).`;
  return null;
}

/** Rectángulo de `largo` × `ancho` metros (R3.5). */
export function contornoRectangulo(largo: number, ancho: number): ResultadoManual {
  const error = largoValido(largo, 'Largo') ?? largoValido(ancho, 'Ancho');
  if (error) return { ok: false, motivo: error };
  return {
    ok: true,
    esquinas: [
      { x: 0, y: 0 },
      { x: largo, y: 0 },
      { x: largo, y: ancho },
      { x: 0, y: ancho },
    ],
    cierre: 0,
    angulosRectos: true,
  };
}

/**
 * Contorno pared por pared (R3.5). Arranca en (0, 0) mirando a +x; cada pared
 * avanza su largo y al final gira 180° − ángulo (derecha suma: con la y hacia
 * abajo del SVG es sentido horario). El giro de la última pared se ignora: cierra
 * contra la primera. Si el final no cae en el inicio por hasta máx(5 cm, 1 % del
 * perímetro), la diferencia se reparte con la regla de la brújula; si no, se rechaza.
 */
export function contornoPorParedes(paredes: readonly ParedManual[]): ResultadoManual {
  if (paredes.length < 3) return { ok: false, motivo: 'Hacen falta al menos 3 paredes.' };
  for (const [i, p] of paredes.entries()) {
    const error = largoValido(p.largo, `Pared ${i + 1}`);
    if (error) return { ok: false, motivo: error };
    if (i < paredes.length - 1 && !(p.angulo >= ANGULO_MINIMO && p.angulo <= ANGULO_MAXIMO)) {
      return {
        ok: false,
        motivo: `Pared ${i + 1}: el ángulo entre paredes tiene que estar entre ${ANGULO_MINIMO}° y ${ANGULO_MAXIMO}° (90° es una esquina en escuadra).`,
      };
    }
  }

  // Recorrido: puntos[k] es la esquina después de k paredes; puntos[n] debería ser el inicio.
  const puntos: Punto2[] = [{ x: 0, y: 0 }];
  let rumbo = 0;
  for (const [i, p] of paredes.entries()) {
    const ultimo = puntos[i];
    puntos.push({ x: ultimo.x + p.largo * Math.cos(rumbo), y: ultimo.y + p.largo * Math.sin(rumbo) });
    const giro = ((180 - p.angulo) * Math.PI) / 180;
    rumbo += p.doblar === 'derecha' ? giro : -giro;
  }

  const n = paredes.length;
  const fin = puntos[n];
  const cierre = distancia(fin, puntos[0]);
  const total = paredes.reduce((s, p) => s + p.largo, 0);
  const tolerancia = Math.max(CIERRE_MINIMO, CIERRE_PROPORCIONAL * total);
  if (cierre > tolerancia) {
    return {
      ok: false,
      motivo:
        `Las medidas no cierran: entre el final de la última pared y el principio de la primera quedan ${cm(cierre)}. ` +
        'Revisá los largos y hacia qué lado dobla cada pared.',
    };
  }

  // Regla de la brújula: cada esquina se corre en proporción al largo recorrido hasta ella.
  let recorrido = 0;
  const esquinas: Punto2[] = [];
  for (let k = 0; k < n; k++) {
    const f = recorrido / total;
    esquinas.push({ x: puntos[k].x - fin.x * f, y: puntos[k].y - fin.y * f });
    recorrido += paredes[k].largo;
  }

  if (contornoSeCruza(esquinas)) {
    return { ok: false, motivo: 'Con esas medidas el contorno se cruza a sí mismo. Revisá hacia qué lado dobla cada pared.' };
  }
  if (area(esquinas) < 1e-4) return { ok: false, motivo: 'Con esas medidas la figura no tiene superficie.' };

  return {
    ok: true,
    esquinas,
    cierre,
    angulosRectos: paredes.slice(0, -1).every((p) => p.angulo === 90),
  };
}

/** Aviso para mostrar cuando se repartió un error de cierre (R3.5). null si cerraba (menos de 5 mm). */
export function avisoCierre(cierre: number): string | null {
  if (cierre < 0.005) return null;
  return `No cerraba por ${cm(cierre)}: lo repartí entre las paredes.`;
}
