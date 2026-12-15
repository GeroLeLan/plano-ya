// Punto de entrada (integración del lote 2): conecta las pantallas.
//   #/             lista de proyectos (T2.3)
//   #/p/<id>       plano armable del proyecto (T2.3)
//   #/p/<id>/medir medición de una habitación u objeto (T2.1)
//   #/p/<id>/a-mano cargar las medidas a mano, sin la cámara (T2.6)
// `?simulado` en la URL usa una medición simulada (FakeArSession), para probar
// el recorrido completo en la compu sin celular (CLAUDE.md, regla 6).
import { agregarAmbiente } from './core/model/operaciones';
import type { Ambiente, Proyecto } from './core/model/types';
import { WebXrArSession, diagnosticarSoporte, entornoDelNavegador, mensajeSinSoporte } from './ar/webxr';
import { AlmacenProyectos } from './storage';
import { montarLista } from './ui/projects/ListaProyectos';
import { montarPlano } from './ui/projects/PantallaPlano';
import { montarMedicion } from './ui/scan/PantallaMedicion';
import { montarManual } from './ui/manual/PantallaManual';
import { FORMAS_SIMULADAS, sesionSimulada, type SesionMedicion } from './ui/scan/sesion';
import { VERSION } from './version';

const app = document.querySelector<HTMLElement>('#app')!;
const almacen = new AlmacenProyectos();
const simulado = new URLSearchParams(location.search).has('simulado');
const ar = new WebXrArSession();
let medicionesSimuladas = 0;

let desmontar: () => void = () => undefined;
/** null si este equipo puede medir; si no, el porqué (R4.4). */
const sinAr: Promise<string | null> = simulado
  ? Promise.resolve(null)
  : diagnosticarSoporte(entornoDelNavegador()).then((d) => (d === 'ok' ? null : mensajeSinSoporte(d)));

function ir(ruta: string) {
  location.hash = ruta;
}

function error(texto: string) {
  const p = document.createElement('p');
  p.className = 'error';
  p.textContent = texto;
  const volver = document.createElement('button');
  volver.textContent = 'Volver a proyectos';
  volver.addEventListener('click', () => ir('#/'));
  app.replaceChildren(p, volver);
}

/** Cada navegación tiene un número: si llega otra mientras se carga, la vieja no monta nada. */
let navegacion = 0;

async function mostrar() {
  const esta = ++navegacion;
  const vigente = () => esta === navegacion;
  desmontar();
  desmontar = () => undefined;
  const [, id, accion] = /^#\/p\/([^/]+)(?:\/(medir|a-mano))?$/.exec(location.hash) ?? [];

  if (!id) {
    const motivo = await sinAr;
    const proyectos = await almacen.listar();
    if (!vigente()) return;
    desmontar = montarLista(app, {
      proyectos,
      aviso: motivo ?? undefined,
      abrir: (pid) => ir(`#/p/${pid}`),
      crear: async (p) => {
        await almacen.guardar(p);
        ir(`#/p/${p.id}`);
      },
    });
    return;
  }

  const proyecto = await almacen.leer(decodeURIComponent(id));
  if (!vigente()) return;
  if (!proyecto) return error('No se encontró el proyecto.');

  /** Suma la figura nueva al proyecto y vuelve al plano. */
  const sumarFigura = async (figura: Ambiente) => {
    // Se relee por si cambió mientras se medía (otra pestaña).
    const actual: Proyecto = (await almacen.leer(proyecto.id)) ?? proyecto;
    await almacen.guardar(agregarAmbiente(actual, figura));
    ir(`#/p/${proyecto.id}`);
  };

  if (accion === 'a-mano') {
    desmontar = montarManual(app, {
      proyecto,
      alGuardar: sumarFigura,
      alCancelar: () => ir(`#/p/${proyecto.id}`),
    });
    return;
  }

  if (accion === 'medir') {
    const sesion: SesionMedicion = simulado
      ? sesionSimulada(FORMAS_SIMULADAS[medicionesSimuladas++ % FORMAS_SIMULADAS.length])
      : ar;
    desmontar = montarMedicion(app, {
      proyecto,
      sesion,
      simulada: simulado,
      alGuardar: sumarFigura,
      alCancelar: () => ir(`#/p/${proyecto.id}`),
    });
    return;
  }

  const motivo = await sinAr;
  if (!vigente()) return;
  desmontar = montarPlano(app, {
    proyecto,
    guardar: (p) => almacen.guardar(p),
    alMedir: motivo ? null : () => ir(`#/p/${proyecto.id}/medir`),
    motivoSinMedir: motivo ?? undefined,
    alCargarAMano: () => ir(`#/p/${proyecto.id}/a-mano`),
    alVolver: () => ir('#/'),
  });
}

window.addEventListener('hashchange', () => void mostrar().catch((e) => error(String(e))));
void mostrar().catch((e) => error(String(e)));

const pie = document.querySelector<HTMLElement>('#version');
if (pie) pie.textContent = `Versión ${VERSION}${simulado ? ' · medición simulada' : ''}`;
