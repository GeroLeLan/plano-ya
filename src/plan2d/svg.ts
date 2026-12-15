// Plano 2D en SVG (T1.5, R1.3, R2.3). Módulo puro: recibe el modelo y devuelve un string SVG.
//
// Decisiones:
// - Devuelve un string y no nodos DOM: así se testea en Node sin navegador y export (T2.4)
//   lo puede convertir a PNG/PDF sin depender de la pantalla.
// - Estilos como atributos (no <style> ni CSS externo): el SVG se ve igual suelto, en un <img>
//   o rasterizado a PNG.
// - Ejes: x del plano → x del SVG, y del plano → y del SVG (hacia abajo), sin espejar.
//   Si T1.1 proyecta el piso de WebXR como (x, z) → (x, y), esto es la vista desde arriba.
// - Coordenadas redondeadas a 2 decimales de píxel para que los snapshots sean estables.
import { esquinasCorregidas, superficieTotal } from '../core/model/operaciones';
import type { Ambiente, Proyecto, Punto2 } from '../core/model/types';
import { formatearM2, formatearMetros } from './formato';
import { aPlanoGeneral, area, areaConSigno, largoLado, perimetro } from './medidas';

export interface OpcionesPlano {
  /** Píxeles por metro. Por defecto 100 (1 px = 1 cm). */
  escala?: number;
  /** Margen alrededor del dibujo, en píxeles (deja lugar a las cotas). */
  margen?: number;
  /** Id de la figura (habitación u objeto) a resaltar (T1.10, R2.2). */
  seleccionada?: string;
}

const ESCALA = 100;
const MARGEN = 40;
const ALTO_PIE = 28; // espacio debajo del dibujo para la leyenda (perímetro, alto, total)
const SEPARACION_COTA = 12; // distancia del texto de la cota a la pared, en píxeles

/** Plano de un ambiente solo, en sus coordenadas locales: lados con cotas, nombre y m², perímetro y alto (R1.3). */
export function planoAmbienteSvg(ambiente: Ambiente, opciones: OpcionesPlano = {}): string {
  const escala = opciones.escala ?? ESCALA;
  // Siempre la geometría corregida (R3.2, R3.4): cintas y ángulos rectos se ven en el plano.
  const corregidas = esquinasCorregidas(ambiente);
  const pie = `Perímetro ${formatearMetros(perimetro(corregidas))} · Alto ${formatearMetros(ambiente.alto)}`;
  return armarSvg([{ ambiente, esquinas: corregidas }], escala, opciones.margen ?? MARGEN, pie, opciones.seleccionada);
}

/** Plano general del proyecto: cada ambiente en su ubicación, con cotas y m², y la superficie total (R2.2, R2.3). */
export function planoProyectoSvg(proyecto: Proyecto, opciones: OpcionesPlano = {}): string {
  const escala = opciones.escala ?? ESCALA;
  const ubicados = proyecto.ambientes.map((ambiente) => ({
    ambiente,
    esquinas: esquinasCorregidas(ambiente).map((p) => aPlanoGeneral(p, ambiente.ubicacion)),
  }));
  // Los objetos (mesas, placards) se dibujan pero no suman al total (R2.3).
  const total = superficieTotal(proyecto);
  const pie = `${escaparXml(proyecto.nombre)} · Total ${formatearM2(total)}`;
  return armarSvg(ubicados, escala, opciones.margen ?? MARGEN, pie, opciones.seleccionada);
}

interface AmbienteUbicado {
  ambiente: Ambiente;
  /** Esquinas ya en las coordenadas del dibujo (locales o del plano general), en metros. */
  esquinas: Punto2[];
}

function armarSvg(ambientes: AmbienteUbicado[], escala: number, margen: number, pie: string, seleccionada?: string): string {
  const puntos = ambientes.flatMap((a) => a.esquinas);
  const minX = puntos.length ? Math.min(...puntos.map((p) => p.x)) : 0;
  const minY = puntos.length ? Math.min(...puntos.map((p) => p.y)) : 0;
  const maxX = puntos.length ? Math.max(...puntos.map((p) => p.x)) : 0;
  const maxY = puntos.length ? Math.max(...puntos.map((p) => p.y)) : 0;

  // Pasar de metros a píxeles, con el dibujo arrancando en (margen, margen).
  const aPx = (p: Punto2): Punto2 => ({ x: (p.x - minX) * escala + margen, y: (p.y - minY) * escala + margen });

  const ancho = r((maxX - minX) * escala + 2 * margen);
  const altoDibujo = (maxY - minY) * escala + 2 * margen;
  const alto = r(altoDibujo + ALTO_PIE);

  // Habitaciones primero y objetos arriba, para que un objeto dentro de una habitación no quede tapado.
  const esObjeto = (a: AmbienteUbicado) => a.ambiente.tipo === 'objeto';
  const orden = [...ambientes.filter((a) => !esObjeto(a)), ...ambientes.filter(esObjeto)];
  const cuerpo = orden.map((a) => dibujarAmbiente(a, aPx, a.ambiente.id === seleccionada)).join('\n');
  const leyenda = `  <text class="pie" x="${r(ancho / 2)}" y="${r(altoDibujo + ALTO_PIE / 2)}" font-size="13" text-anchor="middle" dominant-baseline="middle" fill="#333">${pie}</text>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="sans-serif">`,
    `  <rect width="${ancho}" height="${alto}" fill="#ffffff"/>`,
    cuerpo,
    leyenda,
    `</svg>`,
  ]
    .filter((linea) => linea !== '') // un proyecto sin ambientes no deja una línea vacía
    .join('\n')
    .concat('\n');
}

