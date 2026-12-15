// Página de prueba manual de T1.4 en un Android real (no la usa la app).
// Medición encadenada: cada toque fija una esquina y la línea sigue desde ahí
// hasta la retícula, con la distancia en vivo. Se cierra tocando cerca de la
// primera esquina o con "Cerrar", y "Deshacer" quita la última.
// T1.7: cada esquina queda anclada (R1.6) y se mide en el plano de la primera
// marca: piso, techo, pared o 3D (R1.5).
// T1.11: al lado del anillo se ve cuánto mide de verdad (R1.7) y la retícula se
// pega sola a los rincones entre dos paredes ya vistas (R1.8).
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import type { PuntoAnclado } from './anclas';
import { CintaEncadenada, RADIO_CIERRE } from './cinta';
import { textoTrabajo, type SuperficieTrabajo } from './plano-virtual';
import type { ModoMedicion, PlanoMedicion, Superficie } from './superficie';
import { WebXrArSession } from './WebXrArSession';
import { diagnosticarSoporte, entornoDelNavegador, mensajeSinSoporte } from './soporte';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
const coma = (n: number, decimales: number) => n.toFixed(decimales).replace('.', ',');
const vibrar = (patron: number | number[]) => navigator.vibrate?.(patron);

const ar = new WebXrArSession();
const cinta = new CintaEncadenada();
/** Un ancla por esquina de la cinta, en el mismo orden. */
let anclas: PuntoAnclado[] = [];
/** Para vibrar una sola vez al pegarse a una esquina. */
let enEsquina = false;

/** Etiqueta `⌀ 18 cm · a 1,4 m` al lado del anillo (R1.7). */
function mostrarEtiqueta() {
  const e = $('etiqueta');
  const est = ar.estadoReticula();
  if (est) $('paredes').textContent = String(est.paredes);
  if (!est || !est.centro) {
    e.style.display = 'none';
    enEsquina = false;
    return;
  }
  if (est.esquina && !enEsquina) vibrar(40);
  enEsquina = est.esquina;
  const ancho = window.innerWidth;
  e.textContent =
    `⌀ ${Math.round(est.diametro * 100)} cm · a ${coma(est.distancia, 1)} m` + (est.esquina ? ' · esquina' : '');
  e.className = est.esquina ? 'esquina' : '';
  e.style.left = `${(est.centro.x + est.radio) * ancho + 8}px`;
  e.style.top = `${est.centro.y * window.innerHeight}px`;
  e.style.display = 'block';
}

// T1.12 (R1.9): dónde se marca. Con piso, techo o pared se usa un plano virtual.
const TRABAJOS: SuperficieTrabajo[] = ['auto', 'piso', 'techo', 'pared'];
const NOMBRE_TRABAJO: Record<SuperficieTrabajo, string> = {
  auto: 'otra superficie',
  piso: 'piso',
  techo: 'techo',
  pared: 'pared',
};
let trabajo: SuperficieTrabajo = 'auto';

/** Piso y techo se miden en planta; pared y otra superficie, según la primera marca. */
function aplicarTrabajo() {
  ar.superficieTrabajo(trabajo);
  cinta.cambiarModo(trabajo === 'piso' || trabajo === 'techo' ? 'horizontal' : 'auto');
  $('trabajo').textContent = `Marcar en: ${NOMBRE_TRABAJO[trabajo]}`;
}

const MODOS: ModoMedicion[] = ['auto', 'horizontal', '3d'];
const NOMBRE_MODO: Record<ModoMedicion, string> = {
  auto: 'automático',
  horizontal: 'horizontal (piso/techo)',
  '3d': '3D libre',
};
const NOMBRE_PLANO: Record<PlanoMedicion['tipo'], string> = {
  horizontal: 'en planta',
  vertical: 'sobre la pared',
  '3d': 'en 3D',
};
const NOMBRE_SUPERFICIE: Record<Superficie, string> = {
  horizontal: 'horizontal',
  vertical: 'pared',
  inclinada: 'inclinada',
  punto: 'punto suelto (menos preciso)',
};

