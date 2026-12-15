# Plan de tareas (v0.2, versión web)

Cada tarea está pensada para que **un agente la haga solo**: tiene archivos propios, entradas y salidas claras, y un criterio de "terminado" verificable con tests. Las tareas del mismo "lote" se pueden hacer en paralelo.

Formato de cada tarea: **Depende de** · **Toca** (solo esos archivos) · **Hecho cuando** · **Requisitos**.

## Lote 0: Cimientos (secuencial, lo hace el orquestador o un agente)
**T0.1 Esqueleto del repo**
- Toca: `package.json`, `vite.config.ts`, `tsconfig.json`, `.github/workflows/ci.yml`, `CLAUDE.md`, `index.html`, `src/main.ts`, `src/version.ts` (+ test de humo), `.gitignore`
- Nota: `index.html` y `src/main.ts` hacen falta para que el build y el deploy tengan algo que publicar.
- Hecho cuando: `npm test` y `npm run build` pasan en CI; deploy a GitHub Pages funcionando.

**T0.2 Contratos y tipos**
- Depende de: T0.1 · Toca: `src/core/model/types.ts`, `src/ar/ArSession.ts`
- Hecho cuando: las interfaces de design.md compilan y están revisadas por Rori. *Después de esto los contratos no se cambian sin pasar por el orquestador.*

## Lote 1: Módulos independientes (en paralelo, 1 agente cada uno)
**T1.1 Geometría** · Toca: `src/core/geometry/**`
- Área (shoelace), perímetro, largo de lados, ortogonalizar ángulos casi rectos, proyectar puntos 3D al plano del piso.
- Hecho cuando: tests con rectángulos, L y polígonos irregulares conocidos (error < 1e-6). Req: R1.3, R2.3

**T1.2 Modelo y correcciones** · Toca: `src/core/model/**` (menos types.ts)
- Crear proyecto/ambiente, renombrar, corregir un lado y recalcular. Req: R3.1, R3.2

**T1.3 Sesión AR simulada** · Toca: `src/ar/fake/**`
- `FakeArSession` que reproduce una secuencia de puntos (para tests y para desarrollar sin celular).

**T1.4 Sesión AR real (WebXR)** · Toca: `src/ar/webxr/**`
- `immersive-ar` + `hit-test` + `dom-overlay` con WebGL directo; retícula; detección de soporte. Req: R1.1, R1.2, R1.4, R4.4
- Hecho cuando: prueba manual en un Android real (checklist en el PR) + tests de detección de soporte.

**T1.5 Plano 2D (SVG)** · Toca: `src/plan2d/**`
- Dibuja ambiente/proyecto con cotas y m². Hecho cuando: tests de snapshot de SVG. Req: R1.3

**T1.6 Guardado** · Toca: `src/storage/**`
- IndexedDB, JSON con `version`, migración. Hecho cuando: tests con fake-indexeddb. Req: R4.1

**T1.7 Anclas y plano de medición** · Depende de: T1.4 · Toca: `src/ar/webxr/**`
- Anclas por marca, aviso de reinicio de referencia, plano de medición por superficie (horizontal, pared, 3D) con modo forzable, hit-test de puntos sueltos como respaldo, marcas visibles y error de cierre en la página de prueba. Ver design.md, "Precisión: anclas y plano de medición".
- Hecho cuando: tests con cuadros/anclas falsas (anclas que se mueven, reset, plano de pared y 3D) + prueba manual en un Android real (checklist en el PR). Req: R1.2, R1.5, R1.6, R3.3, NF1

**T1.11 Retícula de referencia e imán de esquinas** · Depende de: T1.7 · Toca: `src/ar/webxr/**`
- Etiqueta `⌀ 18 cm · a X m` al lado del anillo, punto central, anillo dibujado en el punto que se marca, memoria de paredes, esquinas candidatas y pegado con histéresis, botón para apagar el imán. Ver design.md, "Retícula de referencia e imán de esquinas".
- Hecho cuando: tests de `esquinas.ts` (rincón a 90° y a 100°, paralelas sin esquina, cruce lejano ignorado, pegado a 10 cm y no a 14 cm, histéresis, reset, imán apagado o sin paredes); ver la lista completa en design.md, test de la proyección de la etiqueta a la pantalla, y prueba manual en un Android real (checklist en el PR). Req: R1.2, R1.7, R1.8, NF1 · Modelo: Opus

**T1.12 Plano virtual: piso, techo o pared** · Depende de: T1.11 · Toca: `src/ar/webxr/**`
- `SuperficieTrabajo`, corte del rayo del centro con el plano elegido, estimador de la altura del techo, pared fija, extras `superficieTrabajo`, `altoTecho`, `estadoTrabajo`; selector en la página de prueba. Ver design.md, "Elegir piso, techo o pared".
- Hecho cuando: tests con cuadros falsos (rayo contra piso y techo virtuales sin hit-test, techo por alto escrito, por plano hacia abajo y por puntos sueltos con ruido y una pared, pared fija, rayo paralelo o hacia atrás sin punto, normal/orientación de cada plano) + prueba manual en un Android real. Req: R1.5, R1.9, NF1 · Modelo: Opus

