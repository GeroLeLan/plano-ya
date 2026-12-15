// Registro de anclas con cuadros falsos (T1.7, R1.6).
import { describe, expect, it } from 'vitest';
import { RegistroAnclas, matrizDe } from './anclas';
import { MundoAnclas, TransformacionFalsa, cuadro, esperar, poseVisor } from './fakes-xr.test-utils';
import { normalDe } from './piso';

const ESPACIO = {};
const p = (x: number, y: number, z: number) => ({ x, y, z });
const NEUTRA = { x: 0, y: 0, z: 0, w: 1 };

function armar() {
  const mundo = new MundoAnclas();
  const registro = new RegistroAnclas(TransformacionFalsa);
  const tick = () => registro.procesar(cuadro(poseVisor(), null, { anclas: mundo }), ESPACIO);
  return { mundo, registro, tick };
}

describe('RegistroAnclas (R1.6)', () => {
  it('pide el ancla en el cuadro siguiente y la marca sigue al ancla cuando ARCore corrige el mapa', async () => {
    const { mundo, registro, tick } = armar();
    const m = registro.pedir(p(1, 0, 2), NEUTRA);
    expect(m.estado()).toBe('pendiente');
    tick();
    await esperar();
    expect(m.estado()).toBe('anclada');
    expect(mundo.posiciones[0]).toEqual(p(1, 0, 2));

    mundo.mover(0, p(1.03, 0, 1.98)); // ARCore corrigió la deriva
    expect(tick()).toBe(true);
    expect(m.posicion()).toEqual(p(1.03, 0, 1.98));
    expect(tick()).toBe(false); // sin cambios
  });

  it('sin soporte de anclas la marca queda fija', () => {
    const registro = new RegistroAnclas(null);
    const m = registro.pedir(p(1, 0, 2), NEUTRA);
    registro.procesar(cuadro(poseVisor(), null), ESPACIO);
    expect(m.estado()).toBe('fija');
    expect(m.posicion()).toEqual(p(1, 0, 2));
  });

  it('si crear el ancla falla, queda fija', async () => {
    const { mundo, registro, tick } = armar();
    mundo.fallar = true;
    const m = registro.pedir(p(0, 0, 0), NEUTRA);
    tick();
    await esperar();
    expect(m.estado()).toBe('fija');
  });

  it('si ARCore deja de seguir el ancla, queda perdida en la última posición', async () => {
    const { mundo, registro, tick } = armar();
    const m = registro.pedir(p(0, 0, 0), NEUTRA);
    tick();
    await esperar();
    mundo.mover(0, p(5, 5, 5));
    mundo.perdidas.add(0);
    tick();
    expect(m.estado()).toBe('perdida');
    expect(m.posicion()).toEqual(p(0, 0, 0));
  });

  it('liberar borra el ancla, también si llega después de liberar', async () => {
    const { mundo, registro, tick } = armar();
    const a = registro.pedir(p(0, 0, 0), NEUTRA);
    const b = registro.pedir(p(1, 0, 0), NEUTRA);
    tick();
    b.liberar(); // antes de que llegue el ancla
    await esperar();
    expect(mundo.borradas).toEqual([1]);
    a.liberar();
    expect(mundo.borradas).toEqual([1, 0]);
    expect(registro.activas()).toHaveLength(0);
  });

  it('un reinicio de referencia deja dudosas solo las marcas sin ancla', async () => {
    const { registro, tick } = armar();
    const anclada = registro.pedir(p(0, 0, 0), NEUTRA);
    tick();
    await esperar();
    const pendiente = registro.pedir(p(1, 0, 0), NEUTRA);
    registro.avisarReinicio();
    expect(anclada.dudosa()).toBe(false);
    expect(pendiente.dudosa()).toBe(true);
  });

  it('la normal sale de la orientación; sin orientación (punto suelto) es null', () => {
    const registro = new RegistroAnclas(null);
    const s = Math.SQRT1_2;
    const pared = registro.pedir(p(0, 0, 0), { x: s, y: 0, z: 0, w: s }); // 90° en X
    expect(pared.normal()!.z).toBeCloseTo(1, 9);
    expect(registro.pedir(p(0, 0, 0), null).normal()).toBeNull();
  });
});

describe('matrizDe', () => {
  it('pone la posición en la última columna y el eje Y es la normal', () => {
    const q = { x: 0.2, y: 0.1, z: -0.3, w: 0.927 };
    const m = matrizDe(p(1, 2, 3), q);
    expect([m[12], m[13], m[14], m[15]]).toEqual([1, 2, 3, 1]);
    const n = normalDe(q);
    expect(m[4]).toBeCloseTo(n.x, 6);
    expect(m[5]).toBeCloseTo(n.y, 6);
    expect(m[6]).toBeCloseTo(n.z, 6);
  });
});
