// Tests del plano armable (T1.9). Cubren R2.2: arrastrar, rotar (de a 90° o
// libre) e imán entre paredes; y que una figura nueva no se superponga.
import { describe, expect, it } from 'vitest';
import { area } from '../geometry';
import { corregirLado, crearAmbiente, crearProyecto } from '../model/operaciones';
import type { Ambiente, Proyecto, Punto2, Ubicacion } from '../model/types';
import {
  centroEnPlano,
  engancharRotacion,
  esquinasEnPlano,
  figuraEnPunto,
  imanar,
  moverFigura,
  rotarFigura,
  ubicacionInicial,
} from './index';

const P = 9; // |error| < 5e-10
const GRADO = Math.PI / 180;

let n = 0;
function figura(esquinas: Punto2[], ubicacion: Ubicacion = { x: 0, y: 0, rotacion: 0 }, extra: Partial<Ambiente> = {}): Ambiente {
  n++;
  return { ...crearAmbiente({ nombre: `F${n}`, esquinas, alto: 2.6, ubicacion }, () => `f${n}`), ...extra };
}

function rect(ancho: number, alto: number, u?: Ubicacion, extra?: Partial<Ambiente>): Ambiente {
  return figura(
    [
      { x: 0, y: 0 },
      { x: ancho, y: 0 },
      { x: ancho, y: alto },
      { x: 0, y: alto },
    ],
    u,
    extra,
  );
}

const enL: Punto2[] = [
  { x: 0, y: 0 },
  { x: 5, y: 0 },
  { x: 5, y: 2.5 },
  { x: 3, y: 2.5 },
  { x: 3, y: 4 },
  { x: 0, y: 4 },
];

function caja(ps: Punto2[]) {
  return {
    minX: Math.min(...ps.map((p) => p.x)),
    maxX: Math.max(...ps.map((p) => p.x)),
    minY: Math.min(...ps.map((p) => p.y)),
    maxY: Math.max(...ps.map((p) => p.y)),
  };
}

function cerca(a: Punto2, b: Punto2) {
  expect(a.x).toBeCloseTo(b.x, P);
  expect(a.y).toBeCloseTo(b.y, P);
}

describe('moverFigura (R2.2: arrastrar)', () => {
  it('corre la figura en el plano y no toca la original', () => {
    const f = rect(4, 3, { x: 1, y: 2, rotacion: 0.3 });
    const movida = moverFigura(f, 0.5, -1);
    expect(movida.ubicacion).toEqual({ x: 1.5, y: 1, rotacion: 0.3 });
    expect(f.ubicacion).toEqual({ x: 1, y: 2, rotacion: 0.3 });
    esquinasEnPlano(movida).forEach((p, i) => {
      const antes = esquinasEnPlano(f)[i];
      cerca(p, { x: antes.x + 0.5, y: antes.y - 1 });
    });
  });
});

