// Tests de formato y migración (T1.6, R4.1).
import { describe, expect, it } from 'vitest';
import type { Proyecto } from '../core/model/types';
import { ErrorDeFormato, VERSION_ACTUAL, aJson, desdeJson, migrar, type Migracion } from './migracion';

const proyecto = (): Proyecto => ({
  id: 'p1',
  nombre: 'Depto',
  version: 1,
  ambientes: [
    {
      id: 'a1',
      nombre: 'Living',
      esquinas: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }],
      alto: 2.6,
      correcciones: [{ lado: 0, largoMedido: 3.98, largoCorregido: 4 }],
      ubicacion: { x: 0, y: 0, rotacion: 0 },
    },
  ],
});

describe('R4.1 JSON versionado', () => {
  it('ida y vuelta por JSON conserva el proyecto', () => {
    const p = proyecto();
    expect(desdeJson(aJson(p))).toEqual(p);
  });

  it('el JSON lleva la versión actual', () => {
    expect(JSON.parse(aJson(proyecto())).version).toBe(VERSION_ACTUAL);
  });

  it('rechaza JSON roto', () => {
    expect(() => desdeJson('{no')).toThrow(ErrorDeFormato);
  });
});

describe('R4.1 migración', () => {
  it('un proyecto de la versión actual pasa igual', () => {
    expect(migrar(proyecto())).toEqual(proyecto());
  });

  it('aplica las migraciones en cadena hasta la versión actual', () => {
    // Simulamos una app en versión 3 leyendo un proyecto viejo de versión 1.
    const v1aV2: Migracion = (d) => ({ ...d, version: 2, nombre: `${String(d.nombre)} (v2)` });
    const v2aV3: Migracion = (d) => ({ ...d, version: 3, nombre: `${String(d.nombre)} (v3)` });
    const r = migrar(proyecto(), { 1: v1aV2, 2: v2aV3 }, 3) as unknown as { version: number; nombre: string };
    expect(r.version).toBe(3);
    expect(r.nombre).toBe('Depto (v2) (v3)');
  });

  it('falla claro si falta una migración', () => {
    expect(() => migrar(proyecto(), {}, 2)).toThrow(/Falta la migración desde la versión 1/);
  });

  it('falla si una migración no sube la versión', () => {
    expect(() => migrar(proyecto(), { 1: (d) => d }, 2)).toThrow(ErrorDeFormato);
  });

  it('rechaza proyectos de una versión más nueva que la app', () => {
    expect(() => migrar({ ...proyecto(), version: 99 })).toThrow(/más nueva/);
  });

  it.each([
    ['sin versión', { id: 'p', nombre: 'x', ambientes: [] }],
    ['versión no entera', { id: 'p', nombre: 'x', version: 1.5, ambientes: [] }],
    ['no es objeto', 'hola'],
    ['null', null],
  ])('rechaza datos inválidos: %s', (_n, datos) => {
    expect(() => migrar(datos)).toThrow(ErrorDeFormato);
  });
});

describe('R4.1 validación de forma', () => {
  const romper = (f: (p: any) => void) => {
    const p: any = proyecto();
    f(p);
    return p;
  };

  it.each([
    ['sin id', (p: any) => delete p.id],
    ['sin ambientes', (p: any) => delete p.ambientes],
    ['esquina con NaN', (p: any) => (p.ambientes[0].esquinas[0].x = NaN)],
    ['sin alto', (p: any) => delete p.ambientes[0].alto],
    ['corrección incompleta', (p: any) => delete p.ambientes[0].correcciones[0].lado],
    ['sin ubicación', (p: any) => delete p.ambientes[0].ubicacion],
  ])('rechaza %s', (_n, f) => {
    expect(() => migrar(romper(f))).toThrow(ErrorDeFormato);
  });
});
