// Punto de entrada. Por ahora solo confirma que el deploy funciona;
// las pantallas reales llegan en el lote 2 (src/ui/**).
import { VERSION } from './version';

const app = document.querySelector<HTMLElement>('#app');
if (app) {
  app.innerHTML = `<h1>Plano Ya</h1><p>Versión ${VERSION}. En construcción.</p>`;
}
