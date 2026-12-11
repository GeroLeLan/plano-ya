// Página de prueba manual de T1.4 en un Android real (no la usa la app).
// Medición encadenada: cada toque fija una esquina y la línea sigue desde ahí
// hasta la retícula, con la distancia en vivo. Se cierra tocando cerca de la
// primera esquina o con "Cerrar", y "Deshacer" quita la última.
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { CintaEncadenada, RADIO_CIERRE, distanciaPiso } from './cinta';
import { WebXrArSession } from './WebXrArSession';
import { diagnosticarSoporte, entornoDelNavegador, mensajeSinSoporte } from './soporte';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
const vibrar = (patron: number | number[]) => navigator.vibrate?.(patron);

const ar = new WebXrArSession();
const cinta = new CintaEncadenada();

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
  $('resumen').textContent = !r
    ? ''
    : r.area === null
      ? 'El contorno se cruza: tocá Deshacer y marcá las esquinas en orden.'
      : `Perímetro ${r.perimetro.toFixed(2)} m · Superficie ${r.area.toFixed(2)} m²`;
  $<HTMLButtonElement>('cerrar').disabled = cinta.estaCerrado || cinta.puntos.length < 3;
  $<HTMLButtonElement>('deshacer').disabled = cinta.puntos.length === 0;
  $<HTMLButtonElement>('marcar').disabled = cinta.estaCerrado;
}

function mostrarReticula(p: Punto3 | null, calidad: CalidadSeguimiento) {
  const c = $('calidad');
  c.textContent = calidad;
  c.className = calidad;
  $('piso').textContent = ar.alturaPiso() === null ? 'buscando…' : 'detectado';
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
      cinta.puntos.length >= 3 && distanciaPiso(primera, p) < RADIO_CIERRE
        ? 'Tocá Marcar para cerrar'
        : cm(distanciaPiso(desde, p));
  }
  $('enVivo').textContent = texto;
}

$('iniciar').addEventListener('click', async () => {
  cinta.reiniciar();
  // Se muestra por JS y no con :xr-overlay porque el minificador de CSS no conoce esa pseudo-clase.
  const overlay = $('overlay');
  overlay.style.display = 'block';
  try {
    // terminar() borra los callbacks y las líneas, así que se registran en cada inicio.
    ar.onReticula(mostrarReticula);
    await ar.iniciar(overlay);
    actualizar();
  } catch (e) {
    overlay.style.display = 'none';
    $('resultado').textContent = `No se pudo iniciar: ${String(e)}`;
  }
});

$('marcar').addEventListener('click', () => {
  const p = ar.marcarPunto();
  if (!p) {
    vibrar([60, 40, 60]);
    return;
  }
  const r = cinta.marcar(p);
  vibrar(r === 'cerrado' ? [25, 50, 25, 50, 25] : 25);
  actualizar();
});

$('cerrar').addEventListener('click', () => {
  if (cinta.cerrar()) vibrar([25, 50, 25, 50, 25]);
  actualizar();
});

$('deshacer').addEventListener('click', () => {
  cinta.deshacer();
  vibrar(15);
  actualizar();
});

$('terminar').addEventListener('click', async () => {
  await ar.terminar();
  $('overlay').style.display = 'none';
  const lista = cinta.tramos().map((t, i) => `Tramo ${i + 1}: ${cm(t)}`);
  const r = cinta.resumen();
  $('resultado').textContent = [
    `Esquinas: ${cinta.puntos.length}${cinta.estaCerrado ? ' (cerrado)' : ''}`,
    ...lista,
    ...(r ? [`Perímetro: ${r.perimetro.toFixed(2)} m`] : []),
    ...(r && r.area !== null ? [`Superficie: ${r.area.toFixed(2)} m²`] : []),
    ...(r?.seCruza ? ['El contorno se cruza: la superficie no se puede calcular.'] : []),
  ].join('\n');
});

void arrancar();
