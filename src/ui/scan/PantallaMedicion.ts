// Pantalla de medición (T2.1, R1.*, R3.1, R3.4). Une la sesión AR con la cinta
// encadenada (la misma de la página de prueba) y el modelo:
//   antes → elegir habitación/objeto y ángulos rectos
//   midiendo → marcar esquinas y cerrar
//   después → ponerle nombre (o "Más tarde") y guardar en el proyecto.
// La lógica que decide qué se guarda está en flujo.ts (con tests); acá solo hay DOM.
import type { CalidadSeguimiento, Punto3 } from '../../ar/ArSession';
import { CintaEncadenada, RADIO_CIERRE } from '../../ar/webxr/cinta';
import type { ModoMedicion } from '../../ar/webxr/superficie';
import { textoTrabajo, type SuperficieTrabajo } from '../../ar/webxr/plano-virtual';
import type { Ambiente, Proyecto, Punto2 } from '../../core/model/types';
import { nombrePorDefecto } from '../../core/model/operaciones';
import { formatearM2, formatearMetros, planoAmbienteSvg } from '../../plan2d';
import { area, perimetro } from '../../core/geometry';
import { esquinasCorregidas } from '../../core/model/operaciones';
import {
  armarFigura,
  avisoAngulos,
  contornoParaGuardar,
  leerAltoTecho,
  modoCinta,
  OPCIONES_POR_DEFECTO,
  superficiePorDefecto,
  SUGERENCIAS,
  type OpcionesMedicion,
} from './flujo';
import { tomarMarca, type Marca, type SesionMedicion } from './sesion';
import './medicion.css';

