import { describe, expect, it } from 'vitest';
import {
  ErrorModelo,
  actualizarAmbiente,
  agregarAmbiente,
  corregirLado,
  crearAmbiente,
  crearProyecto,
  largoLado,
  renombrarAmbiente,
  renombrarProyecto,
} from './operaciones';
import type { Ambiente, Punto2 } from './types';

const EPS = 1e-9;

function ids(): () => string {
  let n = 0;
  return () => `id-${++n}`;
}

// Área con shoelace, solo para verificar en los tests (la de verdad es de T1.1).
function area(esquinas: Punto2[]): number {
  let s = 0;
  for (let i = 0; i < esquinas.length; i++) {
    const a = esquinas[i];
    const b = esquinas[(i + 1) % esquinas.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

function rectangulo(ancho: number, largo: number): Ambiente {
  return crearAmbiente(
    {
      nombre: 'Living',
      esquinas: [
        { x: 0, y: 0 },
        { x: ancho, y: 0 },
        { x: ancho, y: largo },
        { x: 0, y: largo },
      ],
      alto: 2.6,
    },
    ids(),
  );
}

describe('crearProyecto (R2.1)', () => {
  it('crea un proyecto vacío, versión 1, con el nombre limpio', () => {
    const p = crearProyecto('  Depto Palermo ', ids());
    expect(p).toEqual({ id: 'id-1', nombre: 'Depto Palermo', version: 1, ambientes: [] });
  });

  it('genera ids distintos por defecto', () => {
    expect(crearProyecto('A').id).not.toBe(crearProyecto('A').id);
  });

  it('rechaza nombre vacío', () => {
    expect(() => crearProyecto('   ')).toThrow(ErrorModelo);
  });
});

describe('crearAmbiente (R1.2, R3.1)', () => {
  it('arma el ambiente sin correcciones y en el origen del plano general', () => {
    const a = rectangulo(4, 3);
    expect(a.id).toBe('id-1');
    expect(a.nombre).toBe('Living');
    expect(a.esquinas).toHaveLength(4);
    expect(a.alto).toBe(2.6);
    expect(a.correcciones).toEqual([]);
    expect(a.ubicacion).toEqual({ x: 0, y: 0, rotacion: 0 });
  });

  it('copia las esquinas (no comparte referencias con la entrada)', () => {
    const esquinas = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    const a = crearAmbiente({ nombre: 'Baño', esquinas, alto: 0 });
    esquinas[0].x = 99;
    expect(a.esquinas[0].x).toBe(0);
  });

  it('respeta una ubicación dada', () => {
    const a = crearAmbiente({
      nombre: 'Cocina',
      esquinas: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ],
      alto: 2.5,
      ubicacion: { x: 5, y: 2, rotacion: Math.PI / 2 },
    });
    expect(a.ubicacion).toEqual({ x: 5, y: 2, rotacion: Math.PI / 2 });
  });

  it('rechaza menos de 3 esquinas, coordenadas no numéricas, alto negativo y nombre vacío', () => {
    const tri = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    expect(() => crearAmbiente({ nombre: 'X', esquinas: tri.slice(0, 2), alto: 2 })).toThrow(ErrorModelo);
    expect(() =>
      crearAmbiente({ nombre: 'X', esquinas: [...tri.slice(0, 2), { x: NaN, y: 0 }], alto: 2 }),
    ).toThrow(ErrorModelo);
    expect(() => crearAmbiente({ nombre: 'X', esquinas: tri, alto: -1 })).toThrow(ErrorModelo);
    expect(() => crearAmbiente({ nombre: '', esquinas: tri, alto: 2 })).toThrow(ErrorModelo);
  });
});

describe('renombrar (R3.1)', () => {
  it('renombra un ambiente sin modificar el original', () => {
    const a = rectangulo(4, 3);
    const b = renombrarAmbiente(a, ' Dormitorio 1 ');
    expect(b.nombre).toBe('Dormitorio 1');
    expect(a.nombre).toBe('Living');
    expect(b.esquinas).toBe(a.esquinas);
  });

  it('renombra un proyecto', () => {
    const p = crearProyecto('Viejo', ids());
    expect(renombrarProyecto(p, 'Nuevo').nombre).toBe('Nuevo');
    expect(p.nombre).toBe('Viejo');
  });

  it('rechaza nombres vacíos', () => {
    expect(() => renombrarAmbiente(rectangulo(1, 1), ' ')).toThrow(ErrorModelo);
    expect(() => renombrarProyecto(crearProyecto('A'), '')).toThrow(ErrorModelo);
  });
});

describe('ambientes dentro del proyecto (R2.1, R3.1)', () => {
  it('agrega ambientes en orden y actualiza uno por id', () => {
    const gen = ids();
    const living = crearAmbiente({ nombre: 'Living', esquinas: rectangulo(4, 3).esquinas, alto: 2.6 }, gen);
    const cocina = crearAmbiente({ nombre: 'Cocina', esquinas: rectangulo(2, 2).esquinas, alto: 2.6 }, gen);
    let p = crearProyecto('Depto', gen);
    p = agregarAmbiente(agregarAmbiente(p, living), cocina);
    expect(p.ambientes.map((a) => a.nombre)).toEqual(['Living', 'Cocina']);

    const p2 = actualizarAmbiente(p, cocina.id, (a) => renombrarAmbiente(a, 'Cocina comedor'));
    expect(p2.ambientes.map((a) => a.nombre)).toEqual(['Living', 'Cocina comedor']);
    expect(p.ambientes[1].nombre).toBe('Cocina');
  });

  it('rechaza ids repetidos e ids inexistentes', () => {
    const a = rectangulo(1, 1);
    const p = agregarAmbiente(crearProyecto('Depto'), a);
    expect(() => agregarAmbiente(p, a)).toThrow(ErrorModelo);
    expect(() => actualizarAmbiente(p, 'no-existe', (x) => x)).toThrow(ErrorModelo);
  });
});

describe('corregirLado (R3.2)', () => {
  it('largoLado mide cada lado, incluido el que cierra el polígono', () => {
    const a = rectangulo(4, 3);
    expect([0, 1, 2, 3].map((i) => largoLado(a, i))).toEqual([4, 3, 4, 3]);
  });

  it('en un rectángulo corrige el lado, la pared de enfrente y recalcula el área', () => {
    const a = rectangulo(4, 3);
    const b = corregirLado(a, 0, 4.12);
    expect(largoLado(b, 0)).toBeCloseTo(4.12, 9);
    expect(largoLado(b, 2)).toBeCloseTo(4.12, 9);
    expect(largoLado(b, 1)).toBeCloseTo(3, 9);
    expect(largoLado(b, 3)).toBeCloseTo(3, 9);
    expect(area(b.esquinas)).toBeCloseTo(4.12 * 3, 9);
    expect(b.correcciones).toEqual([{ lado: 0, largoMedido: 4, largoCorregido: 4.12 }]);
    // No modifica el original.
    expect(largoLado(a, 0)).toBe(4);
    expect(a.correcciones).toEqual([]);
  });

  it('corrige el lado que cierra el polígono (último → primero)', () => {
    const b = corregirLado(rectangulo(4, 3), 3, 2.9);
    expect(largoLado(b, 3)).toBeCloseTo(2.9, 9);
    expect(largoLado(b, 1)).toBeCloseTo(2.9, 9);
    expect(area(b.esquinas)).toBeCloseTo(4 * 2.9, 9);
  });

  it('funciona con un ambiente rotado y mantiene los ángulos rectos', () => {
    const ang = 0.4;
    const rot = (p: Punto2): Punto2 => ({
      x: p.x * Math.cos(ang) - p.y * Math.sin(ang) + 1,
      y: p.x * Math.sin(ang) + p.y * Math.cos(ang) - 2,
    });
    const a = crearAmbiente({ nombre: 'Rotado', esquinas: rectangulo(4, 3).esquinas.map(rot), alto: 2.5 });
    const b = corregirLado(a, 1, 3.3);
    expect(largoLado(b, 1)).toBeCloseTo(3.3, 9);
    expect(largoLado(b, 0)).toBeCloseTo(4, 9);
    expect(area(b.esquinas)).toBeCloseTo(4 * 3.3, 9);
    const [p0, p1, p2] = b.esquinas;
    const producto = (p1.x - p0.x) * (p2.x - p1.x) + (p1.y - p0.y) * (p2.y - p1.y);
    expect(Math.abs(producto)).toBeLessThan(EPS);
  });

  it('en una L corrige el lado y deja fijos los lados perpendiculares', () => {
    const l = crearAmbiente({
      nombre: 'L',
      esquinas: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 2 },
        { x: 2, y: 2 },
        { x: 2, y: 4 },
        { x: 0, y: 4 },
      ],
      alto: 2.6,
    });
    const b = corregirLado(l, 0, 5);
    expect(largoLado(b, 0)).toBeCloseTo(5, 9);
    expect(largoLado(b, 1)).toBeCloseTo(2, 9);
    expect(largoLado(b, 3)).toBeCloseTo(2, 9);
    expect(largoLado(b, 5)).toBeCloseTo(4, 9);
    expect(area(b.esquinas)).toBeCloseTo(12 * 1.25, 9);
  });

  it('corregir dos veces el mismo lado guarda una sola corrección con el largo original', () => {
    const a = rectangulo(4, 3);
    const b = corregirLado(corregirLado(a, 0, 4.1), 0, 4.05);
    expect(largoLado(b, 0)).toBeCloseTo(4.05, 9);
    expect(b.correcciones).toEqual([{ lado: 0, largoMedido: 4, largoCorregido: 4.05 }]);
  });

  it('acumula correcciones de lados distintos, ordenadas por lado', () => {
    const b = corregirLado(corregirLado(rectangulo(4, 3), 1, 3.1), 0, 4.2);
    expect(b.correcciones.map((c) => c.lado)).toEqual([0, 1]);
    expect(largoLado(b, 0)).toBeCloseTo(4.2, 9);
    expect(largoLado(b, 1)).toBeCloseTo(3.1, 9);
    expect(area(b.esquinas)).toBeCloseTo(4.2 * 3.1, 9);
  });

  it('rechaza lados inexistentes, largos no positivos y lados de largo 0', () => {
    const a = rectangulo(4, 3);
    expect(() => corregirLado(a, 4, 1)).toThrow(ErrorModelo);
    expect(() => corregirLado(a, -1, 1)).toThrow(ErrorModelo);
    expect(() => corregirLado(a, 1.5, 1)).toThrow(ErrorModelo);
    expect(() => corregirLado(a, 0, 0)).toThrow(ErrorModelo);
    expect(() => corregirLado(a, 0, Number.NaN)).toThrow(ErrorModelo);
    const degenerado = crearAmbiente({
      nombre: 'X',
      esquinas: [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      alto: 2,
    });
    expect(() => corregirLado(degenerado, 0, 1)).toThrow(ErrorModelo);
  });
});
