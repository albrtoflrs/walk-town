# Walk-town · Documento de diseño

## Visión

Un pueblo medieval en miniatura que vive *dentro* de tu casa. La cámara del teléfono abre un hueco en tu pared (o un diorama sobre tu piso) y al otro lado hay un burgo de duendecillos con su propio cielo, su clima y su hora del día. No es un juego de estrategia frío: es un lugar al que vuelves a ver cómo está tu gente.

**Pilares**

1. **Está ahí de verdad.** El burgo queda anclado donde lo pusiste; acercarte, alejarte y rodearlo cambia la vista. La pared tiene profundidad: lo que hay detrás del hueco sólo se ve a través del hueco.
2. **Cada duende es alguien.** Nombre, especie, personalidad, cara, ropa y opiniones propias. Te piden cosas y te lo agradecen.
3. **Cuidar antes que optimizar.** Hambre, ánimo, casas que gotean. El burgo prospera si lo atiendes, no si lo exprimes.
4. **Artesanal.** Interfaz de madera y pergamino, ilustración en vez de “panel de control”.

## Decisiones tomadas (con el cliente)

| Tema | Decisión |
| --- | --- |
| Dispositivos | iPhone y Android |
| Tecnología | Web 3D: Three.js + WebXR (sin instalar, enlace directo) |
| AR en Android | WebXR sin marcadores (hit-test + anclas), pared y piso |
| AR en iPhone | Máxima calidad posible: maqueta 3D ya; sello impreso (rastreo de imagen) en fase 2; app nativa con ARKit en fase 3 |
| Estilo 3D | Fantasía semi-realista (PBR, luz y materiales creíbles) |
| Duendes | Mezcla total de especies y proporciones |
| Interfaz | Madera + pergamino (sellos de lacre, tinta sepia) |
| Pantalla de carga | Viaje animado por el bosque hasta un pueblo de noche con faroles |
| Multijugador | Asíncrono primero (visitas y viajes), tiempo real después |
| Modelos 3D | Libres/procedurales ahora; al final se decide si se generan con IA |
| Primera entrega | Prototipo AR jugable |
| Teléfonos de prueba | Redmi Note 11S (Android) y iPhone 14 Pro Max |
| Visitas entre burgos | Los duendes visitantes comercian en el mercado |
| Cuentas | Solo correo (enlace mágico / código) |
| Servidor | Supabase |
| Distribución | Web instalable (PWA); sin tiendas por ahora |
| Retos | Amenazas suaves: tormentas, plagas, un troll que roba comida |
| Descuido | Los duendes se entristecen y alguno puede irse del burgo |
| “Entrar” al burgo | Controlar a un duende en tercera persona |
| VR con visor | Más adelante |
| Eventos de temporada | No por ahora |
| Aspecto de los duendes | Tiernos y redondos |
| Música | Tranquila: laúd, flauta, arpa |
| Voces | Balbuceo inventado con tono según la emoción |
| Idiomas | Español + inglés |
| Monetización | Gratis, sin monetizar por ahora |
| Texturas | CC0 de Poly Haven (fotográficas) en lugar de procedurales |

## Bucle de juego

1. Los duendes producen recursos en sus oficios y consumen comida.
2. Tú construyes, mejoras y reparas; colocas faroles, pozos y tabernas para subir el ánimo.
3. Con camas libres, comida y buen ánimo llegan vecinos nuevos (con estilos que aún no tienes).
4. Los duendes te encargan misiones; cumplirlas da recursos, amistad y prendas especiales.
5. Mejorar el Salón del Burgo desbloquea edificios y excavaciones “hacia lo profundo” de la pared.
6. Envías duendes de viaje a otros burgos; vuelven con regalos e historias.
7. Recoges a mano troncos, vetas y setas que aparecen por el burgo, y mandas expediciones con el escarabajo de carga (gastan comida) para descubrir vetas ricas, estrellas y planos.
8. Los duendes te piden favores según su oficio; los minijuegos y la recolección los cumplen.
9. Las **estrellas** (misiones, peticiones, juegos, expediciones) se gastan en fachadas, ropa especial y globos.

## Recursos

Madera · Piedra · Comida · Oro · Cristal arcano · **Estrellas** (prestigio: no se producen, se ganan jugando)

## Edificios (13 + 8 decoraciones)

