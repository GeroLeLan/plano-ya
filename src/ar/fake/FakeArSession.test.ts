// Tests de T1.3: FakeArSession cumple el contrato ArSession sin celular.
import { describe, expect, it } from 'vitest';
import type { ArSession, CalidadSeguimiento, Punto3 } from '../ArSession';
import { FakeArSession, cuadrosDeEsquinas } from './index';

// En Vitest corremos en 'node': no hay DOM, alcanza con un objeto cualquiera.
const overlay = {} as HTMLElement;

function grabar(sesion: ArSession) {
  const vistos: Array<[Punto3 | null, CalidadSeguimiento]> = [];
  sesion.onReticula((p, c) => vistos.push([p, c]));
  return vistos;
}

describe('FakeArSession: soporte (R4.4)', () => {
  it('por defecto dice que está soportada', async () => {
    expect(await new FakeArSession({ cuadros: [] }).soportado()).toBe(true);
  });

  it('puede simular un navegador sin soporte, y entonces iniciar falla', async () => {
    const s = new FakeArSession({ cuadros: [], soportado: false });
    expect(await s.soportado()).toBe(false);
    await expect(s.iniciar(overlay)).rejects.toThrow();
  });

  it('se puede usar donde se pide un ArSession', () => {
    const s: ArSession = new FakeArSession({ cuadros: [] });
    expect(s).toBeDefined();
  });
});

describe('FakeArSession: ciclo de vida (R1.1)', () => {
  it('guarda el overlay al iniciar y lo suelta al terminar', async () => {
    const s = new FakeArSession({ cuadros: [] });
    await s.iniciar(overlay);
    expect(s.iniciada).toBe(true);
    expect(s.overlay).toBe(overlay);
    await s.terminar();
    expect(s.iniciada).toBe(false);
    expect(s.overlay).toBeNull();
  });

  it('no deja iniciar dos veces', async () => {
    const s = new FakeArSession({ cuadros: [] });
    await s.iniciar(overlay);
    await expect(s.iniciar(overlay)).rejects.toThrow();
  });

  it('no emite cuadros antes de iniciar', () => {
    const s = new FakeArSession({ cuadros: cuadrosDeEsquinas([[0, 0]]) });
    const vistos = grabar(s);
    expect(s.avanzar()).toBe(false);
    expect(vistos).toEqual([]);
    expect(s.marcarPunto()).toBeNull();
  });

  it('después de terminar no emite más ni devuelve puntos', async () => {
    const s = new FakeArSession({ cuadros: cuadrosDeEsquinas([[0, 0], [1, 0]]) });
    const vistos = grabar(s);
    await s.iniciar(overlay);
    s.avanzar();
    await s.terminar();
    expect(s.avanzar()).toBe(false);
    expect(s.marcarPunto()).toBeNull();
    expect(s.alturaPiso()).toBeNull();
    expect(vistos).toHaveLength(1);
  });
});

describe('FakeArSession: retícula y marcar puntos (R1.2)', () => {
  it('reproduce los cuadros en orden y marcarPunto devuelve el actual', async () => {
    const s = new FakeArSession({ cuadros: cuadrosDeEsquinas([[0, 0], [4, 0], [4, 3], [0, 3]]) });
    const vistos = grabar(s);
    await s.iniciar(overlay);

    const marcados: Array<Punto3 | null> = [];
    while (s.avanzar()) marcados.push(s.marcarPunto());

    expect(marcados).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 4, y: 0, z: 0 },
      { x: 4, y: 0, z: 3 },
      { x: 0, y: 0, z: 3 },
    ]);
    expect(vistos.map(([p]) => p)).toEqual(marcados);
    expect(s.restantes).toBe(0);
  });

  it('marcarPunto devuelve null antes del primer cuadro y cuando no hay superficie', async () => {
    const s = new FakeArSession({ cuadros: [{ punto: null }] });
    await s.iniciar(overlay);
    expect(s.marcarPunto()).toBeNull();
    s.avanzar();
    expect(s.marcarPunto()).toBeNull();
  });

  it('avisa a todos los callbacks registrados', async () => {
    const s = new FakeArSession({ cuadros: cuadrosDeEsquinas([[1, 2]]) });
    const a = grabar(s);
    const b = grabar(s);
    await s.iniciar(overlay);
    s.avanzar();
    expect(a).toEqual(b);
    expect(a).toHaveLength(1);
  });

  it('reproducirTodo emite todos los cuadros', async () => {
    const s = new FakeArSession({ cuadros: cuadrosDeEsquinas([[0, 0], [1, 0], [1, 1]]) });
    const vistos = grabar(s);
    await s.iniciar(overlay);
    expect(s.reproducirTodo()).toBe(3);
    expect(vistos).toHaveLength(3);
  });

  it('los puntos que entrega son copias: modificarlos no cambia la simulación', async () => {
    const cuadros = cuadrosDeEsquinas([[1, 1]]);
    const s = new FakeArSession({ cuadros });
    s.onReticula((p) => {
      if (p) p.x = 99;
    });
    await s.iniciar(overlay);
    s.avanzar();
    const p = s.marcarPunto()!;
    p.x = 42;
    cuadros[0].punto!.x = 7;
    expect(s.marcarPunto()).toEqual({ x: 1, y: 0, z: 1 });
  });

  it('se puede reiniciar y repetir la secuencia', async () => {
    const s = new FakeArSession({ cuadros: cuadrosDeEsquinas([[0, 0], [1, 0]]) });
    await s.iniciar(overlay);
    s.reproducirTodo();
    await s.terminar();
    await s.iniciar(overlay);
    expect(s.restantes).toBe(2);
    expect(s.avanzar()).toBe(true);
    expect(s.marcarPunto()).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('FakeArSession: calidad de seguimiento (R1.4)', () => {
  it('usa "buena" por defecto y respeta la calidad de cada cuadro', async () => {
    const s = new FakeArSession({
      cuadros: [
        { punto: { x: 0, y: 0, z: 0 } },
        { punto: null, calidad: 'mala' },
      ],
    });
    const vistos = grabar(s);
    await s.iniciar(overlay);
    s.reproducirTodo();
    expect(vistos).toEqual([
      [{ x: 0, y: 0, z: 0 }, 'buena'],
      [null, 'mala'],
    ]);
  });
});

describe('FakeArSession: altura del piso (R1.2)', () => {
  it('es null hasta el primer cuadro con superficie, después la y de ese punto', async () => {
    const s = new FakeArSession({
      cuadros: [{ punto: null }, ...cuadrosDeEsquinas([[0, 0]], -1.4), ...cuadrosDeEsquinas([[1, 0]], -1.2)],
    });
    await s.iniciar(overlay);
    expect(s.alturaPiso()).toBeNull();
    s.avanzar();
    expect(s.alturaPiso()).toBeNull();
    s.avanzar();
    expect(s.alturaPiso()).toBe(-1.4);
    s.avanzar();
    expect(s.alturaPiso()).toBe(-1.4);
  });

  it('respeta una altura configurada', async () => {
    const s = new FakeArSession({ cuadros: cuadrosDeEsquinas([[0, 0]], 0.3), alturaPiso: -1.5 });
    await s.iniciar(overlay);
    s.avanzar();
    expect(s.alturaPiso()).toBe(-1.5);
  });
});
