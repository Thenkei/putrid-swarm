# Hugo’s painted in-betweens

[Before and after](../previews/hugo-intervalles.mp4) · [Full departure](../previews/hero-car-departure.mp4) · [Boarding artwork and prompts](HUGO-BOARD.md)

The built-in ImageGen tool produced the source paintings below. Each reference has four columns. The top row uses the original walk drawings in `art/cels/hero/walk_down.png` and `walk_right.png` or the pivot atlas, and the second row uses the corresponding one-arm variant. Cel numbers start at zero.

Run `node tools/hero-inbetweens.mjs` after rebuilding the walks and pivots. It selects 24 drawings per variant and writes [hero_between.webp](../../public/assets/sprites/hero_between.webp) and [hero-between.json](../../src/render/hero-between.json). The two variants share the exposure times. Each drawing is scaled uniformly and registered by the crown and lowest sole. The shadow reads the same drawing and its own measured contact. The two boots now alternate through the second knee lift in both long walks.

| View | Original cycle | New cycle | Newly painted poses per variant |
| --- | ---: | ---: | ---: |
| Front | 16 | 21 | 9 |
| Three-quarter right | 16 | 21 | 11 |
| Turning right from the front | 8 | 10 | 2 |
| Right profile | 8 | 10 | 2 |

Some drawings replace near-duplicates and incorrect leads. The original walk sheets stay intact for other scenes and as a fallback. The path, speed, alternating heel contacts and sound cues are unchanged. The two walk tracks use start times in sixteenths of a stride. The shorter pivot tracks specify the centre of a one-beat interval. The columns in the compiled atlas are numbered across pairs of rows, one row per sleeve.

## Source paintings and final prompts

### [hugo_between_front.png](../../art/raw/hugo_between_front.png)

Front walk, cels 4, 6, 12 and 0.

```text
Paint missing passing poses between the two adjacent poses in each pair of this source sheet of our original game hero Hugo. Transparent sprite sheet in the identical layout: eight full-body individual cutout drawings, 4 columns by 2 rows, same roomy spacing, camera directly in front, slightly above eye level. Copy the reference face, silhouette, body proportions and exact painterly ink and wash style, dark brown trousers and rich ochre bomber jacket with rolled cuffs. Match his grounded adult build, no change of scale. No shadows, backgrounds, guides, text or outlines around the cutouts.

The sheet shows two different arm variants of the SAME FOUR moments: BOTH ARMS in the top row, just one arm in the second row, with the short sleeve tied in a knot at the shoulder on the viewer's RIGHT exactly as depicted. Keep this distinction. Preserve both legs in both rows.
Have him actually take the in-between steps, not repeat the reference. The two left columns are the earlier and later stages of a natural knee passing forward in the space between the first two poses of each reference row. The two right columns are the earlier and later stages of the OTHER knee passing forward in between the last two poses of that reference row.
Column 1: the leg on the viewer's left carries him, leg on the viewer's RIGHT comes forward, KNEES ALMOST EVEN, boots clearly side by side, dangling boot gently points down with heel lifted. Hands low, hand at left of picture starting to swing forward.
Column 2: his viewer-right knee has now risen, the right boot hangs just above and beside the other boot pointing down, not yet extended, left side hand swings forward.
Column 3: swap the leg roles of column 1, planted foot on viewer's RIGHT, lifted boot on viewer's LEFT alongside the other, arms low at his sides.
Column 4: the knee on the LEFT of the picture now raised and leading, his LEFT-of-picture workboot swings FORWARD toward camera with sole slightly visible just beside the planted boot. His hand on the LEFT of the picture swings BACK just past his hip, the opposite hand comes forward at the RIGHT in row 1. This is the opposite raised leg from column 2. Maintain these directions also in row 2 with his short tied sleeve on the right. Crisp painted detail and fine dark hand-inked contours.
```

### [hugo_between_lift.png](../../art/raw/hugo_between_lift.png)

