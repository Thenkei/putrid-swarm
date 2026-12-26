# Hugo at the palisade

[In-game comparison](../previews/hugo-palissade.mp4) · [Walk artwork](HUGO-INBETWEENS.md) · [Boarding artwork](HUGO-BOARD.md)

The departure uses the outdoor portion of the original walk whenever the route is clear. Only an intact palisade triggers a new path. A nearby opening lets Hugo keep walking. If a long wall cuts him off, he can cross on a straight line between two clear footholds. A climb costs an extra 2.5 grid units in the route search. The search also favours a perpendicular crossing. Ordinary corners ease into the next step. The approach to a climb ends on the take-off point, and the next walk starts at the landing.

| Scene | Example from a fresh yard |
| --- | --- |
| Detour near the barrel | Add a fence at (13, 14) |
| Climb from the gate or window | Add three sections at x = 12 from y = 13 through 15 with facing 1 |
| Climb from the barn | Add seven sections at y = 12 from x = 13 through 19 with facing 0 |
| Blocked landing | Try another available exit. If both routes lack a foothold, open the shot at the wagon |

These are presentation choices. Walking leaves the yard untouched. The wagon checks its own path when it starts moving.

## Rebuilding the animation

Run `node tools/hero-climb.mjs` to compile the sources below into [hero_climb.webp](../../public/assets/sprites/hero_climb.webp) and [hero-climb.json](../../src/render/hero-climb.json). Each pair of rows contains 16 exposures. The two-arm sequence can face either way. The one-arm views each have their own painted sleeve so the supporting arm remains Hugo’s right arm in both directions. Each sequence uses a single uniform scale measured from the first standing pose in the source artwork.

The first and last exposures use frames 5 and 6 of the [painted halts](../../art/cels/hero) at their walking scale. The turn runs on elapsed time while Hugo's boots are planted. Once his trailing knee clears the rail, the leading boot descends in one movement. The bent-knee drawing appears twice, once either side of the deep landing crouch. Only the brighter two-arm inserts receive an extra exposure correction.

In [hero-climb.ts](../../src/render/hero-climb.ts) the close and far portions of a straddling pose use complementary clips on the same drawing. The renderer aligns the clips to device pixels and puts the actual fence between those two layers. The timed movement lasts 1.15 seconds or 1.65 seconds with one arm. The second version also holds the seated position longer. A hand sound and a landing on the local surface replace the regular step sounds while crossing.

## Painted sources and prompts

These are the prompts used with built-in ImageGen, in order. The reference for the base sheet was a grid of the original full-body right walk and halt, columns 0, 2, 8 and 12 of each strip in `art/cels/hero`. The one-arm reference used drawings 0 and 4 of both the right and left walk in their one-arm versions. Each variant was based on the full base sheet. The additional poses used drawings 2, 3, 7 and 9 of all three climb sheets as a guide. Only the approved transparent PNGs are kept here.

### [hugo_climb.png](../../art/raw/hugo_climb.png)

```text
Make a transparent animation cel sheet for the EXISTING painted adventure-game character Hugo shown in this reference. Paint TWELVE new full-body drawings of him stepping and climbing over an invisible sturdy waist-high fence. He travels towards screen RIGHT with a small component toward the viewer, in exactly this three-quarter angle. The fence is entirely invisible for compositing, never draw any wood, fence, bench or scenery. Nothing touches him. Pure alpha. Draw the COMPLETE body of Hugo including both arms, hands and both boots every time. No text, numbers, lines, shadows or dividers.
CRUCIAL REGULAR GRID of FOUR COLUMNS × THREE ROWS, 12 figures total. A single centered figure with plenty of space around it in each equal cell. Same scale, absolutely identical face size all twelve: when crouching occupies less height than when standing. DO NOT crop any heads or feet or let characters touch. Every figure equals the reference in proportions (adult, 7 to 7.5 heads tall), hair, tired stubbly face, ochre canvas jacket, patch on near upper arm, folded paper in pocket, worn brown cargo pants and lace up work boots. Preserve the exact delicate dark ink contours, painterly russet shading, warm ochre and sienna, subtle specks of dust. Viewpoint slightly from above.
Row 1: (1) Finishing walking step, looking right. (2) Both hands reaching ahead waist high, he bends knees slightly. (3) Both palms flat down in front of his waist on imaginary rail, crouching deeper. (4) Push up on hands, elbows straightening, first knee comes up to chest, other foot lifting on toes.
Row 2: (5) Lean forward, both hands bearing his weight, front knee lifted high ABOVE the invisible rail, leg starting to swing across. (6) He swings one boot over to right; he is now sitting astride a high invisible rail, one boot down on either side, one palm at hip. (7) Hips pivot to right, the trailing knee is now TUCKED HIGH, brings that leg over. (8) Both knees high and bent, both legs on right side of the hands, boots coming over, arm behind body still bracing.
Row 3: (9) Slides down, one leg extended DOWN, hands held behind at belt height, the other leg still bent. (10) Deep landing crouch facing right, head low, knees compressed, arms forward for balance. (11) Rising half crouch, feet apart and arms dropping. (12) Nearly upright and stepping forward again, walking right just as in reference. Make these natural human moves with the same scale of torso, limbs, head and boots throughout.
```

