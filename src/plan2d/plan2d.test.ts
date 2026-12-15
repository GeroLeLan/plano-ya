// Tests de T1.5 Plano 2D. Requisitos: R1.3 (largo, ancho, alto, perímetro, m²),
// R2.3 (superficie total), R3.1 (nombre), R3.2 (lado corregido se distingue), NF5 (formato métrico en español).
// Los snapshots se guardan como .svg en __snapshots__/ para poder abrirlos y mirarlos.
import { describe, expect, it } from 'vitest';
import type { Ambiente, Proyecto } from '../core/model/types';
import { formatearM2, formatearMetros, planoAmbienteSvg, planoProyectoSvg } from './index';
import { area, perimetro } from './medidas';

function ambiente(parcial: Partial<Ambiente> & Pick<Ambiente, 'esquinas'>): Ambiente {
  return {
    id: 'a1',
    nombre: 'Living',
    alto: 2.6,
    correcciones: [],
    ubicacion: { x: 0, y: 0, rotacion: 0 },
    ...parcial,
  };
}

const rectangulo = ambiente({
  esquinas: [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 3 },
    { x: 0, y: 3 },
  ],
});

// Forma de L: 5 × 4 menos un rectángulo de 2 × 2 → 16 m², perímetro 18 m.
const enL = ambiente({
  id: 'a2',
  nombre: 'Cocina-comedor',
  alto: 2.5,
  esquinas: [
    { x: 0, y: 0 },
    { x: 5, y: 0 },
    { x: 5, y: 2 },
    { x: 3, y: 2 },
    { x: 3, y: 4 },
    { x: 0, y: 4 },
  ],
});

describe('formato (NF5)', () => {
  it('muestra metros con coma decimal y centímetros', () => {
    expect(formatearMetros(3.5)).toBe('3,50 m');
    expect(formatearMetros(2.005)).toBe('2,01 m');
    expect(formatearMetros(-0.001)).toBe('0,00 m');
  });

  it('muestra superficies en m² con dos decimales', () => {
    expect(formatearM2(12.25)).toBe('12,25 m²');
    expect(formatearM2(16)).toBe('16,00 m²');
  });
});

describe('medidas locales (R1.3)', () => {
  it('calcula área y perímetro del rectángulo y de la L', () => {
    expect(area(rectangulo.esquinas)).toBeCloseTo(12, 9);
    expect(perimetro(rectangulo.esquinas)).toBeCloseTo(14, 9);
    expect(area(enL.esquinas)).toBeCloseTo(16, 9);
    expect(perimetro(enL.esquinas)).toBeCloseTo(18, 9);
  });
});

describe('planoAmbienteSvg (R1.3)', () => {
  it('rectángulo: snapshot', async () => {
    await expect(planoAmbienteSvg(rectangulo)).toMatchFileSnapshot('./__snapshots__/ambiente-rectangulo.svg');
  });

  it('forma de L: snapshot', async () => {
    await expect(planoAmbienteSvg(enL)).toMatchFileSnapshot('./__snapshots__/ambiente-L.svg');
  });

  it('muestra una cota por lado, el nombre, los m², el perímetro y el alto', () => {
    const svg = planoAmbienteSvg(rectangulo);
    expect(svg.match(/class="cota"/g)).toHaveLength(4);
    expect(svg).toContain('>4,00 m<');
    expect(svg).toContain('>3,00 m<');
    expect(svg).toContain('>Living<');
    expect(svg).toContain('>12,00 m²<');
    expect(svg).toContain('Perímetro 14,00 m · Alto 2,60 m');
  });

  it('el resultado no depende del sentido en que se marcaron las esquinas', () => {
    const invertido = { ...rectangulo, esquinas: [...rectangulo.esquinas].reverse() };
    const cotas = (svg: string) => [...svg.matchAll(/<text class="cota"[^>]*>([^<]*)</g)].map((m) => m[0]).sort();
    expect(cotas(planoAmbienteSvg(invertido))).toEqual(cotas(planoAmbienteSvg(rectangulo)));
  });

  it('vista desde arriba sin espejar: Punto2 (x, z del piso) se dibuja tal cual, y hacia abajo (R1.3)', () => {
    // T1.1 proyecta Punto3 (x, y, z) → Punto2 (x, z); en WebXR z crece hacia el usuario,
    // así que una esquina más "cerca" (y mayor) tiene que quedar más abajo en el SVG, sin invertir.
    const tri = ambiente({
      esquinas: [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 0, y: 1 },
      ],
    });
    const puntos = planoAmbienteSvg(tri, { escala: 100, margen: 40 }).match(/<polygon points="([^"]+)"/)![1];
    expect(puntos).toBe('40,40 240,40 40,140');
  });

  it('la escala cambia el tamaño del dibujo', () => {
    expect(planoAmbienteSvg(rectangulo, { escala: 50, margen: 10 })).toContain('width="220" height="198"');
  });

  it('marca los lados corregidos a mano (R3.2)', () => {
    const corregido = { ...rectangulo, correcciones: [{ lado: 1, largoMedido: 2.95, largoCorregido: 3 }] };
    const svg = planoAmbienteSvg(corregido);
    expect(svg.match(/class="cota corregida"/g)).toHaveLength(1);
    expect(svg.match(/class="cota"/g)).toHaveLength(3);
  });

  it('escapa el nombre para que sea XML válido (R3.1)', () => {
    const svg = planoAmbienteSvg({ ...rectangulo, nombre: 'Baño <1> & "toilette"' });
    expect(svg).toContain('>Baño &lt;1&gt; &amp; &quot;toilette&quot;<');
  });

  it('con menos de 3 esquinas no dibuja cotas ni rompe', () => {
    const svg = planoAmbienteSvg(ambiente({ esquinas: [{ x: 0, y: 0 }, { x: 2, y: 0 }] }));
    expect(svg).not.toContain('class="cota');
    expect(svg).toContain('>0,00 m²<');
    expect(svg).not.toContain('NaN');
  });
});

