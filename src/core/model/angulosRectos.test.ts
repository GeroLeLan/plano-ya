import { describe, expect, it } from 'vitest';
import { ortogonalizar } from '../geometry/ortogonalizar';
import { esquinasNoRectas } from '../geometry/angulos';
import { area, largosLados } from '../geometry/poligono';
import {
  agregarAmbiente,
  cambiarAngulosRectos,
  corregirLado,
  crearAmbiente,
  crearProyecto,
  esquinasCorregidas,
  nombrePorDefecto,
  superficieTotal,
} from './operaciones';
import type { Ambiente, Punto2 } from './types';

// T1.8 · R2.3, R3.1, R3.2, R3.4

function ids(): () => string {
  let n = 0;
  return () => `id-${++n}`;
}

/** Ruido determinista (LCG) para que los tests no dependan del azar. */
function ruido(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32 - 0.5; // [-0.5, 0.5)
  };
}

function conRuido(ideal: Punto2[], amplitud: number, azar: () => number): Punto2[] {
  return ideal.map((p) => ({ x: p.x + azar() * 2 * amplitud, y: p.y + azar() * 2 * amplitud }));
}

const RECT: Punto2[] = [
  { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 },
];
const L: Punto2[] = [
  { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 4 }, { x: 0, y: 4 },
];

function ambiente(esquinas: Punto2[], extra: Partial<Parameters<typeof crearAmbiente>[0]> = {}): Ambiente {
  return crearAmbiente({ nombre: 'X', esquinas, alto: 2.6, ...extra }, ids());
}

/** Peor desvío de 90° entre lados consecutivos, en grados. */
function peorDesvio(esq: Punto2[]): number {
  return Math.max(0, ...esquinasNoRectas(esq, 0).map((e) => Math.abs(e.grados - 90)));
}

function errorLargos(esq: Punto2[], ideal: Punto2[]): number {
  const a = largosLados(esq);
  const b = largosLados(ideal);
  return Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length);
}

describe('crearAmbiente con tipo y ángulos rectos (R2.3, R3.4)', () => {
  it('sin pedirlos, los campos opcionales no se guardan (proyectos viejos iguales)', () => {
    const a = ambiente(RECT);
    expect('tipo' in a).toBe(false);
    expect('angulosRectos' in a).toBe(false);
  });

  it('los guarda cuando se pasan', () => {
    const a = ambiente(RECT, { tipo: 'objeto', angulosRectos: true });
    expect(a.tipo).toBe('objeto');
    expect(a.angulosRectos).toBe(true);
  });
});

describe('esquinasCorregidas con angulosRectos (R3.4)', () => {
  for (const [nombre, ideal] of [['rectángulo', RECT], ['L', L]] as const) {
    it(`${nombre} ruidoso: con la opción quedan ángulos de 90° ± 1e-9 y baja el error de los largos`, () => {
      let mejora = 0;
      const corridas = 200;
      for (let k = 0; k < corridas; k++) {
        const medidas = conRuido(ideal, 0.03, ruido(k + 1));
        const sin = ambiente(medidas);
        const con = cambiarAngulosRectos(sin, true);
        const recto = esquinasCorregidas(con);
        expect(peorDesvio(recto)).toBeLessThan(1e-9);
        expect(esquinasNoRectas(recto, 1e-7)).toEqual([]);
        mejora += errorLargos(esquinasCorregidas(sin), ideal) - errorLargos(recto, ideal);
      }
      expect(mejora / corridas).toBeGreaterThan(0); // en promedio hay menos error (design.md: ≈25–30 %)
    });
  }

  it('endereza aunque la pared esté a más de 5° (sin tope de tolerancia)', () => {
    const torcido = [{ x: 0, y: 0 }, { x: 4, y: 0.6 }, { x: 4, y: 3 }, { x: 0, y: 3 }]; // ≈8.5°
    const recto = esquinasCorregidas(ambiente(torcido, { angulosRectos: true }));
    expect(peorDesvio(recto)).toBeLessThan(1e-9);
  });

  it('apagarla vuelve a las esquinas originales sin perder nada', () => {
    const medidas = conRuido(RECT, 0.03, ruido(7));
    const a = ambiente(medidas);
    const ida = cambiarAngulosRectos(a, true);
    const vuelta = cambiarAngulosRectos(ida, false);
    expect(ida.esquinas).toEqual(medidas);
    expect(esquinasCorregidas(vuelta)).toEqual(medidas);
    expect(a.angulosRectos).toBeUndefined(); // no muta el original
  });

  it('sin la opción, la geometría es la de siempre', () => {
    const medidas = conRuido(RECT, 0.03, ruido(3));
    expect(esquinasCorregidas(ambiente(medidas))).toEqual(medidas);
    expect(esquinasCorregidas(ambiente(medidas, { angulosRectos: false }))).toEqual(medidas);
  });

  it('corrección de cinta sobre el contorno enderezado: largoMedido sale de él y el resultado sigue recto', () => {
    const base = cambiarAngulosRectos(ambiente(conRuido(RECT, 0.03, ruido(11))), true);
    const enderezado = ortogonalizar(base.esquinas, { toleranciaGrados: 45 });
    const { ambiente: corregido, descartadas } = corregirLado(base, 0, 4.1);
    expect(descartadas).toEqual([]);
    expect(corregido.correcciones[0].largoMedido).toBeCloseTo(largosLados(enderezado)[0], 9);
    const final = esquinasCorregidas(corregido);
    expect(largosLados(final)[0]).toBeCloseTo(4.1, 9);
    expect(peorDesvio(final)).toBeLessThan(1e-9);
    expect(area(final)).toBeCloseTo(4.1 * largosLados(enderezado)[1], 9);
  });

  it('cambiar la opción con correcciones puestas conserva el largo de cinta', () => {
    const a = ambiente(conRuido(RECT, 0.03, ruido(5)));
    const { ambiente: corregido } = corregirLado(a, 1, 3.2);
    const recto = cambiarAngulosRectos(corregido, true);
    expect(largosLados(esquinasCorregidas(recto))[1]).toBeCloseTo(3.2, 9);
    expect(peorDesvio(esquinasCorregidas(recto))).toBeLessThan(1e-9);
  });
});