### [hugo_climb_one_arm.png](../../art/raw/hugo_climb_one_arm.png)

```text
Edit this transparent animation sheet from our game to adapt every pose to the one-armed version of Hugo in the second reference. SAME exact layout as FIRST reference: keep 12 complete drawings, 4 columns x 3 rows. Keep the same head sizes, knees and boots, precise face, costume and hand-painted ink contours and shading. Slightly more clearance above heads and below boots, each character safely inside its own tile. All twelve drawings looking and going towards screen right, three-quarter angle. No actual fence or ground in the image.
In ALL TWELVE pictures remove the FAR arm entirely (his anatomical LEFT arm, on the RIGHT of each image), including all far hands and loose fabric. Instead tie the far sleeve in a small knot right AT THE SHOULDER as in the two leftmost figures in the second reference. Keep the ARM CLOSEST TO US including the circular patch on the upper arm FULLY INTACT. The result shows just one visible arm and one natural hand for each man.
Adapt balance to a one arm climb: support the body's weight exclusively with the near palm pressed firmly on the invisible fence, with more flexion at his hips and extra care. Lower his weight onto his hip on the middle row, legs lifted across one by one, intact arm always braced to support his body. Keep his knees bent a little longer on the landing. Use the exact same camera, scale of limbs, ochre jacket, dark brown trousers, boots. Keep the full body including both boots and all of the hair, no shadow. Strictly transparent background with no other art or markings.
```

### [hugo_climb_near.png](../../art/raw/hugo_climb_near.png)

```text
Adapt this specific painted character sheet for our game's opposite-side one-arm animation. Retain the same 12 figures in the identical 4 columns by 3 rows. Keep precise poses, head and body sizes, all legs, angles, faces, scale, ink and painterly sienna shading, clothing. ALL LOOK RIGHT. No scenery, fence or ground. Transparent background.
Change one detail in EVERY SINGLE drawing: REMOVE THE NEAR ARM closest to the viewer. This is the arm on the LEFT in each drawing, the one currently bearing a pink patch on the sleeve. Replace it with a very short ochre sleeve tied in a KNOT right at the TOP OF THE SHOULDER, just like the last two characters of the second reference. Bare view of the side jacket pockets now where that near arm had been. Completely remove this arm's elbow, forearm and hand from ALL figures. This man has only one arm. Keep ONLY THE FAR ARM INTACT, on the right of each figure, on the other side of his body. For climbing in the second row, have him use the far hand for balance and support as he swings his legs over, low hunched shoulders. Hips carry most weight. Keep the one remaining far hand up during descent for balance, reaching in front. All figures same facing direction TOWARDS SCREEN RIGHT as in the main reference. Exactly preserve the hand-drawn style of our character, slightly overhead camera, proportions of the clothing, size of heads, boots and both legs. Complete full-body, separate figures without cut-offs, crisp clean transparent alpha.
```

