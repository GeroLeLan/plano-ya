# Diseño (borrador v0.2)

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

Contrato central (todos dependen de esto, se define primero):
```ts
interface Punto3 { x: number; y: number; z: number }      // metros, espacio AR
interface ArSession {
  soportado(): Promise<boolean>;
  iniciar(overlay: HTMLElement): Promise<void>;
  onRetícula(cb: (p: Punto3 | null, calidad: 'buena'|'mala') => void): void;
  marcarPunto(): Punto3 | null;      // punto actual del hit-test
  alturaPiso(): number | null;
  terminar(): Promise<void>;
}
interface Ambiente { id: string; nombre: string; esquinas: {x:number; y:number}[]; alto: number; correcciones: Correccion[] }
interface Proyecto { id: string; nombre: string; version: 1; ambientes: Ambiente[] }
```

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
