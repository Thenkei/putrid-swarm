# Images des fouilles

Tout ce qu'on manipule pendant une fouille est une image de `src/assets/search/`. Les fichiers en place sont
**provisoires** : ils tiennent la bonne taille, le bon cadrage et le bon rôle, et le jeu se joue avec. Chacun se remplace
sans toucher au code.

## Remplacer une image

1. Générer l'image avec le prompt de sa ligne, précédé du préfixe de sa famille (plus bas). Demander la plus grande
   taille possible, au rapport largeur/hauteur indiqué.
2. L'enregistrer sous `art/raw/search/<nom>.png`. Un objet reste sur son fond magenta : l'outil le détoure.
3. Lancer `python tools/search-props.py <nom>` (`opencv-python`, `numpy`, `pillow`).

L'outil préfère toujours une image de `art/raw/search/` à la version provisoire. Il la détoure, la recadre et la ramène à
la taille du tableau. Vérifier ensuite sur `/puzzles.html`, qui ouvre chaque coin en français et en anglais.

**État** : *découpe* = pris dans un tableau du jeu, donc déjà du bon pinceau mais petit et un peu flou ; *montage* =
découpe retouchée, raccords visibles de près ; *dessin* = tracé par le code, sans vraie matière. Commencer par les
dessins, puis les montages.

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

## Tirer (treuil, ficelle, colis, épave)

Montré par `src/scenes/haul-board.ts`.

| Fichier | Taille | Préfixe | État | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `hand` | 560×323 | O | découpe | La main d’Hugo sur la ligne, dans les cinq coins à tirer | A man's right forearm in a worn mustard-yellow jacket sleeve with a brown ribbed cuff, entering from the lower left, fist closed palm down around a short piece of thick rope that sticks out a little on both sides, the fist at the upper right corner of the picture. **Cadrage** : le milieu du poing à 85 % de la largeur et 15 % de la hauteur |
| `rolls` | 420×255 | O | découpe | Rouleaux de grillage : remise et quincaillerie | A stack of three rolls of galvanised wire mesh tied with rusty straps, lying on their side, seen in three-quarter view from the left, a loose end of wire leaving the front roll on the left |
| `spools` | 300×202 | O | découpe | Ficelle et fil : la Poste | Three spools side by side: a tall one of pale kitchen twine on the left with its loose end leaving to the left, a tiny one of waxed thread in front, a wooden drum of steel wire on the right |
| `butt` | 300×476 | O | découpe | La cuve au-dessus du colis : remise | A tall blue plastic rainwater butt with moulded hoops, a flat lid and a small brass tap low on the front, full and heavy, seen from slightly above |
| `parcel` | 200×167 | O | montage | Le colis ficelé : sous la cuve et sur le chariot de la Poste | A cardboard parcel tied both ways with pale string knotted on top, one corner towards the viewer, slightly crushed |
| `crate` | 260×138 | O | montage | Les deux caisses sous l’épave, et la caisse de la réserve | A heavy olive-brown wooden tool crate with riveted iron corners and three latches, long side towards the viewer, closed lid |
| `wreck-room` | 960×381 | F | montage | Le fond de l’épave, le même décor que sa chute (`plate_lift_raised`) | A garage bay seen from the floor: two red two-post car lift columns at 18 % and 86 % of the width, a green workbench on the left, a corrugated metal wall behind, cracked stone floor with a few maple leaves, empty between the posts |
| `wreck-car` | 603×201 | O | montage | La voiture qui descend cran après cran | The underside and lower body of a rusty grey-blue 1970s sedan seen from below and in front, two front wheels hanging, yellow lift arms under the sills; only the lower part of the car, the picture cuts it off flat at the top |

## Piles (planches, barrières, panneaux, clés)

Montré par `src/scenes/stack-board.css`. Les planches ont déjà leur image finale (`src/assets/stack-planks.webp`).

