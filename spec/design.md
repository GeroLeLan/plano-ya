# Diseño (v0.5)

> Decisión D1 tomada (2026-12-11): **v1 = página web con WebXR para Chrome de Android.** iPhone con LiDAR queda como posible v2 (ver "Alternativas descartadas").

## Principio
La parte difícil (la cámara y la realidad aumentada) se aísla detrás de una interfaz chica. Todo lo demás (geometría, plano, guardado, export) es TypeScript puro que se puede testear en la compu sin celular. Eso permite que varios agentes trabajen en paralelo sin pisarse.

## Stack
- TypeScript + Vite, sin framework pesado (o Preact si la UI crece).
- WebGL directo para la escena WebXR (`immersive-ar`, `hit-test`, `dom-overlay`; `anchors` y `local-floor` opcionales). Sin three.js: decidido por Rori en T1.4, es poco lo que se dibuja (retícula, marcas y líneas).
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
interface Ambiente { id: string; nombre: string; esquinas: Punto2[]; alto: number; correcciones: Correccion[]; ubicacion: Ubicacion;
  tipo?: 'ambiente' | 'objeto';   // T0.3, R2.3/R3.1. Si falta: 'ambiente'
  angulosRectos?: boolean }       // T0.3, R3.4. Si falta: false
interface Proyecto { id: string; nombre: string; version: 1; ambientes: Ambiente[] }
```
**Convención piso (T1.1):** WebXR usa y hacia arriba, así que el piso es el plano XZ. Un `Punto3` (x, y, z) se proyecta a `Punto2` (x, z). Es la vista desde arriba sin espejar si se dibuja con la y hacia abajo (SVG): x crece a la derecha, y z, que apunta al usuario, crece hacia abajo. `plan2d` dibuja `Punto2` tal cual en SVG, sin invertir la y. Fuente: `src/core/geometry/proyeccion.ts`.

Cambios en T0.2 respecto de v0.3: se definió `Correccion` (no estaba), se agregó `ubicacion` al Ambiente para el plano general (R2.2) y `onRetícula` pasó a `onReticula` (sin tilde en nombres de código).

Cambios propuestos en T0.3 (a aprobar por Rori): `tipo` y `angulosRectos` en `Ambiente`, los dos **opcionales**. Así los proyectos ya guardados (JSON `version: 1`) siguen siendo válidos tal cual y no hace falta migración: si falta `tipo` es un ambiente, si falta `angulosRectos` es `false`.

## Ángulos rectos, nombres y plano armable (R3.1, R3.4, R2.2, R2.3)

### ¿"Todos los ángulos son rectos" mejora la precisión? (R3.4)
Se simuló con la `ortogonalizar()` de T1.1 (20 000 mediciones con ruido por figura; error cuadrático medio):

| Caso | Sin ajustar | Con ángulos rectos |
|------|-------------|--------------------|
| Habitación 4×3 m, ruido 2 cm por esquina | lado ±2,8 cm | lado ±2,0 cm |
| Habitación en L 5×4 m, ruido 2 cm | lado ±2,8 cm | lado ±2,1 cm |
| Mesa 1,2×0,7 m, ruido 4 cm | lado ±5,6 cm | lado ±4,0 cm |
| Habitación 4×3 con deriva de 5 cm por paso | lado ±6,2 cm | lado ±5,0 cm |
| Habitación con **una pared torcida 2°** | lado ±2,8 cm | lado ±4,2 cm (peor) |

Conclusión:
- **Sí ayuda en los largos de las paredes (≈ 25–30 % menos error)** y deja el plano con escuadras limpias, que después encajan mejor al acomodarlas (R2.2). El motivo: cada pared se apoya en dos esquinas, y saber que es perpendicular a sus vecinas agrega información que promedia el ruido.
- **No mejora los m²**: el error de superficie depende de dónde quedan las paredes, no de su ángulo, y el ajuste conserva el punto medio de cada pared.
- **Empeora si la habitación no es recta de verdad.** Por eso es una opción que elige el usuario (no algo automático) y viene apagada, y se avisa si una esquina se aleja más de 10° de 90°.

### Cómo se aplica
1. `esquinas` sigue guardando los puntos ORIGINALES (regla de T1.2). Con `angulosRectos: true`, `esquinasCorregidas()` primero endereza todas las paredes a la orientación dominante (múltiplos de 90°, sin límite de tolerancia: `ortogonalizar` con tolerancia 45°) y después aplica las correcciones de cinta (R3.2) sobre ese contorno ya recto. El `largoMedido` de una corrección se toma del contorno enderezado.
2. Apagar la opción vuelve al contorno original sin perder nada.
3. `esquinasNoRectas(esquinas, 10°)` devuelve las esquinas originales que se alejan más de 10° de 90° para que la UI las marque.

### Antes y después de medir (T2.1)
1. Antes de empezar: "¿Qué vas a medir?" Habitación / Objeto, y el interruptor "Todos los ángulos son rectos" (apagado). Ambas cosas se guardan en el ambiente (`tipo`, `angulosRectos`).
2. Al terminar: "¿Le querés poner nombre?", con un campo de texto y sugerencias según el tipo. "Guardar" usa el nombre; "Más tarde" usa `nombrePorDefecto(proyecto, tipo)`: "Habitación N" u "Objeto N", con N = uno más que el mayor número ya usado para ese tipo (así no se repite un nombre aunque se haya borrado uno).

### Plano armable (R2.2, T1.9 + T2.3)
- Cada figura (habitación u objeto) tiene su `ubicacion` (x, y, rotación) dentro del plano común; `aPlanoGeneral` ya la aplica.
- Gestos: un dedo arrastra la figura tocada; dos dedos (o los botones ↺ ↻) la rotan. Los botones rotan de a 90°; el gesto rota libre pero se "pega" a múltiplos de 15° si queda a menos de 3°.
- **Imán:** al soltar, si una pared de la figura queda a menos de 10 cm y a menos de 5° de ser paralela a una pared de otra figura, se gira y se corre lo mínimo para que queden alineadas y pegadas. Se elige el par de paredes más cercano.
- Una figura nueva aparece a la derecha de todo lo que ya está, sin superponerse.
- Los objetos se dibujan con línea punteada y pueden quedar adentro de una habitación. No suman m² (R2.3).
- Toda la lógica (mover, rotar, imán, qué figura está bajo el dedo, ubicación inicial) es pura, en `src/core/plano/`; la UI solo traduce gestos.

## Flujo de medición
1. Detectar piso (hit-test) → el usuario marca esquinas en orden → cerrar polígono.
2. Alto: marcar un punto en el piso y otro en el techo/pared alta (o ingresar a mano).
3. Revisión: plano 2D, m², perímetro; corregir lados con cinta métrica.
4. Departamento: cada ambiente se mide por separado; el usuario los ubica en el plano general arrastrando/rotando (unión automática queda para v2).

## Precisión: anclas y plano de medición (R1.5, R1.6, NF1)
Por qué se pierde la referencia: una marca guardada como número (x, y, z) queda fija en el sistema de coordenadas del celu, pero ARCore va corrigiendo su mapa mientras uno camina. Al volver al inicio, el mundo se reacomodó unos centímetros y el número ya no cae sobre la esquina real. Si el seguimiento se pierde, el origen puede incluso saltar.

1. **Anclas (`XRAnchor`).** Cada marca pide un ancla en el cuadro siguiente al toque (`XRFrame.createAnchor` con la posición estabilizada y la orientación de la superficie). En cada cuadro se lee su pose (`getPose(ancla.anchorSpace, espacio)`) y la marca se mueve a esa posición: cuando ARCore corrige el mapa, mueve las anclas con él. Si el equipo no tiene `anchors` o el ancla falla, la marca queda fija (como antes) y se indica. Deshacer o terminar borra el ancla (`delete()`).
2. **Reinicio de referencia.** Si el espacio de referencia emite `reset`, se olvida el piso estimado y el suavizado (sus números quedaron en el sistema viejo) y se avisa al usuario. Las marcas ancladas se reubican solas; las fijas quedan marcadas como dudosas.
3. **Plano de medición.** El plano lo define la primera marca del tramo/contorno según la normal de su superficie:
   - horizontal (piso, techo, mesa: normal a menos de 15° de la vertical, hacia arriba o abajo) → se mide en planta, proyectando a XZ (la convención de siempre);
   - vertical (pared, a menos de 15° de la horizontal) → se proyecta sobre el plano de esa pared (ejes: horizontal a lo largo de la pared y vertical);
   - inclinada o sin plano (impacto sobre puntos sueltos de un objeto) → distancia 3D.
   El usuario puede forzar "Horizontal" (útil para el techo, que suele verse solo como puntos sueltos) o "3D". Perímetro y área se calculan en ese plano.
4. **Superficies sin plano detectado.** Se usa un segundo hit-test con `entityTypes: ['point']` solo cuando el de planos no da nada. Es menos preciso: se avisa en pantalla.
5. **Marcas visibles y error de cierre.** Cada marca anclada se dibuja como un anillo, así se ve si quedó en su lugar. Al cerrar por cercanía, la distancia (en el plano) entre el toque y la primera marca es el *error de cierre*: un termómetro de la deriva acumulada.

Contrato: `ArSession.marcarPunto()` sigue devolviendo un `Punto3` suelto. Las anclas, la superficie del punto y el aviso de reinicio son extras de `WebXrArSession` (como `mostrarLineas`). Al integrar en T2.1 hay que decidir con Rori si suben al contrato (y a `FakeArSession`).

## Riesgos
- Precisión del hit-test (aprox. 1–5 %) y deriva al alejarse: mitigar con lados cortos, ortogonalizar esquinas casi rectas, corrección manual.
- Pisos sin textura o poca luz: aviso de calidad. Techos lisos y blancos casi nunca se detectan como plano: medir el contorno en el piso (misma planta) o usar puntos sueltos con modo Horizontal.
- Deriva del seguimiento al caminar: anclas por marca y error de cierre (ver arriba).
- Compatibilidad: solo celulares Android con ARCore y Chrome. Mostrar mensaje claro en iPhone/escritorio.

## Alternativas descartadas para v1
- App iPhone con LiDAR + RoomPlan: mejor precisión, plano automático; requiere instalar, iPhone Pro y Mac. Candidata a v2.
- App Android nativa: poca ganancia sobre la web.
- Safari iOS no soporta WebXR AR, por eso la web no anda en iPhone.
