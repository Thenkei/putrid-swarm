# Les gros plans des fouilles

![Les quarante gros plans, dans l’ordre des planches](previews/fouilles-details.webp)

Dans le carnet, la vignette reprend le détail de la photo qui accompagne le jeu. Les trois exceptions ont déjà leur propre décor animé ou peint. Ce sont l’épave, les disques et la vachette.

## Remplacer un détail

Les dix planches PNG sont dans [art/raw/search-views](../art/raw/search-views/). Chaque planche regroupe quatre vues de 384 × 1024 px, de gauche à droite. Les références viennent de `public/assets/plates/`. Pour remplacer une vue, conserver le cadrage et les trois autres vues de la planche. La mallette du cavalier a fait l’objet d’une retouche pour que son cadenas ait bien trois molettes.

Lancer `node tools/search-views.mjs garage` à la racine pour la planche `garage.png`, ou `node tools/search-views.mjs` pour tout exporter. L’outil lit [le plan de découpe](../tools/search-views.json), retire 9 px de chaque côté des raccords et crée des WebP de 304 × 851 px dans `src/assets/search-views/`. Le nom associe le lieu au coin de fouille, ce qui distingue les deux casiers et les deux étagères.

Dans [search-views.ts](../src/scenes/search-views.ts), `focus` règle la hauteur du détail à garder dans la bande étroite du téléphone. La photo du lieu reste en dessous pendant le chargement. La fenêtre et le visiteur passent devant quand le bruit monte. Le jeu en campagne charge le gros plan à l’ouverture de la fouille. Le carnet de test charge ses vignettes à mesure qu’on le parcourt.

Vérifier le plan de découpe avec `tests/search-views.test.ts`, puis contrôler les vignettes et les cadres des deux langues avec `pnpm puzzles:shots` sur le serveur de développement.

## Les bruits dans la rue

![Les trois distances à chaque fenêtre](previews/fouilles-fenetres.webp)

Le premier bruit fait tourner la tête du passant. Au deuxième, il se penche au carreau. Au troisième, il cogne contre la vitre. Les silhouettes restent distinctes de celles des voisins qu’Hugo peut croiser vivants le même jour. Le camion orange accompagne la routière du garage, les lettres du client de la poste s’envolent au-dessus du canal et le cuivre de la fanfare reste sur le pavé devant la mairie.

La quincaillerie conserve [la planche d’origine](../art/raw/search/at-the-window.png). Elle a servi de référence à la génération des [six autres fenêtres et du réveil](../art/raw/search-street/) avec l’outil d’images de Codex. Chaque planche garde le même regard depuis l’intérieur et le trait à l’encre. Le réveil montre la ruelle où s’éloignent les silhouettes.

Ces planches ont été peintes de nuit, sous la pluie, alors qu’un lieu ne se fouille que de jour. `tools/search-street.py` les éclaire en journée d’automne à partir de leurs propres traits. Il retire la pluie, éteint les réverbères, prend le ciel de `plate_drive_road.webp` et donne une ombre au passant. L’heure de la fouille se pose ensuite par-dessus, avec `streetLight` dans [day-rhythm.ts](../src/core/day-rhythm.ts) et `search-stories.css`.

Lancer `python tools/search-street.py`, avec NumPy, Pillow et OpenCV, pour produire les WebP de `src/assets/search-street/` et celui de la quincaillerie, `src/assets/search/at-the-window.webp`. Trois vues de 560 × 280 px se superposent dans une même image. La seconde traverse du cabanon tombe à 992 px sur la source, contre 1024 px ailleurs. Le réveil occupe une seule vue. Le scénario de `tools/before-dark-check.mjs` vérifie le passage de la vitre brisée au réveil puis le retour du passant au bruit suivant.

## Le boîtier de sirène

La vue `townhall.siren` ne vient plus de sa planche. `tools/siren-box.py` la recadre dans la peinture du boîtier que le joueur emporte, `art/raw/siren-box.png`, pour que l’objet fouillé soit celui qu’il pose ensuite sur le bureau. `tools/search-views.mjs` laisse donc cette case de côté.

