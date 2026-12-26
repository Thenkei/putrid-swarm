# Hugo’s painted movement

The departure draws Hugo as a complete cel from `hero_walk.webp`, `hero_pivots.webp`, [hero_between.webp](HUGO-INBETWEENS.md) or `hero_halt.webp`. The doorway clips the painting at the sill. The camera scales both axes equally and the shadow follows the same cel. Distance along the curved path determines the walk phase and the timing of the footsteps.

The final halt is the first frame of the [painted boarding sequence](HUGO-BOARD.md). The approach from the barn adds three drawings of Hugo turning toward the handle. Run `node tools/bake-wagon.mjs` to rebuild `wagon_board.webp`, `wagon_board_turn.webp`, `wagon_board_ink.webp` and the matching wear masks in `wagon_sill.webp`. Both versions of Hugo use the same car registration and have their own timing.

The built-in ImageGen tool produced nine transparent source sheets in [art/raw](../../art/raw). The source images used as references were viewed at 640 pixels wide. The game uses selected parts of the sheets. For example, the rear walk alternates the legs and preserves the sleeve on Hugo’s anatomical left across both steps.

To rebuild the runtime artwork, run `node tools/hero-pivots.mjs`, then `node tools/hero-run.mjs`. Rebuild both after any change to the original walk and halt sheets. The first script measures the crown and sole for each painted pose. The second cuts out painted limbs and articulates them at the shoulder, elbow, hip, knee and ankle. The resulting WebP files are `public/assets/sprites/hero_pivots.webp` and `public/assets/sprites/hero_run.webp`.

## `hugo_profile.png`

References in order are `gait_hero_right.png`, `gait_hero_up_right.png`.

> Make a transparent 2D game animation cel sheet. Repaint the exact same adult Hugo from reference image 1 in the specified new camera angle. Match his scruffy short wavy brown hair, weathered face with stubble, ochre brown work jacket with pockets, dark brown cargo trousers, brown boots, dark inked outlines and gritty hand-painted shading from the reference. Same slim build, proportions, size, colors and camera elevation. No accessories beyond reference. STRICT equal 4 columns x 2 rows grid eight isolated full-body painted figures like the reference. Landscape 3:2 image. No labels or text, no lines, no background, no cast shadows. Each head and boot must have a generous transparent margin, no cropped parts. A complete walk cycle in the order of the reference. Row 1: right heel contact, weight settles on right, left leg passes raised beside planted right leg, left knee leading. Row 2: left heel contact (opposite arm and leg forward), weight lands on left, right leg passes, right knee leading. The arms swing in natural opposition and the foot that trails lifts its heel. Vary the poses clearly. NOW THE ANGLE: precise SIDE PROFILE seen from Hugo's RIGHT. All figures looking and walking directly towards the RIGHT edge of screen exactly horizontal along a flat floor. NO diagonal. His anatomical right arm with round faded rust sleeve patch and the small hip pouch are closest to camera. Reproduce his costume from both references.

## `hugo_away.png`

References in order are `gait_hero_up_right.png`, `gait_hero_down.png`.

> Make a transparent 2D game animation cel sheet. Repaint the exact same adult Hugo from reference image 1 in the specified new camera angle. Match his scruffy short wavy brown hair, weathered face with stubble, ochre brown work jacket with pockets, dark brown cargo trousers, brown boots, dark inked outlines and gritty hand-painted shading from the reference. Same slim build, proportions, size, colors and camera elevation. No accessories beyond reference. STRICT equal 4 columns x 2 rows grid eight isolated full-body painted figures like the reference. Landscape 3:2 image. No labels or text, no lines, no background, no cast shadows. Each head and boot must have a generous transparent margin, no cropped parts. A complete walk cycle in the order of the reference. Row 1: right heel contact, weight settles on right, left leg passes raised beside planted right leg, left knee leading. Row 2: left heel contact (opposite arm and leg forward), weight lands on left, right leg passes, right knee leading. The arms swing in natural opposition and the foot that trails lifts its heel. Vary the poses clearly. NOW THE ANGLE: exact straight REAR VIEW for all figures, as if seeing reference 2 from behind. Facing directly AWAY with his back to the camera. We see the back of his head, the hood flat down the back and the brown jacket hem. Left and right feet going alternately away from camera, show the heel lifting. No sides, no diagonals. The rust patch on his anatomical right shoulder is on screen right. Use image 1 for the back jacket and image 2 to understand posture.

## `hugo_interior.png`

References in order are `gait_hero_down.png`, `gait_hero_right.png`.

> Make a transparent 2D game animation cel sheet. Repaint the exact same adult Hugo from reference image 1 in the specified new camera angle. Match his scruffy short wavy brown hair, weathered face with stubble, ochre brown work jacket with pockets, dark brown cargo trousers, brown boots, dark inked outlines and gritty hand-painted shading from the reference. Same slim build, proportions, size, colors and camera elevation. No accessories beyond reference. STRICT equal 4 columns x 2 rows grid eight isolated full-body painted figures like the reference. Landscape 3:2 image. No labels or text, no lines, no background, no cast shadows. Each head and boot must have a generous transparent margin, no cropped parts. A complete walk cycle in the order of the reference. Row 1: right heel contact, weight settles on right, left leg passes raised beside planted right leg, left knee leading. Row 2: left heel contact (opposite arm and leg forward), weight lands on left, right leg passes, right knee leading. The arms swing in natural opposition and the foot that trails lifts its heel. Vary the poses clearly. NOW THE ANGLE: full front view turning JUST 25 DEGREES towards screen right, his chest and face still almost facing the viewer and both eyes fully visible. This is the intermediate angle EXACTLY BETWEEN the two reference sheets to make the turn between them smooth. All 8 seen walking nearly TOWARDS us and SLIGHTLY to the right, toward the bottom right corner of the screen. Keep the rust elbow patch on his anatomical right which appears on screen left.