/** Resumen del estado de las anclas para el panel. */
function textoAnclas(): string {
  if (anclas.length === 0) return '';
  const n = (e: string) => anclas.filter((a) => a.estado() === e).length;
  const partes = [`Ancladas ${n('anclada')}/${anclas.length}`];
  if (n('pendiente')) partes.push(`${n('pendiente')} anclando…`);
  if (n('fija')) partes.push(`${n('fija')} sin ancla (fijas)`);
  if (n('perdida')) partes.push(`${n('perdida')} perdidas`);
  if (anclas.some((a) => a.dudosa())) partes.push('marcas en rojo: dudosas, volvé a marcarlas');
  return partes.join(' · ');
}

async function arrancar() {
  const diag = await diagnosticarSoporte(entornoDelNavegador());
  $('soporte').textContent = diag === 'ok' ? 'Este equipo soporta AR.' : `Sin AR (${diag}): ${mensajeSinSoporte(diag)}`;
  $<HTMLButtonElement>('iniciar').disabled = diag !== 'ok';
}

/** Pasa el estado de la cinta a las líneas 3D y al panel. */
function actualizar() {
  ar.mostrarLineas([cinta.polilinea()]);
  ar.mostrarLineaEnVivo(cinta.inicioEnVivo());
  const tramos = cinta.tramos();
  $('tramos').textContent =
    cinta.puntos.length === 0
      ? 'Tocá Marcar en la primera esquina.'
      : tramos.length === 0
        ? 'Ahora tocá Marcar en la siguiente esquina.'
        : tramos.map((t, i) => `${i + 1}: ${cm(t)}`).join(' · ');
  const r = cinta.resumen();
  const cierre = cinta.errorCierre;
  $('resumen').textContent = !r
    ? ''
    : r.area === null
      ? 'El contorno se cruza: tocá Deshacer y marcá las esquinas en orden.'
      : `Perímetro ${r.perimetro.toFixed(2)} m · Superficie ${r.area.toFixed(2)} m²` +
        (cierre !== null ? ` · Error de cierre ${cm(cierre)}` : '');
  const plano = cinta.plano;
  $('plano').textContent = plano ? `Midiendo ${NOMBRE_PLANO[plano.tipo]}` : '';
  $('modo').textContent = `Medir en: ${NOMBRE_MODO[cinta.modoMedicion]}`;
  $('iman').textContent = `Imán de esquinas: ${ar.imanEsquinasActivo() ? 'sí' : 'no'}`;
  $('anclas').textContent = textoAnclas();
  $<HTMLButtonElement>('cerrar').disabled = cinta.estaCerrado || cinta.puntos.length < 3;
  $<HTMLButtonElement>('deshacer').disabled = cinta.puntos.length === 0;
  $<HTMLButtonElement>('marcar').disabled = cinta.estaCerrado;
}

function mostrarReticula(p: Punto3 | null, calidad: CalidadSeguimiento) {
  // Las anclas se mueven cuando ARCore corrige el mapa: la cinta las sigue (R1.6).
  if (cinta.reubicar(anclas.map((a) => a.posicion()))) actualizar();
  else $('anclas').textContent = textoAnclas();
  mostrarEtiqueta();
  const sup = ar.superficieActual();
  $('superficie').textContent = sup ? NOMBRE_SUPERFICIE[sup] : '–';
  const c = $('calidad');
  c.textContent = calidad;
  c.className = calidad;
  $('piso').textContent = ar.alturaPiso() === null ? 'buscando…' : 'detectado';
  const est = ar.estadoTrabajo();
  $('trabajoTexto').textContent = est ? (textoTrabajo(est) ?? '') : '';
  $('consejo').textContent =
    calidad === 'buena'
      ? ''
      : p
        ? 'Mové despacio y apuntá más de frente, a menos de 3 m.'
        : 'Apuntá al piso y mové el celu despacio de lado a lado.';
  const desde = cinta.inicioEnVivo();
  const primera = cinta.puntos[0];
  let texto = '';
  if (desde && p) {
    texto =
      cinta.puntos.length >= 3 && cinta.distancia(primera, p) < RADIO_CIERRE
        ? 'Tocá Marcar para cerrar'
        : cm(cinta.distancia(desde, p));
  }
  $('enVivo').textContent = texto;
}

