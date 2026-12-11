import { describe, expect, it } from 'vitest';
import {
  ErrorModelo,
  actualizarAmbiente,
  agregarAmbiente,
  corregirLado,
  crearAmbiente,
  crearProyecto,
  esquinasCorregidas,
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
  // Corrige y verifica que no se haya descartado nada.
  function corregir(a: Ambiente, lado: number, largo: number): Ambiente {
    const r = corregirLado(a, lado, largo);
    expect(r.descartadas).toEqual([]);
    return r.ambiente;
  }

  function cumpleTodas(a: Ambiente): void {
    for (const c of a.correcciones) expect(largoLado(a, c.lado)).toBeCloseTo(c.largoCorregido, 9);
  }

  // Ochava: rectángulo 4 × 3 con la esquina (4, 3) cortada en diagonal.
  function ochava(): Ambiente {
    return crearAmbiente({
      nombre: 'Ochava',
      esquinas: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 2 },
        { x: 3, y: 3 },
        { x: 0, y: 3 },
      ],
      alto: 2.6,
    });
  }

  it('largoLado mide cada lado, incluido el que cierra el polígono', () => {
    const a = rectangulo(4, 3);
    expect([0, 1, 2, 3].map((i) => largoLado(a, i))).toEqual([4, 3, 4, 3]);
  });

  it('en un rectángulo corrige el lado, la pared de enfrente y recalcula el área', () => {
    const a = rectangulo(4, 3);
    const b = corregir(a, 0, 4.12);
    expect([0, 1, 2, 3].map((i) => largoLado(b, i))).toEqual([4.12, 3, 4.12, 3].map((x) => expect.closeTo(x, 9)));
    expect(area(esquinasCorregidas(b))).toBeCloseTo(4.12 * 3, 9);
    expect(b.correcciones).toEqual([{ lado: 0, largoMedido: 4, largoCorregido: 4.12 }]);
    // Las esquinas guardadas siguen siendo las originales del escaneo; el original no cambia.
    expect(b.esquinas).toEqual(a.esquinas);
    expect(a.correcciones).toEqual([]);
  });

  it('corrige el lado que cierra el polígono (último → primero)', () => {
    const b = corregir(rectangulo(4, 3), 3, 2.9);
    expect(largoLado(b, 3)).toBeCloseTo(2.9, 9);
    expect(largoLado(b, 1)).toBeCloseTo(2.9, 9);
    expect(area(esquinasCorregidas(b))).toBeCloseTo(4 * 2.9, 9);
  });

  it('funciona con un ambiente rotado y mantiene los ángulos rectos', () => {
    const ang = 0.4;
    const rot = (p: Punto2): Punto2 => ({
      x: p.x * Math.cos(ang) - p.y * Math.sin(ang) + 1,
      y: p.x * Math.sin(ang) + p.y * Math.cos(ang) - 2,
    });
    const a = crearAmbiente({ nombre: 'Rotado', esquinas: rectangulo(4, 3).esquinas.map(rot), alto: 2.5 });
    const b = corregir(a, 1, 3.3);
    expect(largoLado(b, 1)).toBeCloseTo(3.3, 9);
    expect(largoLado(b, 0)).toBeCloseTo(4, 9);
    const e = esquinasCorregidas(b);
    expect(area(e)).toBeCloseTo(4 * 3.3, 9);
    const [p0, p1, p2] = e;
    const producto = (p1.x - p0.x) * (p2.x - p1.x) + (p1.y - p0.y) * (p2.y - p1.y);
    expect(Math.abs(producto)).toBeLessThan(EPS);
  });

  it('en una L la pared interior absorbe el cambio y los lados perpendiculares no cambian', () => {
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
    const b = corregir(l, 0, 5);
    expect([0, 1, 2, 3, 4, 5].map((i) => largoLado(b, i))).toEqual(
      [5, 2, 3, 2, 2, 4].map((x) => expect.closeTo(x, 9)),
    );
    expect(area(esquinasCorregidas(b))).toBeCloseTo(12 + 2, 9);
  });

  describe('correcciones encadenadas', () => {
    it('rectángulo: corregir largo y después ancho cumple las dos', () => {
      const b = corregir(corregir(rectangulo(4, 3), 0, 4.2), 1, 3.1);
      cumpleTodas(b);
      expect(b.correcciones.map((c) => c.lado)).toEqual([0, 1]);
      expect(area(esquinasCorregidas(b))).toBeCloseTo(4.2 * 3.1, 9);
    });

    it('rectángulo: corregir la pared de enfrente choca, gana la más nueva y se avisa la vieja', () => {
      const a = corregir(corregir(rectangulo(4, 3), 0, 4.2), 1, 3.1);
      const r = corregirLado(a, 2, 4.3);
      expect(r.descartadas).toEqual([{ lado: 0, largoMedido: 4, largoCorregido: 4.2 }]);
      expect(r.ambiente.correcciones.map((c) => c.lado)).toEqual([1, 2]);
      cumpleTodas(r.ambiente);
      expect(area(esquinasCorregidas(r.ambiente))).toBeCloseTo(4.3 * 3.1, 9);
    });

    it('ochava: corregir el lado 0 y después la diagonal no deshace el lado 0 (bug del revisor)', () => {
      const b = corregir(corregir(ochava(), 0, 4.2), 2, 1.5);
      cumpleTodas(b);
      expect(largoLado(b, 0)).toBeCloseTo(4.2, 9);
      expect(largoLado(b, 2)).toBeCloseTo(1.5, 9);
      // La diagonal no tiene paralelos: solo se mueve su esquina final (la 3).
      const antes = esquinasCorregidas(corregir(ochava(), 0, 4.2));
      const despues = esquinasCorregidas(b);
      expect(despues.filter((p, i) => p.x !== antes[i].x || p.y !== antes[i].y)).toEqual([despues[3]]);
    });

    it('ochava: diagonal primero y lado 0 después también cumple las dos', () => {
      const b = corregir(corregir(ochava(), 2, 1.5), 0, 4.2);
      cumpleTodas(b);
    });

    it('ochava: lados de arriba y de abajo son independientes (la diagonal absorbe)', () => {
      const b = corregir(corregir(corregir(ochava(), 0, 4.2), 2, 1.5), 3, 2.8);
      cumpleTodas(b);
      expect(b.correcciones.map((c) => c.lado)).toEqual([0, 2, 3]);
    });

    it('cualquier cadena de correcciones termina cumpliendo todas las que quedan', () => {
      // Generador determinista (LCG) para que el test sea reproducible.
      let semilla = 42;
      const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
      for (const base of [rectangulo(4, 3), ochava()]) {
        for (let prueba = 0; prueba < 30; prueba++) {
          let a = base;
          for (let paso = 0; paso < 4; paso++) {
            const lado = Math.floor(azar() * a.esquinas.length);
            const largo = largoLado(base, lado) * (0.9 + azar() * 0.2);
            a = corregirLado(a, lado, largo).ambiente;
            expect(a.correcciones.at(-1)).toMatchObject({ lado, largoCorregido: largo });
            cumpleTodas(a);
          }
        }
      }
    });

    it('corregir dos veces el mismo lado guarda una sola corrección con el largo original', () => {
      const b = corregir(corregir(rectangulo(4, 3), 0, 4.1), 0, 4.05);
      expect(largoLado(b, 0)).toBeCloseTo(4.05, 9);
      expect(b.correcciones).toEqual([{ lado: 0, largoMedido: 4, largoCorregido: 4.05 }]);
    });

    it('re-corregir un lado lo pasa al final (es la corrección más nueva)', () => {
      const b = corregir(corregir(corregir(rectangulo(4, 3), 0, 4.1), 1, 3.1), 0, 4.2);
      expect(b.correcciones.map((c) => c.lado)).toEqual([1, 0]);
      cumpleTodas(b);
    });
  });

  it('rechaza lados inexistentes, largos no positivos, lados de largo 0 y correcciones que invierten el ambiente', () => {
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
    // Achicar la diagonal de la ochava más de lo que da el lado de arriba lo invertiría.
    expect(() => corregirLado(ochava(), 2, 0.01)).not.toThrow();
    expect(() => corregirLado(ochava(), 2, 10)).toThrow(ErrorModelo);
  });
});
