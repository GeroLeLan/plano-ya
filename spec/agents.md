# Cómo trabajamos con agentes (guía del proyecto)

## Roles
| Rol | Qué hace | Qué NO hace |
|-----|----------|-------------|
| **Orquestador** | Lee la spec, elige el próximo lote, le da a cada agente UNA tarea con su contexto mínimo, junta resultados, actualiza `tasks.md`. | No escribe código de features. |
| **Implementador** (1 por tarea) | Hace una sola tarea de `tasks.md`, solo en los archivos que dice "Toca", con tests. Abre un PR. | No cambia contratos (`types.ts`, `ArSession.ts`) ni archivos de otra tarea. |
| **Revisor** | Revisa cada PR contra los requisitos citados y los criterios de "Hecho cuando". Corre tests. | No arregla él mismo: devuelve comentarios. |
| **Rori (humana)** | Aprueba spec, contratos y cada merge. Prueba en el celu. | — |

## Reglas
1. **La spec es la fuente de verdad.** Si un agente descubre que algo de la spec está mal, se frena y lo propone como cambio a la spec, no lo "arregla" en el código.
2. **Contratos primero.** Los tipos e interfaces se aprueban antes del lote paralelo; así los agentes no se pisan.
3. **Contexto mínimo por agente:** la tarea, los requisitos que cita, `design.md` y los contratos. No toda la conversación.
4. **Un PR por tarea**, chico, con tests y el ID de tarea en el título (`T1.1: geometría`).
5. **Trazabilidad:** cada test/PR menciona el requisito (R1.3, NF1…).
6. **Paralelo solo si no comparten archivos.** Por eso cada tarea lista lo que toca.
7. **El modelo más simple que alcance.** Cada agente usa el modelo más barato que pueda hacer bien su tarea:

| Modelo | Para qué | Tareas |
|--------|----------|--------|
| **Opus** | Lo complejo o con mucha incertidumbre | T1.1 geometría, T1.4 y T1.7 WebXR, T1.9 plano armable, T1.11 retícula e imán, lote 2 (integración), orquestador |
| **Sonnet** | Lo mecánico, con contratos y tests claros | T1.2 modelo, T1.3 AR simulada, T1.5 plano SVG, T1.6 guardado, T1.8 ángulos rectos, T1.10 plano con correcciones, revisor |
| **Haiku** | Lo mínimo | T0.3 contrato chico, renombres, docs, chequeos rápidos |

Si un agente con un modelo más simple se traba o el revisor rechaza dos veces su PR, se reintenta con el modelo de arriba.

## Flujo por lote
```
Orquestador ──► Implementador T1.1 ─┐
            ├─► Implementador T1.2 ─┤
            ├─► ...                 ├─► Revisor (por PR) ─► Rori aprueba merge
            └─► Implementador T1.6 ─┘
                     ▲                         │
                     └──── comentarios ────────┘
```

## Cómo se arma en Claude Code
- `CLAUDE.md` en la raíz con las reglas de arriba (todos los agentes lo leen).
- Subagentes en `.claude/agents/`: `implementador.md` y `revisor.md`, cada uno con sus herramientas permitidas (el revisor solo lectura + correr tests).
- El orquestador es la sesión principal, que lanza un subagente por tarea del lote.
