# Images des fouilles

Les 43 coins de fouille utilisent 129 images WebP dans `src/assets/search/`. Les 128 planches de
[`art/raw/search/`](../art/raw/search/) comprennent un seul sac pour les deux plans qui entourent le butin.
Les [prompts des planches](ART_SEARCH_PROMPTS.md) décrivent la série complète. Les tableaux ci-dessous servent
à remplacer une pièce à la fois.

Les [40 gros plans du carnet](ART_SEARCH_VIEWS.md) ont leur propre série de dix planches et leur outil d’export.
Ils illustrent le lieu précis où Hugo pose la main, y compris dans le bilan d’un échec.

![Les fouilles en jeu](previews/fouilles-peintes.webp)

## Remplacer une image

1. Générer l'image avec le prompt de sa ligne, précédé du préfixe de sa famille (plus bas). Demander la plus grande
   taille possible, au rapport largeur/hauteur indiqué.
2. L'enregistrer sous `art/raw/search/<nom>.png`. Un objet reste sur son fond magenta : l'outil le détoure.
3. Lancer `python tools/search-props.py <nom>` (`opencv-python`, `numpy`, `pillow`).

Sans argument, la commande régénère toute la série. Elle utilise les dimensions de `tools/search-frames.json`.
Chaque ligne donne la largeur et la hauteur du fichier, puis la position et la taille de la silhouette (x, y, largeur,
hauteur). Les fonds opaques remplissent le cadre. Les six panneaux superposés et les cinq personnages de chaque
bande de rue gardent leurs marges pour que les découpes restent fixes. Pour le sac, régénérer les deux plans ensemble.
Vérifier ensuite les raccords sur `/puzzles.html` dans les deux langues.

La colonne **Gabarit** indique l'origine du cadrage initial. Une *découpe* vient du tableau du lieu,
un *montage* en assemble plusieurs morceaux et un *dessin* vient de l'outil. Ces gabarits restent
disponibles en secours si le PNG manque. Les pièces marquées *peinture* demandent le PNG d’origine.

## Préfixes

Objet, à mettre devant chaque prompt marqué **O** :

> Hand-inked 2D game illustration with fine hatching, crisp dark brown outlines and warm painterly colouring, rural French
> village in autumn, worn and slightly rusty. One single object, centred, fully visible, soft light from the upper left.
> Background: one perfectly flat pure magenta #FF00FF, no ground, no cast shadow, no gradient; no magenta or pink on the
> object. No text, no letters, no numbers, no logo, no watermark, no frame.

Fond, à mettre devant chaque prompt marqué **F** :

> Hand-inked 2D game illustration with fine hatching, crisp dark brown outlines and warm painterly colouring, rural French
> village in autumn. Opaque background plate that stays calm and rather dark so that objects placed on it stand out, no
> character, no loose object in the middle. No text, no letters, no numbers, no logo, no watermark, no frame.

Joindre comme référence de style le tableau du lieu (`art/raw/plate_loc_<lieu>.png`) quand l'outil accepte une image.

## Échelle et décor

- **La main d'Hugo ne se montre que lorsqu'elle est en jeu** : dans les cinq coins où elle passe sous un piège. Partout
  ailleurs, aucune image n'en porte, et une nouvelle n'en demande pas.
- **Une scène, une échelle.** Derrière la scène, on voit le tableau du lieu, cadré sur l'objet fouillé
  (`src/scenes/search-rooms.ts`), et tout ce qui est joué devant est dessiné à l'échelle de ce cadrage. Sous la main, un
  centimètre fait 3,4 pixels.
- **`rolls`, `reel`, `spools`, `fridge`, `butt` et `amp` se superposent à eux-mêmes** dans ce tableau : garder la
  silhouette et l'angle de l’image actuelle. Si le tableau d'un lieu est repeint, revoir son cadrage dans le même fichier.

## Tirer (grillage, dévidoir, ficelle, serpentin, colis, épave)

