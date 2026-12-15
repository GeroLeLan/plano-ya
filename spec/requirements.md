# Requisitos (borrador v0.2)

> Estado: v0.5. Alcance aprobado por Rori el 2026-12-11; R1.5 y R1.6 pedidos por Rori el 2026-12-12 tras probar en el celu; R1.7 y R1.8 pedidos el 2026-12-15; R3.5 (cargar a mano) pedido el 2026-12-15; R1.9 (elegir piso, techo o pared) pedido el 2026-12-15 tras probar el techo.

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
- R1.7 La retícula debe servir de referencia de escala: al lado del anillo la app muestra cuánto mide de verdad (su diámetro en cm) y a qué distancia está, así el usuario compara el anillo con algo conocido (una baldosa, un zócalo) y ve si el punto quedó a la profundidad correcta. En el centro del anillo hay un punto que es exactamente el lugar que se guarda al tocar Marcar.
- R1.9 Antes de medir, el usuario debe poder elegir dónde va a marcar las esquinas: **Piso**, **Techo**, **Pared** u **Otra superficie** (automático, como hasta ahora). Con Piso, Techo o Pared la app debe medir sobre ese plano aunque no lo detecte como superficie (un techo liso, un piso con muebles), ignorando lo que se cruce en el camino. Para el techo, la app estima su altura sola o el usuario la escribe; mientras no la sepa, lo dice y explica cómo ayudarla.
- R1.8 Cuando la app ya vio dos paredes que se cruzan y el usuario apunta al piso (o al techo) cerca de la esquina que forman (a menos de 12 cm, ver design.md), la retícula debe pegarse sola a esa esquina (imán de esquinas), con un aviso visible de que se pegó. El usuario puede apagar el imán. Si no hay paredes detectadas, la retícula funciona como antes.

**R2. Departamento completo (varios ambientes)**
- R2.1 El usuario debe poder escanear ambientes uno por uno dentro de un mismo "proyecto/departamento".
- R2.2 Después de medir, el usuario debe poder acomodar sus figuras (habitaciones y objetos) en un único plano común: arrastrar, rotar (de a 90° o libre) y, cuando una pared queda cerca y casi paralela a otra, la app debe pegarlas (imán). Lo acomodado se guarda. La unión automática queda para v2.
- R2.3 La app debe calcular la superficie total y por ambiente. Los objetos (mesa, placard…) muestran su superficie pero no suman al total.

**R3. Revisar y corregir**
- R3.1 Cuando el usuario termina de medir una habitación u objeto, la app debe preguntarle si le quiere poner nombre, con sugerencias (Living, Cocina, Dormitorio / Mesa, Placard…). Puede saltearlo: queda un nombre por defecto ("Habitación 2", "Objeto 1") y se puede cambiar después.
- R3.2 El usuario debe poder corregir a mano una medida (ej. con cinta métrica) y la app debe recalcular.
- R3.3 El usuario debe poder medir punto a punto (modo "cinta métrica") cualquier distancia.
- R3.4 Antes de empezar a medir, el usuario debe poder elegir qué mide (habitación u objeto) y marcar "Todos los ángulos son rectos". Con esa opción la app ajusta el contorno a ángulos de 90° repartiendo el error, y avisa si alguna esquina se aleja más de 10° de 90° (probablemente no es recta). Viene apagada y se puede prender o apagar en la revisión sin volver a medir.
- R3.5 El usuario debe poder cargar una habitación u objeto a mano, sin la cámara, escribiendo sus medidas: como rectángulo (largo y ancho) o pared por pared (el largo de cada pared y, al final de cada una, si se dobla a la derecha o a la izquierda y el ángulo entre las dos paredes, 90° de entrada). La figura queda igual que una medida con la cámara: con nombre, en el plano armable y guardada. Si las medidas no cierran por poco, la app reparte la diferencia entre las paredes y lo avisa; si no cierran por mucho, avisa cuánto falta y no guarda. Funciona también en equipos que no pueden medir con la cámara (R4.4).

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
- Medir muebles u objetos sueltos en detalle (su contorno sí se mide, R1.5 y R3.4; el volumen o las formas curvas no).
- Presupuestos de materiales (pintura, pisos), quizá en v2.
- Edición colaborativa / nube.