Front walk 12 and 0, right walk 12 and 0. Only the second column made the cut.

```text
Edit this reference for an animation cel atlas, transparent. KEEP exactly all 8 figures in the same grid, the same faces and hands, torso and costume, ink lines, shading, scale and viewpoint. CHANGE ONLY THE LEGS and BOOTS in both rows so each image walks with a RAISED RIGHT KNEE (his anatomical right, our LEFT in the front view), supporting himself only on his straight planted opposite leg. Specifically:

In the first column of BOTH rows, have him bring the raised boot down a bit, just beside the planted one, the knees are now even. In the second column, now show the knee on the viewer's LEFT lifted in front, with shin hanging almost straight down, boot airborne. The leg on the viewer's right stands planted and straight. Remove the long extended stride in that column. The sole of the forward boot is barely visible.
In the third column the leg closest to viewer (thigh with square cargo pocket) needs to lift the knee up and FORWARD. Boot hangs just behind the planted foot. In fourth column fold the leg with thigh pocket, knee up IN FRONT and boot hanging down, suspended AHEAD of the other boot. The far leg remains planted, nearly straight and directly supporting the body. REPLACE that wide stride with a visibly high bent knee as he prepares to reach forward and land his front foot.

Same 4 poses on both rows. Row one has both arms. Row two has only his right arm and the far sleeve tied at the shoulder exactly as in the original illustration. Preserve detailed painted rendering with the same fine ink outlines, ochre, rich dusty earth colours. True alpha, no background or shadows, no floor. 4 columns x 2 rows, absolutely no cropping or contact between figures.
```

### [hugo_between_right.png](../../art/raw/hugo_between_right.png)

Right walk, cels 0, 2, 12 and 0.

```text
This is Hugo, the painted original character in our game. I need NEW in-between drawings, between the key drawings on the reference. Transparent PNG sprite sheet. Keep this exact grid of 4 columns by 2 rows full-body figures walking diagonally to the RIGHT and slightly toward camera, same three-quarter angle. Each figure centred in its equal cell, clear alpha padding on all four sides. Copy the reference face, proportions, build, ochre jacket with patch on near arm, paper at back pocket, dark brown cargo trousers, boots, hand-inked contours and subtle warm hand-painted detail EXACTLY. His near right arm (left of picture) is moving BACK behind his hip in all these frames.
Top row Hugo with both arms. Lower row SAME EXACT four steps with only one arm. In that row the arm further away from the viewer is missing, its sleeve tied at his far shoulder as in reference and the near patched arm stays intact, hand at left of picture.
ALL FOUR poses should be changed in both rows. Draw the missing moments between the source images, in this order:
Column 1: the leading near leg, with thigh pocket, has just struck ground; front boot FLAT, planted ahead of him, rear foot pushing off with heel high. Stride is about 75% as wide as first reference.
Column 2: leading boot has travelled half way underneath him as the knee bends slightly taking the weight. Narrower stride. Other foot just lifting from the ground.
Column 3: the near leg with thigh pocket swings FORWARD at knee, bent distinctly in front, shin angled backward, foot dangling toe down, just passing beside the planted boot. His patched arm is swinging BACK, never in front.
Column 4: leg with thigh pocket reaches forward with knee still bent and foot floating in front, heel not down yet. Rear leg nearly straight, boot pushing off by toes. Intermediate stride width, roughly two thirds the width of source column four. Show the genuine bend and the air under the forward heel, the next beat is the full wide stride. Maintain crisp contours and equal scale across the eight individual paintings. No scenery, lines, shadows or text.
```

### [hugo_between_push.png](../../art/raw/hugo_between_push.png)

Right walk, cels 4, 8, 10 and 12.