Montré par `src/scenes/haul-board.ts`.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `haul-block` | 162×240 | O | peinture | Sous la cuve | Chipped sandstone support block, flat top with a crack down the side |
| `haul-rock-amber` | 110×74 | O | peinture | Sol du cabanon et du garage | Angular ochre cobblestone with a flat base |
| `haul-rock-grey` | 110×74 | O | peinture | Sol du cabanon et du garage | Asymmetrical grey cobblestone with a flat base |
| `haul-rock-rust` | 110×74 | O | peinture | Sol du cabanon et du garage | Rust-coloured cobblestone with a flat base |
| `rolls` | 420×255 | O | découpe | Rouleaux de grillage : remise, posés sur ceux du tableau | A stack of three rolls of galvanised wire mesh tied with rusty straps, lying on their side, seen in three-quarter view from the left, a loose end of wire leaving the front roll on the left |
| `reel` | 170×206 | O | découpe | Le dévidoir de la quincaillerie, posé sur celui du tableau | A cable reel standing upright on its lower flange, two round worn wooden flanges, steel wire wound tightly between them, seen in three-quarter view from slightly above |
| `spools` | 300×202 | O | découpe | Ficelle et fil : la Poste, posés sur ceux du tableau | Three spools side by side: a tall one of pale kitchen twine on the left with its loose end leaving to the left, a tiny one of waxed thread in front, a wooden drum of steel wire on the right |
| `fridge` | 340×462 | O | montage | Le frigo de l’épicerie, vu de trois quarts, l’arrière ouvert. Le jeu dessine lui-même le tube dans la trappe | A tall cream-coloured 1960s shop fridge with a rounded top, seen in three-quarter view from its left side, front door closed on the right, chrome handle. In the narrow left side panel, a tall rectangular service hatch, open, with a riveted steel edge, showing only flat darkness inside: **no tube and no coil**, they are drawn by the game. **Cadrage** : donner l’image actuelle comme image de référence, la trappe doit rester exactement au même endroit |
| `butt` | 300×476 | O | découpe | La cuve au-dessus du colis : remise, posée sur celle du tableau | A tall blue plastic rainwater butt with moulded hoops, a flat lid and a small brass tap low on the front, full and heavy, seen from slightly above |
| `parcel` | 200×167 | O | montage | Le colis ficelé : sous la cuve et sur le chariot de la Poste | A cardboard parcel tied both ways with pale string knotted on top, one corner towards the viewer, slightly crushed |
| `crate` | 260×138 | O | montage | Les deux caisses sous l’épave, et la caisse de la réserve | A heavy olive-brown wooden tool crate with riveted iron corners and three latches, long side towards the viewer, closed lid |
| `wreck-room` | 960×381 | F | montage | Le fond de l’épave, le même décor que sa chute (`plate_lift_raised`) | A garage bay seen from the floor: two red two-post car lift columns at 18 % and 86 % of the width, a green workbench on the left, a corrugated metal wall behind, cracked stone floor with a few maple leaves, empty between the posts |
| `wreck-car` | 603×201 | O | montage | La voiture qui descend cran après cran | The underside and lower body of a rusty grey-blue 1970s sedan seen from below and in front, two front wheels hanging, yellow lift arms under the sills; only the lower part of the car, the picture cuts it off flat at the top |

## Larsen (sono de la mairie)

Montré par `src/scenes/howl-board.ts`. Le micro suit le pointeur au bout de son câble, les têtes se retournent une à une.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `howl-room` | 960×336 | F | montage | Le fond : la salle, le muret et la rue derrière | A long low wide picture in two bands. Top third: a village lane at dusk in autumn, dark foliage and brick, deliberately dim and empty. A low brick wall with a flat coping runs straight across the whole width at one third of the height. Below it: the warm wooden floorboards of a meeting room, bare. **Cadrage** : le dessus du muret entre 30 % et 37 % de la hauteur, bien horizontal |
| `amp` | 230×275 | O | découpe | L’enceinte qui hurle, à gauche | A battered blue-grey guitar amplifier with brass corner guards, a row of cream knobs on an orange panel along the top, a dark speaker grille on its right-hand face, a carrying strap, three-quarter view, standing on the floor |
| `mic` | 60×164 | O | dessin | Le micro, que le joueur promène au bout de son câble | An old stage microphone standing perfectly upright, dented steel mesh head at the top, tapered black body with a small red slide switch, cable socket at the bottom. No cable, no stand, no hand |
| `street-away` | 775×130 | O | découpe | Les cinq infectés dans la rue, de dos | A sprite strip of five equal cells side by side with no gap, one figure per cell, cut at the waist, seen from behind and leaning slightly forward: a butcher in a stained apron, a villager in a waistcoat and flat cap, a cyclist with a yellow cap and a yellow jersey, a thin farmer in a straw hat and a mechanic in green overalls |
| `street-turned` | 775×130 | O | découpe | Les mêmes, retournés vers la salle | The same strip, same five figures in the same order and at the same size, now turned towards the viewer: grey-green infected faces, empty eyes, mouths open |