| Fichier | Taille | Préfixe | État | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `barrier` | 360×60 | O | dessin | Barrières du commissariat | A steel crowd-control barrier lying flat, seen exactly from above, perfectly horizontal: two long tubes, vertical bars every 24 pixels between them, hooks and flat feet at both ends. **Découpe** : 60 px à chaque bout restent fixes, les 240 px du milieu se répètent |
| `boards` | 780×360 | F | dessin | Panneaux électoraux de la mairie | A sprite sheet of six horizontal strips of equal height stacked with no gap, each a long wooden-framed election billboard seen face on. First strip: bare cream canvas in good condition. Strips two to six: a row of identical torn campaign posters with a plain bust portrait and no writing, tinted dark red, ochre, slate blue, olive green and tan |
| `wrench` | 676×131 | O | découpe | Clés du tiroir du bas : garage | A long rusty open-ended wrench lying perfectly horizontal, seen from above, jaw on the left, small ring on the right. **Découpe** : 150 px à gauche et 92 px à droite restent fixes, le manche s’étire |

## Balance

Montré par `src/scenes/scale-board.ts`.

| Fichier | Taille | Préfixe | État | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `pan` | 220×100 | O | découpe | Les deux plateaux | A shallow hammered brass scale pan, empty, seen from slightly above, with a rolled rim |
| `weight` | 120×183 | O | découpe | Le contrepoids | A polished cylindrical brass scale weight with a round knob on top, unmarked |
| `sack` | 220×204 | O | découpe | Sacs postaux, et sac de l’établi | A full burlap mail sack tied at the neck, one dark stripe down the front |
| `apples` | 220×178 | O | découpe | Cagettes de l’épicerie | A slatted wooden crate of red and yellow apples, one corner towards the viewer |
| `battery` | 220×222 | O | montage | Réserve et établi du garage | A grey car battery with two corroded copper terminals and blank worn labels, one corner towards the viewer |
| `tyres` | 220×202 | O | découpe | Réserve du garage | Two worn car tyres stacked flat, seen from slightly above |
| `alternator` | 200×205 | O | découpe | Réserve du garage | A greasy car alternator with cooling slots and a pulley on the right |
| `jerrycan` | 160×193 | O | découpe | Réserve du garage | A dented red metal jerrycan with an embossed cross and a folding handle |
| `rim` | 200×197 | O | découpe | Réserve du garage | A bare five-spoke alloy car rim standing upright, three-quarter view |
| `muffler` | 220×131 | O | découpe | Réserve du garage | A rusty car muffler with a short pipe at each end, three-quarter view |

## Attrapés au bon moment

Montré par `HELD` et `wheelOf` dans `src/scenes/search-props.ts`.

| Fichier | Taille | Préfixe | État | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `wheel` | 480×480 | O | montage | Roue du vélo : la Poste | An old bicycle front wheel seen exactly side on, perfect circle filling the picture, dark tyre, pale worn rim, thin spokes with nothing painted between them, brass hub in the exact centre |
| `caster` | 240×240 | O | dessin | Roue du caddie : épicerie | A small shopping-trolley caster wheel seen exactly side on, perfect circle filling the picture, worn black rubber, five thick steel spokes with nothing painted between them, rusty bolt in the exact centre |
| `held-till` | 121×88 | O | dessin | Tiroir-caisse de la quincaillerie | An open wooden cash drawer with three compartments of coins and a brass knob, one corner towards the viewer |
| `held-lid` | 116×88 | O | dessin | Bac à ressorts de la quincaillerie | A round tin lid held up by one thick coil spring under its centre, a small brass knob on top, a plum-coloured thumbprint on the edge |
| `held-hook` | 47×112 | O | dessin | Couchette de la cellule | Three links of steel chain hanging straight down and ending in an open iron hook |
| `held-stamp` | 92×95 | O | dessin | Bureau du chef | A wooden desk rubber stamp with a round turned handle, upright, dark red rubber base |
| `held-wrench` | 74×382 | O | découpe | Mur d’outils de la remise | A long rusty open-ended wrench hanging perfectly vertical, jaw at the top |
| `held-chair` | 150×213 | O | découpe | Chaises de la mairie | A folding metal chair with a torn red leatherette seat and back, three-quarter view, nothing visible between its legs |

## Contenants des fouilles

Montrés à 44 px de haut : une silhouette nette compte plus que le détail. Ordre dans `CONTAINERS`, `src/scenes/search-props.ts`.

