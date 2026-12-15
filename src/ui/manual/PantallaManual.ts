// Pantalla "Cargar a mano" (T2.6, R3.5): una habitación u objeto sin la cámara.
// Una sola pantalla: qué es, las medidas (rectángulo o pared por pared), el nombre
// y una vista previa que se actualiza mientras se escribe. La lógica que arma el
// contorno está en contorno.ts (con tests); acá solo hay DOM.
import type { Ambiente, Proyecto, TipoFigura } from '../../core/model/types';
import { esquinasCorregidas, nombrePorDefecto } from '../../core/model/operaciones';
import { area, perimetro } from '../../core/geometry';
import { formatearM2, formatearMetros, planoAmbienteSvg } from '../../plan2d';
import { armarFigura, SUGERENCIAS } from '../scan/flujo';
import { avisoCierre, contornoPorParedes, contornoRectangulo, leerNumero, type ResultadoManual } from './contorno';
import '../scan/medicion.css';
import './manual.css';

export interface OpcionesPantallaManual {
  proyecto: Proyecto;
  /** Recibe la figura nueva, ya con nombre y ubicación. Lo guarda quien llama. */
  alGuardar(figura: Ambiente): Promise<void> | void;
  alCancelar(): void;
}

type Hijo = Node | string | null | false | undefined;

/** Crea un elemento con atributos e hijos. El texto va como texto (sin riesgo de HTML inyectado). */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean> = {},
  ...hijos: Hijo[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false) continue;
    e.setAttribute(k, v === true ? '' : v);
  }
  for (const hijo of hijos) if (hijo) e.append(hijo);
  return e;
}

const campoMetros = (placeholder: string) =>
  h('input', { type: 'text', inputmode: 'decimal', placeholder, autocomplete: 'off', class: 'metros' });

interface FilaPared {
  largo: string;
  doblar: 'derecha' | 'izquierda';
  angulo: string;
}

const filaNueva = (): FilaPared => ({ largo: '', doblar: 'derecha', angulo: '90' });