describe('nombrePorDefecto (R3.1)', () => {
  const con = (nombres: [string, 'ambiente' | 'objeto' | undefined][]) => {
    let p = crearProyecto('Depto', ids());
    nombres.forEach(([nombre, tipo], i) => {
      p = agregarAmbiente(p, crearAmbiente({ nombre, esquinas: RECT, alto: 2.5, tipo }, () => `a${i}`));
    });
    return p;
  };

  it('proyecto vacío: 1 para cada tipo', () => {
    const p = con([]);
    expect(nombrePorDefecto(p, 'ambiente')).toBe('Habitación 1');
    expect(nombrePorDefecto(p, 'objeto')).toBe('Objeto 1');
  });

  it('con "Habitación 1" y "Habitación 3" ya usados da "Habitación 4"', () => {
    const p = con([['Habitación 1', undefined], ['Habitación 3', 'ambiente']]);
    expect(nombrePorDefecto(p, 'ambiente')).toBe('Habitación 4');
  });

  it('los objetos cuentan aparte', () => {
    const p = con([['Habitación 1', 'ambiente'], ['Habitación 2', 'ambiente'], ['Objeto 1', 'objeto']]);
    expect(nombrePorDefecto(p, 'objeto')).toBe('Objeto 2');
    expect(nombrePorDefecto(p, 'ambiente')).toBe('Habitación 3');
  });

  it('ignora nombres propios y los de otro tipo con el mismo formato', () => {
    const p = con([['Cocina', 'ambiente'], ['Habitación 9', 'objeto'], ['Habitación 2b', 'ambiente']]);
    expect(nombrePorDefecto(p, 'ambiente')).toBe('Habitación 1');
  });
});

describe('superficieTotal (R2.3)', () => {
  it('suma las habitaciones y no los objetos', () => {
    let p = crearProyecto('Depto', ids());
    p = agregarAmbiente(p, crearAmbiente({ nombre: 'Living', esquinas: RECT, alto: 2.6 }, () => 'a'));
    p = agregarAmbiente(p, crearAmbiente({ nombre: 'Estar', esquinas: L, alto: 2.6, tipo: 'ambiente' }, () => 'b'));
    p = agregarAmbiente(
      p,
      crearAmbiente({ nombre: 'Mesa', esquinas: [{ x: 0, y: 0 }, { x: 1.2, y: 0 }, { x: 1.2, y: 0.7 }, { x: 0, y: 0.7 }], alto: 0.75, tipo: 'objeto' }, () => 'c'),
    );
    expect(superficieTotal(p)).toBeCloseTo(12 + 14, 9);
  });

  it('usa la geometría corregida', () => {
    const { ambiente: corregido } = corregirLado(ambiente(RECT), 0, 5);
    let p = agregarAmbiente(crearProyecto('D', ids()), corregido);
    expect(superficieTotal(p)).toBeCloseTo(15, 9);
    p = crearProyecto('vacío', ids());
    expect(superficieTotal(p)).toBe(0);
  });
});