## Piles (planches, barrières, panneaux, clés)

Montré par `src/scenes/stack-board.css`. La commande `node tools/stack-planks.mjs` découpe les six planches de `art/raw/stack-planks.png` en bandes de 1 014 × 78 px.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `chalk` | 130×100 | O | peinture | Les deux pièces à prendre | Ivory chalk cross made of two ragged carpenter’s strokes |
| `barrier` | 364×154 | O | dessin | Barrières du commissariat | One steel crowd-control barrier lying flat on its back, seen exactly from above, perfectly horizontal and filling the frame: a bent tube with rounded top corners, eleven thin close-set vertical bars, a bottom rail, two short T-shaped feet below it, chain hooks on both sides, worn galvanised steel with rust specks. Nothing between the bars but a very faint dark shade. **Proportions** : 26 × 11, celles d’une vraie barrière ; toutes sont identiques |
| `boards` | 308×1050 | O | dessin | Panneaux électoraux de la mairie | A sprite sheet of six election boards of identical size, stacked in one column with no gap. Each is a cream canvas panel in a wooden frame with a screw in each corner, on two short wooden legs, seen face on and lying on its side: its top edge to the left, its legs to the right. First: bare canvas in good condition. The five others: one slightly tilted campaign poster with a plain faceless bust portrait and a blank name band, no writing, tinted dark red, ochre, slate blue, olive green and tan. **Découpe** : six rangées de 308×175 |
| `wrench` | 676×131 | O | découpe | Clés du tiroir du bas : garage | A long rusty open-ended wrench lying perfectly horizontal, seen from above, jaw on the left, small ring on the right. **Découpe** : 150 px à gauche et 92 px à droite restent fixes, le manche s’étire |

## Glisser la main (tampon, étau, bac à ressorts, tiroir-caisse, couchette)

Montré par `src/scenes/reach-board.ts`. Le jeu superpose ces images au pixel près : donner l’image actuelle comme image de référence et garder sa silhouette. Les pièces marquées *mobile* montent et descendent devant la main.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `hand-open` | 560×395 | O | découpe | La main d’Hugo qui entre sous le piège | A man's right hand reaching to the left, palm down, thumb and forefinger open and ready to pinch, sleeve of a worn mustard-yellow jacket with a brown ribbed cuff leaving through the lower right corner. **Cadrage** : le bout de l’index à 6 % de la largeur et 19 % de la hauteur |
| `hand-shut` | 560×395 | O | découpe | La même main, refermée sur ce qu’elle rapporte | The same right hand and sleeve, thumb and forefinger now closed on something small that is not drawn. **Cadrage** : la pointe des doigts à 6 % de la largeur et 19 % de la hauteur |
| `trap-stamp` | 700×425 | O | dessin | Le bâti du tampon électrique : bureau du Chef | The fixed frame of an electric office date-stamping press seen exactly from the side: olive-green enamelled steel, thick column on the left with a small blank brass plate, overhanging arm on top, flat base plate with a thin dark red rubber pad, power lead leaving on the left. Nothing under the arm |
| `trap-stamp-head` | 350×420 | O | dessin | *Mobile.* La tête du tampon | The moving head of the same press seen from the side: a long vertical steel rod, a brass collar, a wide wooden block and a dark red rubber face under it |
| `trap-vice` | 740×425 | O | dessin | Le bâti de l’étau pneumatique : établi du garage | The fixed frame of a red pneumatic bench press seen exactly from the side: thick column on the left with a round pressure gauge, overhanging arm on top, steel lower jaw with a serrated face, orange air hose leaving on the left. Nothing under the arm |
| `trap-vice-jaw` | 360×420 | O | dessin | *Mobile.* La mâchoire de l’étau | The moving upper jaw of the same press seen from the side: a threaded steel rod and a heavy steel block with sharp teeth along its lower edge |
| `trap-bin` | 630×135 | O | dessin | Le devant du bac à ressorts : quincaillerie | The front of a long red sheet-metal storage bin seen exactly from the side, low and wide, rolled upper rim, two riveted steel corner straps, no lid |
| `trap-bin-lid` | 605×85 | O | dessin | *Mobile.* Le couvercle du bac, charnière à gauche | The long red sheet-metal lid of the same bin seen edge on, a round steel spring hinge at the left end, a steel strap at the right end, a plum-coloured thumbprint near its edge |
| `trap-till` | 440×400 | O | dessin | La caisse enregistreuse : quincaillerie | An old bronze cash register seen exactly from the side, crank on the near side, four round cream keys on the sloping front, a blank flag on top, an empty dark drawer slot low on the right |
| `trap-till-drawer` | 585×120 | O | dessin | *Mobile.* Le tiroir de la caisse | The wooden cash drawer of the same register seen exactly from the side, long and low, bronze front plate with a brass knob at the right end |
| `trap-bunk` | 600×150 | O | dessin | *Mobile.* La couchette de la cellule, charnière à gauche | A narrow steel prison bunk seen from the side, thin striped mattress, folded brown blanket hanging over the near edge on the left half, riveted steel frame, an eye bolt at the right end for a chain |
| `trap-bunk-wall` | 180×420 | O | dessin | Le mur où la couchette est fixée | A narrow vertical strip of a peeling two-tone cell wall seen face on, brown above and grey-green below, five tally marks scratched in the plaster, a riveted steel hinge plate at mid-height sticking out of its uneven right edge |

