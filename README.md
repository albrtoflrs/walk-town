# Walk-town

**Un burgo medieval de duendecillos que vive dentro de tu pared… o sobre tu piso.**

![Burgo saliendo de un hueco en la pared](docs/img/pared.jpg)

| De noche | Terrazas al excavar | Sobre el piso |
| --- | --- | --- |
| ![](docs/img/pared-noche.jpg) | ![](docs/img/terrazas.jpg) | ![](docs/img/piso-costa.jpg) |

Walk-town es un juego 3D de realidad aumentada para el navegador. Apuntas la cámara del teléfono a una pared, tocas, y el yeso se rompe: del hueco sale una repisa de tierra y raíces con un pueblo entero que sube en terrazas hacia el interior del muro: casas de entramado, un molino, humo en las chimeneas, agua que se mueve y duendecillos que trabajan, comen, charlan y duermen. El burgo se queda anclado donde lo pusiste; al acercarte lo ves más grande y al caminar a su alrededor cambia la perspectiva, como si de verdad hubiera algo detrás del yeso.

> Estado: **Fase 3 – actividades y minijuegos.** Ver la [hoja de ruta](docs/GDD.md#hoja-de-ruta).

## Qué hay en la fase 1

- **AR sin marcadores (Android, Chrome):** detección de paredes y suelo con WebXR (hit-test), ancla en el mundo real, burgo que sale de un hueco roto en la pared (yeso desprendido, ladrillo viejo, musgo, enredaderas) sobre una repisa que proyecta sombra en tu pared real, y que se adentra en el muro en terrazas (máscara de oclusión); o como diorama sobre el piso. Tamaño ajustable de 25 cm a 6 m (a tamaño grande puedes “entrar” caminando).
- **Maqueta 3D (iPhone, escritorio, cualquier navegador):** el mismo burgo dentro de una pared pintada o como diorama sobre la mesa, con cámara orbital y modo “entrar” que sigue a un duende a su altura.
- **Pantalla de carga** con un viaje nocturno por el bosque hasta un pueblo con faroles y luciérnagas.
- **8 ubicaciones** con terreno, vegetación, agua, cielo y partículas propias: Claro del Bosque Viejo, Orilla del Lago Espejo, Paso Nevado, Pantano, Acantilado, Valle del Otoño, Cañón de Arenisca e Isla Flotante Arcana.
- **Duendecillos:** 11 especies (duende, trasgo, gnomo, seta, musgo, corteza, flor, piedra, cornudo, ratonero, astado), **20 estilos** iniciales, 8 personalidades con su propia cara y diálogos.
- **Guardarropa mágico-medieval:** 9 sombreros (+ sin sombrero), 8 camisas, 7 pantalones, 7 calzados y 14 tintes.
- **Nombres:** bautiza a cada duende y a tu burgo (el nombre aparece tallado en el letrero sobre el hueco).
- **Jugabilidad:** 12 edificios con 3–4 niveles, 5 recursos, producción, hambre/energía/ánimo, desgaste y reparación, llegada de vecinos, 20 misiones encadenadas que te piden los propios duendes, expansiones “hacia lo profundo” de la pared (cada excavación abre una terraza más alta, con muro de contención y escalera), viajes a burgos vecinos de los que vuelven con regalos e historias.
- **Física** (Rapier) para barriles, cajas, calabazas, heno y troncos: los empujas con el dedo y los duendes los apartan al pasar.
- **Agua** con olas, espuma en la orilla según la profundidad real, reflejo del cielo y brillo del sol/luna; **ciclo día/noche** con ventanas que se encienden, humo y halos de faroles.
- **Interfaz** de madera y pergamino hecha a mano en CSS/SVG (sin imágenes ni emojis), tipografías IM Fell English SC y EB Garamond.
- Guardado automático en el dispositivo y producción mientras no juegas (hasta 2 h).

## Gráficos (fase 2)

- **Materiales PBR** de Poly Haven (color, normales y ARM: oclusión y rugosidad) a 1K en calidad alta y 512 px en media/baja.
- **Terreno con mezcla de capas** (hierba, tierra y roca triplanar en los taludes) teñidas por el bioma, sin repetición visible y con orillas mojadas.
- **Iluminación por imagen (HDRI)**, sombras suaves y **postprocesado** en la maqueta: oclusión ambiental (N8AO), resplandor, tilt-shift de miniatura, tono fílmico ACES, viñeta y antialias SMAA.
- **Burgo mucho más profundo:** hasta 8 excavaciones y 22 filas (antes 4 y 14), con terrazas anchas al fondo. El terreno llega 23 casillas detrás del muro.
- **Valle lejano** en modo pared: campos de cultivo, bosques, río o lago según el bioma, el pueblo amurallado de Burgo Viejo con campanario, un castillo sobre un peñasco y montañas nevadas, todo con perspectiva aérea; de noche se encienden sus ventanas.
- **Calidad gráfica** automática según el teléfono (Alta, Media o Baja), que puedes cambiar en **Burgo › Gráficos**.

## Actividades (fase 3)

| Carrera de tablones | Entrega en globo |
| --- | --- |
| ![](docs/img/carrera.jpg) | ![](docs/img/globo.jpg) |

- **Estrellas:** la moneda de prestigio. Se ganan con misiones, peticiones, minijuegos, vetas ricas y expediciones, y se gastan en **fachadas** para cada edificio (Teja roja, Paja dorada, Musgo viejo, Piedra noble, Real, Arcana), **ropa especial** para los duendes y **globos** de colores.
- **Peticiones:** cada duende pide favores según su oficio (el huertano quiere riego, el tabernero pescado, el leñador troncos…). Se ven en **Juegos › Peticiones** con su progreso y un botón para jugar o entregar.
- **Recolección a mano:** por el burgo aparecen troncos caídos, vetas de piedra, setas y alguna geoda; tócalos varias veces para recogerlos. Las vetas ricas brillan y dan una estrella.
- **Expediciones:** desde la ficha de un duende, envíalo con el escarabajo de carga (cuesta comida). Vuelve con vetas ricas para picar, estrellas y planos de fachadas.
- **Torre del Globo** (nuevo edificio): un globo de aire caliente sobrevuela el burgo.
- **5 minijuegos** (botón **Juegos**):
  - *Pesca en la orilla:* tira cuando el corcho se hunda.
  - *Riego de brotes:* riega los montoncitos que tiemblan; tres riegos y brotan setas, flores o una trufa dorada.
  - *Cuervos ladrones:* espanta la bandada antes de que robe la despensa (también llegan solos de vez en cuando).
  - *Entrega en globo:* pilota el globo, recoge fardos en el aire y suéltalos sobre la diana.
  - *Carrera de tablones:* una carretilla por una vía elevada alrededor del burgo; cambia de carril, esquiva barriles y coge monedas.

## Gráficos y mundo ampliado (fase 4)

| Aldeas vecinas en la mesa | Puente de caballete |
| --- | --- |
| ![](docs/img/aldeas.jpg) | ![](docs/img/aldea-puente.jpg) |

| Duendes nuevos | Vestuario con vista 3D | Mejora con vista previa |
| --- | --- | --- |
| ![](docs/img/duendes.jpg) | ![](docs/img/vestuario.jpg) | ![](docs/img/mejora.jpg) |

- **Duendes rehechos:** cabeza esculpida (pómulos, mandíbula, cuencas), ojos con iris, pupila y brillo que **parpadean**, cejas y boca según la personalidad, pelo peinado, manos con dedos, codos y rodillas que se doblan al andar y bailar. Piel con dispersión subsuperficial; telas con trama, cota de malla con anillas y metal que refleja.
- **Interfaz visual:** el vestuario muestra al duende en 3D (se gira arrastrando, doble toque para que baile) y cada prenda tiene su miniatura con el duende puesto. La lista de duendes lleva retratos; «Construir» muestra cada edificio en 3D y la ficha de un edificio enseña cómo quedará al mejorarlo.
- **Aldeas vecinas** (Expandir › Aldeas vecinas): ancla hasta 4 aldeas junto a tu burgo —leñadora, cantera, granja o villa mercader—, cada una produce para ti y crece hasta nivel 3. En la mesa son islas de tierra unidas por **puentes de madera**; a través de la pared aparecen en el valle con **caminos y puentes de piedra** sobre el río.
- Árboles, hierba y rocas con hojas y texturas fotográficas (CC0) y árboles lejanos sin facetas.

## Clima, sucesos y modo libre (fase 5)

| Nevada | Fiesta con fuegos artificiales | Lluvia |
| --- | --- | --- |
| ![](docs/img/nevada.jpg) | ![](docs/img/fiesta.jpg) | ![](docs/img/lluvia.jpg) |

| Modo libre | Caravana mercader | Decoración |
| --- | --- | --- |
| ![](docs/img/modo-libre.jpg) | ![](docs/img/caravana.jpg) | ![](docs/img/decoracion.jpg) |

- **Clima dinámico:** sol, nubes, lluvia, tormenta con relámpagos, nevada y niebla, según el lugar del burgo. Se ve (cielo con nubes, suelo mojado que brilla, tejados y árboles que se cubren de nieve) y se juega: la lluvia da +40 % a huertos y molinos, la nieve baja la comida y sube el cristal, la niebla hace brotar más setas y geodas y los rayos pueden dañar un edificio. El botón «Clima» del lateral dice qué hace el tiempo ahora.
- **Sucesos al azar:** un **cofre del tesoro** que se abre a toques, una **caravana mercader** con tres trueques, un **duende viajero** que pide quedarse a vivir (con su retrato 3D) y la **fiesta del burgo**: todos bailan y cada toque en el suelo lanza **fuegos artificiales**.
- **Decoración** (Construir › Decoración): fuente con agua, estatua del fundador, banco, parterre de flores, estandarte que ondea, hoguera, arco florido y espantapájaros. Baratos, dan ánimo y casi no se desgastan.
- **Modo libre** (en el menú): una partida aparte, sin tocar tu burgo ni la nube, con recursos infinitos y todo desbloqueado. El panel «Libre» controla la hora y su velocidad, fija el clima, lanza cualquier suceso, invita a cualquiera de los 20 duendes, excava todo, funda todas las aldeas, sube todo al máximo y muda el burgo a otro lugar.

## Multijugador asíncrono

Entra con tu correo en **Burgo › Cuenta y vecinos** (sin contraseña: llega un **código de 6 cifras** al correo). Tu burgo se guarda en la nube y aparece en el mapa de los demás. Envía duendes con mercancía a los burgos de otros jugadores: si allí hay mercado la venden y vuelven con oro (el anfitrión se lleva un 10 %). Los visitantes aparecen de verdad en tu burgo y firman en el libro de visitas. Detalles en [docs/GDD.md](docs/GDD.md#multijugador-asíncrono-supabase).

El servidor es Supabase (esquema en `supabase/migrations/`). Para usar otro proyecto, define `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY` (clave *publishable*) al compilar.

## Cómo probarlo en tu teléfono

WebXR y la cámara exigen **HTTPS**. Dos opciones:

**A. Desde tu computadora en la misma Wi-Fi (desarrollo):**

```bash
npm install
```

```bash
npm run dev
```

Vite muestra una dirección tipo `https://192.168.x.x:5173`. Ábrela en Chrome del teléfono Android y acepta el aviso del certificado local.

**B. Publicado en GitHub Pages:** el repositorio incluye un flujo (`.github/workflows/deploy.yml`) que construye y publica el juego en cada push a `main`. Requiere que el repositorio sea público (o un plan de GitHub con Pages privado) y activar *Settings → Pages → Source: GitHub Actions*.

### Compatibilidad

| Dispositivo | Modo |
| --- | --- |
| Android con Chrome/ARCore | AR en pared y piso (completo) |
| iPhone / iPad (Safari) | Maqueta 3D. Safari aún no soporta WebXR AR; el modo con sello impreso llega en la fase 2 y la app nativa con ARKit en la fase 3 |
| Visores (Quest) | Maqueta en navegador; modo inmersivo VR en la fase 3 |
| Escritorio | Maqueta 3D |

## Controles

- **Tocar un duende:** te saluda y abre su ficha (nombre, necesidades, vestuario, charla, viaje).
- **Tocar un edificio:** mejorar, reparar, cambiar la fachada o derribar.
- **Tocar troncos, vetas o setas:** recogerlos a mano (varios toques).
- **Juegos:** minijuegos, peticiones de los duendes y tienda de estrellas (también tocando el contador de estrellas).
- **Tocar un barril/calabaza:** empujón físico.
- **Construir:** elige el edificio y toca el suelo (en AR apunta con el centro de la pantalla y pulsa *Construir aquí*).
- **Rombo dorado sobre un duende:** tiene una misión para ti. **Interrogación:** la cumpliste, ve a cobrar.
- **Tiempo:** normal → rápido → pausa.
- **Mover (AR):** vuelve a colocar el burgo en otra pared o piso.

## Estructura del código

```
src/
  App.ts                 Orquesta carga → menú → juego (AR o maqueta)
  loading/               Pantalla de carga (bosque nocturno)
  world/                 Terreno, agua, vegetación, cielo, edificios, portal en la pared, partículas, texturas procedurales
  goblins/               Modelo por piezas, comportamiento (A*), burbujas
  game/                  Economía, misiones, actividades (estrellas, peticiones, recursos a mano, expediciones), efectos, guardado
  minigames/             Pesca, riego, cuervos, globo y carrera
  physics/               Rapier (objetos sueltos + duendes cinemáticos)
  xr/ARView.ts           WebXR: hit-test, anclas, pared/piso, toques
  view/MaquetaView.ts    Vista sin cámara
  ui/                    HUD, hojas de pergamino, diálogos, menú, iconos SVG
  data/                  Biomas, especies, estilos, ropa, edificios, misiones, diálogos, nombres
docs/GDD.md              Documento de diseño
```

## Optimización

- Edificios fusionados en una sola malla por material; árboles, rocas, hierba y flores instanciados (una llamada de dibujo por tipo).
- Duendes en 6 piezas con colores por vértice y un único material compartido.
- Texturas fotográficas ligeras (JPEG, 512 px salvo en calidad alta) con versión procedural de respaldo; el agua sólo genera triángulos donde hay agua.
- El valle lejano se construye sólo en modo pared, con una rejilla que se espacia con la distancia y árboles de pocos polígonos instanciados; la cantidad depende de la calidad gráfica.
- Postprocesado, resolución de sombras y densidad de píxeles según la calidad (en RA no hay postprocesado).
- Partículas (luciérnagas, nieve, hojas, humo, halos) calculadas por completo en la GPU.
- Una sola luz con sombras, cuyo encuadre se adapta a la escala del burgo; densidad de píxeles limitada en móviles.
- El motor de física se carga en paralelo durante la pantalla de carga.

## Recursos y licencias

La geometría es **procedural y original** (generada por código). Las texturas de piedra, revoque, tejas, paja, madera, empedrado, tierra y ladrillo son fotográficas de [Poly Haven](https://polyhaven.com) con licencia **CC0**, a 512 px y 1K, igual que el cielo HDRI (ver `public/textures/LICENSE.md`); si alguna no carga, el juego usa su versión procedural. El sistema está preparado para sustituir piezas por modelos glTF libres (CC0) o generados por IA al final del proyecto. Tipografías: IM Fell English SC y EB Garamond (SIL Open Font License).