## `hugo_profile_short.png`

References in order are `hugo_profile.png`, `gait_hero_right_one_arm.png`.

> Edit the first image as a PRODUCTION GAME SPRITE SHEET. KEEP EXACTLY THE SAME 4x2 LAYOUT, poses, feet and faces, every boot, jacket cut and texture. Keep all eight separate full men painted the same height as image 1 and on genuinely transparent background. No text. For our alternate character model, he has only ONE ARM: remove his LEFT ARM completely and neatly fold that empty left sleeve back up and pin it at the shoulder with a little knot high on his jacket, as in reference 2. Keep the opposite right arm and right hand in place. No gore or injury. Everything else unchanged. We see only his right side. His MISSING arm is behind the body: remove ONLY the less visible hand and far arm.

## `hugo_profile_near.png`

References in order are `hugo_profile.png`, `gait_hero_right_one_arm.png`.

> Same 4x2 grid and exact same character as image 1, same positions of heads legs and boots in all 8 walking poses. Edit EACH CHARACTER in image 1. This is a mirrored reference, do not flip it. On ALL eight figures: take away the entire visible arm in the foreground with the rust patch and fold and secure that empty sleeve at the shoulder, leaving his jacket side empty. Keep the small forearm and hand on the far side of the body visible. He has one arm only which is BEHIND his body. Keep him walking right. See image 2 to understand style. Warm gritty inked hand painted style. Transparent background. No text, no wounds.

## `hugo_interior_short.png`

References in order are `hugo_interior.png`, `gait_hero_right_one_arm.png`.

> Edit the first image as a PRODUCTION GAME SPRITE SHEET. KEEP EXACTLY THE SAME 4x2 LAYOUT, poses, feet and faces, every boot, jacket cut and texture. Keep all eight separate full men painted the same height as image 1 and on genuinely transparent background. No text. For our alternate character model, he has only ONE ARM: remove his LEFT ARM completely and neatly fold that empty left sleeve back up and pin it at the shoulder with a little knot high on his jacket, as in reference 2. Keep the opposite right arm and right hand in place. No gore or injury. Everything else unchanged. Seen from the front. Remove his arm on the RIGHT of each image.

## `hugo_interior_near.png`

References in order are `hugo_interior.png`, `gait_hero_right_one_arm.png`.

> Same 4x2 grid and exact same character as image 1, same positions of heads legs and boots in all 8 walking poses. Edit EACH CHARACTER in image 1. This is a mirrored reference, do not flip it. On ALL eight figures: take away the ENTIRE visible arm on the LEFT SIDE of each figure, which has a rust patch and is the arm in the foreground, and fold and secure the empty sleeve at the shoulder, leaving the jacket side empty. Keep the smaller forearm on the right of each figure visible. He has one arm only on the right of the page. See image 2 to understand style. Warm gritty inked hand painted style. Transparent background. No text, no wounds.

## `hugo_away_short.png`

References in order are `hugo_away.png`, `gait_hero_right_one_arm.png`.

> Edit the first image as a PRODUCTION GAME SPRITE SHEET. KEEP EXACTLY THE SAME 4x2 LAYOUT, poses, feet and faces, every boot, jacket cut and texture. Keep all eight separate full men painted the same height as image 1 and on genuinely transparent background. No text. For our alternate character model, he has only ONE ARM: remove his LEFT ARM completely and neatly fold that empty left sleeve back up and pin it at the shoulder with a little knot high on his jacket, as in reference 2. Keep the opposite right arm and right hand in place. No gore or injury. Everything else unchanged. Rear view. The arm to be removed is on the LEFT SIDE OF THE IMAGE in every cel.

## `hugo_standing.png`

References in order are `hugo_profile.png`, `hugo_away.png`, `gait_hero_right_one_arm.png`.

> Paint a model turnaround sheet of this exact adult Hugo from our two reference walk sheets standing calmly. Transparent background, full body with air around every figure. Keep his existing hand inked detail, proportions, slim limbs, ochre jacket, brown heavy boots, and stubbly face. All boots MUST stand flat on the floor, feet shoulder width apart, arms relaxed, at rest. No walking, no lifting. Landscape aspect 3:2, EXACTLY 4 COLUMNS 2 ROWS, 8 separate whole figures across the same grid as references 1 and 2. First row is Hugo with two arms standing in four directions: exact profile facing to the right, exact profile facing to the left, seen directly from BEHIND facing away, then standing facing straight toward us. Second row same exact positions, four standing poses, but his anatomical LEFT sleeve is tied short at his left shoulder as in reference 3. He has no left arm. His right arm hangs naturally. On the second figure of the second row, facing LEFT, we see his tied sleeve on the side closest to us. No gore. No captions lines or shadows. All poses completely standing still.
