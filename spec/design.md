# Diseño (v0.7)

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

3. Qué se guarda (T2.1): las esquinas en el plano en que se midió (en planta si fue piso, techo o mesa; sobre la pared si fue una pared). Medido en "3D libre" no se puede dibujar y se pide volver a medir. El alto queda en 0 hasta que se mida (pendiente).
4. Extras de WebXR (anclas, líneas, etiqueta, imán) **no suben al contrato**: la pantalla los usa si la sesión los tiene (`SesionMedicion` en `src/ui/scan/sesion.ts`, todos opcionales) y con la sesión simulada mide solo con `marcarPunto()`.

### Plano armable (R2.2, T1.9 + T2.3)
- Cada figura (habitación u objeto) tiene su `ubicacion` (x, y, rotación) dentro del plano común; `aPlanoGeneral` ya la aplica.
- Gestos: un dedo arrastra la figura tocada; dos dedos (o los botones ↺ ↻) la rotan. Los botones rotan de a 90°; el gesto rota libre pero se "pega" a múltiplos de 15° si queda a menos de 3°.
- **Imán:** al soltar, si una pared de la figura queda a menos de 10 cm y a menos de 5° de ser paralela a una pared de otra figura, se gira y se corre lo mínimo para que queden alineadas y pegadas. Se elige el par de paredes más cercano.
- Una figura nueva aparece a la derecha de todo lo que ya está, sin superponerse.
- Los objetos se dibujan con línea punteada y pueden quedar adentro de una habitación. No suman m² (R2.3).
- Toda la lógica (mover, rotar, imán, qué figura está bajo el dedo, ubicación inicial) es pura, en `src/core/plano/`; la UI solo traduce gestos.

## Cargar medidas a mano (R3.5, T2.6)
Sirve para quien ya midió con cinta, tiene un plano en papel o usa un equipo sin AR (iPhone, compu).

- **Dónde:** en el plano del proyecto, botón "Cargar a mano" al lado de "Medir". Está siempre, aunque el equipo no pueda medir con la cámara. Ruta `#/p/<id>/a-mano`.
- **Una sola pantalla:** qué es (Habitación / Objeto), cómo cargarlo, las medidas, el nombre (con las mismas sugerencias que al medir) y una vista previa con m² y perímetro que se actualiza mientras se escribe. Guardar con el nombre vacío usa `nombrePorDefecto`.
- **Rectángulo:** largo y ancho. Es el caso más común y el más fácil de escribir.
- **Pared por pared:** una fila por pared, en orden, recorriendo el contorno: largo y, al final de la pared, "doblo a la derecha / izquierda" y el ángulo entre las dos paredes (90° de entrada; 135° para un chanfle). Se pide el ángulo entre paredes y no "cuánto giro" porque es lo que se mide con una escuadra o un transportador. La última pared no tiene giro: cierra contra la primera. Mínimo 3 paredes; se agregan y quitan filas.
- **Números:** en metros, con coma o punto (`3,45` o `3.45`). Largo mayor que 0 y hasta 100 m; ángulo entre 1° y 179°.
- **Cómo se arma la figura** (lógica pura, `src/ui/manual/contorno.ts`): se arranca en (0, 0) mirando a +x; cada pared avanza su largo y al final se gira `180° − ángulo` (a la derecha suma, a la izquierda resta; con la y hacia abajo del SVG, derecha es sentido horario en la pantalla).
- **Error de cierre:** con medidas reales el final de la última pared casi nunca cae justo en el inicio. Si la diferencia es de hasta `máx(5 cm, 1 % del perímetro)`, se reparte entre las esquinas en proporción al largo recorrido hasta cada una (regla de la brújula: la esquina 0 no se mueve, la última se mueve casi todo) y se avisa `No cerraba por X cm: lo repartí entre las paredes`. Si es mayor, no se guarda y se avisa cuánto falta: casi seguro hay un largo o un giro mal escrito.
- **Ángulos rectos:** el rectángulo, y la carga pared por pared con todos los ángulos en 90°, se guardan con `angulosRectos: true`, así `esquinasCorregidas()` termina de enderezar lo que quede del reparto y las correcciones de cinta (R3.2) mantienen las esquinas a 90°.
- **Validaciones:** si el contorno se cruza a sí mismo, no se guarda. El alto queda en 0, igual que al medir con la cámara (pendiente).
- La figura se arma con `armarFigura` (la misma de T2.1), así entra al plano a la derecha de lo que ya hay, igual que una medida con la cámara. Contrato: no cambia.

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