describe('rotarFigura (R2.2: rotar de a 90° o libre)', () => {
  it('de a 90° gira alrededor del centro de la figura', () => {
    const f = rect(4, 2);
    const girada = rotarFigura(f, { tipo: 'paso', sentido: 1 });
    expect(girada.ubicacion.rotacion).toBeCloseTo(Math.PI / 2, P);
    cerca(centroEnPlano(girada), { x: 2, y: 1 });
    const c = caja(esquinasEnPlano(girada));
    expect(c.minX).toBeCloseTo(1, P);
    expect(c.maxX).toBeCloseTo(3, P);
    expect(c.minY).toBeCloseTo(-1, P);
    expect(c.maxY).toBeCloseTo(3, P);
  });

  it('cuatro pasos de 90° vuelven al lugar; ↺ deshace ↻', () => {
    let f = rect(4, 2, { x: 3, y: -1, rotacion: 0.2 });
    const original = esquinasEnPlano(f);
    const vuelta = rotarFigura(rotarFigura(f, { tipo: 'paso', sentido: 1 }), { tipo: 'paso', sentido: -1 });
    esquinasEnPlano(vuelta).forEach((p, i) => cerca(p, original[i]));
    for (let i = 0; i < 4; i++) f = rotarFigura(f, { tipo: 'paso', sentido: -1 });
    esquinasEnPlano(f).forEach((p, i) => cerca(p, original[i]));
    expect(f.ubicacion.rotacion).toBeCloseTo(0.2, P);
  });

  it('una L gira alrededor de su centroide (no del rectángulo que la encierra)', () => {
    const f = figura(enL, { x: 2, y: 1, rotacion: 0.4 });
    const centro = centroEnPlano(f);
    for (const angulo of [0.1, 1, -2.5]) {
      const girada = rotarFigura(f, { tipo: 'libre', angulo });
      cerca(centroEnPlano(girada), centro);
      expect(area(esquinasEnPlano(girada))).toBeCloseTo(area(enL), P);
    }
    // El centroide de la L: 5×4 menos 2×1,5, cae en (2,25; 1,75) aprox.: no es (2,5; 2).
    const enOrigen = centroEnPlano(figura(enL));
    expect(enOrigen.x).not.toBeCloseTo(2.5, 2);
  });

  it('el giro libre se pega a múltiplos de 15° si queda a menos de 3°', () => {
    const f = rect(2, 2);
    expect(rotarFigura(f, { tipo: 'libre', angulo: 14 * GRADO }).ubicacion.rotacion).toBeCloseTo(15 * GRADO, P);
    expect(rotarFigura(f, { tipo: 'libre', angulo: 47.5 * GRADO }).ubicacion.rotacion).toBeCloseTo(45 * GRADO, P);
    expect(rotarFigura(f, { tipo: 'libre', angulo: 1 * GRADO }).ubicacion.rotacion).toBeCloseTo(0, P);
    expect(rotarFigura(f, { tipo: 'libre', angulo: 20 * GRADO }).ubicacion.rotacion).toBeCloseTo(20 * GRADO, P);
    expect(rotarFigura(f, { tipo: 'libre', angulo: 37 * GRADO }).ubicacion.rotacion).toBeCloseTo(37 * GRADO, P);
    // El enganche mira la rotación final, no el giro: desde 10°, girar 4° llega a 14° y se pega a 15°.
    const de10 = rect(2, 2, { x: 0, y: 0, rotacion: 10 * GRADO });
    expect(rotarFigura(de10, { tipo: 'libre', angulo: 4 * GRADO }).ubicacion.rotacion).toBeCloseTo(15 * GRADO, P);
    // Aunque se enganche, sigue girando alrededor del centro.
    cerca(centroEnPlano(rotarFigura(f, { tipo: 'libre', angulo: 14 * GRADO })), { x: 1, y: 1 });
  });

  it('la rotación guardada queda en (-180°, 180°]', () => {
    expect(engancharRotacion(370 * GRADO)).toBeCloseTo(10 * GRADO, P);
    expect(engancharRotacion(-181 * GRADO)).toBeCloseTo(180 * GRADO, P);
    let f = rect(1, 1);
    for (let i = 0; i < 9; i++) f = rotarFigura(f, { tipo: 'paso', sentido: 1 });
    expect(f.ubicacion.rotacion).toBeCloseTo(Math.PI / 2, P);
  });

  it('usa las esquinas corregidas (R3.2): el centro sale del contorno corregido', () => {
    const f = rect(4, 2);
    const { ambiente: corregida } = corregirLado(f, 0, 6); // el lado de arriba pasa de 4 a 6 m
    const c = caja(esquinasEnPlano(corregida));
    expect(c.maxX - c.minX).toBeCloseTo(6, 6);
    const centro = centroEnPlano(corregida);
    cerca(centroEnPlano(rotarFigura(corregida, { tipo: 'paso', sentido: 1 })), centro);
  });
});