## Lote 2: Integración (depende del lote 1)
**T2.1 Pantalla de medición** · Toca: `src/ui/scan/**` · Usa T1.1, T1.3/T1.4, T1.8. Req: R1.*, R3.1, R3.4
- Incluye: antes de medir, elegir Habitación/Objeto y "Todos los ángulos son rectos"; al terminar, preguntar el nombre (design.md, "Antes y después de medir").
**T2.2 Revisión y corrección** · Toca: `src/ui/review/**` · Usa T1.2, T1.5. Req: R3.*
**T2.3 Lista de proyectos y plano armable** · Toca: `src/ui/projects/**` · Usa T1.6, T1.9, T1.10. Req: R2.*, R4.1
- Incluye la vista "Plano": arrastrar, rotar e imán con la lógica de T1.9; guarda cada `ubicacion` al soltar.
**Integración del lote 2** · Lo hace el orquestador junto con T2.1/T2.3 · Toca: `src/main.ts`, `index.html`
- Rutas entre pantallas (`#/` lista, `#/p/<id>` plano, `#/p/<id>/medir` medición) y guardado en IndexedDB. Con `?simulado` en la URL la medición usa la FakeArSession, para probar el recorrido en la compu (regla 6).
**T2.4 Export PDF/PNG/JSON** · Toca: `src/export/**` · Usa T1.5. Req: R4.2, R4.3
**T2.7 Elegir piso, techo o pared al medir** · Depende de: T1.12 · Toca: `src/ui/scan/**`
- Antes de medir: Piso / Techo / Pared / Otra superficie (Piso por defecto en habitación, Otra en objeto) y, con Techo, el alto opcional. Midiendo: de dónde salió la altura del techo y qué hacer si falta. Req: R1.9
**T2.6 Cargar medidas a mano** · Depende de: T2.1, T2.3 · Toca: `src/ui/manual/**` (nuevo), `src/main.ts` (ruta `#/p/<id>/a-mano`), `src/ui/projects/PantallaPlano.ts` (solo el botón "Cargar a mano"). Ver design.md, "Cargar medidas a mano".
- Hecho cuando: tests de `contorno.ts` (rectángulo, L pared por pared con un giro a la izquierda, chanfle a 135°, números con coma, cierre que no da por 3 cm se reparte y la primera esquina no se mueve, cierre que no da por 50 cm se rechaza, contorno que se cruza, menos de 3 paredes, largos y ángulos fuera de rango, `angulosRectos` solo con todo a 90°) y recorrido en la compu con `npm run dev`. Req: R3.5, R2.2, R3.1, R4.4 · Modelo: Sonnet
**T2.5 PWA offline** · Toca: `public/manifest.webmanifest`, `src/sw.ts`. Req: NF2

## Lote 1b: Nombres, ángulos rectos y plano armable (pedido de Rori, 2026-12-15)
Se pueden hacer en paralelo con el lote 2 salvo donde dice "Depende de". Ver design.md, "Ángulos rectos, nombres y plano armable".

**T0.3 Contrato: tipo y ángulos rectos** · Lo hace el orquestador con OK de Rori · Toca: `src/core/model/types.ts`
- Agrega `tipo?: 'ambiente' | 'objeto'` y `angulosRectos?: boolean` a `Ambiente`, opcionales. Hecho cuando: compila y los tests de storage siguen pasando con proyectos viejos. Req: R2.3, R3.1, R3.4 · Modelo: Haiku

**T1.8 Ángulos rectos y nombres en el modelo** · Depende de: T0.3 · Toca: `src/core/geometry/**`, `src/core/model/**` (menos types.ts)
- `esquinasCorregidas` endereza si `angulosRectos` y después aplica las correcciones; `esquinasNoRectas(esquinas, gradosTolerancia)`; `crearAmbiente` acepta `tipo` y `angulosRectos`; `cambiarAngulosRectos(ambiente, si)`; `nombrePorDefecto(proyecto, tipo)`; `superficieTotal(proyecto)` sin objetos.
- Hecho cuando: tests con rectángulo y L ruidosos (con la opción quedan ángulos de 90° ± 1e-9 y el error del largo baja), corrección de cinta sobre contorno enderezado, aviso de esquina a 80°, nombres por defecto (con "Habitación 1" y "Habitación 3" ya usados da "Habitación 4"; los objetos cuentan aparte). Req: R2.3, R3.1, R3.2, R3.4 · Modelo: Sonnet

**T1.9 Lógica del plano armable** · Depende de: T0.3 · Toca: `src/core/plano/**` (nuevo, puro)
- `moverFigura`, `rotarFigura` (paso 90° y libre con enganche a 15°), `imanar(figura, otras, {distancia: 0.10, angulo: 5°})`, `figuraEnPunto`, `ubicacionInicial(proyecto, nueva)`. Trabaja sobre `esquinasCorregidas` + `ubicacion`.
- Hecho cuando: tests de mover/rotar (incluida la rotación alrededor del centro de la figura), imán que pega dos rectángulos a 6 cm y no los pega a 15 cm ni a 10°, ubicación inicial sin superposición. Req: R2.2 · Modelo: Opus

**T1.10 Plano 2D con correcciones y objetos** · Depende de: T1.8 · Toca: `src/plan2d/**`
- Dibuja con `esquinasCorregidas` (hoy usa `ambiente.esquinas` y se saltea las correcciones), objetos en línea punteada, total de m² sin objetos, figura seleccionada resaltada (opción `seleccionada?: string`).
- Hecho cuando: snapshots nuevos (proyecto con habitación + objeto adentro, ambiente con corrección). Req: R1.3, R2.2, R2.3, R3.2 · Modelo: Sonnet

## Lote 3: Validación
**T3.1 Test de punta a punta** con FakeArSession (Playwright): medir un ambiente → guardar → exportar.
**T3.2 Prueba de precisión real**: 5 ambientes vs cinta métrica, tabla de error en `docs/precision.md`. Req: NF1
