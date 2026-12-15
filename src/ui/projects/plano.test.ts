// Tests de la lógica de la vista "Plano" (T2.3). Cubren R2.2 (arrastrar, girar
// con dos dedos y de a 90°, imán al soltar, el dedo cae sobre la figura
// correcta), R3.4 (prender/apagar ángulos rectos sin volver a medir, con el
// ErrorModelo capturado) y R3.1 (renombrar).
import { describe, expect, it } from 'vitest';
import { crearAmbiente, crearProyecto } from '../../core/model/operaciones';
import type { Ambiente, Proyecto, Ubicacion } from '../../core/model/types';
import { esquinasEnPlano, figuraEnPunto } from '../../core/plano';
import { planoProyectoSvg } from '../../plan2d';
import {
  borrar,
  cambiarRectos,
  figuraArrastrada,
  girar90,
  giroDedos,
  origenDelDibujo,
  renombrar,
  soltar,
  svgAPlano,
} from './plano';

const GRADO = Math.PI / 180;
let n = 0;
function rect(ancho: number, alto: number, ubicacion: Ubicacion, extra: Partial<Ambiente> = {}): Ambiente {
  n++;
  return {
    ...crearAmbiente(
      {
        nombre: `F${n}`,
        alto: 2.6,
        ubicacion,
        esquinas: [
          { x: 0, y: 0 },
          { x: ancho, y: 0 },
          { x: ancho, y: alto },
          { x: 0, y: alto },
        ],
      },
      () => `f${n}`,
    ),
    ...extra,
  };
}
function proyecto(...ambientes: Ambiente[]): Proyecto {
  return { ...crearProyecto('Depto', () => 'p'), ambientes };
}

describe('de la pantalla al plano (R2.2: el dedo agarra la figura que se ve)', () => {
  it('el origen del dibujo coincide con el que usa plan2d', () => {
    const p = proyecto(rect(4, 3, { x: -2, y: 1, rotacion: 0 }), rect(2, 2, { x: 5, y: -1.5, rotacion: 0 }));
    expect(origenDelDibujo(p)).toEqual({ x: -2, y: -1.5 });
    // El SVG mide (maxX - minX) * 100 + 2 * 40 de ancho: 9 m → 980 px.
    expect(planoProyectoSvg(p)).toMatch(/width="980"/);
  });

  it('un punto del SVG cae sobre la figura que está dibujada ahí', () => {
    const living = rect(4, 3, { x: 0, y: 0, rotacion: 0 });
    const cocina = rect(2, 2, { x: 4.5, y: 0, rotacion: 0 });
    const p = proyecto(living, cocina);
    const origen = origenDelDibujo(p);
    // (40 + 100, 40 + 100) px = 1 m adentro del living.
    expect(figuraEnPunto(p.ambientes, svgAPlano({ x: 140, y: 140 }, origen))).toBe(living);
    // 5,5 m → 40 + 550 px: adentro de la cocina.
    expect(figuraEnPunto(p.ambientes, svgAPlano({ x: 590, y: 140 }, origen))).toBe(cocina);
  });

  it('un proyecto vacío tiene el origen en 0', () => {
    expect(origenDelDibujo(proyecto())).toEqual({ x: 0, y: 0 });
  });
});