## Direction commune

Ces vues ont été réalisées avec l’outil de génération d’images de Codex à partir des décors du jeu. Les indications de composition ci-dessous suivent l’ordre des cases de chaque planche.

> Four equal portrait paintings on a 1536 × 1024 sheet, edge to edge, in one row. Frame one distinctive object per strip at arm’s length. Keep it near the middle of the frame and shade the lower quarter for the caption. Carry the light and materials of the original French village interiors into each detail. Use graphic novel gouache, fine ink hatching, cream edges and charcoal shadows. Autumn sunlight picks out chipped enamel, rusty steel and worn wood. Vary the viewing angle. Keep people, lettering and interface elements out of the picture.

### `shed.png`

Référence `plate_loc_shed.webp`

1. `shed.planks` — In the gardener’s shed, raking warm sunlight through the window. A tumbled heap of chipped thick timber planks, two straight planks with a rough white chalk X on each resting across the stack. A long rake leaning up, autumn leaves below.
2. `shed.mesh` — Three tightly wound tangled metallic chicken wire rolls stand on a shed shelf. One end comes loose and curls into the amber light at centre, in sharp focus. A terracotta pot of marigolds high behind the rolls.
3. `shed.bench` — Close view into a forgotten workbench drawer pulled open in the olive green wooden bench, jumbled with seed packets printed with tiny carrots, a rusty lidded tin box and a glass jar with metal springs peeking through. A forgotten red glove rests on the worn tabletop.
4. `shed.drawers` — The tall narrow seed cabinet made of dozens of tiny wooden drawers with round brass knobs. Hero detail at centre, a tarnished little brass barrel combination padlock with three wheels, silver shackle joining two of the drawers. A torn paper seed packet caught at one corner.

### `tools.png`

Références `plate_loc_shed.webp` et `plate_loc_garage.webp`

1. `shed.toolwall` — In the gardener’s shed, raking warm light. A splintered hanging tool plank at a slant swivelling on a single iron nail against a dark olive tool wall. Rusty double-handled pruning shears with red grips and a little steel spanner hanging precariously side by side. Faint old tool silhouettes in chalk on the wall.
2. `shed.parcel-cache` — Ground-level view. A large heavy round blue water barrel in the shed, its base balanced on concrete blocks. At centre level a rather squashed brown postal parcel wrapped with fraying twine is stuck UNDER the barrel between the two little concrete blocks. A loose end leads out over cobbles toward viewer. Fallen oak leaves.
3. `garage.workbench` — Inside the greasy mechanic garage, hero angle on a powerful chipped red bench vice with forged battered steel jaws yawning open above a small bundle of big silver coil springs. Dark battery with red terminal behind. A blurred row of hanging spanners and sunlit high dusty window.
4. `garage.locker` — Close view of the mechanic’s battered olive steel locker, slotted vents, long shadows. The padlock hanging from the latch at the centre has a brass cylinder with exposed pin tumblers. A glimpse of red shotgun shells and brass bases inside through a narrow gap. Frayed blue overalls hanging on the edge.

### `garage.png`

Référence `plate_loc_garage.webp`

1. `garage.storeroom` — The mechanic’s storeroom lift in the dark back room, view into the cage with industrial metal grating, an imposing big mechanical steelyard with a round cream dial at centre on top of two heavy boxes of car parts and a salvaged alternator.
2. `garage.shelves` — Low angle looking up at an overloaded shelf about to collapse inside the garage, several worn greasy cardboard boxes bulging with steel car parts and a dark red square oil can with a screw cap. One large coil spring threatens to fall over the edge. Stacked tyres on shelf above.
3. `garage.toolchest` — Looking down into the open bottom drawer of a battered bright red steel mechanic’s tool chest. A tangle of beautiful forged spanners with two scratched white chalk X marks on the two most prominent spanners. Ball bearings and greasy scuffs, a glimpse of a sepia rag.
4. `garage.crossbow` — A long dark olive canvas shoulder case with leather straps and a closed zipper, under a scarred workbench. Center focus on an antique brass combination padlock with three wheels on the zip, with a tiny engraving of a flying swallow on the metal face above them. Intriguing, secretive, no contents visible.

