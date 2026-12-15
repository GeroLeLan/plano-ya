// Vista "Plano" de un proyecto (T2.3, R2.2, R2.3, R3.4): las figuras medidas en
// un plano común para acomodarlas con el dedo.
// - Un dedo arrastra la figura tocada; dos dedos la giran (libre, se pega a 15°).
// - ↺ ↻ giran de a 90°. Al soltar actúa el imán entre paredes y se guarda.
// La lógica está en plano.ts y src/core/plano (con tests); acá solo hay DOM y gestos.
import { superficieTotal, esquinasCorregidas } from '../../core/model/operaciones';
import type { Ambiente, Proyecto, Punto2 } from '../../core/model/types';
import { area } from '../../core/geometry';
import { figuraEnPunto } from '../../core/plano';
import { formatearM2, planoProyectoSvg } from '../../plan2d';
import {
  borrar,
  cambiarRectos,
  conFigura,
  ESCALA_SVG,
  figuraArrastrada,
  girar90,
  giroDedos,
  origenDelDibujo,
  renombrar,
  soltar,
  svgAPlano,
} from './plano';
import './proyectos.css';

export interface OpcionesPantallaPlano {
  proyecto: Proyecto;
  /** Guarda el proyecto (IndexedDB). Se llama al soltar una figura y en cada cambio. */
  guardar(proyecto: Proyecto): Promise<void>;
  /** Abre la pantalla de medición para sumar una figura. null si este equipo no puede medir. */
  alMedir: (() => void) | null;
  /** Por qué no se puede medir acá (iPhone, compu), para mostrarlo (R4.4). */
  motivoSinMedir?: string;
  /** Abre "Cargar a mano" (T2.6, R3.5): está aunque el equipo no pueda medir. */
  alCargarAMano?: () => void;
  alVolver(): void;
}

/** Tocar a menos de esto (m) del borde de una figura también la agarra (dedos gordos). */
const TOLERANCIA_TOQUE = 0.15;
/** Menos de esto (px de pantalla) no cuenta como arrastre: es un toque para seleccionar. */
const UMBRAL_ARRASTRE = 6;
/** Menos de esto (radianes) con dos dedos tampoco cuenta como giro. */
const UMBRAL_GIRO = (2 * Math.PI) / 180;

function boton(texto: string, clase = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = texto;
  if (clase) b.className = clase;
  return b;
}

function div(clase: string, texto = ''): HTMLDivElement {
  const d = document.createElement('div');
  d.className = clase;
  d.textContent = texto;
  return d;
}

interface Arrastre {
  id: string;
  inicial: Ambiente;
  /** Dedos al empezar este tramo del gesto (px de pantalla). */
  dedos0: Map<number, Punto2>;
  movido: boolean;
}