| Edificio | Tamaño | Función | Desbloqueo |
| --- | --- | --- | --- |
| Salón del Burgo | 3×2 | Corazón del pueblo; su nivel (1–4) desbloquea todo | Inicial |
| Cabaña | 2×2 | 2/3/4 camas | — |
| Huerto | 2×2 | Comida | — |
| Leñador | 2×2 | Madera | — |
| Cantera | 2×2 | Piedra | — |
| Pozo | 1×1 | Ánimo | — |
| Farol | 1×1 | Ánimo, luz nocturna | — |
| Taberna | 3×2 | Mucho ánimo, algo de oro | Salón 2 |
| Mercado | 2×2 | Oro | Salón 2 |
| Herrería | 2×2 | +10 % producción global por nivel | Salón 2 |
| Molino | 2×2 | Mucha comida | Salón 3 |
| Torre del Mago | 2×2 | Cristal arcano | Salón 4 |
| Torre del Globo | 2×2 | Globo de aire caliente; minijuego de entregas | Salón 2 |

Cada nivel cambia el modelo (más plantas, chimeneas, estandartes, jardineras…). Los edificios se desgastan y producen menos por debajo del 50 %.

## Actividades y minijuegos (fase 3)

Adaptado del documento de mecánicas del cliente al estilo de Walk-town (medieval, duendes, materiales naturales): nada de dirigibles ni tiburones; en su lugar globos de remiendos, cuervos y carretillas.

| Mecánica del documento | En Walk-town |
| --- | --- |
| Recolección activa | Troncos, vetas, setas y geodas que aparecen en el burgo; varios toques para recoger. Vetas ricas: más recursos y 1 estrella. |
| Expediciones con mascota de carga | Escarabajo de carga; 3 niveles (20/45/90 de comida, ~2/4/8 min). Vuelven con vetas ricas, estrellas y planos de fachadas. |
| Peticiones de habitantes | Según el oficio del duende (huerto → riego/setas, taberna → pesca/comida, mercado → globo…). Dan 1–2 estrellas, oro y amistad. |
| Estrellas / prestigio | Moneda de cosméticos: 7 fachadas, 5 globos, 6 prendas especiales. |
| Riego en el suelo | *Riego de brotes*: 8 montoncitos, 26 riegos; setas (comida), flores (oro), trufa dorada (estrella). |
| Pesca | *Pesca en la orilla*: tirar justo cuando el corcho se hunde; trucha, carpa, lucio, bota vieja, pez dorado. |
| Vuelo y entrega de cargas | *Entrega en globo* (requiere Torre del Globo): recoger fardos en el aire y soltarlos sobre la diana. |
| Pista de patinaje / obstáculos | *Carrera de tablones*: 3 vueltas por una vía elevada, 3 carriles, barriles y monedas. |
| Defensa contra amenazas aéreas | *Cuervos ladrones*: llegan solos cada 10–17 min si hay despensa (huerto, taberna, mercado, molino); las urracas roban oro. |
| Personalización | Fachadas por edificio, ropa con estrellas, globos. |

Cada minijuego tiene 45 s de descanso tras jugarlo, guarda el récord y da recursos y hasta 2 estrellas.

## Aldeas vecinas

Desde **Expandir › Aldeas vecinas** se anclan hasta 4 aldeas alrededor del burgo (oeste, este, noroeste, noreste). Cada parcela libre se ve como un islote con una estaca y un banderín.

| Tipo | Produce (nivel 1) | Edificios |
| --- | --- | --- |
| Aldea leñadora | 4 madera/min | leñadores, cabañas, pozo |
| Pueblo cantero | 3 piedra/min | canteras, herrería, cabañas |
| Granja del valle | 5 comida/min | molino, huertos, taberna |
| Villa mercader | 1,6 oro + 0,2 cristal/min | mercado, taberna, torre |

- La 1.ª aldea pide Salón nivel 1; la 2.ª, nivel 2; la 3.ª, nivel 3; la 4.ª, nivel 4. Fundar cuesta madera, piedra y oro (sube con cada aldea); crecer a nivel 2 y 3 también (el 3 pide cristal).
- La producción se multiplica como la de los edificios (×1, ×1,8, ×2,6) y por el ánimo del burgo.
- **Mesa:** islas de tierra con su corte de estratos, unidas por puentes de caballete con barandilla. **Pared:** explanadas del valle con camino de tierra, faroles y puentes de piedra donde cruza el río.

## Clima y sucesos

| Clima | Efecto |
| --- | --- |
| Soleado | Los duendes se animan poco a poco |
| Nublado | — |
| Lluvia | Huertos y molinos +40 % |
| Tormenta | Huertos y molinos +40 %; cada rayo puede dañar un edificio |
| Nevada | Comida −15 %, cristal +30 % |
| Niebla | Los recursos a mano brotan el doble de rápido |