describe('imanar (R2.2: imán entre paredes)', () => {
  // A: 2×2 en el origen. Su pared derecha es el lado 1, de (2,0) a (2,2).
  const a = rect(2, 2);

  it('pega dos rectángulos a 6 cm', () => {
    const b = rect(2, 2, { x: 2.06, y: 0.3, rotacion: 0 });
    const { figura: pegada, pegado } = imanar(b, [a]);
    expect(pegado).toEqual({ con: a.id, ladoPropio: 3, ladoOtro: 1 });
    expect(pegada.ubicacion.x).toBeCloseTo(2, P);
    // Se corre solo en perpendicular: no se desliza a lo largo de la pared.
    expect(pegada.ubicacion.y).toBeCloseTo(0.3, P);
    expect(pegada.ubicacion.rotacion).toBeCloseTo(0, P);
  });

  it('no los pega a 15 cm', () => {
    const b = rect(2, 2, { x: 2.15, y: 0.3, rotacion: 0 });
    const r = imanar(b, [a]);
    expect(r.pegado).toBeNull();
    expect(r.figura).toBe(b);
  });

  it('no los pega si están a 10° aunque estén cerca', () => {
    // B girado 10°, con su esquina más cercana a 3 cm de la pared de A.
    const girado = rect(2, 2, { x: 0, y: 0, rotacion: 10 * GRADO });
    const c = caja(esquinasEnPlano(girado));
    const b = moverFigura(girado, 2.03 - c.minX, 0.2);
    expect(imanar(b, [a]).pegado).toBeNull();
  });

  it('a 3° los endereza y los pega, pared contra pared', () => {
    const girado = rect(2, 2, { x: 0, y: 0, rotacion: 3 * GRADO });
    const c = caja(esquinasEnPlano(girado));
    const b = moverFigura(girado, 2.04 - c.minX, 0.2);
    const { figura: pegada, pegado } = imanar(b, [a]);
    expect(pegado?.ladoPropio).toBe(3);
    expect(pegado?.ladoOtro).toBe(1);
    expect(pegada.ubicacion.rotacion).toBeCloseTo(0, P);
    // Las dos esquinas de la pared izquierda de B quedan sobre x = 2.
    const [p0, , , p3] = esquinasEnPlano(pegada);
    expect(p0.x).toBeCloseTo(2, P);
    expect(p3.x).toBeCloseTo(2, P);
  });

  it('funciona con figuras giradas en cualquier ángulo', () => {
    const giro = 33 * GRADO;
    const a2 = rect(3, 2, { x: 1, y: 1, rotacion: giro });
    // B: igual de girada, corrida a lo largo de la normal de la pared derecha de A, con 7 cm de aire.
    const normal = { x: Math.cos(giro), y: Math.sin(giro) };
    const b = rect(1, 1, { x: 1 + normal.x * 3.07, y: 1 + normal.y * 3.07, rotacion: giro + 2 * GRADO });
    const { figura: pegada, pegado } = imanar(b, [a2]);
    expect(pegado).not.toBeNull();
    expect(pegada.ubicacion.rotacion).toBeCloseTo(giro, P);
    const [q0, , , q3] = esquinasEnPlano(pegada);
    const [, a1] = esquinasEnPlano(a2);
    // Distancia con signo de las esquinas de B a la línea de la pared derecha de A: 0.
    for (const q of [q0, q3]) expect((q.x - a1.x) * normal.x + (q.y - a1.y) * normal.y).toBeCloseTo(0, P);
  });

  it('elige el par de paredes más cercano', () => {
    const c = rect(2, 2, { x: -0.04, y: 2.08, rotacion: 0 }); // debajo de A; su pared derecha en x = 1,96
    const b = rect(2, 2, { x: 2.05, y: 0.5, rotacion: 0 }); // a 5 cm de A y a 9 cm de c
    const { pegado } = imanar(b, [a, c]);
    expect(pegado?.con).toBe(a.id);
  });

  it('se ignora a sí misma y se puede pasar todo el proyecto', () => {
    const b = rect(2, 2, { x: 2.06, y: 0, rotacion: 0 });
    expect(imanar(b, [b]).pegado).toBeNull();
    expect(imanar(b, [a, b]).pegado?.con).toBe(a.id);
  });

  it('pega un objeto contra la pared de adentro de una habitación', () => {
    const pieza = rect(4, 3);
    const placard = rect(1.2, 0.6, { x: 1, y: 0.05, rotacion: 0 }, { tipo: 'objeto' });
    const { figura: pegado } = imanar(placard, [pieza]);
    expect(pegado.ubicacion.y).toBeCloseTo(0, P);
  });

  it('respeta opciones propias', () => {
    const b = rect(2, 2, { x: 2.15, y: 0, rotacion: 0 });
    expect(imanar(b, [a], { distancia: 0.2, angulo: 5 * GRADO }).pegado).not.toBeNull();
  });
});

