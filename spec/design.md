# Diseño (v0.4)

> Decisión D1 tomada (2026-12-11): **v1 = página web con WebXR para Chrome de Android.** iPhone con LiDAR queda como posible v2 (ver "Alternativas descartadas").

## Principio
La parte difícil (la cámara y la realidad aumentada) se aísla detrás de una interfaz chica. Todo lo demás (geometría, plano, guardado, export) es TypeScript puro que se puede testear en la compu sin celular. Eso permite que varios agentes trabajen en paralelo sin pisarse.

## Stack
- TypeScript + Vite, sin framework pesado (o Preact si la UI crece).
- three.js para la escena WebXR (`immersive-ar`, `hit-test`, `dom-overlay`; `depth-sensing` opcional).
- PWA (service worker + IndexedDB) para funcionar offline y guardar proyectos.
- Tests: Vitest (lógica), Playwright (UI en navegador de escritorio con un AR simulado).
- Hosting: GitHub Pages (HTTPS gratis, requisito de WebXR).

## Módulos y contratos
```
src/
├── core/geometry/     Puro. Polígonos, distancias, área, perímetro, ortogonalizar esquinas.
├── core/model/        Puro. Tipos Proyecto/Ambiente/Pared + operaciones (renombrar, corregir medida).
├── ar/                Único módulo que toca WebXR. Expone la interfaz ArSession.
├── ar/fake/           ArSession simulada para tests y para desarrollar sin celular.
├── plan2d/            Puro (SVG). Recibe un Ambiente/Proyecto y dibuja el plano con cotas.
├── storage/           IndexedDB. Guarda/lee proyectos (JSON versionado).
├── export/            PDF/PNG a partir del SVG del plano; JSON.
└── ui/                Pantallas: lista de proyectos, escaneo, revisión, export.
```

Contrato central (todos dependen de esto, se define primero). Fuente: `src/core/model/types.ts` y `src/ar/ArSession.ts` (T0.2).
```ts
interface Punto3 { x: number; y: number; z: number }      // metros, espacio AR
interface ArSession {
  soportado(): Promise<boolean>;
  iniciar(overlay: HTMLElement): Promise<void>;
  onReticula(cb: (p: Punto3 | null, calidad: 'buena'|'mala') => void): void;
  marcarPunto(): Punto3 | null;      // punto actual del hit-test
  alturaPiso(): number | null;
  terminar(): Promise<void>;
}
interface Punto2 { x: number; y: number }                 // metros, plano del piso
interface Correccion { lado: number; largoMedido: number; largoCorregido: number }  // R3.2
interface Ubicacion { x: number; y: number; rotacion: number }                       // R2.2, radianes
interface Ambiente { id: string; nombre: string; esquinas: Punto2[]; alto: number; correcciones: Correccion[]; ubicacion: Ubicacion }
interface Proyecto { id: string; nombre: string; version: 1; ambientes: Ambiente[] }
```
**Convención piso (T1.1):** WebXR usa y hacia arriba, así que el piso es el plano XZ. Un `Punto3` (x, y, z) se proyecta a `Punto2` (x, z). Es la vista desde arriba sin espejar si se dibuja con la y hacia abajo (SVG): x crece a la derecha, y z, que apunta al usuario, crece hacia abajo. `plan2d` dibuja `Punto2` tal cual en SVG, sin invertir la y. Fuente: `src/core/geometry/proyeccion.ts`.

Cambios en T0.2 respecto de v0.3: se definió `Correccion` (no estaba), se agregó `ubicacion` al Ambiente para el plano general (R2.2) y `onRetícula` pasó a `onReticula` (sin tilde en nombres de código).

## Flujo de medición
1. Detectar piso (hit-test) → el usuario marca esquinas en orden → cerrar polígono.
2. Alto: marcar un punto en el piso y otro en el techo/pared alta (o ingresar a mano).
3. Revisión: plano 2D, m², perímetro; corregir lados con cinta métrica.
4. Departamento: cada ambiente se mide por separado; el usuario los ubica en el plano general arrastrando/rotando (unión automática queda para v2).

## Riesgos
- Precisión del hit-test (aprox. 1–5 %) y deriva al alejarse: mitigar con lados cortos, ortogonalizar esquinas casi rectas, corrección manual.
- Pisos sin textura o poca luz: aviso de calidad.
- Compatibilidad: solo celulares Android con ARCore y Chrome. Mostrar mensaje claro en iPhone/escritorio.

## Alternativas descartadas para v1
- App iPhone con LiDAR + RoomPlan: mejor precisión, plano automático; requiere instalar, iPhone Pro y Mac. Candidata a v2.
- App Android nativa: poca ganancia sobre la web.
- Safari iOS no soporta WebXR AR, por eso la web no anda en iPhone.
