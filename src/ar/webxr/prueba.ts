// Página de prueba manual de T1.4 en un Android real (no la usa la app).
// Funciona como una cinta métrica: un toque marca el inicio, aparece una línea
// que se estira hasta la retícula con la distancia en vivo, y el segundo toque
// la fija. Sirve para comparar contra una cinta de verdad.
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { WebXrArSession } from './WebXrArSession';
import { diagnosticarSoporte, entornoDelNavegador, mensajeSinSoporte } from './soporte';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
const distancia = (a: Punto3, b: Punto3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const vibrar = (patron: number | number[]) => navigator.vibrate?.(patron);

const ar = new WebXrArSession();
let inicio: Punto3 | null = null;
let tramos: Array<[Punto3, Punto3]> = [];

async function arrancar() {
  const diag = await diagnosticarSoporte(entornoDelNavegador());
  $('soporte').textContent = diag === 'ok' ? 'Este equipo soporta AR.' : `Sin AR (${diag}): ${mensajeSinSoporte(diag)}`;
  $<HTMLButtonElement>('iniciar').disabled = diag !== 'ok';
}

function mostrarReticula(p: Punto3 | null, calidad: CalidadSeguimiento) {
  const c = $('calidad');
  c.textContent = calidad;
  c.className = calidad;
  const piso = ar.alturaPiso();
  $('piso').textContent = piso === null ? 'buscando…' : 'detectado';
  $('consejo').textContent =
    calidad === 'buena'
      ? ''
      : p
        ? 'Mové despacio y apuntá más de frente, a menos de 3 m.'
        : 'Apuntá al piso y mové el celu despacio de lado a lado.';
  $('enVivo').textContent = inicio && p ? cm(distancia(inicio, p)) : '';
}

$('iniciar').addEventListener('click', async () => {
  inicio = null;
  tramos = [];
  $('marcar').textContent = 'Marcar inicio';
  $('tramo').textContent = '–';
  // Se muestra por JS y no con :xr-overlay porque el minificador de CSS no conoce esa pseudo-clase.
  const overlay = $('overlay');
  overlay.style.display = 'block';
  try {
    // terminar() borra los callbacks, así que se registra en cada inicio.
    ar.onReticula(mostrarReticula);
    await ar.iniciar(overlay);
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
  if (!inicio) {
    inicio = p;
    ar.mostrarLineaEnVivo(p);
    $('marcar').textContent = 'Marcar fin';
    vibrar(25);
  } else {
    tramos.push([inicio, p]);
    $('tramo').textContent = cm(distancia(inicio, p));
    inicio = null;
    ar.mostrarLineaEnVivo(null);
    ar.mostrarLineas(tramos);
    $('marcar').textContent = 'Marcar inicio';
    vibrar([25, 50, 25]);
  }
});

$('terminar').addEventListener('click', async () => {
  await ar.terminar();
  $('overlay').style.display = 'none';
  const lista = tramos.map(([a, b], i) => `Tramo ${i + 1}: ${cm(distancia(a, b))}`);
  $('resultado').textContent = [`Tramos medidos: ${tramos.length}`, ...lista].join('\n');
});

void arrancar();
