// Tests del flujo de la pantalla de medición (T2.1). Cubren R1.3 y R1.5 (qué
// contorno se guarda), R3.1 (nombre o nombre por defecto), R3.4 (ángulos rectos
// y aviso de esquinas no rectas) y R2.2 (la figura nueva entra al plano sin superponerse).
import { describe, expect, it } from 'vitest';
import type { Punto3 } from '../../ar/ArSession';
import { CintaEncadenada } from '../../ar/webxr/cinta';
import { area } from '../../core/geometry';
import { crearAmbiente, crearProyecto, esquinasCorregidas } from '../../core/model/operaciones';
import type { Proyecto, Punto2 } from '../../core/model/types';
import { esquinasEnPlano } from '../../core/plano';
import {
  armarFigura,
  avisoAngulos,
  contornoParaGuardar,
  leerAltoTecho,
  modoCinta,
  OPCIONES_POR_DEFECTO,
  SUGERENCIAS,
  superficiePorDefecto,
} from './flujo';
import { FORMAS_SIMULADAS, sesionSimulada, tomarMarca } from './sesion';

const piso = (x: number, z: number, y = -1.4): Punto3 => ({ x, y, z });
const ARRIBA = { x: 0, y: 1, z: 0 };

function medir(puntos: Punto3[], normal = ARRIBA, cerrar = true): CintaEncadenada {
  const c = new CintaEncadenada();
  for (const p of puntos) c.marcar(p, normal);
  if (cerrar) c.cerrar();
  return c;
}

const rect = [piso(0, 0), piso(4, 0), piso(4, 3), piso(0, 3)];

function proyectoCon(...nombres: Array<[string, 'ambiente' | 'objeto']>): Proyecto {
  let i = 0;
  const p = crearProyecto('Depto', () => 'p');
  p.ambientes = nombres.map(([nombre, tipo]) =>
    crearAmbiente(
      {
        nombre,
        tipo,
        alto: 0,
        esquinas: [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 2, y: 2 },
          { x: 0, y: 2 },
        ],
        ubicacion: { x: 3 * i, y: 0, rotacion: 0 },
      },
      () => `a${i++}`,
    ),
  );
  return p;
}

describe('contornoParaGuardar (R1.3, R1.5)', () => {
  it('un contorno en el piso se guarda en planta (x, z)', () => {
    const c = medir(rect);
    const r = contornoParaGuardar(c.puntos, c.plano, c.estaCerrado);
    expect(r).toEqual({
      ok: true,
      esquinas: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 3 },
        { x: 0, y: 3 },
      ],
    });
  });

  it('sin cerrar no se guarda', () => {
    const c = medir(rect, ARRIBA, false);
    const r = contornoParaGuardar(c.puntos, c.plano, c.estaCerrado);
    expect(r.ok).toBe(false);
    expect(contornoParaGuardar([], null, false).ok).toBe(false);
  });

  it('medido en 3D libre no se puede dibujar: avisa', () => {
    const c = medir(rect);
    c.cambiarModo('3d');
    const r = contornoParaGuardar(c.puntos, c.plano, c.estaCerrado);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/3D/);
  });

  it('un contorno que se cruza no se guarda', () => {
    const c = medir([piso(0, 0), piso(4, 3), piso(4, 0), piso(0, 3)]);
    const r = contornoParaGuardar(c.puntos, c.plano, c.estaCerrado);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/cruza/);
  });

  it('medido sobre una pared se guarda en el plano de la pared (R1.5)', () => {
    // Una ventana de 1,2 × 1 m en la pared z = -2 (normal hacia +z).
    const pared = { x: 0, y: 0, z: 1 };
    const c = medir([piso(0, -2, 1), piso(1.2, -2, 1), piso(1.2, -2, 2), piso(0, -2, 2)], pared);
    const r = contornoParaGuardar(c.puntos, c.plano, c.estaCerrado);
    expect(r.ok).toBe(true);
    if (r.ok) expect(area(r.esquinas)).toBeCloseTo(1.2, 9);
  });
});

