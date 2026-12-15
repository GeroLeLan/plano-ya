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

## Lote 2: Integración (depende del lote 1)
**T2.1 Pantalla de medición** · Toca: `src/ui/scan/**` · Usa T1.1, T1.3/T1.4. Req: R1.*
**T2.2 Revisión y corrección** · Toca: `src/ui/review/**` · Usa T1.2, T1.5. Req: R3.*
**T2.3 Lista de proyectos y plano general** · Toca: `src/ui/projects/**` · Usa T1.5, T1.6. Req: R2.*, R4.1
**T2.4 Export PDF/PNG/JSON** · Toca: `src/export/**` · Usa T1.5. Req: R4.2, R4.3
**T2.5 PWA offline** · Toca: `public/manifest.webmanifest`, `src/sw.ts`. Req: NF2

## Lote 3: Validación
**T3.1 Test de punta a punta** con FakeArSession (Playwright): medir un ambiente → guardar → exportar.
**T3.2 Prueba de precisión real**: 5 ambientes vs cinta métrica, tabla de error en `docs/precision.md`. Req: NF1
