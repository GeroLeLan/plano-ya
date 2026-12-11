# Plano Ya: reglas para agentes

Página web (WebXR, Chrome Android) que mide ambientes con la cámara y arma un plano 2D con m².
Se trabaja con SDD: **la spec en `spec/` es la fuente de verdad.** Leé `spec/agents.md` antes de empezar.

## Reglas
1. Hacé **una sola tarea** de `spec/tasks.md` y tocá solo los archivos que lista en "Toca".
2. Si la spec está mal o le falta algo, frená y proponé el cambio a la spec. No lo "arregles" en el código.
3. No cambies los contratos (`src/core/model/types.ts`, `src/ar/ArSession.ts`) sin pasar por el orquestador y Rori.
4. Un PR por tarea, chico, con tests. Título con el ID: `T1.1: geometría`.
5. Cada test y cada PR cita el requisito que cubre (R1.3, NF1…).
6. Todo lo que no sea `src/ar/webxr/**` tiene que poder testearse sin celular (usá `src/ar/fake/`).
7. Usá el modelo más simple que alcance para la tarea (Opus para lo complejo, Sonnet para lo mecánico, Haiku para lo mínimo). La tabla está en `spec/agents.md`, regla 7.

## Comandos
- `npm ci`: instalar dependencias.
- `npm test`: tests (Vitest, archivos `src/**/*.test.ts`).
- `npm run build`: chequeo de tipos + build de producción en `dist/`.
- `npm run dev`: servidor local.

Antes de abrir un PR corré `npm test` y `npm run build`; CI corre lo mismo.

## Convenciones
- TypeScript estricto. Unidades en metros. Nombres de dominio en español (Ambiente, Proyecto, esquinas).
- Sin dependencias nuevas sin justificarlas en el PR.