- El clima cambia solo cada pocos minutos con pesos por bioma (más nieve en el paso nevado, más niebla en el pantano, más sol en el cañón).
- Cada 2–4 minutos llega un suceso: cofre (oro), caravana (3 trueques durante ~3 min), duende viajero (se queda si hay cama) o fiesta (si hay taberna y buen ánimo: 35 s de baile y fuegos; al acabar, +15 % de ánimo y 1 estrella).

## Decoración

Fuente, estatua del fundador, banco, parterre, estandarte, hoguera, arco florido y espantapájaros: casillas 1×1 (fuente 2×2), coste bajo, algo de ánimo, desgaste mínimo y sin trabajadores.

## Modo libre

Partida aparte (se guarda en otra ranura y no sube a la nube). Recursos infinitos, estrellas y requisitos del Salón ignorados, ropa y fachadas desbloqueadas, sin sucesos al azar ni daños por rayos. Panel «Libre» con tres pestañas: cielo y sucesos (hora, velocidad, clima, lanzar sucesos), mundo (excavar todo, fundar aldeas, todo al máximo, reparar, lluvia de recursos, mudar a otro bioma) y duendes (invitar cualquiera de los 20 estilos, fiesta).

## Las 8 ubicaciones

Claro del Bosque Viejo (estanque, luciérnagas) · Orilla del Lago Espejo (sauces, niebla) · Paso Nevado de Cuernoalto (pinos, nieve, río) · Pantano de las Mil Ranas (charcas, esporas, setas gigantes) · Acantilado de las Gaviotas (mar con oleaje) · Valle del Otoño Eterno (hojas cayendo, río) · Cañón de Arenisca Roja (oasis, palmeras, cactus) · Isla Flotante Arcana (cristales, setas, arroyo mágico).

## Duendecillos

**Especies (11):** duende de bosque, trasgo, gnomo barbudo, duende seta, duende de musgo, duende de corteza, duende flor, duende de piedra, duende cornudo, duende ratonero, duende astado.

**Personalidades (8):** alegre, gruñón, soñador, valiente, tímido, sabio, travieso, glotón. Cambian cejas, boca y frases.

**20 estilos iniciales:** Leñadora del roble, Aprendiz de mago, Trasgo tabernero, Gnomo herrero, Seta recolectora, Guardián de musgo, Pastora de corteza, Bardo florido, Cantero tozudo, Caballero de juguete, Cabrero cornudo, Ratonera chismosa, Druida astado, Trasgo pescador, Abuelo dormilón, Hada de setas, Mercader de piedra, Exploradora de corteza, Florista tímida, Bufón de musgo.

**Guardarropa**

- Sombreros (9 + sin sombrero): gorro puntiagudo, sombrero de mago, capucha de viajero, corona de hojas, yelmo con penacho, boina de bardo, sombrero de seta, corona dorada (misión), gorro de dormir.
- Camisas (8): túnica de lino, chaleco de pastor, cota de malla, delantal de herrero, toga arcana, capa de explorador, jubón acolchado, camisa con cordones.
- Pantalones (7): calzas, bombachos, pantalón de cuero, falda de clan, pantalón remendado, mallas a rayas, calzones cortos.
- Calzado (7): botas de cuero, zapatos rizados, zuecos, sandalias, escarpes de hierro, pies descalzos, botines de cascabel.
- 14 tintes: granate, bermellón, calabaza, ocre, musgo, pino, turquesa, índigo, púrpura real, brezo, cuero, ceniza, lino, carbón.

**Comportamiento:** caminan por una rejilla con A*, van a comer cuando tienen hambre, trabajan de día en su oficio, duermen en su cabaña de noche, charlan entre ellos, bailan junto a la taberna al atardecer, saludan cuando los tocas y empujan objetos físicos al pasar.

## Misiones (20, encadenadas)

Un techo para todos · Barrigas llenas · ¿Cómo me llamo? · Moda del burgo · Hacha y paciencia · Agua fresca · Piedra sobre piedra · Un salón digno · Más vecinos · Mejor que ayer · Una jarra al final del día · Luces en la noche · Hacia lo profundo · Goteras · Día de mercado · Martillo y yunque · El viento trabaja · Un burgo de verdad · Secretos arcanos · Corona del burgo.

## Pared y piso