## Retícula de referencia e imán de esquinas (R1.7, R1.8, T1.11)

### Medida al lado del anillo y punto central (R1.7)
- El anillo mide siempre lo mismo en el mundo real: **18 cm de diámetro exterior** (14 cm el interior). Como se dibuja apoyado en la superficie, se ve más chico cuanto más lejos está. Por eso sirve de regla: si al lado de una baldosa de 30 cm el anillo no se ve como algo más de la mitad, el hit-test está poniendo el punto a otra profundidad.
- Al lado del anillo, en el overlay, se muestra `⌀ 18 cm · a 1,4 m` (diámetro y distancia del celu al punto). La etiqueta se ubica proyectando a la pantalla el centro del anillo y el punto a 9 cm de él hacia la derecha de la cámara (matriz de proyección × vista); la distancia entre los dos es el radio en pantalla y la etiqueta va justo a la derecha y se oculta si el punto queda atrás de la cámara o fuera de la pantalla. Se hace con HTML en el overlay y no con texto en WebGL: dibujar letras en WebGL directo exige una textura de fuente, mucho código para una etiqueta.
- Punto central: un disco de 1 cm de diámetro, del mismo color que el anillo.
- **Lo que se ve es lo que se marca:** el anillo y su punto se dibujan en el punto que devuelve `marcarPunto()` (estabilizado, pegado al piso o a la esquina), no en el impacto crudo de ese cuadro. Con el celu quieto es la mediana de 400 ms; moviéndolo es el último impacto, así que no se atrasa. La orientación sigue siendo la de la superficie apuntada.

### Imán de esquinas (R1.8)
**Qué ofrece WebXR en Chrome de Android y por qué no se usa cada cosa:**
| Opción | Estado | Por qué no alcanza sola |
|--------|--------|-------------------------|
| `plane-detection` (`frame.detectedPlanes`) | Borrador, fue detrás de un flag en Chrome; no se puede contar con él | Además los bordes de los polígonos de ARCore no llegan a la pared: no marcan la esquina |
| `depth-sensing` | Disponible en equipos con ARCore Depth | Mapa de profundidad chico (≈160×90) y ruidoso justo en los bordes y rincones |
| Hit-test contra planos | Ya lo usamos; ARCore detecta paredes (planos verticales) si tienen algo de textura | Una pared lisa y blanca a veces no se detecta |

