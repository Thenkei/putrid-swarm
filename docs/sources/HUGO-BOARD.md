# Hugo getting into the wagon

The built-in ImageGen tool painted eight additional full figures for each version of Hugo. The references for [the regular sheet](../../art/raw/hugo_board_ink.png) were the first nine poses from `tools/wagon-boarding.mjs`, grouped in three rows. They use the last drawing from `art/cels/hero/halt_up.png` and the next eight from `art/cels/hero/act_board.png`. For [the one-arm sheet](../../art/raw/hugo_board_ink_one_arm.png), the first reference was the new regular sheet and the second was the same nine-pose selection from `halt_up_one_arm.png` and `act_board_one_arm.png`.

Run `node tools/bake-wagon.mjs` to rebuild `public/assets/sprites/wagon_board_ink.webp`. Each drawing is scaled uniformly from crown to sole and positioned once. The existing parked car stays underneath the transparent overlay. The door passes behind Hugo's arm as he opens it, then in front of him as he ducks in. Four additional door angles use his seated profile during the closing movement.

The `after` list in [wagon-board-ink.json](../../src/render/wagon-board-ink.json) identifies the original cel preceding each extra drawing. The renderer shows each new cel halfway through that interval. Both variants keep their own timing. The barn approach retains its original three-pose turn.

## Final prompt for `art/raw/hugo_board_ink.png`

```text
Produce a tightly registered new transparent hand-painted sprite sheet for the EXISTING illustrated game character Hugo. The input is a REFERENCE sheet of 9 consecutive key poses in 3 rows. Draw ONLY the eight new animation BREAKDOWNS, one precise half-step pose between each pair of those keys. OUTPUT EXACTLY 8 figures in a landscape FOUR COLUMNS × TWO ROWS regular grid. Transparent cutouts on pure transparent alpha. No typography, guides, borders, ground, shadows, props, car, panels or glass. Each figure fully separate, complete from crown to soles, including the last two. Top row L to R = four drawings, bottom row L to R = four drawings. Center one standing man in each of 8 equal cells. Keep equal scale identical to first man all drawings, head a bit under 1/7 his height. Keep original compact silhouette, thick boots, tousled dark brown hair and beard stubble, ochre mustard work jacket with folded hood lying flat, stitched round patch on sleeve, brown canvas cargo pants with rolled cuffs, brown leather lace-up work boots. Preserve EXACT illustrated style of first figure in reference, fine dark contour inks with warm sienna painterly shading. Unchanged slightly high viewpoint. He moves to his left toward an imaginary car and opens an invisible door. DO NOT SHOW the car, door, glass or any objects. Pose details:
A. back view slightly facing away to screen right, gently shifting his weight, arms hanging down naturally and feet close flat on ground.
B. straight BACK view, pivoting in place away from viewer, left foot just stepping toward screen left, right heel turning.
C. rear three quarters facing SCREEN LEFT, one walking step to left, left boot just landing, right boot lifted behind, arms still low.
D. rear three quarters facing LEFT, right boot catches up to left boot, left elbow beginning to bend, left hand reaching slightly forward at hip level.
E. rear three quarters facing LEFT, left hand reaching left in front around belt height as though touching a car door handle, right arm down. Feet apart.
F. rear three quarters facing LEFT, knees slightly bent, left hand reaches toward screen left at belt level, right arm down, wider stance, weight falling back onto rear leg.
G. left profile, torso bending forward slightly, head ducking, near arm reaches to left at belt level. Left knee just starts lifting to step into invisible car.
H. left profile, torso bent over, head lowered, near arm bends toward chest height, left leg stepping up and forward to screen left, right boot still on ground. Finish his entire silhouette from head to toe. Do not copy the geometric obstructions on the last row of the reference. All men have two arms, two adult hands and two legs. 4 columns by 2 rows, same man, same proportions, same painterly style.
```

## Final prompt for `art/raw/hugo_board_ink_one_arm.png`

```text
The FIRST reference (4 columns, 2 rows of 8 figures) is the sprite sheet to edit. The SECOND reference (3 columns) shows the required tied-off sleeve detail only, do not change the first sheet's layout. Make a precise one-armed costume variant of the first sheet for our game. Preserve the existing canvas, the placement, poses and scale of ALL EIGHT figures, their heads, faces, boots, legs, colour, shadows and brush details exactly. This is the same adult survivor and he wears the same ochre work jacket except that his absent arm ends in a short tied-off sleeve at the shoulder, a tiny firm fabric knot with two short pointed tails matching the second reference. Every sprite must have ONE working arm and ONE knotted sleeve. Preserve transparency. No scene, no ground, no objects, no blood. One man per cell exactly as in first sheet.
For the first THREE men in the FIRST row, remove the arm on the viewer's LEFT from shoulder to hand, leave the short ochre knot on the viewer's LEFT shoulder. Preserve his other arm.
For the FOURTH man in row 1 and both LEFTMOST men in row 2, the forward reaching arm remains exactly as drawn, and the distant hanging arm at viewer's RIGHT is replaced with the short tied shoulder, partly hidden behind the body.
For the third man in row 2, the bent-forward man, remove the hanging near arm from viewer's right, leave tied-off sleeve knot and preserve the reaching hand.
For the last man with a raised knee have just the one reaching hand in front, knot behind on far side. Do not invent extra arms or hands. Match the silhouette, ink, folds and the art exactly. Wide sheet 4 by 2 with generous empty space between isolated cutouts as in image one. No cropping.
```