- **Pared:** el yeso se rompe en un hueco irregular (ladrillo viejo a la vista, grosor del muro, manchas de humedad, musgo, grietas y enredaderas). Las 3 primeras filas forman una **repisa** que sale del muro (masa de tierra y raíces, guirnalda de farolillos, barriles) y proyecta sombra sobre la pared real; el letrero con el nombre cuelga bajo su borde. Detrás del plano de la pared, una máscara invisible deja ver el resto solo a través del hueco: el burgo sube en **terrazas** (muros de contención con escalera) y cada excavación añade una terraza más alta al fondo. Nada puede construirse a caballo entre dos terrazas ni sobre una escalera; los duendes cambian de terraza solo por las escaleras.
- **Piso:** diorama con corte de tierra estratificada, sombra sobre el suelo real, letrero en poste y giro libre. A tamaño grande (varios metros) puedes caminar entre las casas.

## Multijugador asíncrono (Supabase)

- **Cuenta:** solo correo (enlace mágico o código). Un burgo por cuenta; se guarda en la nube cada ~20 s y al salir. Al entrar en otro dispositivo se usa la copia más reciente; si la cuenta ya tenía un burgo distinto, el jugador elige cuál conservar.
- **Firma:** nombre público del jugador (p. ej. «la Pared del Salón») que ven los vecinos.
- **Viajes:** desde la ficha de un duende → «Enviar de viaje». Destinos: burgos públicos de otros jugadores (al azar, activos en los últimos 60 días) o los burgos de cuento de siempre. A un burgo real se lleva carga (madera, piedra, comida, cristal; máx. 50 por tipo y 80 en total) y un mensaje de hasta 140 letras. Máximo 4 duendes de viaje a la vez.
- **Mercado:** si el destino tiene mercado, la carga se vende a 1,25× su valor + 2 de oro; el anfitrión cobra un 10 % de comisión. Sin mercado, la carga vuelve con 3 de oro de propina.
- **Visitantes:** el duende viajero aparece de verdad en el burgo anfitrión, va al mercado, se puede tocar y hablar con él, y se marcha a los ~2 min. Queda en el **libro de visitas** (Burgo › Cuenta y vecinos).
- **Seguridad:** RLS en todas las tablas; las visitas solo se crean y cobran con funciones del servidor que comprueban quién llama, limitan la carga y fijan los precios. Solo viaja la apariencia del duende. El esquema está en `supabase/migrations/`.

## Hoja de ruta

**Fase 1 – Prototipo jugable (entregada)**
Todo lo descrito arriba en AR Android y maqueta 3D universal.

**Fase 2 – Mundo vivo y multijugador asíncrono**
- ✅ Texturas PBR de Poly Haven (CC0) con versiones ligeras para móvil.
- Duendes más tiernos y redondos; controlar a un duende en tercera persona al “entrar”.
- Música tranquila (laúd, flauta, arpa), ambiente y balbuceo de duendes con tono emocional.
- Amenazas suaves (tormenta, plaga, troll ladrón) y tristeza/abandono si se descuida el burgo.
- Español + inglés.
- PWA instalable (icono, pantalla completa, funciona sin conexión).
- ✅ Cuentas por correo y burgos en Supabase; visitas reales donde los duendes comercian en el mercado.
- iPhone: modo “sello impreso” (imagen rastreada por la cámara) para anclar el burgo sin instalar nada.

**Fase 3 – Actividades (entregada)**
- ✅ Estrellas, peticiones por oficio, recolección a mano, expediciones, 5 minijuegos, fachadas, globos y ropa con estrellas.

**Fase 4 – Calidad gráfica y mundo ampliado (entregada)**
- ✅ Duendes humanizados (cara esculpida, parpadeo, manos, articulaciones) y materiales de tela, metal y piel.
- ✅ Vestuario y construcción con vistas 3D y miniaturas; vista previa de mejoras.
- ✅ Aldeas vecinas ancladas con puentes y caminos (4 parcelas, 4 tipos, 3 niveles).
- ✅ Vegetación fotográfica (hojas, frondas y hierba reales).

**Fase 5 – Clima, sucesos y modo libre (entregada)**
- ✅ Clima dinámico con efectos visuales y de juego.
- ✅ Sucesos interactivos: cofre, caravana mercader, duende viajero y fiesta con fuegos artificiales.
- ✅ 8 decoraciones colocables.
- ✅ Modo libre con panel de control.

**Fase 6 – VR y tiempo real**
- Modo VR inmersivo con visor.
- Multijugador en tiempo real.
- Revisar si se publica en tiendas (con app nativa ARKit para iPhone).

**Fase 7 – Arte final**
Sustituir modelos procedurales por glTF generados con IA: Midjourney o Higgsfield para el concepto, Tripo AI para el modelo 3D con esqueleto (alternativa: Meshy).

## Preguntas abiertas

- Referencias visuales concretas (duendes, edificios, interfaz) y qué evitar.
- Ajustes que el cliente quiera tras probar el prototipo en sus teléfonos.