## Cadenas (à bagues et à clé)

Montrés par `src/scenes/ring-board.ts` et `src/scenes/pin-board.ts`. Le jeu superpose ces images au pixel près et dessine lui-même ce qui bouge dedans : donner l’image actuelle comme image de référence, garder sa silhouette et surtout ses ouvertures.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `ring-lock-rust` | 795×250 | O | dessin | Le cadenas du meuble à graines : remise | The body of a wide combination padlock seen exactly face on, a rectangle with rounded corners in brown, heavily rusted steel, a rivet near each corner. In the middle one long rectangular window, empty, flat dark brown inside, crossed by two thin uprights; a small brass arrowhead points at it from each side at mid-height. No ring, no digit, no shackle |
| `ring-lock-brass` | 795×250 | O | dessin | Le cadenas de la housse : garage | The same padlock body in scratched, worn brass, with a small flying swallow roughly engraved by hand in its upper left corner |
| `ring-lock-dark` | 795×250 | O | dessin | L’antivol du présentoir à piles : épicerie | The same padlock body in dark blue-grey painted steel, a shop anti-theft lock, its paint chipped along the edges |
| `ring-lock-nickel` | 795×250 | O | dessin | Le cadenas du buffet : mairie | The same padlock body in dull nickel, with a small round enamel cockade in its upper left corner, dark red outside, then cream, then navy blue |
| `ring-shackle` | 655×280 | O | dessin | *Mobile.* L’anse du cadenas à bagues | A wide steel padlock shackle seen exactly face on, standing on its two legs, flat across the top with rounded corners, the right leg clearly shorter than the left. Twelve fine evenly spaced strokes are engraved low on the right leg, every fourth one filled with brass |
| `ring-part` | 200×180 | O | dessin | *Mobile.* Une bague, sans ses chiffres | The front of one smooth brass ring of a combination padlock seen exactly face on, so a plain upright rectangle filling the picture: bright across the middle, turning dark at the top and bottom edges, a slightly raised plain rim down the left and right sides. No digit, no notch, no milling |
| `pin-lock-steel` | 670×410 | O | dessin | Le cadenas en coupe de l’armoire : garage | A large padlock lying on its side, seen exactly face on and cut open to show its inside, dark grey steel. A plain end with two screws on the left; then, up to the right edge, a sawn face painted flat red over the upper half, a narrow level brass band under it, and below that a long dark empty keyway open on the right, with a thin brass strip at the very bottom. No pin, no spring, no shackle, no key |
| `pin-lock-brass` | 670×410 | O | dessin | Le cadenas de démonstration : quincaillerie | The same cutaway padlock with a shiny brass body |
| `pin-lock-yellow` | 670×410 | O | dessin | Le cadenas de la cage : la Poste | The same cutaway padlock with a body in chipped yellow paint, the yellow of French post offices |
| `pin-shackle` | 225×300 | O | dessin | *Mobile.* L’anse du cadenas en coupe | A thick steel padlock shackle lying on its side, seen exactly face on, its rounded end on the left and both legs running to the right edge |
| `pin-key` | 45×160 | O | dessin | *Mobile.* Une goupille de laiton, que le jeu coupe à sa longueur | One slim smooth brass cylinder standing upright and filling the picture, flat on top, its lower end tapering to a blunt tip |
| `pin-driver` | 45×65 | O | dessin | *Mobile.* La goupille d’acier posée dessus | One short steel cylinder standing upright and filling the picture, flat at both ends, two thin grooves around it |