### `hardware.png`

Référence `plate_loc_hardware.webp`

1. `hardware.timber` — Looking up at fallen oak rafters leaning together in the tall timber rack beneath the hardware shop rafters, two crossed timbers in front with a chalk X each in the slanting light. A big hand saw hanging on the wall behind.
2. `hardware.meshrolls` — Giant turned wooden reel of galvanized wire standing on end on the floor, unraveling in a series of tight kinks. A large rusty pair of pliers with red grips hanging from the wire by its jaws at centre. Backlit floorboards.
3. `hardware.springbin` — Top-down detail of an open compartment in the faded red-painted hardware bin, the hinged metal lid ajar at a precarious angle, a bright silver spring on its hinge. Coiled springs and metal brackets at the bottom. One dark purple thumbprint on the rim, not blood.
4. `hardware.shelves` — Heavy interlocking iron chain draped firmly across a wall of compartments full of fixings and spools of wire. Sharp focus on silver padlock in the middle, its side cut open to reveal five little springs and brass pins. Motes in the light.

### `counter.png`

Références `plate_loc_hardware.webp` et `plate_loc_grocery.webp`

1. `hardware.counter` — At the hardware counter. Close up of an ornate crank-operated brass cash register with dark old wooden cash drawer half open. In it a spare blue battery with a red terminal and a box of red shotgun shells with brass bases. Soft-focus background. No numbers.
2. `hardware.detector` — On the hardware shop workbench, a small dented olive police motion detector with an AMBER screen and an open casing exposing an old green circuit board. A little pencil resting on two small repair tags with marks too small to read. Green lamp and screwdriver on the wooden bench.
3. `grocery.batteries` — In a village grocery store, a tall glass-front display of little orange and black flashlight batteries, held shut with a three-wheel tarnished brass combination padlock, a red and white checked cloth peeking from a shelf above. No brands, no words.
4. `grocery.crates` — In the grocer’s fruit section, a wooden crate of colourful fresh apples in the foreground on the left pan of a brass beam scale. Two empty heavy S-shaped hooks dangle above it, from a rough rope leading to the rafters. Stacked empty wooden crates behind.

### `grocery.png`

Références `plate_loc_grocery.webp` et `plate_loc_post.webp`

1. `grocery.fridge` — Behind the grocery. Extreme detail of a long neglected light blue enamel commercial refrigerator. On the back a curling serpentine orange-copper cooling coil against a dark iron condenser grille, glinting in light, a droplet at the lowest bend.
2. `grocery.trolley` — At floor level, a shopping trolley made of metal wire has fallen onto its side in the old grocery store. A single blue-grey rubber caster sticking upward at centre, two rusty wing nuts hold the wheel to its steel fork. A dropped orange rolling away in front.
3. `grocery.backroom` — Behind the counter, the dark grocer’s back room is barred with a hasty barricade of weathered wooden boards, two marked with chalk crosses. Through a broken pane above the planks we glimpse wooden crates and a small red flashlight on its side in light.
4. `post.parcels` — Old French post office, close up of a battered low red trolley piled high with a variety of parcels, brown kraft paper and twine, a postal tube, unprinted paper labels with torn corners. Teal stamps. Empty pigeonhole racks blurred in background.

### `post.png`

Référence `plate_loc_post.webp`