/** Monta la vista en `raiz`. Devuelve una función que la desmonta. */
export function montarPlano(raiz: HTMLElement, o: OpcionesPantallaPlano): () => void {
  let proyecto = o.proyecto;
  let seleccionada: string | null = null;
  let arrastre: Arrastre | null = null;
  const dedos = new Map<number, Punto2>();

  // Encuadre: zoom fijo durante un gesto, así lo que no se toca no "salta".
  let zoom = 1;
  let desplazamiento: Punto2 = { x: 0, y: 0 };
  let origen: Punto2 = { x: 0, y: 0 };

  const pantalla = div('proyecto');
  const titulo = document.createElement('h2');
  const total = div('total');
  const volver = boton('← Proyectos', 'chico');
  const lienzo = div('lienzo');
  const dibujo = div('dibujo');
  lienzo.append(dibujo);
  const vacio = div('vacio', 'Todavía no mediste nada en este proyecto. Tocá "Medir" o "Cargar a mano" para empezar.');
  const mensaje = div('mensaje');
  const herramientas = div('herramientas');
  const lista = document.createElement('ul');
  lista.className = 'figuras';
  const medir = boton('+ Medir habitación u objeto', 'principal medir');
  const aMano = boton('✎ Cargar a mano', 'medir');
  const ayuda = div(
    'ayuda',
    'Tocá una figura para elegirla. Arrastrala con un dedo; girala con dos dedos o con ↺ ↻. ' +
      'Si una pared queda cerca de otra, se pegan solas (imán).',
  );
  pantalla.append(volver, titulo, total, lienzo, vacio, mensaje, herramientas, medir, ...(o.alCargarAMano ? [aMano] : []), ayuda, lista);
  raiz.replaceChildren(pantalla);

  volver.addEventListener('click', () => o.alVolver());
  if (o.alCargarAMano) {
    const alCargarAMano = o.alCargarAMano;
    aMano.addEventListener('click', () => alCargarAMano());
  }
  if (o.alMedir) {
    const alMedir = o.alMedir;
    medir.addEventListener('click', () => alMedir());
  } else {
    medir.disabled = true;
    ayuda.textContent = o.motivoSinMedir
      ? `${o.motivoSinMedir} Podés cargar las medidas a mano.`
      : 'Este equipo no puede medir con la cámara, pero podés cargar medidas a mano y acomodar lo que ya mediste.';
  }

  let ultimoMensaje = 0;
  function avisar(texto: string, error = false) {
    mensaje.textContent = texto;
    mensaje.classList.toggle('error', error);
    const este = ++ultimoMensaje;
    if (texto && !error) setTimeout(() => este === ultimoMensaje && (mensaje.textContent = ''), 4000);
  }

  async function persistir() {
    try {
      await o.guardar(proyecto);
    } catch (e) {
      avisar(`No se pudo guardar: ${String(e instanceof Error ? e.message : e)}`, true);
    }
  }

  /** Dibuja el plano. `encuadrar` recalcula el zoom para que entre todo; si no, mantiene el lugar de las cosas. */
  function dibujar(encuadrar: boolean) {
    titulo.textContent = proyecto.nombre;
    total.textContent = `Total: ${formatearM2(superficieTotal(proyecto))}`;
    const hay = proyecto.ambientes.length > 0;
    lienzo.style.display = hay ? '' : 'none';
    vacio.style.display = hay ? 'none' : '';

    dibujo.innerHTML = planoProyectoSvg(proyecto, { seleccionada: seleccionada ?? undefined });
    const svg = dibujo.querySelector('svg')!;
    const ancho = Number(svg.getAttribute('width'));
    const alto = Number(svg.getAttribute('height'));
    const nuevoOrigen = origenDelDibujo(proyecto);
    if (encuadrar || !hay) {
      const disponibleX = lienzo.clientWidth || 320;
      const disponibleY = lienzo.clientHeight || 400;
      zoom = Math.min(disponibleX / ancho, disponibleY / alto, 1.5);
      desplazamiento = { x: (disponibleX - ancho * zoom) / 2, y: (disponibleY - alto * zoom) / 2 };
    } else {
      // El dibujo arranca en el mínimo de todas las figuras: si ese mínimo cambió,
      // se corre el SVG lo mismo para que el resto quede quieto en la pantalla.
      desplazamiento = {
        x: desplazamiento.x + (nuevoOrigen.x - origen.x) * ESCALA_SVG * zoom,
        y: desplazamiento.y + (nuevoOrigen.y - origen.y) * ESCALA_SVG * zoom,
      };
    }
    origen = nuevoOrigen;
    svg.style.width = `${ancho * zoom}px`;
    svg.style.height = `${alto * zoom}px`;
    dibujo.style.transform = `translate(${desplazamiento.x}px, ${desplazamiento.y}px)`;
  }

  function dibujarHerramientas() {
    herramientas.replaceChildren();
    const f = proyecto.ambientes.find((a) => a.id === seleccionada);
    if (!f) return;
    const nombre = div('nombre-sel', `${f.nombre} · ${formatearM2(area(esquinasCorregidas(f)))}${f.tipo === 'objeto' ? ' (objeto, no suma)' : ''}`);
    const izq = boton('↺', 'giro');
    const der = boton('↻', 'giro');
    const rectosLabel = document.createElement('label');
    rectosLabel.className = 'interruptor';
    const rectos = document.createElement('input');
    rectos.type = 'checkbox';
    rectos.checked = f.angulosRectos ?? false;
    rectosLabel.append(rectos, ' Ángulos rectos');
    const renombrarB = boton('Renombrar', 'chico');
    const borrarB = boton('Borrar', 'chico peligro');
    herramientas.append(nombre, izq, der, rectosLabel, renombrarB, borrarB);

    const girar = (sentido: 1 | -1) => {
      const r = girar90(proyecto, f.id, sentido);
      proyecto = r.proyecto;
      if (r.pegado) avisarPegado(r.pegado.con);
      refrescar(false);
      void persistir();
    };
    izq.addEventListener('click', () => girar(-1));
    der.addEventListener('click', () => girar(1));
    rectos.addEventListener('change', () => {
      const r = cambiarRectos(proyecto, f.id, rectos.checked);
      if (!r.ok) {
        rectos.checked = !rectos.checked;
        avisar(`No se pudo cambiar: ${r.motivo}`, true);
        return;
      }
      proyecto = r.proyecto;
      refrescar(false);
      void persistir();
    });
    renombrarB.addEventListener('click', () => {
      const nuevo = prompt('Nombre', f.nombre);
      if (nuevo === null) return;
      const r = renombrar(proyecto, f.id, nuevo);
      if (!r.ok) return avisar(r.motivo, true);
      proyecto = r.proyecto;
      refrescar(false);
      void persistir();
    });
    borrarB.addEventListener('click', () => {
      if (!confirm(`¿Borrar "${f.nombre}"? No se puede deshacer.`)) return;
      proyecto = borrar(proyecto, f.id);
      seleccionada = null;
      refrescar(true);
      void persistir();
    });
  }

  function dibujarLista() {
    lista.replaceChildren(
      ...proyecto.ambientes.map((a) => {
        const li = document.createElement('li');
        li.textContent = `${a.nombre} · ${formatearM2(area(esquinasCorregidas(a)))}${a.tipo === 'objeto' ? ' · objeto' : ''}`;
        li.classList.toggle('sel', a.id === seleccionada);
        li.addEventListener('click', () => {
          seleccionada = a.id === seleccionada ? null : a.id;
          refrescar(false);
        });
        return li;
      }),
    );
  }

  function refrescar(encuadrar: boolean) {
    dibujar(encuadrar);
    dibujarHerramientas();
    dibujarLista();
  }

  function avisarPegado(con: string) {
    const otra = proyecto.ambientes.find((a) => a.id === con);
    navigator.vibrate?.(30);
    avisar(`Pegada a ${otra?.nombre ?? 'otra figura'}.`);
  }

  // ------------------------------------------------------------------ Gestos
  /** Posición del dedo en el plano común (metros). */
  function aPlano(p: Punto2): Punto2 {
    const caja = lienzo.getBoundingClientRect();
    const enSvg = {
      x: (p.x - caja.left - desplazamiento.x) / zoom,
      y: (p.y - caja.top - desplazamiento.y) / zoom,
    };
    return svgAPlano(enSvg, origen);
  }

  function empezarTramo() {
    if (!arrastre) return;
    const actual = proyecto.ambientes.find((a) => a.id === arrastre!.id);
    if (!actual) return;
    arrastre.inicial = actual;
    arrastre.dedos0 = new Map(dedos);
  }

  lienzo.addEventListener('pointerdown', (ev) => {
    try {
      lienzo.setPointerCapture(ev.pointerId); // sigue el dedo aunque salga del lienzo
    } catch {
      // puntero que ya no existe: no hace falta capturarlo
    }
    dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (dedos.size === 1) {
      const f = figuraEnPunto(proyecto.ambientes, aPlano({ x: ev.clientX, y: ev.clientY }), TOLERANCIA_TOQUE);
      seleccionada = f?.id ?? null;
      arrastre = f ? { id: f.id, inicial: f, dedos0: new Map(dedos), movido: false } : null;
      refrescar(false);
    } else {
      empezarTramo(); // pasó de un dedo a dos: el giro arranca desde acá
    }
  });

  lienzo.addEventListener('pointermove', (ev) => {
    if (!dedos.has(ev.pointerId)) return;
    dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (!arrastre) return;
    const ids = [...arrastre.dedos0.keys()].filter((id) => dedos.has(id));
    let dx = 0;
    let dy = 0;
    let giro = 0;
    if (ids.length >= 2) {
      const [a, b] = ids;
      const a0 = arrastre.dedos0.get(a)!;
      const b0 = arrastre.dedos0.get(b)!;
      const a1 = dedos.get(a)!;
      const b1 = dedos.get(b)!;
      giro = giroDedos(a0, b0, a1, b1);
      const mx = (a1.x + b1.x) / 2 - (a0.x + b0.x) / 2;
      const my = (a1.y + b1.y) / 2 - (a0.y + b0.y) / 2;
      // Apoyar dos dedos sin moverlos no cuenta: ni corrimiento ni giro chico (≈ 2°).
      if (!arrastre.movido && Math.hypot(mx, my) < UMBRAL_ARRASTRE && Math.abs(giro) < UMBRAL_GIRO) return;
      dx = mx / zoom / ESCALA_SVG;
      dy = my / zoom / ESCALA_SVG;
    } else if (ids.length === 1) {
      const p0 = arrastre.dedos0.get(ids[0])!;
      const p1 = dedos.get(ids[0])!;
      if (!arrastre.movido && Math.hypot(p1.x - p0.x, p1.y - p0.y) < UMBRAL_ARRASTRE) return;
      dx = (p1.x - p0.x) / zoom / ESCALA_SVG;
      dy = (p1.y - p0.y) / zoom / ESCALA_SVG;
    } else return;
    arrastre.movido = true;
    proyecto = conFigura(proyecto, figuraArrastrada(arrastre.inicial, dx, dy, giro));
    dibujar(false);
  });

  const levantar = (ev: PointerEvent) => {
    if (!dedos.delete(ev.pointerId)) return;
    if (!arrastre) return;
    if (dedos.size > 0) {
      empezarTramo(); // queda un dedo: sigue arrastrando desde donde está
      return;
    }
    const a = arrastre;
    arrastre = null;
    if (!a.movido) return;
    const actual = proyecto.ambientes.find((f) => f.id === a.id);
    if (!actual) return;
    const r = soltar(proyecto, actual);
    proyecto = r.proyecto;
    if (r.pegado) avisarPegado(r.pegado.con);
    refrescar(false);
    void persistir();
  };
  lienzo.addEventListener('pointerup', levantar);
  lienzo.addEventListener('pointercancel', levantar);

  // En Chrome de Android esconder la barra de direcciones dispara resize: no reencuadrar en medio de un gesto.
  const alCambiarTamano = () => {
    if (dedos.size === 0) dibujar(true);
  };
  window.addEventListener('resize', alCambiarTamano);

  refrescar(true);
  // El lienzo recién tiene tamaño después de entrar al documento.
  requestAnimationFrame(() => dibujar(true));

  return () => {
    window.removeEventListener('resize', alCambiarTamano);
    pantalla.remove();
  };
}