$('iniciar').addEventListener('click', async () => {
  cinta.reiniciar();
  aplicarTrabajo();
  anclas = []; // la sesión anterior ya las borró al terminar
  $('aviso').textContent = '';
  // Se muestra por JS y no con :xr-overlay porque el minificador de CSS no conoce esa pseudo-clase.
  const overlay = $('overlay');
  overlay.style.display = 'block';
  try {
    // terminar() borra los callbacks y las líneas, así que se registran en cada inicio.
    ar.onReticula(mostrarReticula);
    ar.onReinicio(() => {
      vibrar([200, 100, 200]);
      $('aviso').textContent =
        'Se perdió la referencia por un momento. Las marcas ancladas se reubican solas; si alguna quedó en rojo, deshacela y volvé a marcar.';
      actualizar();
    });
    await ar.iniciar(overlay);
    actualizar();
  } catch (e) {
    overlay.style.display = 'none';
    $('resultado').textContent = `No se pudo iniciar: ${String(e)}`;
  }
});

$('marcar').addEventListener('click', () => {
  const m = ar.marcarAnclado();
  if (!m) {
    vibrar([60, 40, 60]);
    return;
  }
  const r = cinta.marcar(m.posicion(), m.normal());
  // Al cerrar por cercanía el toque no es una esquina nueva: no hace falta su ancla.
  if (r === 'inicio' || r === 'esquina') anclas.push(m);
  else m.liberar();
  vibrar(r === 'cerrado' ? [25, 50, 25, 50, 25] : 25);
  actualizar();
});

$('trabajo').addEventListener('click', () => {
  trabajo = TRABAJOS[(TRABAJOS.indexOf(trabajo) + 1) % TRABAJOS.length];
  aplicarTrabajo();
  actualizar();
});

$<HTMLInputElement>('alto').addEventListener('change', (ev) => {
  const v = Number.parseFloat((ev.target as HTMLInputElement).value.replace(',', '.'));
  ar.altoTecho(Number.isFinite(v) && v > 0 ? v : null);
});

$('modo').addEventListener('click', () => {
  cinta.cambiarModo(MODOS[(MODOS.indexOf(cinta.modoMedicion) + 1) % MODOS.length]);
  actualizar();
});

$('iman').addEventListener('click', () => {
  ar.imanEsquinas(!ar.imanEsquinasActivo());
  actualizar();
});

$('cerrar').addEventListener('click', () => {
  if (cinta.cerrar()) vibrar([25, 50, 25, 50, 25]);
  actualizar();
});

$('deshacer').addEventListener('click', () => {
  if (!cinta.estaCerrado) anclas.pop()?.liberar();
  cinta.deshacer();
  vibrar(15);
  actualizar();
});

$('terminar').addEventListener('click', async () => {
  await ar.terminar(); // borra las anclas
  anclas = [];
  $('overlay').style.display = 'none';
  const lista = cinta.tramos().map((t, i) => `Tramo ${i + 1}: ${cm(t)}`);
  const r = cinta.resumen();
  $('resultado').textContent = [
    `Esquinas: ${cinta.puntos.length}${cinta.estaCerrado ? ' (cerrado)' : ''}`,
    ...lista,
    ...(r ? [`Perímetro: ${r.perimetro.toFixed(2)} m`] : []),
    ...(cinta.plano ? [`Medido ${NOMBRE_PLANO[cinta.plano.tipo]}`] : []),
    ...(r && r.area !== null ? [`Superficie: ${r.area.toFixed(2)} m²`] : []),
    ...(cinta.errorCierre !== null ? [`Error de cierre: ${cm(cinta.errorCierre)}`] : []),
    ...(r?.seCruza ? ['El contorno se cruza: la superficie no se puede calcular.'] : []),
  ].join('\n');
});

void arrancar();
