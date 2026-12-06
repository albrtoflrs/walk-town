# Texturas y cielo

Todas las texturas de esta carpeta y el cielo HDRI de `public/env/` vienen de [Poly Haven](https://polyhaven.com) y tienen licencia **CC0** (dominio público). Se generan con `scripts/fetch_textures.py`.

Cada material tiene tres mapas: color (`<nombre>.jpg`), normales (`_n.jpg`) y ARM (`_arm.jpg`: oclusión en R, rugosidad en G, metal en B). Hay dos tamaños: 512 px en esta carpeta (calidad media y baja) y 1024 px en `hd/` (calidad alta). Se ajustó su color medio a la paleta del juego.

| Archivo | Recurso original |
| --- | --- |
| stone | stone_wall_04 |
| plaster | clay_plaster |
| roof | clay_roof_tiles_02 (en escala de grises, se tiñe por material) |
| slate | roof_slates_02 (en escala de grises) |
| planks | old_planks_02 |
| timber | rough_wood |
| cobble | cobblestone_floor_01 |
| thatch | thatch_roof_angled |
| soil | excavated_soil_wall |
| wall | clay_plaster (desaturada y aclarada) |
| brick | castle_brick_07 |
| grass | leafy_grass (capa de detalle en gris, la tiñe el bioma) |
| dirt | forest_ground_04 (capa de detalle) |
| rock | rock_face_03 (capa de detalle) |
| env/sky_1k.hdr | kloofendal_48d_partly_cloudy_puresky (1K) |