**Decisión:** usar solo lo que ya tenemos, el hit-test, de otra manera. Un rincón real es el cruce de tres planos: el piso (o el techo) y dos paredes. Medir en el medio de una pared es más preciso que apuntar al rincón (en el rincón el hit-test duda entre dos planos y suele haber zócalos o muebles). Entonces:
1. **Memoria de paredes.** Cada vez que el impacto **crudo** de un cuadro cae en un plano vertical (`superficie = 'vertical'`), se lo suma a una pared. Una pared se guarda como una recta en planta (XZ): normal `n` (la normal del impacto proyectada a XZ y normalizada) y `d = n·p`. Como ARCore no garantiza el signo de la normal, se compara como recta: dos rectas son la misma pared si el ángulo entre ellas, módulo 180°, es menor a 5° y el punto nuevo está a menos de 3 cm de la recta guardada (antes de comparar se da vuelta `n` si apunta al revés). Al sumar un impacto se actualizan `n` y un punto de la recta con una media móvil, y `d` se recalcula a partir de los dos (peso 1/k con k = muestras, tope 30, así pesa lo reciente). Cada pared guarda además el tramo visto: mínimo y máximo de la posición a lo largo de la recta. Hasta 12 paredes; si hace falta lugar se descarta la que hace más tiempo que no se ve. Un `reset` del espacio las borra (R1.6). Los ajustes chicos del mapa de ARCore no se siguen (no hay anclas por pared): por eso solo se recuerda lo visto en la sesión y pesa lo reciente.
2. **Esquinas candidatas.** Para cada par de paredes cuyas rectas forman un ángulo de **45° a 135°** (o sea, rectas a 45° o más entre sí), el cruce de las dos rectas en planta es la esquina. El error del cruce crece como 1/sen(ángulo), por eso no se aceptan ángulos más cerrados; los rincones raros se marcan a mano. Se ignora el cruce si cae a más de **3 m** del tramo visto de alguna de las dos paredes (dos paredes que se cruzarían lejos, en otra habitación). Así, apuntar al medio de una pared de 4 m alcanza para su esquina a 2 m.
3. **Pegado.** Orden en cada cuadro: estabilizador → pegado al piso (`TOLERANCIA_PISO`) → pegado a la esquina. Si el punto apuntado está en una superficie horizontal (piso o techo) y a menos de **12 cm** en planta de una esquina candidata, se elige la más cercana y el punto pasa a ser la esquina, a la altura (`y`) del punto ya pegado al piso. La esquina pegada se identifica por su par de paredes y se recalcula en cada cuadro (las rectas se van ajustando). Se suelta cuando el punto apuntado **antes de pegar** queda a más de 15 cm de esa esquina, deja de ser horizontal o una de las dos paredes se borra (histéresis, así no titila en el borde). Mientras está pegado, la retícula cambia de color (violeta), la etiqueta dice `esquina` y el celu vibra una vez al pegarse.
4. **Un solo punto.** El punto pegado es el que usan `marcarPunto()`, `marcarAnclado()`, la línea en vivo y el anillo. No hay forma de marcar "el de abajo".
5. **Precisión esperada.** ARCore ubica cada pared con unos 2–5 cm de error y los zócalos la corren un poco, así que la esquina pegada puede errar unos centímetros. Ayuda sobre todo cuando el rincón está tapado o el hit-test duda. Por eso es **apagable**: botón "Imán de esquinas: sí/no" en la página de prueba (encendido por defecto). Si está apagado o no hay dos paredes, todo funciona como antes.
6. **Sin celu:** la memoria de paredes y el cálculo de esquinas son lógica pura (`src/ar/webxr/esquinas.ts`) con tests de paredes falsas: rincón a 90° y a 100°, paredes paralelas (no hay esquina), pared vista desde los dos lados (normales opuestas = una sola pared), pared de 4 m apuntada en el medio (pega en la esquina a 2 m), cruce a más de 3 m del tramo (se ignora), pegado a 10 cm y no a 14 cm, histéresis (pegada sigue a 14 cm, se suelta a 16 cm), reset, imán apagado o sin paredes (el punto no cambia), tope de 12 paredes.

**Dibujo del anillo:** la matriz del impacto (`matrizImpacto`) conserva su orientación (la de la superficie; en un punto suelto, la que da el navegador) y se le reemplaza la traslación por el punto final. Si el celu se mueve rápido, el anillo y la superficie real pueden diferir un instante: es aceptable.

**Etiqueta:** una función pura `proyectarAPantalla(proyeccion, vista, punto)` devuelve la posición en la pantalla (0–1 en x e y, y hacia abajo) o null si el punto queda atrás de la cámara o afuera. Se usa la primera vista (en Chrome de Android hay una sola). `WebXrArSession` no toca el DOM: expone `estadoReticula()` con la posición en pantalla del centro del anillo y su radio en pantalla, el diámetro, la distancia y si está pegado a una esquina, y la página ubica el elemento HTML en su `onReticula`.

Contrato: no cambia. `marcarPunto()` devuelve el punto ya pegado. El imán (`imanEsquinas(si)`) y `estadoReticula()` son extras de `WebXrArSession`, como `superficieActual`.

## Elegir piso, techo o pared: plano virtual (R1.9, T1.12, T2.7)
**Por qué fallaba el techo (prueba de Rori, 2026-12-15):** ARCore detecta superficies por su textura. Un techo liso casi nunca aparece como plano, así que el anillo no sale o cae en puntos sueltos sin normal. En modo automático eso pasa a "3D libre", que después no se puede guardar como figura; o el rayo pega en una pared y se mide sobre la pared.

**Idea:** si el usuario dice en qué plano marca, no hace falta que ARCore lo vea. Alcanza con conocer el plano (su altura, o la recta de la pared) y cortar en cada cuadro el **rayo del centro de la pantalla** (posición del visor, dirección −Z de su orientación, el mismo rayo del hit-test) con ese plano: `t = n·(q − o) / n·dir`, válido si `0 < t ≤ 8 m` y el rayo no es casi paralelo. Es geometría con la pose del celu, que ARCore sigue bien aunque la superficie no tenga textura. Lo que se cruce (muebles, lámparas, paredes) se ignora.

