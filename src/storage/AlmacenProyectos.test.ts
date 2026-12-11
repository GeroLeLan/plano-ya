// Tests de guardado con fake-indexeddb, sin celular (T1.6, R4.1, CLAUDE.md regla 6).
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Proyecto } from '../core/model/types';
import { AlmacenProyectos } from './AlmacenProyectos';

const proyecto = (id: string, nombre: string, ambientes = 1): Proyecto => ({
  id,
  nombre,
  version: 1,
  ambientes: Array.from({ length: ambientes }, (_, i) => ({
    id: `${id}-a${i}`,
    nombre: `Ambiente ${i}`,
    esquinas: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 2.5 }, { x: 0, y: 2.5 }],
    alto: 2.5,
    correcciones: [],
    ubicacion: { x: i * 4, y: 0, rotacion: 0 },
  })),
});

describe('R4.1 AlmacenProyectos', () => {
  let fabrica: IDBFactory;
  let almacen: AlmacenProyectos;

  beforeEach(() => {
    fabrica = new IDBFactory(); // base vacía por test
    almacen = new AlmacenProyectos(fabrica);
  });
  afterEach(() => almacen.cerrar());

  it('guarda y reabre un proyecto', async () => {
    const p = proyecto('p1', 'Depto', 2);
    await almacen.guardar(p);
    expect(await almacen.leer('p1')).toEqual(p);
  });

  it('sigue ahí al reabrir la base (otra sesión de la página)', async () => {
    await almacen.guardar(proyecto('p1', 'Depto'));
    await almacen.cerrar();
    const otra = new AlmacenProyectos(fabrica);
    expect((await otra.leer('p1'))?.nombre).toBe('Depto');
    await otra.cerrar();
  });

  it('leer un id que no existe devuelve null', async () => {
    expect(await almacen.leer('nada')).toBeNull();
  });

  it('guardar con el mismo id reemplaza', async () => {
    await almacen.guardar(proyecto('p1', 'Viejo'));
    await almacen.guardar(proyecto('p1', 'Nuevo'));
    const todos = await almacen.listar();
    expect(todos.map((p) => p.nombre)).toEqual(['Nuevo']);
  });

  it('lo guardado no comparte referencias con el objeto de la UI', async () => {
    const p = proyecto('p1', 'Depto');
    await almacen.guardar(p);
    p.nombre = 'Cambiado sin guardar';
    expect((await almacen.leer('p1'))?.nombre).toBe('Depto');
  });

  it('lista ordenado por nombre y arma resúmenes', async () => {
    await almacen.guardar(proyecto('p1', 'Casa', 3));
    await almacen.guardar(proyecto('p2', 'Ático', 1));
    expect((await almacen.listar()).map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(await almacen.listarResumenes()).toEqual([
      { id: 'p2', nombre: 'Ático', cantidadAmbientes: 1 },
      { id: 'p1', nombre: 'Casa', cantidadAmbientes: 3 },
    ]);
  });

  it('borra un proyecto, y borrar uno inexistente no falla', async () => {
    await almacen.guardar(proyecto('p1', 'Depto'));
    await almacen.borrar('p1');
    await almacen.borrar('p1');
    expect(await almacen.leer('p1')).toBeNull();
  });

  it('un registro corrupto no rompe la lista y se informa', async () => {
    await almacen.guardar(proyecto('p1', 'Bueno'));
    // Simulamos un registro que esta app no entiende (escrito por una versión futura).
    await almacen.guardar({ ...proyecto('p2', 'Futuro'), version: 99 } as unknown as Proyecto);
    const r = await almacen.listarConErrores();
    expect(r.proyectos.map((p) => p.id)).toEqual(['p1']);
    expect(r.ilegibles).toEqual(['p2']);
    await expect(almacen.leer('p2')).rejects.toThrow(/más nueva/);
  });
});