## Circuits (détecteur, chargeurs radio, sirène)

Montré par `src/styles.css` (`.wire-casing`), devant le comptoir, les chargeurs ou le pupitre. Le câble arrive à gauche, la lampe témoin s’allume à droite quand le passage tient.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `casing` | 160×160 | O | dessin | Mallette du détecteur | A square steel enclosure seen exactly face on, chipped grey-green enamel, one slotted screw in each corner, rust along the edges, a flat empty near-black interior |
| `casing-radio` | 160×160 | O | peinture | Radios du commissariat | Square teal enamel radio faceplate with brass inner lip |
| `casing-siren` | 160×160 | O | peinture | Plus montré : la sirène a le gris de sa mallette, `casing` | Square yellow industrial casing with a black and yellow stripe at the top |

## Balance de grange (monte-charge, bascule, levée)

Montré par `src/scenes/scale-board.ts`, devant la réserve, la boutique ou la Poste. Chaque objet y a la taille qu’il a dans le tableau, et ce qui a l’air lourd pèse plus : les cagettes et les sacs rapetissent quand ils sont légers.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `scale-beam` | 846×48 | O | peinture | Fléau de la balance | Straight wooden beam with iron straps at 7% and 93% of its length and a central brass pivot |
| `scale-dial` | 248×84 | O | peinture | Cadran fixe sous l’aiguille | Blank ivory scale face with a bronze rim and corner screws, curved like a smile |
| `pan` | 256×52 | O | dessin | Les deux plateaux, pendus à des cordes | A square wooden tray made of six thick worn planks running from back to front, seen from slightly above so that its top shows as a flat trapezoid, a riveted iron strap near each front corner, empty, no rope |
| `weight` | 106×79 | O | dessin | Le contrepoids | Two old cast-iron scale weights side by side, six-sided and narrower at the top, each with an iron ring, the left one larger, worn black iron, unmarked |
| `sack` | 220×204 | O | découpe | Sacs postaux, et sac de l’établi | A full burlap mail sack tied at the neck, one dark stripe down the front |
| `sack-light` | 220×128 | O | peinture | Petit sac | Slumped mail sack with a turquoise stripe |
| `sack-full` | 220×242 | O | peinture | Gros sac | Bulging mail sack with red stripes and a wax seal |
| `apples` | 220×178 | O | découpe | Cagettes de l’épicerie | A slatted wooden crate of red and yellow apples, one corner towards the viewer |
| `apples-light` | 220×148 | O | peinture | Petite cagette | Three green apples in a shallow wooden crate |
| `apples-full` | 220×232 | O | peinture | Grosse cagette | Three wooden slats and a pyramid of red apples |
| `battery` | 220×222 | O | montage | Réserve et établi du garage | A grey car battery with two corroded copper terminals and blank worn labels, one corner towards the viewer |
| `tyres` | 220×202 | O | découpe | Réserve du garage | Two worn car tyres stacked flat, seen from slightly above |
| `alternator` | 200×205 | O | découpe | Réserve du garage | A greasy car alternator with cooling slots and a pulley on the right |
| `jerrycan` | 160×193 | O | découpe | Réserve du garage | A dented red metal jerrycan with an embossed cross and a folding handle |
| `rim` | 200×197 | O | découpe | Réserve du garage | A bare five-spoke alloy car rim standing upright, three-quarter view |
| `muffler` | 220×131 | O | découpe | Réserve du garage | A rusty car muffler with a short pipe at each end, three-quarter view |

## Attrapés au passage