describe('gestos (R2.2)', () => {
  it('dos dedos que giran 90° horario dan +π/2 (la y va hacia abajo)', () => {
    expect(giroDedos({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 2, 9);
    // Cruzar el ±180° no da un salto de una vuelta.
    expect(
      giroDedos({ x: 0, y: 0 }, { x: -1, y: 0.01 }, { x: 0, y: 0 }, { x: -1, y: -0.01 }),
    ).toBeCloseTo(0.02, 3);
  });

  it('arrastrar parte siempre de la figura inicial: mover y girar con enganche a 15°', () => {
    const f = rect(2, 2, { x: 0, y: 0, rotacion: 0 });
    const movida = figuraArrastrada(f, 1, -0.5, 0);
    expect(movida.ubicacion).toEqual({ x: 1, y: -0.5, rotacion: 0 });
    const girada = figuraArrastrada(f, 0, 0, 14 * GRADO);
    expect(girada.ubicacion.rotacion).toBeCloseTo(15 * GRADO, 9);
    expect(f.ubicacion).toEqual({ x: 0, y: 0, rotacion: 0 });
  });

  it('al soltar cerca de otra pared, se pega (imán) y se informa con quién', () => {
    const a = rect(2, 2, { x: 0, y: 0, rotacion: 0 });
    const b = rect(2, 2, { x: 3, y: 0, rotacion: 0 });
    const p = proyecto(a, b);
    // El usuario la arrastró hasta quedar a 6 cm y 2° de la pared de A.
    const arrastrada = figuraArrastrada(b, -0.94, 0.2, 2 * GRADO);
    const r = soltar(p, arrastrada);
    expect(r.pegado?.con).toBe(a.id);
    const pegada = r.proyecto.ambientes.find((x) => x.id === b.id)!;
    expect(pegada.ubicacion.rotacion).toBeCloseTo(0, 9);
    for (const q of [esquinasEnPlano(pegada)[0], esquinasEnPlano(pegada)[3]]) expect(q.x).toBeCloseTo(2, 9);
    // La otra figura no se toca.
    expect(r.proyecto.ambientes[0]).toBe(a);
  });

  it('al soltar lejos de todo, queda donde la dejó', () => {
    const a = rect(2, 2, { x: 0, y: 0, rotacion: 0 });
    const b = rect(2, 2, { x: 3, y: 0, rotacion: 0 });
    const r = soltar(proyecto(a, b), b);
    expect(r.pegado).toBeNull();
    expect(r.proyecto.ambientes[1].ubicacion).toEqual(b.ubicacion);
  });

  it('↻ gira 90° alrededor del centro; un id que no existe no hace nada', () => {
    const f = rect(4, 2, { x: 0, y: 0, rotacion: 0 });
    const p = proyecto(f);
    const r = girar90(p, f.id, 1);
    expect(r.proyecto.ambientes[0].ubicacion.rotacion).toBeCloseTo(Math.PI / 2, 9);
    expect(girar90(p, 'no', 1).proyecto).toBe(p);
  });
});

describe('cambios desde el plano (R3.4, R3.1)', () => {
  const torcido: Ambiente = {
    ...rect(4, 3, { x: 0, y: 0, rotacion: 0 }),
    esquinas: [
      { x: 0, y: 0 },
      { x: 4.05, y: 0.04 },
      { x: 3.97, y: 3.03 },
      { x: 0.02, y: 2.96 },
    ],
  };

  it('prender ángulos rectos guarda la opción sin tocar las esquinas originales', () => {
    const p = proyecto(torcido);
    const r = cambiarRectos(p, torcido.id, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.proyecto.ambientes[0].angulosRectos).toBe(true);
    expect(r.proyecto.ambientes[0].esquinas).toEqual(torcido.esquinas);
  });

  it('un ErrorModelo vuelve como motivo para mostrar, no como excepción', () => {
    expect(cambiarRectos(proyecto(torcido), 'no-existe', true)).toEqual({
      ok: false,
      motivo: 'No existe el ambiente no-existe.',
    });
  });

  it('renombrar valida el nombre vacío', () => {
    const p = proyecto(torcido);
    expect(renombrar(p, torcido.id, '  ')).toEqual({ ok: false, motivo: 'El nombre no puede estar vacío.' });
    const r = renombrar(p, torcido.id, ' Living ');
    expect(r.ok && r.proyecto.ambientes[0].nombre).toBe('Living');
  });

  it('borrar saca solo esa figura', () => {
    const otra = rect(1, 1, { x: 9, y: 0, rotacion: 0 });
    const p = proyecto(torcido, otra);
    expect(borrar(p, torcido.id).ambientes).toEqual([otra]);
  });
});