`SuperficieTrabajo = 'auto' | 'piso' | 'techo' | 'pared'`:
- **auto** (Otra superficie): todo como antes (hit-test, plano de medición según la primera marca, R1.5).
- **piso:** plano `y = alturaPiso` (el `EstimadorPiso` de siempre). Hasta tenerla no hay punto y se pide apuntar al piso.
- **techo:** plano `y = alturaTecho`, que sale de:
  1. el alto que escribe el usuario (`altoTecho`), sumado a la altura del piso (hace falta el piso: se pide apuntar al piso primero); si no,
  2. impactos de planos horizontales mirando hacia abajo (techo detectado, raro pero el mejor dato): con 5 o más se usa su promedio; si no,
  3. impactos de puntos sueltos a más de 30 cm por encima del celu: franjas de 2 cm; se toma la franja que, sumada a sus dos vecinas, junta más impactos (mínimo 15) y la altura es la mediana de esos impactos. Una pared da puntos repartidos en toda la altura; el techo los concentra en una franja. Para no inventar un techo con el celu quieto (cada cuadro da el mismo punto), un punto nuevo cuenta solo si está a más de 5 cm del anterior que contó, y los de la franja ganadora tienen que abarcar al menos 30 cm en planta (revisor del PR 23).
  Mientras no hay altura no hay punto y se pide "apuntá al techo unos segundos, mejor cerca de una lámpara o moldura, o escribí la altura".
- **pared:** la primera vez que el impacto crudo cae en un plano vertical se fija esa pared (normal horizontal y un punto, de la memoria de paredes de T1.11). Desde ahí se corta el rayo con su plano.

Con piso/techo/pared el punto cortado pasa por el estabilizador y el imán de esquinas (piso y techo cuentan como horizontales). La orientación del punto es la del plano (normal arriba en el piso, abajo en el techo, la de la pared), así las anclas y la cinta lo tratan igual. La cinta mide en planta con piso o techo (`cambiarModo('horizontal')`) y sobre la pared con pared. Calidad: mala si el rayo pega a más de 4 m o de costado (más de 70° con la normal), como con el hit-test.

**Precisión (importante para el techo):** si la altura del plano tiene un error `dh` y el celu está a `H` del plano, todo lo marcado queda escalado alrededor del celu por `(H + dh) / H`: el error relativo de cada largo es `dh / H`. Con el celu a 1,1 m del techo, 1 cm de error en la altura es ≈ 0,9 % (≈ 3,6 cm en una pared de 4 m). El piso se estima con muchos impactos de plano (milímetros); el techo por puntos sueltos puede errar 1–3 cm. Por eso: **escribir el alto del techo medido con cinta es lo más preciso**, y se muestra de dónde salió la altura (escrita, techo detectado o estimada). Medir en el piso sigue siendo lo más exacto cuando las esquinas se ven.

Contrato: no cambia. `superficieTrabajo(s)`, `altoTecho(m | null)` y `estadoTrabajo()` son extras de `WebXrArSession`, como el imán. `FakeArSession` no los necesita (la pantalla los llama solo si existen).

## Riesgos
- Precisión del hit-test (aprox. 1–5 %) y deriva al alejarse: mitigar con lados cortos, ortogonalizar esquinas casi rectas, corrección manual.
- Pisos sin textura o poca luz: aviso de calidad. Techos lisos y blancos casi nunca se detectan como plano: elegir Techo (plano virtual, R1.9), mejor escribiendo el alto.
- Deriva del seguimiento al caminar: anclas por marca y error de cierre (ver arriba).
- Compatibilidad: solo celulares Android con ARCore y Chrome. Mostrar mensaje claro en iPhone/escritorio.

## Alternativas descartadas para v1
- App iPhone con LiDAR + RoomPlan: mejor precisión, plano automático; requiere instalar, iPhone Pro y Mac. Candidata a v2.
- App Android nativa: poca ganancia sobre la web.
- Safari iOS no soporta WebXR AR, por eso la web no anda en iPhone.