/** Monta la pantalla en `raiz`. Devuelve una función que la desmonta. */
export function montarManual(raiz: HTMLElement, o: OpcionesPantallaManual): () => void {
  let tipo: TipoFigura = 'ambiente';
  let forma: 'rectangulo' | 'paredes' = 'rectangulo';
  let filas: FilaPared[] = [filaNueva(), filaNueva(), filaNueva(), filaNueva()];
  let guardando = false;

  const tipoAmbiente = h('input', { type: 'radio', name: 'tipo', value: 'ambiente', checked: true });
  const tipoObjeto = h('input', { type: 'radio', name: 'tipo', value: 'objeto' });
  const formaRect = h('input', { type: 'radio', name: 'forma', value: 'rectangulo', checked: true });
  const formaParedes = h('input', { type: 'radio', name: 'forma', value: 'paredes' });

  const largo = campoMetros('ej. 4,20');
  const ancho = campoMetros('ej. 3,10');
  const bloqueRect = h(
    'div',
    { class: 'rectangulo' },
    h('label', {}, 'Largo (m) ', largo),
    h('label', {}, 'Ancho (m) ', ancho),
  );

  const listaParedes = h('ol', { class: 'paredes' });
  const agregar = h('button', { type: 'button' }, '+ Agregar pared');
  const bloqueParedes = h(
    'div',
    { class: 'bloque-paredes', hidden: true },
    h(
      'p',
      { class: 'ayuda' },
      'Recorré el contorno en orden, pared por pared. Al final de cada una, decí hacia dónde doblás y el ángulo ' +
        'entre las dos paredes (90° es una esquina en escuadra; 135° un chanfle). La última pared cierra con la primera.',
    ),
    listaParedes,
    agregar,
  );

  const datos = h('p', { class: 'datos' });
  const aviso = h('p', { class: 'aviso-claro', hidden: true });
  const error = h('p', { class: 'error' });
  const preview = h('div', { class: 'preview' });
  const nombre = h('input', { type: 'text', maxlength: '40', autocomplete: 'off', class: 'nombre' });
  const chips = h('div', { class: 'chips' });
  const guardar = h('button', { class: 'principal' }, 'Guardar');
  const cancelar = h('button', {}, 'Cancelar');

  const pantalla = h(
    'section',
    { class: 'medicion manual' },
    h('h2', {}, 'Cargar a mano'),
    h(
      'div',
      { class: 'opciones-tipo' },
      h('label', { class: 'opcion' }, tipoAmbiente, ' Habitación'),
      h('label', { class: 'opcion' }, tipoObjeto, ' Objeto (mesa, placard…)'),
    ),
    h(
      'div',
      { class: 'opciones-tipo' },
      h('label', { class: 'opcion' }, formaRect, ' Rectángulo'),
      h('label', { class: 'opcion' }, formaParedes, ' Pared por pared'),
    ),
    bloqueRect,
    bloqueParedes,
    datos,
    aviso,
    preview,
    h('label', { class: 'etiqueta-nombre' }, 'Nombre'),
    nombre,
    chips,
    error,
    h('div', { class: 'botones' }, cancelar, guardar),
  );
  raiz.replaceChildren(pantalla);

  function dibujarChips() {
    nombre.placeholder = nombrePorDefecto(o.proyecto, tipo);
    chips.replaceChildren(
      ...SUGERENCIAS[tipo].map((s) => {
        const b = h('button', { class: 'chip', type: 'button' }, s);
        b.addEventListener('click', () => {
          nombre.value = s;
          nombre.focus();
        });
        return b;
      }),
    );
  }

  function dibujarParedes() {
    listaParedes.replaceChildren(
      ...filas.map((f, i) => {
        const ultima = i === filas.length - 1;
        const largoFila = campoMetros('largo (m)');
        largoFila.value = f.largo;
        largoFila.setAttribute('aria-label', `Largo de la pared ${i + 1} en metros`);
        largoFila.addEventListener('input', () => {
          f.largo = largoFila.value;
          actualizar();
        });
        const quitar = h('button', { type: 'button', class: 'chico quitar', 'aria-label': `Quitar pared ${i + 1}` }, '✕');
        quitar.disabled = filas.length <= 3;
        quitar.addEventListener('click', () => {
          filas = filas.filter((x) => x !== f);
          dibujarParedes();
          actualizar();
        });
        let giro: Node;
        if (ultima) {
          giro = h('span', { class: 'cierra' }, 'cierra con la pared 1');
        } else {
          const doblar = h(
            'select',
            { 'aria-label': `Hacia dónde doblás al final de la pared ${i + 1}` },
            h('option', { value: 'derecha', selected: f.doblar === 'derecha' }, '↱ derecha'),
            h('option', { value: 'izquierda', selected: f.doblar === 'izquierda' }, '↰ izquierda'),
          );
          doblar.addEventListener('change', () => {
            f.doblar = doblar.value === 'izquierda' ? 'izquierda' : 'derecha';
            actualizar();
          });
          const angulo = h('input', {
            type: 'text',
            inputmode: 'decimal',
            class: 'angulo',
            'aria-label': `Ángulo entre la pared ${i + 1} y la siguiente, en grados`,
          });
          angulo.value = f.angulo;
          angulo.addEventListener('input', () => {
            f.angulo = angulo.value;
            actualizar();
          });
          giro = h('span', { class: 'giro' }, 'doblo ', doblar, ' a ', angulo, '°');
        }
        return h('li', {}, h('span', { class: 'n' }, `Pared ${i + 1}`), largoFila, giro, quitar);
      }),
    );
  }

  /** null mientras falte completar algún número (no se muestra error por campos vacíos). */
  function contorno(): ResultadoManual | null {
    if (forma === 'rectangulo') {
      if (largo.value.trim() === '' || ancho.value.trim() === '') return null;
      const l = leerNumero(largo.value);
      const a = leerNumero(ancho.value);
      if (l === null || a === null) return { ok: false, motivo: 'Escribí los largos en metros, con números (ej. 3,45).' };
      return contornoRectangulo(l, a);
    }
    if (filas.some((f) => f.largo.trim() === '')) return null;
    const paredes = [];
    for (const [i, f] of filas.entries()) {
      const l = leerNumero(f.largo);
      const a = i === filas.length - 1 ? 90 : leerNumero(f.angulo);
      if (l === null) return { ok: false, motivo: `Pared ${i + 1}: escribí el largo en metros, con números (ej. 3,45).` };
      if (a === null) return { ok: false, motivo: `Pared ${i + 1}: el ángulo tiene que ser un número (ej. 90).` };
      paredes.push({ largo: l, doblar: f.doblar, angulo: a });
    }
    return contornoPorParedes(paredes);
  }

  /** Recalcula la vista previa. Devuelve la figura lista para guardar, o null. */
  function actualizar(): Ambiente | null {
    const c = contorno();
    datos.textContent = '';
    preview.replaceChildren();
    aviso.hidden = true;
    error.textContent = '';
    if (!c) {
      datos.textContent = 'Completá las medidas para ver la figura.';
      return null;
    }
    if (!c.ok) {
      error.textContent = c.motivo;
      return null;
    }
    const r = armarFigura(o.proyecto, c.esquinas, { tipo, angulosRectos: c.angulosRectos }, nombre.value);
    if (!r.ok) {
      error.textContent = r.motivo;
      return null;
    }
    const corregidas = esquinasCorregidas(r.figura);
    datos.textContent = `${formatearM2(area(corregidas))} · perímetro ${formatearMetros(perimetro(corregidas))}`;
    preview.innerHTML = planoAmbienteSvg(r.figura, { escala: 60, margen: 30 });
    const texto = avisoCierre(c.cierre);
    if (texto) {
      aviso.textContent = texto;
      aviso.hidden = false;
    }
    return r.figura;
  }

  const alCambiarTipo = () => {
    tipo = tipoObjeto.checked ? 'objeto' : 'ambiente';
    dibujarChips();
    actualizar();
  };
  tipoAmbiente.addEventListener('change', alCambiarTipo);
  tipoObjeto.addEventListener('change', alCambiarTipo);
  const alCambiarForma = () => {
    forma = formaParedes.checked ? 'paredes' : 'rectangulo';
    bloqueRect.hidden = forma !== 'rectangulo';
    bloqueParedes.hidden = forma !== 'paredes';
    actualizar();
  };
  formaRect.addEventListener('change', alCambiarForma);
  formaParedes.addEventListener('change', alCambiarForma);
  largo.addEventListener('input', () => actualizar());
  ancho.addEventListener('input', () => actualizar());
  agregar.addEventListener('click', () => {
    filas = [...filas, filaNueva()];
    dibujarParedes();
    actualizar();
  });

  async function alGuardar() {
    if (guardando) return;
    const figura = actualizar();
    if (!figura) {
      if (!error.textContent) error.textContent = 'Faltan medidas: completá todos los largos.';
      return;
    }
    guardando = true;
    guardar.disabled = true;
    try {
      await o.alGuardar(figura); // quien llama navega y desmonta la pantalla
    } catch (e) {
      error.textContent = `No se pudo guardar: ${String(e instanceof Error ? e.message : e)}`;
      guardando = false;
      guardar.disabled = false;
    }
  }
  guardar.addEventListener('click', () => void alGuardar());
  nombre.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') void alGuardar();
  });
  cancelar.addEventListener('click', () => o.alCancelar());

  dibujarChips();
  dibujarParedes();
  actualizar();

  return () => pantalla.remove();
}