Montré par `src/scenes/catch-board.ts`. Ce qui se balance ou tourne repasse sous un arc de craie, et se décroche si on appuie à ce moment-là. Ce qui reste à prendre est dessiné à la craie là où on le posera.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `tool-wall` | 960×336 | F | découpe | Remise : le mur derrière le panneau | A garden-shed wall painted dark olive green, seen perfectly flat and straight on, with the pale painted outlines of missing garden tools in a row: rake, spades, trowels, hand forks |
| `tool-plank` | 300×75 | O | dessin | Remise : la planche pendue à un clou | A short horizontal oak board with four old nails near its corners, seen perfectly straight on, long side horizontal, nothing hanging from it. **Cadrage** : la planche remplit l’image |
| `held-wrench` | 74×382 | O | découpe | Remise : le premier outil à décrocher | A long rusty open-ended wrench hanging perfectly vertical, jaw at the top |
| `held-shears` | 100×286 | O | dessin | Remise : le second outil | Old garden shears hanging perfectly vertical, closed steel blades at the top, two wooden handles apart at the bottom, flat front view |
| `held-chair` | 180×248 | O | découpe | Mairie : chaque chaise de la pile, et celle qu’on attrape | A folding metal chair with a torn red leatherette seat and back, three-quarter view facing right, nothing visible between its legs |
| `bike-room` | 960×336 | F | montage | Poste : le vélo de la Factrice, sans sa roue avant | A yellow mail-delivery bicycle on its kickstand seen side on, canvas pannier over the back wheel, on dark cobbles strewn with envelopes, a peeling ochre counter behind on the right. **The front wheel and the front fork are missing**: they are two other pictures, and only the floor shows there. **Cadrage** : le moyeu absent à 51 % de la largeur et 55 % de la hauteur |
| `bike-fork` | 960×336 | O | découpe | Poste : la fourche, la tringle et le garde-boue, dessinés par-dessus la roue | The curved yellow front fork, its thin stay and the front mudguard of that same bicycle, nothing else, no wheel. **Cadrage** : le même que `bike-room`, au pixel près |
| `wheel` | 480×480 | O | montage | Poste : la roue avant, qui tourne | An old bicycle front wheel seen exactly side on, perfect circle filling the picture, dark tyre with a clear tread, pale worn rim, thin spokes with nothing painted between them, brass hub in the exact centre |
| `held-letter` | 98×64 | O | dessin | Poste : les deux lettres prises dans les rayons | The back of a cream paper envelope closed with a small red wax seal, flat, seen perfectly straight on, long side horizontal |
| `caster` | 240×240 | O | dessin | Épicerie : la roue folle du caddie, qui tourne | A small shopping-trolley caster wheel seen exactly side on, perfect circle filling the picture, worn black rubber, five thick steel spokes with nothing painted between them, rusty bolt in the exact centre |
| `caster-mount` | 560×336 | O | dessin | Épicerie : le coin du caddie renversé et la patte de sa roue, dessinés par-dessus elle | The corner of a grey wire shopping trolley lying on its side, cut off by the left edge of the picture, and a horizontal steel wheel bracket leaving it to the right, ending in a round bolt. No wheel. **Cadrage** : le boulon à 89 % de la largeur et 52 % de la hauteur |
| `held-nut` | 80×52 | O | dessin | Épicerie : les deux écrous | A brass wing nut seen face on, its two wings spread to the left and right and slightly raised |

## Contenants des fouilles