describe('armarFigura (R3.1, R3.4, R2.2)', () => {
  const esquinas: Punto2[] = [
    { x: 10, y: 5 },
    { x: 14, y: 5 },
    { x: 14, y: 8 },
    { x: 10, y: 8 },
  ];

  it('con nombre escrito lo usa (sin espacios de más) y guarda tipo y ángulos rectos', () => {
    const r = armarFigura(proyectoCon(), esquinas, { tipo: 'objeto', angulosRectos: true }, '  Mesa  ', () => 'n');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.figura).toMatchObject({ id: 'n', nombre: 'Mesa', tipo: 'objeto', angulosRectos: true, alto: 0 });
  });

  it('"Más tarde" (nombre vacío) usa el nombre por defecto, contando cada tipo aparte', () => {
    const p = proyectoCon(['Habitación 1', 'ambiente'], ['Habitación 3', 'ambiente'], ['Objeto 1', 'objeto']);
    const hab = armarFigura(p, esquinas, { tipo: 'ambiente', angulosRectos: false }, '');
    const obj = armarFigura(p, esquinas, { tipo: 'objeto', angulosRectos: false }, '   ');
    expect(hab.ok && hab.figura.nombre).toBe('Habitación 4');
    expect(obj.ok && obj.figura.nombre).toBe('Objeto 2');
  });

  it('la figura nueva aparece a la derecha de lo que ya hay, sin superponerse', () => {
    const p = proyectoCon(['Living', 'ambiente'], ['Cocina', 'ambiente']);
    const r = armarFigura(p, esquinas, { tipo: 'ambiente', angulosRectos: false }, 'Baño');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const maxXExistente = Math.max(...p.ambientes.flatMap(esquinasEnPlano).map((q) => q.x));
    const minXNueva = Math.min(...esquinasEnPlano(r.figura).map((q) => q.x));
    expect(minXNueva).toBeGreaterThan(maxXExistente);
  });

  it('en un proyecto vacío arranca en el origen aunque se haya medido lejos', () => {
    const r = armarFigura(proyectoCon(), esquinas, { tipo: 'ambiente', angulosRectos: false }, 'Living');
    expect(r.ok && r.figura.ubicacion).toEqual({ x: -10, y: -5, rotacion: 0 });
  });

  it('con ángulos rectos la geometría corregida queda a 90°', () => {
    const ruido: Punto2[] = [
      { x: 0, y: 0 },
      { x: 4.03, y: 0.04 },
      { x: 3.98, y: 3.02 },
      { x: 0.02, y: 2.97 },
    ];
    const r = armarFigura(proyectoCon(), ruido, { tipo: 'ambiente', angulosRectos: true }, '');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [a, b, c] = esquinasCorregidas(r.figura);
    const prod = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    expect(prod).toBeCloseTo(0, 9);
  });

  it('un ErrorModelo vuelve como motivo, no como excepción', () => {
    const r = armarFigura(proyectoCon(), [{ x: 0, y: 0 }, { x: 1, y: 0 }], { tipo: 'ambiente', angulosRectos: false }, 'X');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/3 esquinas/);
  });
});

describe('avisoAngulos (R3.4)', () => {
  const torcida: Punto2[] = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4.6, y: 3 }, // la esquina 2 queda a unos 79°
    { x: 0, y: 3 },
  ];
  it('sin la opción no avisa nada', () => {
    expect(avisoAngulos(torcida, false)).toBeNull();
  });
  it('con la opción avisa las esquinas a más de 10° de 90°', () => {
    const aviso = avisoAngulos(torcida, true);
    expect(aviso).toMatch(/esquinas 2 \(\d+°\) y 3 \(\d+°\) no parecen rectas/);
  });
  it('un rectángulo con ruido chico no avisa', () => {
    const casi: Punto2[] = [
      { x: 0, y: 0 },
      { x: 4, y: 0.05 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ];
    expect(avisoAngulos(casi, true)).toBeNull();
  });
});

describe('sugerencias de nombre (R3.1)', () => {
  it('hay sugerencias para habitaciones y para objetos', () => {
    expect(SUGERENCIAS.ambiente).toContain('Living');
    expect(SUGERENCIAS.objeto).toContain('Placard');
  });
});

describe('sesión simulada (CLAUDE.md regla 6: probar sin celular)', () => {
  it('cada Marcar da la siguiente esquina y la última cierra el contorno', async () => {
    const s = sesionSimulada(FORMAS_SIMULADAS[0]);
    const overlay = {} as HTMLElement;
    await s.iniciar(overlay);
    const c = new CintaEncadenada();
    const resultados: string[] = [];
    for (let i = 0; i < 5; i++) {
      const m = tomarMarca(s);
      expect(m).not.toBeNull();
      resultados.push(c.marcar(m!.posicion(), m!.normal()));
    }
    expect(resultados).toEqual(['inicio', 'esquina', 'esquina', 'esquina', 'cerrado']);
    const r = contornoParaGuardar(c.puntos, c.plano, c.estaCerrado);
    expect(r.ok && area(r.esquinas)).toBeCloseTo(12, 0);
    // Se puede volver a medir: iniciar arranca de nuevo.
    await s.terminar();
    await s.iniciar(overlay);
    expect(s.marcarPunto()).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('piso, techo o pared (R1.9, T2.7)', () => {
  it('una habitación se mide en el piso por defecto; un objeto, sobre su superficie', () => {
    expect(OPCIONES_POR_DEFECTO.superficie).toBe('piso');
    expect(superficiePorDefecto('ambiente')).toBe('piso');
    expect(superficiePorDefecto('objeto')).toBe('auto');
  });

  it('piso y techo se miden en planta; pared y otra superficie, según la primera marca', () => {
    expect(modoCinta('piso')).toBe('horizontal');
    expect(modoCinta('techo')).toBe('horizontal');
    expect(modoCinta('pared')).toBe('auto');
    expect(modoCinta('auto')).toBe('auto');
  });

  it('un contorno marcado en el techo se guarda en planta, igual que el del piso', () => {
    const techo = [
      { x: 0, y: 2.6, z: 0 },
      { x: 4, y: 2.6, z: 0 },
      { x: 4, y: 2.6, z: 3 },
      { x: 0, y: 2.6, z: 3 },
    ];
    expect(contornoParaGuardar(techo, { tipo: 'horizontal' }, true)).toEqual({
      ok: true,
      esquinas: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 3 },
        { x: 0, y: 3 },
      ],
    });
  });

  it('lee el alto del techo con coma o punto; vacío es "que lo estime"', () => {
    expect(leerAltoTecho('2,60')).toEqual({ ok: true, alto: 2.6 });
    expect(leerAltoTecho(' 2.45 m ')).toEqual({ ok: true, alto: 2.45 });
    expect(leerAltoTecho('')).toEqual({ ok: true, alto: null });
    expect(leerAltoTecho('260')).toMatchObject({ ok: false });
    expect(leerAltoTecho('abc')).toMatchObject({ ok: false });
  });
});