export interface OpcionesPantallaMedicion {
  proyecto: Proyecto;
  sesion: SesionMedicion;
  /** true con la sesión simulada: el overlay se ve sobre fondo oscuro en vez de la cámara. */
  simulada?: boolean;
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

const cm = (m: number) => `${(m * 100).toFixed(1).replace('.', ',')} cm`;
const vibrar = (patron: number | number[]) => navigator.vibrate?.(patron);

/** Dónde se marcan las esquinas (R1.9, T2.7). */
const SUPERFICIES: ReadonlyArray<{ valor: SuperficieTrabajo; nombre: string; ayuda: string }> = [
  {
    valor: 'piso',
    nombre: 'Piso',
    ayuda: 'Lo más preciso. Apuntá al piso hasta ver el anillo y marcá cada esquina donde se junta con las paredes. Si hay un mueble encima, el anillo igual queda en el piso.',
  },
  {
    valor: 'techo',
    nombre: 'Techo',
    ayuda: 'Útil si los muebles tapan las esquinas del piso. El celu casi nunca "ve" un techo liso: la app usa un techo virtual a la altura del techo. Si sabés el alto (medido con cinta), escribilo: mide mejor. Si no, apuntá arriba unos segundos, cerca de una lámpara o moldura, hasta que lo encuentre.',
  },
  {
    valor: 'pared',
    nombre: 'Pared',
    ayuda: 'Para ventanas, puertas o cuadros. Apuntá primero a la pared hasta que la reconozca; después todo se mide sobre esa pared.',
  },
  {
    valor: 'auto',
    nombre: 'Otra superficie',
    ayuda: 'Mesas, muebles u otras superficies: se mide sobre la superficie donde toques la primera esquina.',
  },
];

const MODOS: ModoMedicion[] = ['auto', 'horizontal', '3d'];
const NOMBRE_MODO: Record<ModoMedicion, string> = {
  auto: 'automático',
  horizontal: 'piso o techo',
  '3d': '3D libre',
};

/** Monta la pantalla en `raiz`. Devuelve una función que la desmonta (y cierra la sesión AR si quedó abierta). */
export function montarMedicion(raiz: HTMLElement, o: OpcionesPantallaMedicion): () => void {
  let opciones: OpcionesMedicion = { ...OPCIONES_POR_DEFECTO };
  /** Lo escrito en "Alto del techo", tal cual, para no borrarlo si hay un error. */
  let altoTexto = '';
  const cinta = new CintaEncadenada();
  let marcas: Marca[] = [];
  let midiendo = false;
  let enEsquina = false;

  raiz.replaceChildren();
  const pantalla = h('section', { class: 'medicion' });
  raiz.append(pantalla);

  const liberarMarcas = () => {
    marcas.forEach((m) => m.liberar());
    marcas = [];
  };

  // ------------------------------------------------------------ 1. Antes de medir (R3.4)
  function pasoAntes(error = '') {
    const tipoAmbiente = h('input', { type: 'radio', name: 'tipo', value: 'ambiente', checked: opciones.tipo === 'ambiente' });
    const tipoObjeto = h('input', { type: 'radio', name: 'tipo', value: 'objeto', checked: opciones.tipo === 'objeto' });
    const rectos = h('input', { type: 'checkbox', checked: opciones.angulosRectos });
    const radiosSuperficie = SUPERFICIES.map((sup) =>
      h('input', { type: 'radio', name: 'superficie', value: sup.valor, checked: opciones.superficie === sup.valor }),
    );
    const alto = h('input', {
      type: 'text',
      inputmode: 'decimal',
      placeholder: 'ej. 2,60',
      class: 'alto',
      value: altoTexto,
    });
    const filaAlto = h('label', { class: 'fila-alto' }, 'Alto del techo (opcional): ', alto, ' m');
    const ayudaSuperficie = h('p', { class: 'ayuda' });
    const empezar = h('button', { class: 'principal' }, 'Empezar a medir');
    const cancelar = h('button', {}, 'Cancelar');

    const elegida = (): SuperficieTrabajo =>
      SUPERFICIES[radiosSuperficie.findIndex((r) => r.checked)]?.valor ?? 'piso';
    const refrescar = () => {
      const sup = elegida();
      ayudaSuperficie.textContent = SUPERFICIES.find((x) => x.valor === sup)!.ayuda;
      filaAlto.style.display = sup === 'techo' ? 'block' : 'none';
    };
    radiosSuperficie.forEach((r) => r.addEventListener('change', refrescar));
    // Al cambiar habitación/objeto se sugiere dónde medir (el usuario lo puede cambiar).
    for (const [radio, tipo] of [
      [tipoAmbiente, 'ambiente'],
      [tipoObjeto, 'objeto'],
    ] as const) {
      radio.addEventListener('change', () => {
        const sugerida = superficiePorDefecto(tipo);
        radiosSuperficie.forEach((r) => (r.checked = r.value === sugerida));
        refrescar();
      });
    }

    pantalla.replaceChildren(
      h('h2', {}, '¿Qué vas a medir?'),
      h(
        'div',
        { class: 'opciones-tipo' },
        h('label', { class: 'opcion' }, tipoAmbiente, ' Habitación'),
        h('label', { class: 'opcion' }, tipoObjeto, ' Objeto (mesa, placard…)'),
      ),
      h('h3', {}, '¿Dónde vas a marcar las esquinas?'),
      h(
        'div',
        { class: 'opciones-tipo superficies' },
        ...SUPERFICIES.map((sup, i) => h('label', { class: 'opcion' }, radiosSuperficie[i], ` ${sup.nombre}`)),
      ),
      ayudaSuperficie,
      filaAlto,
      h('label', { class: 'interruptor' }, rectos, ' Todos los ángulos son rectos'),
      h(
        'p',
        { class: 'ayuda' },
        'Si la habitación es "en escuadra", prendelo: endereza las esquinas a 90° y las paredes salen más precisas. ' +
          'No lo uses si alguna pared es torcida. Se puede cambiar después.',
      ),
      h(
        'p',
        { class: 'ayuda' },
        'Cómo medir: mové el celu despacio hasta ver el anillo. Tocá Marcar en cada esquina, en orden, ' +
          'y al final Marcar cerca de la primera (o Cerrar).',
      ),
      error && h('p', { class: 'error' }, error),
      h('div', { class: 'botones' }, cancelar, empezar),
    );
    refrescar();

    cancelar.addEventListener('click', () => o.alCancelar());
    empezar.addEventListener('click', () => {
      const superficie = elegida();
      altoTexto = alto.value;
      const leido = superficie === 'techo' ? leerAltoTecho(alto.value) : ({ ok: true, alto: null } as const);
      opciones = {
        tipo: tipoObjeto.checked ? 'objeto' : 'ambiente',
        angulosRectos: rectos.checked,
        superficie,
        altoTecho: leido.ok ? leido.alto : null,
      };
      if (!leido.ok) {
        pasoAntes(leido.motivo);
        return;
      }
      void pasoMidiendo();
    });
  }

  // ------------------------------------------------------------ 2. Midiendo (R1.1–R1.8)
  async function pasoMidiendo() {
    cinta.reiniciar();
    cinta.cambiarModo(modoCinta(opciones.superficie));
    liberarMarcas();
    // Plano virtual (R1.9): la sesión real lo usa; la simulada no tiene estos extras.
    o.sesion.superficieTrabajo?.(opciones.superficie);
    o.sesion.altoTecho?.(opciones.superficie === 'techo' ? opciones.altoTecho : null);
    const el = {
      calidad: h('b', {}, '–'),
      piso: h('span', {}, 'buscando…'),
      consejo: h('div', { class: 'consejo' }),
      aviso: h('div', { class: 'aviso' }),
      trabajo: h('div', { class: 'trabajo' }),
      tramos: h('div', {}, 'Tocá Marcar en la primera esquina.'),
      resumen: h('div', { class: 'resumen' }),
      enVivo: h('div', { class: 'en-vivo' }),
      etiqueta: h('div', { class: 'etiqueta' }),
      modo: h('button', { class: 'chico' }),
      iman: h('button', { class: 'chico' }),
      deshacer: h('button', {}, 'Deshacer'),
      marcar: h('button', { class: 'marcar' }, 'Marcar'),
      cerrar: h('button', {}, 'Cerrar'),
      terminar: h('button', { class: 'principal' }, 'Terminar'),
    };
    const que = opciones.tipo === 'objeto' ? 'objeto' : 'habitación';
    const donde = SUPERFICIES.find((x) => x.valor === opciones.superficie)!.nombre.toLowerCase();
    const overlay = h(
      'div',
      { class: `overlay${o.simulada ? ' simulado' : ''}` },
      h(
        'div',
        { class: 'panel' },
        h('div', {}, `Midiendo ${que} en: ${donde}`, opciones.angulosRectos ? ' · ángulos rectos' : '', ' · Calidad: ', el.calidad, ' · Piso: ', el.piso),
        h('div', {}, opciones.superficie === 'auto' ? el.modo : null, ' ', o.sesion.imanEsquinas && opciones.superficie !== 'pared' ? el.iman : null),
        el.trabajo,
        el.consejo,
        el.aviso,
        el.tramos,
        el.resumen,
      ),
      el.etiqueta,
      el.enVivo,
      h('div', { class: 'botones-ar' }, el.deshacer, el.marcar, el.cerrar, h('br'), el.terminar),
    );
    pantalla.replaceChildren(overlay);

    const actualizar = () => {
      o.sesion.mostrarLineas?.([cinta.polilinea()]);
      o.sesion.mostrarLineaEnVivo?.(cinta.inicioEnVivo());
      const tramos = cinta.tramos();
      el.tramos.textContent =
        cinta.puntos.length === 0
          ? 'Tocá Marcar en la primera esquina.'
          : tramos.length === 0
            ? 'Ahora tocá Marcar en la siguiente esquina.'
            : tramos.map((t, i) => `${i + 1}: ${cm(t)}`).join(' · ');
      const r = cinta.resumen();
      el.resumen.textContent = !r
        ? ''
        : r.area === null
          ? 'El contorno se cruza: tocá Deshacer y marcá las esquinas en orden.'
          : `Listo: ${formatearM2(r.area)} · perímetro ${formatearMetros(r.perimetro)}` +
            (cinta.errorCierre !== null ? ` · error de cierre ${cm(cinta.errorCierre)}` : '') +
            '. Tocá Terminar.';
      el.modo.textContent = `Medir en: ${NOMBRE_MODO[cinta.modoMedicion]}`;
      el.iman.textContent = `Imán de esquinas: ${o.sesion.imanEsquinasActivo?.() ? 'sí' : 'no'}`;
      el.cerrar.disabled = cinta.estaCerrado || cinta.puntos.length < 3;
      el.deshacer.disabled = cinta.puntos.length === 0;
      el.marcar.disabled = cinta.estaCerrado;
    };

    const mostrarEtiqueta = () => {
      const est = o.sesion.estadoReticula?.();
      if (!est || !est.centro) {
        el.etiqueta.style.display = 'none';
        enEsquina = false;
        return;
      }
      if (est.esquina && !enEsquina) vibrar(40);
      enEsquina = est.esquina;
      el.etiqueta.textContent =
        `⌀ ${Math.round(est.diametro * 100)} cm · a ${est.distancia.toFixed(1).replace('.', ',')} m` +
        (est.esquina ? ' · esquina' : '');
      el.etiqueta.classList.toggle('esquina', est.esquina);
      el.etiqueta.style.left = `${(est.centro.x + est.radio) * window.innerWidth + 8}px`;
      el.etiqueta.style.top = `${est.centro.y * window.innerHeight}px`;
      el.etiqueta.style.display = 'block';
    };

    const alCuadro = (p: Punto3 | null, calidad: CalidadSeguimiento) => {
      // Las anclas se mueven cuando ARCore corrige el mapa: la cinta las sigue (R1.6).
      if (cinta.reubicar(marcas.map((m) => m.posicion()))) actualizar();
      mostrarEtiqueta();
      el.calidad.textContent = calidad;
      el.calidad.className = calidad;
      el.piso.textContent = o.sesion.alturaPiso() === null ? 'buscando…' : 'detectado';
      const est = o.sesion.estadoTrabajo?.() ?? null;
      const falta = est && !est.listo ? textoTrabajo(est) : null;
      el.trabajo.textContent = est ? (textoTrabajo(est) ?? '') : '';
      el.consejo.textContent =
        calidad === 'buena' || falta
          ? ''
          : p
            ? 'Mové despacio y apuntá más de frente, a menos de 3 m.'
            : opciones.superficie === 'techo'
              ? 'Apuntá al techo, no tan de costado.'
              : 'Apuntá al piso y mové el celu despacio de lado a lado.';
      const desde = cinta.inicioEnVivo();
      el.enVivo.textContent =
        desde && p
          ? cinta.puntos.length >= 3 && cinta.distancia(cinta.puntos[0], p) < RADIO_CIERRE
            ? 'Tocá Marcar para cerrar'
            : cm(cinta.distancia(desde, p))
          : '';
    };

    el.marcar.addEventListener('click', () => {
      const m = tomarMarca(o.sesion);
      if (!m) {
        vibrar([60, 40, 60]);
        const est = o.sesion.estadoTrabajo?.() ?? null;
        el.consejo.textContent =
          (est && !est.listo ? textoTrabajo(est) : null) ??
          'Todavía no hay superficie donde marcar: mové el celu despacio hasta ver el anillo.';
        return;
      }
      const r = cinta.marcar(m.posicion(), m.normal());
      // Al cerrar por cercanía el toque no es una esquina nueva: no hace falta su ancla.
      if (r === 'inicio' || r === 'esquina') marcas.push(m);
      else m.liberar();
      vibrar(r === 'cerrado' ? [25, 50, 25, 50, 25] : 25);
      actualizar();
    });
    el.cerrar.addEventListener('click', () => {
      if (cinta.cerrar()) vibrar([25, 50, 25, 50, 25]);
      actualizar();
    });
    el.deshacer.addEventListener('click', () => {
      if (!cinta.estaCerrado) marcas.pop()?.liberar();
      cinta.deshacer();
      vibrar(15);
      actualizar();
    });
    el.modo.addEventListener('click', () => {
      cinta.cambiarModo(MODOS[(MODOS.indexOf(cinta.modoMedicion) + 1) % MODOS.length]);
      actualizar();
    });
    el.iman.addEventListener('click', () => {
      o.sesion.imanEsquinas?.(!o.sesion.imanEsquinasActivo?.());
      actualizar();
    });
    // Terminar también sirve si el usuario salió de la cámara con "atrás":
    // el overlay queda visible en la página y terminar() no falla sin sesión.
    el.terminar.addEventListener('click', () => void pasoDespues());

    try {
      // terminar() borra los callbacks, así que se registran en cada inicio.
      o.sesion.onReticula(alCuadro);
      o.sesion.onReinicio?.(() => {
        vibrar([200, 100, 200]);
        el.aviso.textContent =
          'Se perdió la referencia por un momento. Las marcas ancladas se reubican solas; si alguna quedó en rojo, deshacela y volvé a marcar.';
        actualizar();
      });
      midiendo = true;
      await o.sesion.iniciar(overlay);
      actualizar();
    } catch (e) {
      midiendo = false;
      pasoAntes(`No se pudo abrir la cámara: ${String(e instanceof Error ? e.message : e)}`);
    }
  }

  // ------------------------------------------------------------ 3. Después: nombre (R3.1)
  let terminando = false;
  async function pasoDespues() {
    if (terminando) return; // doble toque en Terminar
    terminando = true;
    try {
      if (midiendo) {
        midiendo = false;
        await o.sesion.terminar(); // borra las anclas
      }
    } catch {
      // Si la sesión ya se cerró sola (botón atrás) no importa: las marcas ya están en la cinta.
    } finally {
      terminando = false;
    }
    const puntos = [...cinta.puntos];
    marcas = [];
    const contorno = contornoParaGuardar(puntos, cinta.plano, cinta.estaCerrado);
    if (!contorno.ok) {
      const otra = h('button', { class: 'principal' }, 'Volver a medir');
      const cancelar = h('button', {}, 'Cancelar');
      pantalla.replaceChildren(
        h('h2', {}, 'No se pudo guardar'),
        h('p', { class: 'error' }, contorno.motivo),
        h('div', { class: 'botones' }, cancelar, otra),
      );
      otra.addEventListener('click', () => pasoAntes());
      cancelar.addEventListener('click', () => o.alCancelar());
      return;
    }
    mostrarNombre(contorno.esquinas);
  }

  function mostrarNombre(esquinas: Punto2[], error = '') {
    const porDefecto = nombrePorDefecto(o.proyecto, opciones.tipo);
    const vista = armarFigura(o.proyecto, esquinas, opciones, porDefecto);
    const input = h('input', { type: 'text', placeholder: porDefecto, maxlength: '40', autocomplete: 'off' });
    const guardar = h('button', { class: 'principal' }, 'Guardar');
    const despues = h('button', {}, 'Más tarde');
    const descartar = h('button', { class: 'peligro' }, 'Descartar');
    const chips = SUGERENCIAS[opciones.tipo].map((s) => {
      const b = h('button', { class: 'chip', type: 'button' }, s);
      b.addEventListener('click', () => {
        input.value = s;
        input.focus();
      });
      return b;
    });

    const preview = h('div', { class: 'preview' });
    let datos = '';
    if (vista.ok) {
      preview.innerHTML = planoAmbienteSvg(vista.figura, { escala: 60, margen: 30 });
      const c = esquinasCorregidas(vista.figura);
      datos = `${formatearM2(area(c))} · perímetro ${formatearMetros(perimetro(c))}`;
    }
    const aviso = avisoAngulos(esquinas, opciones.angulosRectos);

    pantalla.replaceChildren(
      h('h2', {}, '¿Le querés poner nombre?'),
      datos && h('p', { class: 'datos' }, datos),
      aviso ? h('p', { class: 'aviso-claro' }, aviso) : '',
      input,
      h('div', { class: 'chips' }, ...chips),
      error && h('p', { class: 'error' }, error),
      h('div', { class: 'botones' }, descartar, despues, guardar),
      preview,
    );

    const terminarCon = async (nombre: string) => {
      const r = armarFigura(o.proyecto, esquinas, opciones, nombre);
      if (!r.ok) {
        mostrarNombre(esquinas, r.motivo);
        return;
      }
      guardar.disabled = despues.disabled = true;
      try {
        await o.alGuardar(r.figura);
      } catch (e) {
        guardar.disabled = despues.disabled = false;
        mostrarNombre(esquinas, `No se pudo guardar: ${String(e instanceof Error ? e.message : e)}`);
      }
    };
    guardar.addEventListener('click', () => void terminarCon(input.value));
    despues.addEventListener('click', () => void terminarCon(''));
    descartar.addEventListener('click', () => {
      if (confirm('¿Descartar esta medición?')) o.alCancelar();
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') void terminarCon(input.value);
    });
  }

  pasoAntes();

  return () => {
    liberarMarcas();
    if (midiendo) void o.sesion.terminar();
    midiendo = false;
    pantalla.remove();
  };
}
