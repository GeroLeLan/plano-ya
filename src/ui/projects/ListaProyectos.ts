// Lista de proyectos (T2.3, R2.1, R4.1): los guardados en el celu y "Nuevo proyecto".
import { crearProyecto, ErrorModelo, superficieTotal } from '../../core/model/operaciones';
import type { Proyecto } from '../../core/model/types';
import { formatearM2 } from '../../plan2d';
import './proyectos.css';

export interface OpcionesLista {
  /** Proyectos guardados (ya leídos del almacén). */
  proyectos: Proyecto[];
  /** Aviso arriba de la lista (p. ej. que este equipo no puede medir, R4.4). */
  aviso?: string;
  abrir(id: string): void;
  /** Guarda un proyecto recién creado y lo abre. */
  crear(proyecto: Proyecto): Promise<void>;
}

export function montarLista(raiz: HTMLElement, o: OpcionesLista): () => void {
  const pantalla = document.createElement('section');
  pantalla.className = 'lista-proyectos';

  const titulo = document.createElement('h1');
  titulo.textContent = 'Plano Ya';
  pantalla.append(titulo);

  if (o.aviso) {
    const aviso = document.createElement('p');
    aviso.className = 'aviso-claro';
    aviso.textContent = o.aviso;
    pantalla.append(aviso);
  }

  const form = document.createElement('form');
  form.className = 'nuevo';
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Nombre del proyecto (ej.: Mi depto)';
  input.maxLength = 40;
  const crear = document.createElement('button');
  crear.className = 'principal';
  crear.textContent = 'Nuevo proyecto';
  const error = document.createElement('p');
  error.className = 'error';
  form.append(input, crear, error);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    try {
      const nombre = input.value.trim() === '' ? `Proyecto ${o.proyectos.length + 1}` : input.value;
      crear.disabled = true;
      void o.crear(crearProyecto(nombre)).catch((e: unknown) => {
        crear.disabled = false;
        error.textContent = `No se pudo guardar: ${String(e instanceof Error ? e.message : e)}`;
      });
    } catch (e) {
      crear.disabled = false;
      if (e instanceof ErrorModelo) error.textContent = e.message;
      else throw e;
    }
  });
  pantalla.append(form);

  const lista = document.createElement('ul');
  lista.className = 'proyectos';
  for (const p of o.proyectos) {
    const li = document.createElement('li');
    const nombre = document.createElement('b');
    nombre.textContent = p.nombre;
    const detalle = document.createElement('span');
    const n = p.ambientes.length;
    detalle.textContent = ` · ${n} ${n === 1 ? 'figura' : 'figuras'} · ${formatearM2(superficieTotal(p))}`;
    li.append(nombre, detalle);
    li.addEventListener('click', () => o.abrir(p.id));
    lista.append(li);
  }
  if (o.proyectos.length === 0) {
    const vacio = document.createElement('p');
    vacio.className = 'ayuda';
    vacio.textContent = 'Todavía no hay proyectos. Creá uno (por ejemplo "Mi depto") y adentro medí cada habitación.';
    pantalla.append(vacio);
  }
  pantalla.append(lista);

  raiz.replaceChildren(pantalla);
  return () => pantalla.remove();
}