describe('planoProyectoSvg (R2.2, R2.3)', () => {
  const proyecto: Proyecto = {
    id: 'p1',
    nombre: 'Depto Palermo',
    version: 1,
    ambientes: [
      rectangulo,
      // La L girada 90° y puesta a la derecha del living.
      { ...enL, ubicacion: { x: 8, y: 0, rotacion: Math.PI / 2 } },
    ],
  };

  it('dos ambientes ubicados: snapshot', async () => {
    await expect(planoProyectoSvg(proyecto)).toMatchFileSnapshot('./__snapshots__/proyecto.svg');
  });

  it('muestra la superficie de cada ambiente y el total', () => {
    const svg = planoProyectoSvg(proyecto);
    expect(svg).toContain('>12,00 m²<');
    expect(svg).toContain('>16,00 m²<');
    expect(svg).toContain('Depto Palermo · Total 28,00 m²');
    expect(svg.match(/<g class="ambiente"/g)).toHaveLength(2);
  });

  it('aplica la ubicación: rotar y después trasladar', () => {
    // La esquina (5, 0) de la L, girada 90°, cae en (0, 5) y trasladada en (8, 5).
    // Caja total: x de 0 a 8, y de 0 a 5 → con escala 100 y margen 40: 880 × 580 (+28 del pie).
    expect(planoProyectoSvg(proyecto)).toContain('width="880" height="608"');
  });

  it('proyecto vacío: SVG válido con total 0', () => {
    const svg = planoProyectoSvg({ ...proyecto, ambientes: [] });
    expect(svg).toContain('Total 0,00 m²');
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('Infinity');
  });
});

// T1.10: correcciones, objetos y selección. Requisitos: R1.3, R2.2, R2.3, R3.2, R3.4.
describe('T1.10: geometría corregida (R3.2, R3.4)', () => {
  it('dibuja el contorno corregido y no el original', () => {
    // Cinta: el lado 0 mide 4,20 m y no 4,00 m. El plano, el m² y el perímetro lo reflejan.
    const base = ambiente({ esquinas: rectangulo.esquinas, correcciones: [{ lado: 0, largoMedido: 4, largoCorregido: 4.2 }] });
    const svg = planoAmbienteSvg(base);
    expect(svg).toContain('>4,20 m<');
    expect(svg).not.toContain('>4,00 m<');
    expect(svg).toContain('class="cota corregida"');
    expect(svg).not.toContain('>12,00 m²<');
  });

  it('con ángulos rectos dibuja el contorno enderezado', async () => {
    const torcido = ambiente({
      angulosRectos: true,
      esquinas: [
        { x: 0, y: 0 },
        { x: 4, y: 0.1 },
        { x: 3.95, y: 3.05 },
        { x: -0.05, y: 3 },
      ],
    });
    const svg = planoAmbienteSvg(torcido);
    expect(svg.match(/class="cota"/g)).toHaveLength(4);
    const lados = [...svg.matchAll(/class="cota"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(lados[0]).toBe(lados[2]);
    expect(lados[1]).toBe(lados[3]);
    await expect(svg).toMatchFileSnapshot('./__snapshots__/ambiente-corregido.svg');
  });
});

describe('T1.10: objetos y selección (R2.2, R2.3)', () => {
  const mesa = ambiente({
    id: 'm1',
    nombre: 'Mesa',
    tipo: 'objeto',
    ubicacion: { x: 1, y: 1, rotacion: 0 },
    esquinas: [
      { x: 0, y: 0 },
      { x: 1.2, y: 0 },
      { x: 1.2, y: 0.7 },
      { x: 0, y: 0.7 },
    ],
  });
  const proyecto: Proyecto = { id: 'p2', nombre: 'Depto', version: 1, ambientes: [mesa, rectangulo] };

  it('habitación con un objeto adentro: snapshot', async () => {
    await expect(planoProyectoSvg(proyecto)).toMatchFileSnapshot('./__snapshots__/proyecto-con-objeto.svg');
  });

  it('el objeto va punteado y se dibuja arriba de la habitación', () => {
    const svg = planoProyectoSvg(proyecto);
    expect(svg).toContain('stroke-dasharray');
    expect(svg.match(/stroke-dasharray/g)).toHaveLength(1);
    expect(svg.indexOf('data-id="m1"')).toBeGreaterThan(svg.indexOf('data-id="a1"'));
  });

  it('el total no suma los objetos', () => {
    const svg = planoProyectoSvg(proyecto);
    expect(svg).toContain('Total 12,00 m²');
    expect(svg).toContain('>0,84 m²<'); // el objeto muestra su propia superficie
  });

  it('resalta solo la figura seleccionada', () => {
    const svg = planoProyectoSvg(proyecto, { seleccionada: 'm1' });
    expect(svg.match(/class="ambiente objeto seleccionada"/g)).toHaveLength(1);
    expect(svg.match(/seleccionada/g)).toHaveLength(1);
    expect(planoProyectoSvg(proyecto)).not.toContain('seleccionada');
  });

  it('proyectos viejos sin tipo se tratan como habitación', () => {
    expect(planoProyectoSvg({ ...proyecto, ambientes: [rectangulo] })).not.toContain('stroke-dasharray');
  });
});