Posés sur le sol du lieu, pris en main et secoués, puis mis dans le sac (`src/scenes/rummage-board.ts`). Montrés à 75 px de haut environ : une silhouette nette compte plus que le détail. Ordre dans `CONTAINERS`, `src/scenes/search-props.ts`.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `bag-back` | 260×380 | O | dessin | Le sac d’Hugo, dans les cinq coins à fouiller : le fond et l’anse de derrière | **Une seule image pour les deux fichiers**, à enregistrer sous `art/raw/search/bag.png`, puis `python tools/search-props.py bag-back bag-front` : l’outil la coupe le long du bord avant de l’ouverture. A tall khaki canvas tool bag standing open, seen face on and slightly from above so that its dark empty inside shows as a flat oval, two brown leather handles, one standing up behind the opening and one hanging down in front of it, a buckled flat pocket on the front, a brown leather foot. **Cadrage** : 104 sur 152 ; le bord avant de l’ouverture descend de 45 sur les côtés à 58 au milieu, l’anse de derrière touche le haut |
| `bag-front` | 260×380 | O | dessin | Le devant du sac, dessiné par-dessus ce qui y est déjà | La même image que `bag-back` |
| `box-tin` | 126×125 | O | dessin | Établi, Poste | A round biscuit tin with a red and cream band and a grey lid, slightly dented |
| `box-jar` | 112×140 | O | dessin | Établi | A glass preserving jar half full of brown seeds, with a red metal lid |
| `box-cigars` | 163×120 | O | dessin | Établi | A flat wooden cigar box with a gold paper trim and blank red labels |
| `box-shoebox` | 179×141 | O | dessin | Établi | A pale grey cardboard shoebox with its lid on, one corner towards the viewer |
| `box-folder` | 154×113 | O | dessin | Établi | A thick brown cardboard document folder closed with a dark red elastic band |
| `box-metalbox` | 158×144 | O | dessin | Garage | A grey-green metal case with a latch and a side handle |
| `box-can` | 106×149 | O | dessin | Garage | A square blue-grey oil can with a handle, a screw cap and a blank yellow label |
| `box-carton` | 161×152 | O | dessin | Garage | A plain closed cardboard box, one corner towards the viewer, no marking |
| `box-carton-greasy` | 161×152 | O | dessin | Garage | The same cardboard box, darkened by large oil stains |
| `box-carton-taped` | 161×152 | O | dessin | Garage | The same cardboard box, wrapped in too many strips of pale tape |
| `box-carton-blue` | 161×152 | O | dessin | Garage, mairie | The same cardboard box with one large blank paper label under a slate-blue band |
| `box-carton-red` | 161×152 | O | dessin | Mairie | The same cardboard box with one large blank paper label under a dark red band |
| `box-carton-green` | 161×152 | O | dessin | Mairie | The same cardboard box with one large blank paper label under an olive-green band |
| `box-carton-fragile` | 161×152 | O | dessin | Poste, mairie | The same cardboard box with a wide dark red band showing two cream arrows pointing up |
| `box-kraft` | 166×130 | O | dessin | Poste | A flat parcel wrapped in brown kraft paper with a blank address label |
| `box-envelope` | 157×121 | O | dessin | Poste | A thick padded brown envelope with a blank label and a blue stamp |
| `box-tube` | 145×130 | O | dessin | Poste | A long cardboard mailing tube, one open end towards the viewer |
| `box-bubbles` | 136×130 | O | dessin | Commissariat | A clear bubble-wrap pouch sealed with a dark red strip |
| `box-kraftbag` | 115×121 | O | dessin | Commissariat | A brown paper evidence bag folded over and stapled at the top |
| `box-evidence` | 130×136 | O | dessin | Commissariat, B-102 | A clear plastic evidence bag with a dark red seal, a blank paper label and an unreadable grey shape inside |
| `box-evidence-blue` | 130×136 | O | peinture | Commissariat, B-205 | Cloudy evidence bag with a blue seal and hanging inventory tag |
| `box-evidence-yellow` | 130×136 | O | peinture | Commissariat, B-307 | Cloudy evidence bag with black and yellow tape and a folded corner |
| `box-evidence-teal` | 130×136 | O | peinture | Commissariat, B-409 | Cloudy evidence bag with a teal zip strip, tied with twine and sealed with red wax |
| `box-cartons` | 192×113 | O | dessin | Boîte de cartouches à ramener : quincaillerie, commissariat, garage | A small dark green cardboard box of hunting cartridges, half open, a few red cartridges with brass bases showing, no writing |
| `box-urn` | 148×154 | O | dessin | Mairie | A small grey sheet-metal ballot box with a slot on top and a brass padlock |
| `box-badges` | 166×130 | O | dessin | Mairie | A shallow wooden box with a few round tin badges in plain colours lying on top |

## Sols et établis

Fonds opaques, assombris par le jeu. Vue plongeante, sans perspective marquée.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `ground-shed` | 960×460 | F | découpe | Remise | The stone floor of a garden shed seen from above, a few dried leaves, a faded chalk rectangle |
| `ground-hardware` | 960×460 | F | découpe | Quincaillerie | The large worn flagstones of an old hardware shop seen from above, one maple leaf near the edge |
| `ground-grocery` | 960×460 | F | découpe | Épicerie | The dusty concrete floor of a village grocery seen from above, squares of window light |
| `ground-townhall` | 960×460 | F | découpe | Mairie | The old oak floorboards of a town hall meeting room seen from above |
| `ground-police` | 960×460 | F | découpe | Commissariat | The uneven flagstones of a small police station seen from above, leaves blown into the corners |
| `ground-drawer` | 960×460 | F | découpe | Tiroir du bas : garage | The bottom of a red-painted steel tool drawer seen from above, scratched, with grease stains |
| `ground-bench` | 960×336 | F | découpe | Établi du garage, sous l’étau | The dark oil-stained planks of a mechanic's workbench seen from slightly above, long grain running left to right |
| `ground-counter` | 960×336 | F | découpe | Établi de la remise, étagères du garage, Poste, caisse, tampon | A worn oak counter top seen from above, long grain running left to right |

