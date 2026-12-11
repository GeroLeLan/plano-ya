# Plano Ya

Página web que mide habitaciones y departamentos con la cámara del celular (WebXR en Chrome para Android, sin instalar nada) y arma un plano 2D con medidas y m².

## Cómo se trabaja: SDD (Spec-Driven Development)

Primero se escribe y revisa la especificación; recién después se escribe código. Todo cambio de alcance pasa primero por la spec.

| Archivo | Qué contiene |
|---|---|
| [spec/requirements.md](spec/requirements.md) | Qué tiene que hacer la app y cómo se verifica |
| [spec/design.md](spec/design.md) | Arquitectura, módulos y contratos entre ellos |
| [spec/tasks.md](spec/tasks.md) | Plan de tareas por lotes, cada una independiente |
| [spec/agents.md](spec/agents.md) | Cómo se reparte el trabajo entre agentes (orquestador, implementadores, revisor) |

## Estado

Spec v0.2. Falta confirmar el alcance (precisión, entregables, sin nube) antes de arrancar la tarea T0.1.
