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

## Bucle de juego

1. Los duendes producen recursos en sus oficios y consumen comida.
2. Tú construyes, mejoras y reparas; colocas faroles, pozos y tabernas para subir el ánimo.
3. Con camas libres, comida y buen ánimo llegan vecinos nuevos (con estilos que aún no tienes).
4. Los duendes te encargan misiones; cumplirlas da recursos, amistad y prendas especiales.
5. Mejorar el Salón del Burgo desbloquea edificios y excavaciones “hacia lo profundo” de la pared.
6. Envías duendes de viaje a otros burgos; vuelven con regalos e historias.

## Recursos

Madera · Piedra · Comida · Oro · Cristal arcano

## Edificios (12)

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

Cada nivel cambia el modelo (más plantas, chimeneas, estandartes, jardineras…). Los edificios se desgastan y producen menos por debajo del 50 %.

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

- **Pared:** una máscara invisible con un hueco escribe profundidad alrededor; el burgo, su cielo y su niebla viven *detrás* del plano de la pared. Marco de vigas, piedras sueltas y letrero tallado con el nombre del burgo. Las excavaciones amplían el terreno edificable hacia el fondo.
- **Piso:** diorama con corte de tierra estratificada, sombra sobre el suelo real, letrero en poste y giro libre. A tamaño grande (varios metros) puedes caminar entre las casas.

## Hoja de ruta

**Fase 1 – Prototipo jugable (esta entrega)**
Todo lo descrito arriba en AR Android y maqueta 3D universal.

**Fase 2 – Multijugador asíncrono e iPhone con sello**
- Cuentas y nube (propuesta: Supabase o Firebase) para guardar burgos.
- Visitar burgos reales de otros jugadores en modo lectura; tus duendes viajan a ellos y dejan regalos.
- Modo “sello impreso” para iPhone: una imagen en la pared que la cámara rastrea (6 grados de libertad, sin instalar nada).
- Varios burgos por jugador; colocar uno en la pared y otro en el piso.
- Sonido y música.

**Fase 3 – Nativo y VR**
- App iOS con ARKit (detección de paredes sin marcador, anclas persistentes entre sesiones).
- Modo VR inmersivo (Quest) y “entrar” a tamaño duende.
- Multijugador en tiempo real.

**Fase 4 – Arte final**
Decidir si se sustituyen los modelos procedurales por glTF generados con IA o hechos por un artista.

## Preguntas abiertas

Ver el mensaje de entrega de la fase 1: sonido, idioma, monetización, cuentas, referencias visuales concretas.
