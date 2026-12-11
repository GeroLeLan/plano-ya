// Guardado local de proyectos en IndexedDB (T1.6, R4.1). Sin cuenta ni nube (D4, NF3).
import type { Proyecto } from '../core/model/types';
import { migrar } from './migracion';

const NOMBRE_BASE = 'plano-ya';
/** Versión del esquema de IndexedDB (stores e índices), distinta de la versión del JSON del Proyecto. */
const VERSION_BASE = 1;
const STORE = 'proyectos';

/** Resumen liviano para la lista de proyectos (T2.3). */
export interface ResumenProyecto {
  id: string;
  nombre: string;
  cantidadAmbientes: number;
}

/**
 * Guarda y lee proyectos. Recibe la `IDBFactory` por parámetro para poder
 * testearlo en Node con fake-indexeddb (CLAUDE.md, regla 6).
 */
export class AlmacenProyectos {
  private base: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly fabrica: IDBFactory = globalThis.indexedDB,
    private readonly nombreBase: string = NOMBRE_BASE,
  ) {}

  /** Crea o reemplaza el proyecto con el mismo id. */
  async guardar(proyecto: Proyecto): Promise<void> {
    // Copia vía JSON: guarda exactamente lo que se exportaría y no comparte referencias con la UI.
    const datos: unknown = JSON.parse(JSON.stringify(proyecto));
    await this.operar('readwrite', (s) => s.put(datos));
  }

  /** Devuelve el proyecto (migrado a la versión actual) o `null` si no existe. */
  async leer(id: string): Promise<Proyecto | null> {
    const datos = await this.operar<unknown>('readonly', (s) => s.get(id));
    return datos === undefined ? null : migrar(datos);
  }

  /**
   * Todos los proyectos legibles, migrados, ordenados por nombre.
   * Un registro corrupto no tumba la lista: se omite (sin borrarlo) y su id va a `ilegibles`.
   */
  async listar(): Promise<Proyecto[]> {
    return (await this.listarConErrores()).proyectos;
  }

  /** Como `listar`, pero además devuelve los ids de los registros que no se pudieron leer. */
  async listarConErrores(): Promise<{ proyectos: Proyecto[]; ilegibles: string[] }> {
    const todos = await this.operar<unknown[]>('readonly', (s) => s.getAll());
    const proyectos: Proyecto[] = [];
    const ilegibles: string[] = [];
    for (const d of todos) {
      try {
        proyectos.push(migrar(d));
      } catch {
        const id = (d as { id?: unknown } | null)?.id;
        ilegibles.push(typeof id === 'string' ? id : '?');
      }
    }
    proyectos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return { proyectos, ilegibles };
  }

  /** Resúmenes para la lista de proyectos. */
  async listarResumenes(): Promise<ResumenProyecto[]> {
    return (await this.listar()).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      cantidadAmbientes: p.ambientes.length,
    }));
  }

  /** Borra el proyecto. No falla si no existe. */
  async borrar(id: string): Promise<void> {
    await this.operar('readwrite', (s) => s.delete(id));
  }

  /** Cierra la conexión (útil en tests y al cerrar la página). */
  async cerrar(): Promise<void> {
    if (!this.base) return;
    const base = await this.base;
    base.close();
    this.base = null;
  }

  private abrir(): Promise<IDBDatabase> {
    this.base ??= new Promise<IDBDatabase>((resolver, rechazar) => {
      const pedido = this.fabrica.open(this.nombreBase, VERSION_BASE);
      pedido.onupgradeneeded = () => {
        const base = pedido.result;
        if (!base.objectStoreNames.contains(STORE)) base.createObjectStore(STORE, { keyPath: 'id' });
      };
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rechazar(pedido.error);
      pedido.onblocked = () => rechazar(new Error('La base de datos está bloqueada por otra pestaña.'));
    }).catch((e: unknown) => {
      this.base = null;
      throw e;
    });
    return this.base;
  }

  /** Corre una operación en su propia transacción y espera a que la transacción termine. */
  private async operar<T>(modo: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    const base = await this.abrir();
    return new Promise<T>((resolver, rechazar) => {
      const tx = base.transaction(STORE, modo);
      const pedido = op(tx.objectStore(STORE));
      tx.oncomplete = () => resolver(pedido.result as T);
      tx.onerror = () => rechazar(tx.error ?? pedido.error);
      tx.onabort = () => rechazar(tx.error ?? new Error('Transacción abortada.'));
    });
  }
}
