// Página de prueba manual de T1.4 en un Android real (no la usa la app).
// Muestra retícula, calidad, altura del piso y la distancia entre marcas,
// para comparar con una cinta métrica.
import type { CalidadSeguimiento, Punto3 } from '../ArSession';
import { WebXrArSession } from './WebXrArSession';
import { diagnosticarSoporte, entornoDelNavegador, mensajeSinSoporte } from './soporte';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
const fmt = (p: Punto3) => `${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`;

const ar = new WebXrArSession();
const marcas: Punto3[] = [];

async function arrancar() {
  const diag = await diagnosticarSoporte(entornoDelNavegador());
  $('soporte').textContent = diag === 'ok' ? 'Este equipo soporta AR.' : `Sin AR (${diag}): ${mensajeSinSoporte(diag)}`;
  $<HTMLButtonElement>('iniciar').disabled = diag !== 'ok';
}

function mostrarReticula(p: Punto3 | null, calidad: CalidadSeguimiento) {
  const c = $('calidad');
  c.textContent = calidad;
  c.className = calidad;
  $('punto').textContent = p ? fmt(p) : 'sin superficie';
  const piso = ar.alturaPiso();
  $('piso').textContent = piso === null ? 'buscando…' : piso.toFixed(3);
}

$('iniciar').addEventListener('click', async () => {
  marcas.length = 0;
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
  if (!p) return;
  marcas.push(p);
  const a = marcas.at(-2);
  if (a) $('tramo').textContent = cm(Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z));
});

$('terminar').addEventListener('click', async () => {
  await ar.terminar();
  $('overlay').style.display = 'none';
  const tramos = marcas.slice(1).map((p, i) => {
    const a = marcas[i];
    return `Tramo ${i + 1}: ${cm(Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z))}`;
  });
  $('resultado').textContent = [`Marcas: ${marcas.length}`, ...tramos].join('\n');
});

void arrancar();