function dibujarAmbiente({ ambiente, esquinas }: AmbienteUbicado, aPx: (p: Punto2) => Punto2, seleccionada: boolean): string {
  const px = esquinas.map(aPx);
  const id = escaparXml(ambiente.id);
  const objeto = ambiente.tipo === 'objeto';
  const clase = ['ambiente', objeto ? 'objeto' : '', seleccionada ? 'seleccionada' : ''].filter(Boolean).join(' ');
  const lineas: string[] = [`  <g class="${clase}" data-id="${id}">`];

  // Objeto: línea punteada y relleno translúcido. Seleccionada: trazo azul más grueso.
  const relleno = objeto ? 'fill="#ffffff" fill-opacity="0.6"' : 'fill="#f3f0e8"';
  const trazo = seleccionada ? 'stroke="#2563eb" stroke-width="5"' : 'stroke="#222" stroke-width="3"';
  const punteado = objeto ? ' stroke-dasharray="8 5"' : '';
  lineas.push(
    `    <polygon points="${px.map((p) => `${r(p.x)},${r(p.y)}`).join(' ')}" ${relleno} ${trazo}${punteado} stroke-linejoin="round"/>`,
  );

  // Una cota por lado, solo si el polígono está cerrado (3+ esquinas).
  if (esquinas.length >= 3) {
    const corregidos = new Set(ambiente.correcciones.map((c) => c.lado));
    const antihorario = areaConSigno(esquinas) >= 0;
    for (let i = 0; i < esquinas.length; i++) {
      const largo = largoLado(esquinas, i);
      if (largo === 0) continue;
      lineas.push(cota(px[i]!, px[(i + 1) % px.length]!, largo, antihorario, corregidos.has(i)));
    }
  }

  // Nombre y superficie en el centro del ambiente (R1.3, R3.1).
  const c = aPx(centroide(esquinas));
  lineas.push(
    `    <text class="nombre" x="${r(c.x)}" y="${r(c.y - 9)}" font-size="15" font-weight="bold" text-anchor="middle" dominant-baseline="middle" fill="#222">${escaparXml(ambiente.nombre)}</text>`,
    `    <text class="superficie" x="${r(c.x)}" y="${r(c.y + 9)}" font-size="13" text-anchor="middle" dominant-baseline="middle" fill="#444">${formatearM2(area(esquinas))}</text>`,
    `  </g>`,
  );
  return lineas.join('\n');
}

/** Texto con el largo del lado, paralelo a la pared y del lado de afuera del ambiente. */
function cota(a: Punto2, b: Punto2, largo: number, antihorario: boolean, corregido: boolean): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  // Normal hacia afuera: en un polígono antihorario el exterior queda a la derecha del recorrido.
  const nx = (antihorario ? dy : -dy) / l;
  const ny = (antihorario ? -dx : dx) / l;
  const x = (a.x + b.x) / 2 + nx * SEPARACION_COTA;
  const y = (a.y + b.y) / 2 + ny * SEPARACION_COTA;

  // Rotar el texto como la pared, pero nunca cabeza abajo: ángulo en (-90°, 90°].
  let angulo = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angulo > 90) angulo -= 180;
  if (angulo <= -90) angulo += 180;

  const clase = corregido ? 'cota corregida' : 'cota';
  const color = corregido ? '#b45309' : '#1d4ed8'; // las medidas corregidas a mano se distinguen (R3.2)
  return `    <text class="${clase}" x="${r(x)}" y="${r(y)}" transform="rotate(${r(angulo)} ${r(x)} ${r(y)})" font-size="12" text-anchor="middle" dominant-baseline="middle" fill="${color}">${formatearMetros(largo)}</text>`;
}

/** Centroide del polígono; si el área es 0 (o hay menos de 3 esquinas), el promedio de las esquinas. */
function centroide(esquinas: readonly Punto2[]): Punto2 {
  if (esquinas.length === 0) return { x: 0, y: 0 };
  const a = areaConSigno(esquinas);
  if (esquinas.length < 3 || Math.abs(a) < 1e-12) {
    const n = esquinas.length;
    return { x: esquinas.reduce((s, p) => s + p.x, 0) / n, y: esquinas.reduce((s, p) => s + p.y, 0) / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < esquinas.length; i++) {
    const p = esquinas[i]!;
    const q = esquinas[(i + 1) % esquinas.length]!;
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

/** Redondea a 2 decimales y evita "-0" en la salida. */
function r(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

function escaparXml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