| Fichier | Taille | Préfixe | État | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `box-tin` | 86×85 | O | dessin | Établi, Poste | A round biscuit tin with a red and cream band and a grey lid, slightly dented |
| `box-jar` | 76×95 | O | dessin | Établi | A glass preserving jar half full of brown seeds, with a red metal lid |
| `box-cigars` | 111×81 | O | dessin | Établi | A flat wooden cigar box with a gold paper trim and blank red labels |
| `box-shoebox` | 121×95 | O | dessin | Établi | A pale grey cardboard shoebox with its lid on, one corner towards the viewer |
| `box-folder` | 104×77 | O | dessin | Établi | A thick brown cardboard document folder closed with a dark red elastic band |
| `box-metalbox` | 107×98 | O | dessin | Garage | A grey-green metal case with a latch and a side handle |
| `box-can` | 72×101 | O | dessin | Garage | A square blue-grey oil can with a handle, a screw cap and a blank yellow label |
| `box-carton` | 109×103 | O | dessin | Garage | A plain closed cardboard box, one corner towards the viewer, no marking |
| `box-carton-greasy` | 109×103 | O | dessin | Garage | The same cardboard box, darkened by large oil stains |
| `box-carton-taped` | 109×103 | O | dessin | Garage | The same cardboard box, wrapped in too many strips of pale tape |
| `box-carton-blue` | 109×103 | O | dessin | Garage, mairie | The same cardboard box with one large blank paper label under a slate-blue band |
| `box-carton-red` | 109×103 | O | dessin | Mairie | The same cardboard box with one large blank paper label under a dark red band |
| `box-carton-green` | 109×103 | O | dessin | Mairie | The same cardboard box with one large blank paper label under an olive-green band |
| `box-carton-fragile` | 109×103 | O | dessin | Poste, mairie | The same cardboard box with a wide dark red band showing two cream arrows pointing up |
| `box-kraft` | 112×88 | O | dessin | Poste | A flat parcel wrapped in brown kraft paper with a blank address label |
| `box-envelope` | 106×82 | O | dessin | Poste | A thick padded brown envelope with a blank label and a blue stamp |
| `box-tube` | 98×88 | O | dessin | Poste | A long cardboard mailing tube, one open end towards the viewer |
| `box-bubbles` | 92×88 | O | dessin | Commissariat | A clear bubble-wrap pouch sealed with a dark red strip |
| `box-kraftbag` | 78×82 | O | dessin | Commissariat | A brown paper evidence bag folded over and stapled at the top |
| `box-evidence` | 88×92 | O | dessin | Commissariat, quatre fois | A clear plastic evidence bag with a dark red seal, a blank paper label and an unreadable grey shape inside |
| `box-urn` | 100×104 | O | dessin | Mairie | A small grey sheet-metal ballot box with a slot on top and a brass padlock |
| `box-badges` | 112×88 | O | dessin | Mairie | A shallow wooden box with a few round tin badges in plain colours lying on top |

## Sols et établis

Fonds opaques, assombris par le jeu. Vue plongeante, sans perspective marquée.

| Fichier | Taille | Préfixe | État | Où | Prompt |
| --- | --- | --- | --- | --- | --- |
| `ground-shed` | 960×460 | F | découpe | Remise | The stone floor of a garden shed seen from above, a few dried leaves, a faded chalk rectangle |
| `ground-hardware` | 960×460 | F | découpe | Quincaillerie | The large worn flagstones of an old hardware shop seen from above, one maple leaf near the edge |
| `ground-grocery` | 960×460 | F | découpe | Épicerie | The dusty concrete floor of a village grocery seen from above, squares of window light |
| `ground-townhall` | 960×460 | F | découpe | Mairie | The old oak floorboards of a town hall meeting room seen from above |
| `ground-police` | 960×460 | F | découpe | Commissariat | The uneven flagstones of a small police station seen from above, leaves blown into the corners |
| `ground-drawer` | 960×460 | F | découpe | Tiroir du bas : garage | The bottom of a red-painted steel tool drawer seen from above, scratched, with grease stains |
| `ground-counter` | 960×336 | F | découpe | Poste, balance, attrapés, circuits | A worn oak counter top seen from above, long grain running left to right |

## Ce qui n'a pas de fichier

Quelques pièces doivent plier, tourner ou changer de longueur et restent tracées en SVG ou en CSS : les lignes, leurs
nœuds et leurs boucles, le piquet de fer, les pavés et les deux blocs sous la cuve (`haul-board.ts`), le fléau, le pied et
le cadran de la balance (`scale-board.ts`), les pièces des circuits (`styles.css`, `.wire-grid`). Pour en peindre une, il
faut d'abord lui donner un fichier.