```text
Create a transparent sprite sheet of NEW hand-painted in-between drawings for our video game's walk cycle. The supplied art shows the KEY poses you are drawing between. Hugo walks screen-right, same slight three quarter towards us. Keep the exact grid of four columns by two rows, eight regular tiles with one separate full body centered in each, equal margins. Match this precise character and style. Same head and mussed hair, tired face, wiry arms, slim legs, ochre jacket with one faded patch on the near upper arm and slip of paper by back pocket, dark brown cargo trousers, boots. Keep the exact illustrated ink strokes, crisp outlines, warm colour patches, light specks of mud. Maintain these body proportions.
Top row Hugo with both arms. Lower row repeat the four NEW poses precisely with the FAR sleeve tied short at shoulder, no arm on far side, intact near arm with patch. Same as reference. No ground or shadow.
All four poses are different than the reference! The arm with the patch swings FORWARDS in the first three drawings.
Column one: Passing point between key poses 1 and 2. Arm with patch is stretched forward, hand near belt height. The far knee has come forward, far foot is hanging toes down in mid-air half a boot length ahead of planted foot, shin inclined to the rear. Near leg is just behind vertical, boot planted underneath, his weight on it.
Column two: A little BEFORE reference drawing number 2. Arm with patch high forward. Far leg leading with knee still a little bent, boot reaching its heel forward, a small distance off ground. The other boot trailing, heel up. Make this a shorter step than reference 2 with visible air under the front boot.
Column three: Halfway between the supplied poses 2 and 3. His arm with patch still forward. The leading foot now FLAT, planted ahead of him taking weight, rear boot pushing off toes heel high. 72% of full stride length.
Column four: Halfway between the supplied poses 3 and 4. The arm with patch is now hanging down, its hand a little ahead of thigh. His legs come quite close together, leading knee a little bent, back boot swinging up behind him. Leave generous transparent padding between drawings. No text.
```

### [hugo_between_swing.png](../../art/raw/hugo_between_swing.png)

Front walk 6 and 0, right walk 12 and 0.

```text
Using our game's exact hand-drawn art, paint eight new full-body animation poses in an identical 4 by 2 grid. Transparent cutouts on pure transparent alpha, leave margins around the whole body including the boots in each tile. Same slightly elevated camera angle and maintain SAME proportions as supplied, body a little more than 7 heads tall. This is Hugo in dark cargo pants and ochre work jacket over brown t-shirt. Match the crisp delicate dark brown ink contours, painterly shading, tousled hair, tired face and muddy folds of the original exactly.
First row: both arms. Second row repeats precisely the four steps of first row, but Hugo has lost one arm. The sleeve on viewer's RIGHT (far arm when he walks right) tied neatly at shoulder and no arm below in this row, see original.
COLUMNS ONE AND TWO are both facing the viewer directly, as in the two first reference drawings.
Column one: draw the next fraction of a second AFTER the corresponding first reference drawing, extending his raised front boot toward camera. He is about to strike the ground, knee no longer so high, toe still slightly up. Boot on the viewer's RIGHT is leading, hand on LEFT of picture reaches forward as in the first reference.
Column two: on the opposite leg, draw the fraction of a second BEFORE the second reference drawing. Boot on viewer's LEFT coming forward. Have his LEFT-of-picture knee bend a little more so that the front boot is raised up with its sole visible, still just in the air a few inches, hand on LEFT side of picture swinging back behind hip.
COLUMNS THREE AND FOUR walking RIGHT. Draw two in-between poses between the two supplied last columns. His patched arm swings slightly back, the NEAR LEG WITH THE THIGH POCKET moves to the front. Far leg planted. Show the middle of a relaxed, ordinary low step.
Column three: his near bent knee with the thigh pocket has just come ahead of the straight leg, shin slopes back so that the foot hangs right beside the standing ankle, toes pointing down, almost touching ground. Patched arm a bit behind hip.
Column four: his near knee with the thigh pocket is bent a little ahead of him, shin straight vertical, so the boot is now gently swinging forward and a few inches off ground. His foot has not reached out yet. Paddle of shirt paper at back pocket. Keep the intact near patched arm down and behind hip. All drawings agree on body proportions. No shadows, text, frame or scenery.
```

