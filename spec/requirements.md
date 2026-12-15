# Requisitos (borrador v0.2)

> Estado: v0.4. Alcance aprobado por Rori el 2026-12-11; R1.5 y R1.6 pedidos por Rori el 2026-12-12 tras probar en el celu.

## Visión
Una app de celular que, usando la cámara, mide las dimensiones de una habitación y de un departamento completo, y entrega un plano con medidas y superficies.

## Usuarios
- Persona que quiere conocer las medidas de su casa/depto (mudanza, muebles, reformas).
- (Futuro) Profesionales: inmobiliarias, arquitectos, pintores.

## Decisiones abiertas
| # | Tema | Opciones | Recomendación |
|---|------|----------|---------------|
| D1 | Plataforma de la v1 ✅ | Página web (WebXR, Chrome Android) | Decidido 2026-12-11 |
| D2 | Precisión objetivo ✅ | ±2–5 cm en paredes de hasta 5 m | Decidido 2026-12-11 |
| D3 | Qué entrega ✅ | Plano 2D + m² por ambiente y total + export PDF/PNG | Decidido 2026-12-11 |
| D4 | Cuenta/nube ✅ | Sin cuenta, todo local en el celular | Decidido 2026-12-11 |

## Requisitos funcionales (EARS)
**R1. Escanear una habitación**
- R1.1 Cuando el usuario inicia un escaneo, la app debe mostrar la cámara con guías sobre cómo moverse.
- R1.2 Mientras escanea, la app debe detectar el piso y permitir marcar las esquinas del ambiente, mostrando el contorno sobre la imagen.
- R1.3 Cuando el usuario termina, la app debe mostrar el ambiente con largo, ancho, alto, perímetro y superficie (m²).
- R1.4 Si la cobertura es insuficiente (poca luz, movimiento rápido, zonas sin ver), la app debe avisarlo y sugerir cómo corregir.
- R1.5 El usuario debe poder medir sobre cualquier superficie, no solo el piso: techo, pared, mesa u otro objeto, aunque no sea una habitación. Cada tramo se mide sobre el plano de esa superficie; si no hay un plano claro (o el usuario lo elige), se mide la distancia 3D directa.
- R1.6 Mientras se mide, las marcas no deben perder su lugar: si el seguimiento corrige su mapa, las marcas (en especial la primera) se reubican solas sobre el lugar real. Si el sistema pierde la referencia y la reinicia, la app debe avisarlo. Al cerrar un contorno, la app debe informar el error de cierre (distancia entre el último toque y la primera marca).

**R2. Departamento completo (varios ambientes)**
- R2.1 El usuario debe poder escanear ambientes uno por uno dentro de un mismo "proyecto/departamento".
- R2.2 El usuario debe poder ubicar los ambientes en un único plano general (arrastrar/rotar). La unión automática queda para v2.
- R2.3 La app debe calcular la superficie total y por ambiente.

**R3. Revisar y corregir**
- R3.1 El usuario debe poder ponerle nombre a cada ambiente (Living, Dormitorio 1…).
- R3.2 El usuario debe poder corregir a mano una medida (ej. con cinta métrica) y la app debe recalcular.
- R3.3 El usuario debe poder medir punto a punto (modo "cinta métrica") cualquier distancia.

**R4. Guardar y exportar**
- R4.1 Los proyectos deben guardarse en el celular y poder reabrirse.
- R4.2 El usuario debe poder exportar el plano a PDF/PNG con medidas y m².
- R4.3 (Opcional) Exportar datos (JSON/CSV).
- R4.4 En navegadores sin soporte (iPhone, escritorio) la página debe explicarlo y permitir ver/editar proyectos guardados.

## Requisitos no funcionales
- NF1 Precisión: según D2; se valida contra cinta métrica/medidor láser en al menos 5 ambientes reales.
- NF2 Se abre desde un link, sin instalar; después funciona sin conexión (PWA).
- NF3 Privacidad: no se suben imágenes a ningún servidor en la v1.
- NF4 Escanear un ambiente típico debe llevar menos de 2 minutos.
- NF5 Unidades métricas por defecto (m, cm, m²), idioma español.

## Fuera de alcance (v1)
- Medir muebles u objetos sueltos en detalle.
- Presupuestos de materiales (pintura, pisos), quizá en v2.
- Edición colaborativa / nube.