## Disques de l’épicerie, fête et Minitel de la Poste

Le jeu inscrit les titres, le parcours et les destinations dans la langue choisie. Laisser le bas des pochettes sombre et la vitre du terminal vide. Le timbre occupe le cinquième gauche du papier. Dans le rayon, le sol est à 182 sur 200 et la vitre commence à 408 sur 480. Les sacs et les paniers restent mobiles. Les trois vignettes carrées montrent le point d’impact après le lancer.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `record-rain` | 396×396 | F | peinture | Ballades pour un dimanche pluvieux | Vintage red screenprint sleeve, couple sheltering under an umbrella in the rain |
| `record-polka` | 396×396 | F | peinture | La polka du navet | Vintage green sleeve, dancing turnip with an accordion |
| `record-midnight` | 396×396 | F | peinture | Minuit à la laverie | Midnight blue sleeve, a crescent moon in the porthole of a washing machine |
| `fair-bolt` | 440×106 | O | peinture | Verrou | Battered iron bolt with a round brass pull, used whole or cropped to the knob |
| `fair-rail` | 660×200 | O | peinture | Barrière | Worn red fairground gate, three slats with cream stripes and forged hinges |
| `post-slip` | 900×300 | F | peinture | Avis de passage | Blank aged ivory postal slip with a teal horn stamp and a red postmark on the left |
| `record-aisle` | 1200×500 | F | peinture | Rayon de l’épicerie | Wide dim shelves of jars, a little porcelain goose, blue shop window on the right, and clear tiled floor |
| `record-cart` | 280×310 | O | peinture | Cible du lancer | Stack of wire baskets with red grips on casters |
| `record-sacks` | 320×280 | O | peinture | Obstacle du lancer | Three flour sacks with wheat motifs and a small leak |
| `record-disc` | 190×190 | O | peinture | Disque lancé | Black vinyl single with amber paper label, face on |
| `record-baskets` | 396×396 | F | peinture | Paniers métalliques | Stack of wire shopping baskets on a wooden counter |
| `record-flour` | 396×396 | F | peinture | Sacs de farine | Three tied flour sacks in a grocery shop |
| `record-window` | 396×396 | F | peinture | Vitrine | Reflections on a shop window overlooking a village street |
| `minitel` | 1100×500 | F | peinture | Annuaire | Olive CRT bezel with amber power light and blank green glass, straight on |

## La rue et les trouvailles

Ces deux planches opaques restent entières à l’export. La première se lit de haut en bas, par tranches
de 320 pixels. Le rôdeur ne s’éloigne pas quand les trois points de bruit retombent à zéro. La seconde
se lit de gauche à droite, sur deux rangées de trois carrés de 220 pixels. Les six objets suivent l’ordre
bois, ferraille, ressorts, batterie, fil, cartouches. Le jeu inscrit les quantités à côté.

| Fichier | Taille | Préfixe | Gabarit | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `at-the-window` | 640×960 | F | peinture | Bruit dans la rue | Three views through a scratched window as the infected man in the cap approaches |
| `first-find` | 660×440 | F | peinture | Butin | Six close-ups of Hugo lifting each type of supply, in his mustard work jacket |

## Ce qui n'a pas de fichier

Quelques pièces doivent plier, tourner ou changer de longueur et restent tracées en SVG ou en CSS : les lignes, leurs
nœuds et leurs boucles, le serpentin de cuivre, les pitons et l'arceau de fer
(`haul-board.ts`), les ondes du larsen, le câble du micro et l'anneau qui l'entoure (`howl-board.ts`), la chaîne de la
couchette (`reach-board.ts`), les chiffres et le moletage des bagues (`ring-board.ts`), les ressorts des goupilles et le
fil de fer qui les pousse (`pin-board.ts`), les cordes, l’aiguille et les graduations de la balance (`scale-board.ts`), les pièces des circuits, leur câble et leur lampe témoin
(`circuit-board.ts` et `circuit-board.css`). La trajectoire du disque, les éclats de verre et la farine suivent le point de contact calculé par `record-throw.ts`. Le rayon a été peint de nuit et l’épicerie ne se fouille que de jour : `python tools/records-day.py` met derrière ses vitres la rue de `record-window`. La farine et le verre d’un lancer manqué sont peints par `python tools/records-burst.py`. Les chiffres du Minitel et les marques sur l’avis de passage dépendent du trajet tiré pour cette fouille.