### [hugo_between_heel.png](../../art/raw/hugo_between_heel.png)

Front walk 0 and 8, right walk 2 and 12.

```text
Make a subtle edit to a hand-painted video-game character sheet for our game. We need the NEXT single drawing in the walk animation of each character. Four columns by two rows of full body drawings with transparent background. Preserve all character faces, camera and costume details, tired proportions, rich dark colours, warm inks and outlines EXACTLY as in the original, in the same equal grid. Only adjust the movement by one small beat as directed. The top four characters have two arms, and the same poses repeated below have only one arm, with a knot at the missing sleeve on image right. Keep the arm arrangement exactly as is in both rows.
COLUMNS ONE AND TWO from the front: LOWER THE TOE of the leading foot until this boot is FLAT on the ground, no sole visible, dark brown toe cap facing the camera. The foot still fully in front. His weight begins to come down on that foot with his knee just starting to bend. Rear boot coming off the ground. Keep the arms and torsos almost unchanged. First drawing left-of-image boot flat in front and hand at right of picture leading, second drawing the opposite.
COLUMN THREE going RIGHT. His right arm, the one with the patch, is now moving slightly FORWARD of his body, relaxed hand dangling by the front of the thigh, just AHEAD of the large thigh pocket, elbow only barely bent. Both arms point down now. The trailing boot a little higher, about to pass the supporting leg.
COLUMN FOUR going RIGHT. Now shift the trailing boot FORWARD just a little so it is BEHIND the standing boot with the toe down almost touching ground, his knees are right next to each other, his patched arm and hand are stretched back behind his hips, only just starting to swing back. Maintain equal size and sufficient space around each figure. No cutoffs, no additional features in image, no floor or shadow.
```

### [hugo_between_bend.png](../../art/raw/hugo_between_bend.png)

From `hero_pivots.webp`, inside right 2 and 6, right profile 1 and 3.

```text
Draw 8 slightly changed animation in-betweens for this painted character in our original video game. Transparent background. Preserve all of the original character design, his proportions and the exact style. He has wiry limbs, a tired face, messy brown hair, ochre workman's jacket and dark cargo pants. Match these hand-painted colours and thin dark ink accents, lightly stippled. Each full character must fit comfortably in one cell of this 4 columns by 2 rows grid with space above, below and on each side. Upper row with two arms. Lower row with only one arm. In that lower row, his far arm entirely gone, short sleeve knotted at shoulder on the far side (viewer's right), the near arm with the patch is intact exactly as in reference. Both rows show the same steps in the same order. No shadows, text, props or background.
FIRST COLUMN, faces viewer turning slightly toward screen-right, just as on reference. He is taking the next fraction of a step. His raised knee on viewer's RIGHT now higher and slightly closer to camera, boot swings forward suspended toe down beside the straight planted leg (the leg on the viewer's LEFT). His patched arm swings forwards too, hand just in front of his jacket pocket, elbow bent. Keep the same face and angle.
SECOND COLUMN same angle. Lift the other knee on the LEFT in front of him, thigh pocket on it. The lifted boot now hangs down beside the planted one, left of picture, just passing. The patched arm is swinging BACK, hand behind hip! The supporting leg on viewer's RIGHT stays planted.
LAST TWO COLUMNS full profile facing RIGHT. Two missing in-betweens between columns 3 and 4 of reference.
THIRD COLUMN: same walk but the patched arm now straight down beside hip, his near leg coming to vertical supporting weight, the trailing ankle just lifted, toes pointing down.
FOURTH COLUMN: same walk, time just before the last reference. One leg bearing weight straight under him, the other knee coming forward, heel still back, boot DIRECTLY UNDER HIP with toe hanging, overlapping planted leg. Bent elbow, arm with patch already forward, hand near belt height. Keep the original meticulous drawing style throughout.
```