describe('figuraEnPunto (R2.2: qué figura está bajo el dedo)', () => {
  const pieza = rect(4, 3, { x: 10, y: 0, rotacion: 0 });
  const mesa = rect(1.2, 0.7, { x: 11, y: 1, rotacion: 0 }, { tipo: 'objeto' });
  const girada = rect(2, 1, { x: 0, y: 0, rotacion: Math.PI / 2 }); // ocupa x ∈ [-1, 0], y ∈ [0, 2]

  it('un objeto adentro de una habitación gana (la figura más chica)', () => {
    expect(figuraEnPunto([pieza, mesa], { x: 11.5, y: 1.3 })).toBe(mesa);
    expect(figuraEnPunto([mesa, pieza], { x: 11.5, y: 1.3 })).toBe(mesa);
    expect(figuraEnPunto([pieza, mesa], { x: 13, y: 2.5 })).toBe(pieza);
  });

  it('usa la ubicación (también la rotación)', () => {
    expect(figuraEnPunto([girada], { x: -0.5, y: 1.5 })).toBe(girada);
    expect(figuraEnPunto([girada], { x: 1, y: 0.5 })).toBeNull();
  });

  it('afuera de todo da null; con tolerancia agarra la más cercana', () => {
    expect(figuraEnPunto([pieza, mesa], { x: 14.05, y: 1 })).toBeNull();
    expect(figuraEnPunto([pieza, mesa], { x: 14.05, y: 1 }, 0.1)).toBe(pieza);
    expect(figuraEnPunto([pieza, mesa], { x: 14.5, y: 1 }, 0.1)).toBeNull();
  });
});

describe('ubicacionInicial (R2.2: figura nueva sin superponerse)', () => {
  function proyecto(...ambientes: Ambiente[]): Proyecto {
    return { ...crearProyecto('Depto', () => 'p'), ambientes };
  }

  function seSuperponen(x: Ambiente, y: Ambiente): boolean {
    const a = caja(esquinasEnPlano(x));
    const b = caja(esquinasEnPlano(y));
    return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
  }

  it('con el proyecto vacío queda con su esquina de arriba a la izquierda en el origen', () => {
    expect(ubicacionInicial(proyecto(), rect(3, 3))).toEqual({ x: 0, y: 0, rotacion: 0 });
    const corrida = figura(enL.map((q) => ({ x: q.x - 7, y: q.y + 3 })));
    expect(ubicacionInicial(proyecto(), corrida)).toEqual({ x: 7, y: -3, rotacion: 0 });
  });

  it('aparece a la derecha de todo, alineada arriba, sin superponerse', () => {
    const living = rect(5, 4);
    const cocina = rect(3, 2, { x: 6, y: -1, rotacion: Math.PI / 6 });
    const mesa = rect(1, 1, { x: 1, y: 1, rotacion: 0 }, { tipo: 'objeto' });
    const p = proyecto(living, cocina, mesa);
    const nueva = figura(enL.map((q) => ({ x: q.x - 7, y: q.y + 3 }))); // esquinas locales corridas a propósito
    const u = ubicacionInicial(p, nueva);
    const ubicada = { ...nueva, ubicacion: u };
    const todo = caja(p.ambientes.flatMap(esquinasEnPlano));
    const propia = caja(esquinasEnPlano(ubicada));
    expect(u.rotacion).toBe(0);
    expect(propia.minX).toBeCloseTo(todo.maxX + 0.5, P);
    expect(propia.minY).toBeCloseTo(todo.minY, P);
    for (const otra of p.ambientes) expect(seSuperponen(ubicada, otra)).toBe(false);
    // Y no queda tan cerca como para que el imán la pegue sola.
    expect(imanar(ubicada, p.ambientes).pegado).toBeNull();
  });

  it('si la nueva ya está en el proyecto, no se cuenta a sí misma', () => {
    const living = rect(5, 4);
    const nueva = rect(2, 2, { x: 100, y: 100, rotacion: 0 });
    const u = ubicacionInicial(proyecto(living, nueva), nueva);
    expect(u).toEqual({ x: 5.5, y: 0, rotacion: 0 });
  });
});