```text
Please retouch this actual sheet of artwork: this is an amputation representation with missing arm, and three out of these twelve drawings have errors: in MIDDLE ROW ONLY, second, third and fourth drawings each have an extra hand and forearm reaching out to the LEFT OF IMAGE from below the tied-up short sleeve. REMOVE THAT ERRANT ARM AND HAND completely so there is transparent space instead of the leftward hand just below the sleeve knot. There must be NO ARM AND NO HAND ON THE LEFT OF THE BODY in any of these drawings. These are the seated men in the row across the middle. They must have only ONE visible arm (the one emerging from behind the torso and reaching forward on the RIGHT of the image). Their near shoulder on image left has a knot in a short tied sleeve and their ochre jacket now has uninterrupted folds down the side to the belt. The second man from the left in the middle row can rest his only hand on his far thigh. Keep his knees, stance, expression, hair and work boots the same. Keep every other figure exactly the same. Important: retain the exact 4 x 3 grid spacing and scale. Preserve the full inked and painted contour style. No cropping at top or bottom. Transparent background.
```

### [hugo_climb_push.png](../../art/raw/hugo_climb_push.png)

```text
Paint additional, missing in-between poses for the hand painted character animation in our original game. Transparent background. Copy exactly the 4 columns by 3 rows grid, camera, scale of body, tired face and head size, muddy boots, clothing and rendering details of this reference. Keep 12 distinct cutouts, centered one per equal-size tile. Leave transparent blank space between all and around each full figure. All facing screen right and slightly towards viewer, drawn for a video game. No extra objects, no fence, no shadows. Ink and paint on alpha.
Very important: ALL THREE ROWS have the same motions but different arms. TOP ROW both arms intact, all four characters. MIDDLE ROW ONLY one arm, the one NEAREST to viewer on LEFT of image remains intact. No arm on the far side, that sleeve is empty, knotted up short at far shoulder. BOTTOM row ONLY one arm, reverse of row two: the NEAR sleeve is empty tied short in a knot at shoulder on LEFT of image, the arm further from the viewer is intact at RIGHT of image, exactly like the bottom row in the reference. Do not mix.
Draw FOUR NEW positions, left to right. These are midway moments of stepping over an invisible fence.
Column 1: change the initial pose in the reference to lean further down, bent at the waist, bearing weight by pushing DOWN with arm extended very LOW in front of knees. Straight elbows, hand flat palm down AT KNEE HEIGHT, genuinely lower than in the reference, knees bent a little MORE than reference. One foot just lifting off the ground.
Column 2: his LEADING LEG swings out in front over the invisible rail, leg partly straightened just ahead of him, one leg dangling on each side so he is now sitting astride. Front boot CLEARLY AWAY FROM BODY, lowered a bit, not straight down yet, around same height as his mid shin on the other leg. Other foot swings behind. Chest hunched forward, hand supports weight beside hip.
Column 3: he is still seated, the NEAR knee up high against chest with boot pointing RIGHT, his far leg now lowered, extending DOWN, giving him the leverage to lift the near knee. Low hands beside hips.
Column 4: just BEFORE the crouch in reference, first landing with legs almost straight, both boots down, but one boot STILL just above ground with knees slightly bent, chest leaning FORWARD and arms swung BACK behind the torso for balance. All natural positions. Keep the same proportions and scale and the original warm ochre painterly quality.
```

```text
Two tiny costume corrections to the MIDDLE ROW ONLY in this transparent 4 column by 3 row production sheet. Keep exactly twelve paintings, same painted style, identical size and positions and outfit. Do not change any feet, legs, head, facial features, hands or poses.
The second and fourth figures in the middle row are drawn with an incorrect knot on their LEFT-of-image (near) shoulder above a normal arm. Please REMOVE THE KNOT FROM THE NEAR SHOULDER of both those figures. Both should have a normal continuous sleeve and a brown patch on that near upper arm, the same as the first figure of the middle row. Keep the intact near arm and hand in the same position. Their far arm is missing (no changes to this).
The bottom row, in contrast, DOES have sleeve knots on the closest shoulder with no arm underneath it. Preserve all those as is. The top four characters have two arms, keep all that exactly. 4x3, transparent, full figures including hair and boots, no props, no shadows or text, identical dimensions to reference, crisp deep inks.
```