1. `post.string` — Old yellow postal counter with a fraying ball of sisal string on a reel. The loose end loops across large tarnished brass wall hooks and tangles with stiff copper wire on its way, in sharp focus. A little old stamp pad sits behind.
2. `post.cage` — Inside the post office, wire mesh cage of registered mail. Warm ochre light playing across the worn navy blue padlock and brass keyhole at centre. The lock is cut away to show the pins. Blurred parcels and mailbags behind the mesh.
3. `post.sacks` — Two big patched and bulging canvas mail sacks tied at the neck with leather, stamped with a faded postal horn pictogram. An antique brass weighing pan with a few round weights in the foreground, the window behind the bags.
4. `post.bicycle` — Extreme close-up on the front wheel of a yellow postal bicycle standing upright. a fork and battered yellow mudguard, two cream envelopes with teal stamps caught in the spokes glinting in ray of light. Cobblestones and loose autumn leaves below.

### `station.png`

Références `plate_loc_post.webp` et `plate_loc_police.webp`

1. `post.minitel` — The postman’s working 1980s Minitel terminal on the scratched yellow postal counter. olive and beige bakelite housing, small convex DARK GREEN monochrome screen with a faint glowing square cursor and flip-down keyboard. Rain stained slip of paper trapped beneath, red postal stamp, no writing.
2. `police.radios` — Police station of rural France. A row of five old black police walkie talkies with long flexible antennas locked in a chunky charging dock inside a dark green shelf, shorted wire and small charred plug hanging down. A sickly glimmer of red.
3. `police.barriers` — Low viewpoint. A jumble of tipped-over grey steel crowd control barriers with tubular bars, heaped upon one another at the police station, two coarse chalk X marks on the thick metal tubes. Tower of stacked red and white traffic cones in the background.
4. `police.locker` — View into the unlocked evidence locker, a collection of sealed brown envelopes and translucent plastic bags with vivid dark red and blue wax seals. One bag with a glimpse of brass shell cases. Weathered steel doors and wire mesh. NO lettering on seals, evidence or tags.

### `municipal.png`

Références `plate_loc_police.webp` et `plate_loc_townhall.webp`

1. `police.cell` — Beyond a thick prison bar at left, an old police holding cell. Dramatic angled view of a single folding cot falling from the wall, frayed khaki cover, one heavy taut steel chain glinting in the sunlight at centre, coil springs lying on the floor.
2. `police.desk` — Close-up of the Chief’s desk, a big heavy antique red mechanical date stamp, poised over a stack of folded police reports and a small battery with a loop of cable. A dark police kepi with gold braid on the desk. A brass desk lamp. No legible writing.
3. `townhall.boards` — At the town hall booth, wooden election boards tipped over on top of one another, one broken. Faded torn red, blue and green posters showing black featureless head-and-shoulders silhouettes, a rough white chalk X on two wooden frames. French tricolour fabric at top. No text.
4. `townhall.pa` — The mayor’s hot live PA by the lectern, a chunky midcentury silver ribbed chrome microphone and black base on the step dangerously close to an old battered guitar amplifier, its power light glowing red. Coil of black cable on the floor. Above them is a sunny window with a tricolour swag.

### `townhall.png`

Référence `plate_loc_townhall.webp`

1. `townhall.sideboard` — Close view of the Mayor’s carved walnut sideboard front. A little round blue white and red French rosette pinned to the wood next to a solid golden three-wheel combination padlock joining the two door handles. Tricolour sash draped over the carved buffet top, brass candlestick.
2. `townhall.chairs` — Top of a teetering stack of old red metal folding chairs. One sticks out at a perilous angle, hanging on its hinge spring, faded cracked seat, silver hinges, cream painted walls and autumn sun through a tall window behind.
3. `townhall.leaflets` — Low view beneath the stage of a French election hall. Pile of colourful campaign cartons in faded reds, greens and blues, a rusty tin ballot box with a narrow slot and a dented crate of round tricolour badges and curling flyers. A tricolour bunting above. No lettering or numbers.
4. `townhall.siren` — Old civil defence siren control box hanging on a chipped wall at the town hall. A big red rotating beacon with ribbed glass over an open olive green electrical box with two bright brass terminals, old green circuit board and a faded gridded calendar tucked on the metal door. No legible words or numbers.
