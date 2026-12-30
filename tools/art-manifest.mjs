// Art manifest: every runtime image, where it comes from and how it is cut.
//
// kind:
//   plate    – full-frame illustration, kept opaque, resized to `w` wide (webp)
//   sprite   – single object on magenta, keyed + trimmed, resized to `w` wide or `h` tall
//   split    – `cols`x`rows` objects on magenta, cut at the gaps, each keyed + trimmed
//              (`cut: 'gaps'` when the objects are too uneven for a grid: cuts at the widest gaps)
//              (`rim: true` when thin hair or a dark ground would show the violet the key leaves on the edges)
//   texture  – `cols`x`rows` opaque swatches cut at exact fractions (inner crop)
//   poses    – 2x2 animation poses of one character (`sheet` is its existing turnaround, attached as a reference);
//              every pose is keyed, scaled by the same factor and anchored on its feet, as `<base>_<name>`
//   atlas    – transparent, already registered cels; encode the entire sheet without trimming
//
// source:
//   (default)          – generated with codex image generation, using `refs` (files in art/concepts) as style references
//   { concept, crop? } – the creator's concept image is used directly (copied, never modified in place)
//
// Generated images are production derivatives of the creator's concept art in art/concepts;
// the concept originals stay untouched.

const STYLE =
  'Art style: match the attached reference image(s) precisely — detailed hand-inked 2D illustration with fine hatching, crisp dark outlines and warm painterly colouring, ' +
  'a rural French village in autumn: ochre stone and half-timbered walls, terracotta roof tiles, weathered wood, rust, mustard yellow, muted teal shadows, sickly pale-green infected skin. ' +
  'Tone: domestic zombie horror played straight with dry absurd ("cocasse") humour. ' +
  'Absolutely no text, no letters, no numbers, no labels, no captions, no logos, no watermark, no UI elements, no frame, no border, no parchment background.';

const KEY =
  'Background: one perfectly flat, uniform pure magenta (#FF00FF) fill covering the whole canvas — no gradient, no ground patch, no grass tuft, ' +
  'no cast shadow, no vignette, no texture. Do not use magenta or pink anywhere on the subject. ' +
  'Keep generous magenta margins around every subject; nothing may touch the image edges.';

const ISO =
  'Projection: classic isometric game view (2:1 dimetric, camera looking down at roughly 30 degrees), ' +
  'chunky readable silhouette that still reads when shrunk to 80 pixels.';

const charPair = (desc) =>
  `Character turnaround sheet with exactly TWO full-body views of the same character, side by side with a wide empty gap between them. ` +
  `LEFT view: seen from the front in three-quarter view, body and face turned toward the lower-left, mid-stride. ` +
  `RIGHT view: the same character seen from behind in three-quarter view, moving away toward the upper-right, mid-stride. ` +
  `Both views the same size, feet on the same baseline. Character: ${desc} ${ISO} ${KEY} ${STYLE}`;

const POSE_VIEW = {
  front: 'seen from the front in three-quarter view, body and face turned toward the lower-left — the same angle as the LEFT figure of the character sheet',
  back: 'seen from behind in three-quarter view, moving away toward the upper-right — the same angle as the RIGHT figure of the character sheet',
};

const poseSheet = (view, desc, poses) =>
  `Animation sprite sheet: a 2x2 grid showing the SAME character four times, one pose per quadrant, each figure centred in its own quadrant with wide empty margins; no figure may cross into a neighbouring quadrant. ` +
  `The first attached image is the existing character sheet of this character: reproduce exactly that character — same face, hair, clothes, colours, props and proportions — in all four poses. ` +
  `All four figures are ${POSE_VIEW[view]}, drawn at the same scale with the feet on the same baseline inside their quadrant. Character: ${desc} ` +
  `Top-left: ${poses[0]} Top-right: ${poses[1]} Bottom-left: ${poses[2]} Bottom-right: ${poses[3]} ${ISO} ${KEY} ${STYLE}`;

const portraitPair = (alive, infected) =>
  `Two head-and-shoulders bust portraits of the same person, side by side with a wide empty gap between them, same size and framing. ` +
  `LEFT portrait (alive, before the outbreak): ${alive} ` +
  `RIGHT portrait (infected, weeks later): ${infected} Same clothes and same signature prop in both so the person is instantly recognisable. ` +
  `${KEY} ${STYLE}`;

const stateSheet = (subject, states) =>
  `Game asset sheet: a 2x2 grid showing the SAME ${subject} in four states, one per quadrant, each centred in its quadrant with wide empty margins. ` +
  `Top-left: ${states[0]}. Top-right: ${states[1]}. Bottom-left: ${states[2]}. Bottom-right: ${states[3]}. ` +
  `Same size, same angle and same position in every quadrant. ${ISO} ${KEY} ${STYLE}`;

const plate = (desc) => `Wide landscape illustration (3:2), full bleed. ${desc} ${STYLE}`;

const interior = (desc) =>
  plate(
    `Isometric cutaway interior of ${desc} Seen from above at a 30 degree isometric angle like the reference, two back walls visible and the floor filling most of the frame, ` +
      `warm dusty daylight through a window, abandoned in a hurry, no people at all. Five or six clearly distinct, well separated searchable containers or furniture pieces spread across the room. ` +
      `Foliage and a strip of yard outside the cut walls.`,
  );

const C = (n) => `art/concepts/${n}`;
const REF_VILLAGE = C('05-neighborhood-scavenging.png');
const REF_NEIGHBORS = C('06-neighbors-before-after.png');
const REF_AUTHORITIES = C('07-authorities-before-after.png');
const REF_TOWN = C('08-town-supply-run.png');
const REF_TRUNK = C('09-car-trunk-resources.png');
const REF_STORYBOARD = C('11-opening-storyboard.png');
const REF_DEVICES = C('13-defense-device-states.png');
const REF_ANIMALS = C('14-infected-animal-bestiary.png');
const REF_GARAGE = C('15-neighbor-garage-interior.png');
const REF_MAYOR_WAVE = C('16-mayor-wave-camera.png');
const REF_MORNING = C('17-morning-after.png');
const REF_HOMESTEAD = C('01-day-night-homestead.png');
const REF_PROJECTION = C('03-2d-projection-comparison.png');
const YARD_STYLE_REFS = ['art/raw/obj_trees.png', 'art/raw/obj_house_front.png'];
const CAR_SPRITE_REF = 'public/assets/sprites/obj_car_front.webp';
const HERO_APPROACH_BRIEF =
  'Use case: stylized-concept. Original game sprite atlas for Putrid Swarm. Draw exactly EIGHT isolated full-body animation ' +
  'cels in a regular FOUR-column, TWO-row grid, wide landscape 1792×1024 or wider. The first reference depicts the exact ' +
  'protagonist: scruffy dark-haired adult man with short stubble, worn mustard yellow hooded field jacket with hood down, ' +
  'dark charcoal cargo trousers and brown work boots. Keep his clothing, realistic body proportions, muted ink texture, and ' +
  'fine dark brown contours identical. True transparent RGBA background. NO car, house, terrain, objects, cast shadows, ' +
  'dividers, scenery, borders, letters or numbers. Strict empty padding on every edge of EVERY cel, never cross a cell ' +
  'boundary. Same physical character scale throughout, upright walking figures roughly 70% of one cel height. High isometric ' +
  'three-quarter fixed camera, looking down about 25 degrees. Top row left to right: a four-frame walk cycle with the man ' +
  'headed DOWN-RIGHT, chest and face seen in three-quarter, walking with intent. Frame one: right boot leads on heel, left ' +
  'trails and hand naturally swings. Frame two: mid-crossing with body upright, left boot passes under him as right supports. ' +
  'Frame three: left boot leads on heel, right trails. Frame four: reverse passing stride, right boot passes under him while ' +
  'left supports. Maintain facing, scale and body centre across the walk cycle. Bottom row left to right comprises four ' +
  'distinctly different climbing cels from the FRONT, facing the viewer and slightly to the right, on the same isometric ' +
  'camera. Frame one: seated on an invisible upper window sill, one knee comes over, boots forward and below, one hand ' +
  'pushing down against the invisible sill. Frame two: low squat balancing with both boots planted, torso leans forward as he ' +
  'moves along an invisible sloping porch roof. Frame three: a straight hanging pose with hand or hands above his head ' +
  'gripping the edge of an invisible roof, feet completely off the ground, both boots pointed down, coat drapes vertically. ' +
  'Frame four: soft landing on both feet, knees deeply bent, head down, one hand forward for balance and a visibly distinct ' +
  'lower body silhouette. All figures fully in frame including overhead grips and boots. No furniture or props may be drawn; ' +
  'the game will provide the house.';
const DRIVE_PLATE_BRIEF =
  'Use case: illustration-story. An original full-bleed landscape 16:9 in-game travel illustration for Putrid Swarm. Match ' +
  'the linked game\'s detailed hand-inked drawing, fine dark contours, distressed painterly colours, dusty old France and ' +
  'rural autumn. Soft neutral mid-afternoon daylight, muted forest greens and warm ochre. Keep the main focal information in ' +
  'the central upper two-thirds, with a dark or low-detail lower quarter for the game\'s destination overlay. Clean artwork, ' +
  'no text, logos, brands, watermarks, caption, border, or UI.';
const CAR_BOARDING_BRIEF =
  'Use case: stylized-concept, production animation sprites for the original game Putrid Swarm. Deliver one wide 3:2 sprite ' +
  'atlas, EXACTLY a perfectly regular 2×2 grid of four distinct frames, each composition wholly inside its cell with generous ' +
  'transparent gutters, no graphic dividers. Genuine transparent background, no ground or cast shadows, no labels. The first ' +
  'reference is the EXACT existing game vehicle sprite: trace/replicate its silhouette, orientation and proportions and ' +
  'preserve its detailed inked texture. Fixed high isometric front driver-side view: grille points DOWN LEFT, rear points UP ' +
  'RIGHT, near-side front door is red, wood roof rack on top. Left-hand drive, driver enters through that visible red front ' +
  'door. Keep the car body including tires, hood, rack and rear completely stationary and exactly the same scale and ' +
  'coordinates within each cell. All vehicles centered with a slight left shift within each cell to leave room on the right ' +
  'for the man. No lighting or perspective changes. The second reference is the exact protagonist identity and clothing, a ' +
  'scruffy dark-haired adult man with short stubble, worn mustard yellow hooded field jacket (hood down), dark charcoal cargo ' +
  'trousers, brown work boots. Keep his scale consistent: upright he is about as tall as the car is from tire to rack, his ' +
  'waist at the handle. Keep ink-and-painted storybook game artwork, rust and crisp brown contours. Each frame has one car and ' +
  'one person only. Red driver\'s door opens outward on its front hinge and remains partly in front of the man\'s legs when ' +
  'open. Camera never moves. Match full car placement when comparing any two cells.';

// The orchard's painted cels (tools/orchard-cels.py). Each sheet is painted over a guide the tool lays out from the
// older paintings, at the size and place the scene draws them, with the cells between them left empty.
const ORCHARD_SHEET = (cols, rows, kept, paint) =>
  'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ONE continuous movement as ' +
  `${cols * rows} key frames in a grid of ${cols} columns and ${rows} row${rows > 1 ? 's' : ''}, read left to right${rows > 1 ? ' along the top row, then left to right along the bottom row' : ''}. ` +
  `${kept} are finished: keep them EXACTLY as they are, same place, same size, same pose, every pixel. Paint only the EMPTY cells. ${paint} ` +
  'Every new frame is the same character as the finished frames, at the same size and in the same place in its cell, in the same drawing style, line weight and colours. ' +
  'One figure per cell, nothing but the figure on the flat magenta background: no ground, no grass, no shadow, no motion lines, no dust. ' +
  'Do not use magenta or pink anywhere on the figure.';
const ORCHARD_RABBIT_LOOK = 'The rabbit keeps its fluffy cream-white fur, its pale grey-beige ear insides (never pink) and its proportions.';
const ORCHARD_INFECTED_LOOK = 'Once it faces the viewer it is the infected rabbit of the finished frames: the rotting grey-green patch and the milky bulging eye on the viewer\'s LEFT side of its face, the dark red eye on the right, long yellow incisors, the bloody chest and the strand of orange cable hanging from its mouth, all on the same side as in the finished frames.';
const ORCHARD_SLEEVE = 'Hugo\'s worn mustard-yellow work-jacket sleeve with its dark stains and creases and its brown knitted cuff, and the same tanned skin, exactly as in the finished frames.';
const ORCHARD_CELS = [
  {
    id: 'orchard_bound',
    kind: 'split', rawOnly: true, cols: 4, rows: 2,
    edit: 'art/raw/orchard_guide_bound.png',
    prompt: ORCHARD_SHEET(4, 2, 'Frame 1 (a white rabbit sitting with its back to the viewer, nibbling a leaf) and frame 4 (the same rabbit bolting away to the right, stretched out in mid-air)',
      'The rabbit is startled and bolts away to the RIGHT, bounding like a real rabbit; it is seen from behind and from the side throughout, its head always to the right. ' +
      'Frame 2: on the same spot as frame 1, it has dropped the leaf: ears flattened back, body crouching low and starting to turn to the right. ' +
      'Frame 3: the push-off: hind legs kicking out straight behind, body stretching up and to the right, front paws lifting off the ground. ' +
      'Frame 5: landing on its front paws, body arched, hind legs swinging forward under it. ' +
      'Frame 6: the hind feet come down ahead of the front paws, body bunched up and round, ears back. ' +
      'Frame 7: the hind legs push off again, body starting to stretch, front paws reaching forward. ' +
      'Frame 8: stretched out again just leaving the ground, almost as in frame 4. ' +
      `Every figure is the same size as frame 4, its lowest paw on the same baseline as the feet of frame 1. ${ORCHARD_RABBIT_LOOK}`),
  },
  {
    id: 'orchard_turn',
    kind: 'split', rawOnly: true, cols: 4, rows: 2,
    edit: 'art/raw/orchard_guide_turn.png',
    prompt: ORCHARD_SHEET(4, 2, 'Frame 1 (a white rabbit sitting with its back to the viewer, ears up, listening), frame 3 (the same, its head turned round to the right in profile), frame 6 (the rabbit now sitting facing the viewer, revealed as infected) and frame 8 (crouched low, ready to spring at the viewer)',
      'The rabbit stays sitting on the same patch of ground throughout and turns round to face the viewer. ' +
      'Frame 2: exactly the body of frame 1, the head just starting to turn to the right, ears swivelling. ' +
      'Frame 4: it turns its whole body round to the right: the body seen three-quarters from behind, the head bowed low and turned away so that its face is HIDDEN, only the top of the head and the ears showing. ' +
      'Frame 5: the body now seen three-quarters from the front, the head still bowed low with the ears folded forward over it, so that the face is still HIDDEN; a little of the bloody chest shows. ' +
      'Frame 7: halfway from frame 6 to frame 8: sinking from sitting into the crouch, shoulders going down, ears starting to flatten back, lips pulling up over the incisors. ' +
      `In every frame its feet stand on the same baseline as in the finished frames, and it is the same size. ${ORCHARD_RABBIT_LOOK} ${ORCHARD_INFECTED_LOOK}`),
  },
  {
    id: 'orchard_leap',
    kind: 'split', rawOnly: true, cols: 3, rows: 2,
    edit: 'art/raw/orchard_guide_leap.png',
    prompt: ORCHARD_SHEET(3, 2, 'Frame 1 (an infected rabbit crouched low, snarling), frame 3 (the same rabbit just leaving the ground toward the viewer) and frame 5 (leaping straight at the viewer, mouth wide open)',
      'The rabbit leaps straight at the viewer. Frame 2: halfway from frame 1 to frame 3: the hind legs straightening as it pushes off, the front of the body rising, front paws coming up off the ground. ' +
      'Frame 4: halfway from frame 3 to frame 5: body stretching toward the viewer, front paws spreading forward, ears streaming back, mouth opening wider. ' +
      'Frame 6: a moment after frame 5, closer: the same pose as frame 5 with the jaws open even wider and the front paws spread a little wider, claws out. ' +
      `Every figure is centred in its cell and as tall as the figures of the finished frames. ${ORCHARD_RABBIT_LOOK} ${ORCHARD_INFECTED_LOOK}`),
  },
  {
    id: 'orchard_chew',
    kind: 'split', rawOnly: true, cols: 2, rows: 2,
    edit: 'art/raw/orchard_guide_chew.png',
    prompt: ORCHARD_SHEET(2, 2, 'Frame 1 (a white rabbit sitting with its back to the viewer, nibbling a leaf held low in front of it)',
      'A short loop of the rabbit chewing, seen from behind: its body, its tail and its feet stay exactly as in frame 1; only the head, the ears and the leaf move, a little. ' +
      'Frame 2: the head dipped a little lower toward the leaf, the ears tilting slightly apart. ' +
      'Frame 3: the head lifted a little, tugging the leaf up, the left ear flicking back. ' +
      'Frame 4: the head going back down, the right ear twitching. ' +
      `Same size and same place as frame 1. ${ORCHARD_RABBIT_LOOK}`),
  },
  {
    id: 'orchard_clap_keys',
    kind: 'split', rawOnly: true, cols: 3, rows: 2,
    edit: 'art/raw/orchard_guide_clap.png',
    prompt: 'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ONE clap of the hands, seen through the eyes of the man clapping, as 6 key frames in a grid of 3 columns and 2 rows, read left to right along the top row, then left to right along the bottom row. ' +
      'Each frame shows his two forearms coming up from the bottom of the view, the left hand on the left and the right hand on the right. Each frame is a rough guide: keep each forearm and sleeve where it is, at the same size and the same angle, and the straight horizontal edge that cuts the sleeves at the bottom of each frame where it is, and REPAINT BOTH HANDS so the six frames read as one real clap: ' +
      'Frame 1: the hands rising, relaxed, fingers loosely curled, palms turned toward each other. ' +
      'Frame 2: the hands raised and apart, palms facing each other, fingers straight and together, wrists cocked slightly back, ready to swing. ' +
      'Frame 3: the hands swinging in fast, almost touching, the fingers bending back slightly with the speed. ' +
      'Frame 4: palms smacked together flat, fingers pressed against each other and splaying a little at the tips, the heels of the hands touching. ' +
      'Frame 5: the hands sprung apart, fingers loose and slightly spread, shaking off the sting. ' +
      'Frame 6: the hands dropping away, relaxed, fingers curling, palms turning down. ' +
      `Both hands are human hands with five fingers each, the thumbs on the side toward the face. Both sleeves are ${ORCHARD_SLEEVE} ` +
      `One pair of forearms per cell, nothing else: no motion lines, no impact marks. ${KEY}`,
  },
  {
    id: 'orchard_reach',
    kind: 'split', rawOnly: true, cols: 4, rows: 1,
    edit: 'art/raw/orchard_guide_reach.png',
    prompt: ORCHARD_SHEET(4, 1, 'Frame 3 (a man\'s right forearm and hand reaching forward, seen through his own eyes, palm down and fingers spread)',
      'The same forearm and sleeve in every frame, at the same place, size and angle as in frame 3; only the hand changes. ' +
      'Frame 1: the hand relaxed as it is first lifted, the fingers loosely curled toward the palm. ' +
      'Frame 2: halfway from frame 1 to frame 3, the fingers uncurling. ' +
      'Frame 4: the hand closing on a grip, the fingers curled tight round something thin, as if round a rope or a handle, but holding nothing. ' +
      `Five fingers, the thumb on the same side as in frame 3. The sleeve is ${ORCHARD_SLEEVE}`),
  },
  {
    id: 'orchard_tie',
    kind: 'split', rawOnly: true, cols: 4, rows: 1,
    edit: 'art/raw/orchard_guide_tie.png',
    prompt: ORCHARD_SHEET(4, 1, 'Frame 1 (a man\'s bitten left forearm raised, seen through his own eyes) and frame 4 (the same arm with a hemp rope tourniquet wound three times and knotted round it, a short stick twisted into the knot)',
      'A tourniquet being tied, between frame 1 and frame 4. The arm, the hand, the torn sleeve, the bite and the blood stay EXACTLY as in frame 1, at the same place, size and angle. ' +
      'Frame 2: the old hemp rope wound once, loosely, round the arm just below the bite, where the rope of frame 4 is, its two ends hanging down. ' +
      'Frame 3: the rope wound three times and pulled tight, its knot tied, as in frame 4 but WITHOUT the stick. ' +
      'The rope is the same rope as in frame 4.'),
  },
  {
    id: 'orchard_arm_guard_bare',
    kind: 'sprite', rawOnly: true,
    edit: 'art/raw/orchard_guide_guard.png',
    prompt: 'Edit the attached picture: a man\'s raised left forearm seen through his own eyes, with a small white rabbit clamped onto it, on a flat magenta #FF00FF background. ' +
      'Remove the rabbit completely, and the drops of blood falling under it. Keep the arm, the fist, the sleeve and the cuff EXACTLY as they are, at the same place, size and angle. ' +
      'Where the rabbit covered the arm, paint the rest of the sleeve as it continues, and where its teeth were, a deep ragged bite torn through the sleeve, dark brownish-red blood soaking the cloth around it and running down. ' +
      'Where the rabbit stood out beyond the arm, paint the flat magenta background. Nothing else changes.',
  },
  {
    // Its first cell is the rabbit cut off the guard arm by `python tools/orchard-cels.py guard`.
    id: 'orchard_tumble',
    kind: 'split', rawOnly: true, cols: 3, rows: 2,
    edit: 'art/raw/orchard_guide_tumble.png',
    prompt: ORCHARD_SHEET(3, 2, 'Frame 1 (an infected white rabbit, hind legs kicking, its teeth clamped on a scrap of torn yellow cloth)',
      'The rabbit has just been torn off an arm and flung away to the right: it tumbles over in the air. ' +
      'Frame 2: wrenched away, its body twisting, legs splayed, ears flung back, the scrap of cloth still in its teeth. ' +
      'Frame 3: turning over, its back toward the viewer, legs flailing in the air. ' +
      'Frame 4: upside down, its belly and four kicking paws toward the top of the cell, ears hanging down. ' +
      'Frame 5: still turning, on its side, curling up, the scrap of cloth falling from its mouth. ' +
      'Frame 6: twisting to land, legs reaching down. ' +
      'It is the same rabbit as frame 1 in every frame: same fur, same ears with the same inside colour, same rotting green patch and milky eye on its face, same size as frame 1, centred in its cell.'),
  },
];

export const ART = [
  ...[
    ['watch', 'He glances down at the brass pocket watch in his raised hand, thumb clicking the lid shut, his old rectangular riot shield held upright.'],
    ['exposed', 'He turns his face away from a yard lamp, free forearm shading his eyes, chest exposed as the shield hangs diagonally below his belt.'],
  ].map(([pose, action]) => ({
    id: 'chief_' + pose + '_pose', kind: 'split', cols: 2, rows: 1, h: 260,
    names: ['front', 'back'],
    refs: ['07-authorities-before-after.png'],
    prompt: charPair('The infected village police chief in his navy cap and worn uniform. ' + action),
  })),
  // ───────────────────────────── Plates taken directly from the concept art ─────────────────────────────
  { id: 'plate_control_room', kind: 'plate', w: 1280, source: { concept: C('12-surveillance-room.png') } },
  // 17-morning-after.png is not shipped as it is: it has the whole week in it (see `plate_morning_base` below).
  { id: 'plate_loc_garage', kind: 'plate', w: 1280, source: { concept: C('15-neighbor-garage-interior.png') } },
  { id: 'plate_town', kind: 'plate', w: 1280, source: { concept: C('08-town-supply-run.png') } },
  { id: 'plate_trunk', kind: 'plate', w: 1280, source: { concept: C('09-car-trunk-resources.png') } },
  { id: 'plate_return', kind: 'plate', w: 1280, source: { concept: C('10-return-before-night.png') } },
  { id: 'plate_village', kind: 'plate', w: 1280, source: { concept: C('05-neighborhood-scavenging.png') } },

  // Outbound travel, shown in rotation across confirmed outings.
  {
    id: 'plate_drive_road', kind: 'plate', w: 1280, refs: ['art/raw/car_driver.png', REF_VILLAGE, REF_TRUNK],
    prompt: DRIVE_PLATE_BRIEF + ' ' +
      'A cinematic wide exterior from above the roadside verge, showing the exact old mustard-yellow 1980s station wagon with its ' +
      'mismatched red left driver\'s door, muddy tires and roof rack of strapped planks. Car is rolling along the centre of a ' +
      'winding pale gravel road away from a dark autumn woodland into a French countryside valley. See the left side and front ' +
      'three-quarter silhouette, the road disappearing between hedges into the distance. A light streak of loose dust behind the ' +
      'rear wheels. The windshield reflects the sky so no hands or body parts can be distinguished. One car only, no people ' +
      'outside, no animals. Place car at 44% of image width and 50% height, keep the car well clear of crop boundaries. Apply the ' +
      'actual worn, inked vehicle design from image 1 and the village art style from image 2.' +
      '\n\nFinal direction retouch: ' +
      'Use case: precise-object-edit, landscape 16:9 travel painting for the original game Putrid Swarm. Image 1 is the exact ' +
      'painting to edit. Keep its original countryside, forest, gravel curve, village on upper right hillside, framing, light, ' +
      'ink work, colour and subdued lower quarter. Only reverse the DIRECTION OF TRAVEL of the painted car. Redraw the rusty ' +
      'mustard-yellow 1980s station wagon in the same foreground position on the exact same road, seen from the rear ' +
      'three-quarter, clearly driving AWAY from the viewer toward the upper-right curve and the village. Its closed rear tailgate ' +
      'and dull red tail-lights are the closest part and point toward the bottom left. Its bonnet and front wheels point toward ' +
      'the upper right, parallel to the curve that continues to the town. The road behind the car is bottom-left, and the light ' +
      'dust trail also falls toward the bottom left only. Preserve the black roof rack with the strapped planks and the iconic ' +
      'red left driver\'s door if that side is visible. Image 2 is a supporting reference for the precise car\'s shape and worn ' +
      'rear details; in the travel painting its rear hatch is closed, with shallow sky reflections, and the car is moving with ' +
      'nobody visible inside or out. Do not put the village behind the vehicle; its front points toward the village. No legible ' +
      'text, no overlays. Maintain source aspect ratio.',
  },
  {
    id: 'plate_drive_cabin', kind: 'plate', w: 1280, refs: ['art/raw/car_driver.png', REF_VILLAGE],
    prompt: DRIVE_PLATE_BRIEF + ' ' +
      'A driver\'s-eye view from INSIDE the same 1980s French left-hand-drive station wagon through its windshield as it travels a ' +
      'narrow empty country road. The windshield fills most of the frame: oncoming bend, French stone boundary wall covered with ' +
      'ivy and a distant few terracotta roofs, leaves along the road. See scuffed mustard-painted A-pillars at edges, aged black ' +
      'textured dash, rearview mirror at top reflecting only sky, an instrument hood and only the top rim of the aged left-hand ' +
      'steering wheel along the very bottom. No person, clothing, arms or hands are in frame. The only car is the one enclosing ' +
      'the camera. Clear layered depth between interior and road. The same car\'s worn dark dashboard, faded tan trim and ' +
      'mustard-painted exterior are the design reference. No modern tech, no signs with legible lettering. Wide visible ' +
      'windshield guides the eye into the road.',
  },
  {
    id: 'plate_drive_radio', kind: 'plate', w: 1280, refs: ['art/raw/car_driver.png', REF_TRUNK],
    prompt: DRIVE_PLATE_BRIEF + ' ' +
      'Close passenger-seat view of an old car radio set into the scuffed matte charcoal dashboard of this exact 1980s station ' +
      'wagon. Only the console, amber-lit analog frequency scale, fluted knobs and a little daylight through the windscreen are ' +
      'visible. The tuner is a wide HORIZONTAL straight inset glass scale, almost front-on, at mid-height around 51 percent down, ' +
      'spanning from about 34 to 66 percent of the image width. Put only fine cream tick marks on this dark flat amber-brown ' +
      'band, no letters, no numerals, no frequency pointer inside the band because the game will draw its own moving needle. The ' +
      'AM/FM radio appears integrated into the aged dashboard with discrete knobs under the scale, with dormant subtle green ' +
      'pilot lamp. Show a blurred sliver of autumn road in the windshield in the upper background. No faces, bodies, hands or ' +
      'limbs. Keep a dark low-detail lower quarter. Preserve worn brown plastic and illustrated ink textures of the references.',
  },

  // ───────────────────────────── The protagonist with one arm ─────────────────────────────
  // Once the orchard has taken his left arm, every picture he is in is shown from its twin below:
  // a retouch of the same picture with that one change (scenes/common.ts `heroArt` picks it).
  // Which arm is his left is read from the way he faces: turned toward the right of the picture, his
  // left side is the far one, so the arm that goes is the one the picture hardly shows, and the knot
  // may not show at all.
  ...[
    {
      id: 'plate_control_room_one_arm',
      edit: C('12-surveillance-room.png'),
      change:
        'The scruffy bearded man seated at the desk, seen from behind and turned toward the computer on the right, has lost his LEFT arm, which is the arm on the FAR side of his body: the one reaching past his near arm to the computer MOUSE. ' +
        'That forearm and that hand disappear completely, and the mouse lies alone on its mat with no hand on it. ' +
        'The arm NEARER to the viewer — the one with the stitched patch on its elbow, whose hand rests on the small wooden box with three coloured buttons — stays EXACTLY as it is: same sleeve, same elbow patch, same hand on the box, no knot on it.',
    },
    {
      // Not shipped: tools/week-traces.mjs cuts the man out of it as `morning_one_arm`, laid over the morning's base.
      id: 'plate_morning_one_arm',
      rawOnly: true,
      edit: C('17-morning-after.png'),
      change:
        'The bearded man standing in the doorway with a steaming mug, facing the viewer, has lost his LEFT arm, which is the arm on the RIGHT side of the picture: in the original its hand is tucked in his trouser pocket. ' +
        'Redraw that side of him with NO arm at all: no hand in the pocket, no forearm, no elbow — the trouser pocket is empty and flat, and between his body and the door frame there is only the dark wooden door. ' +
        'From his shoulder on that side hangs only a short empty mustard-yellow sleeve, flattened, folded up and tied in one big knot just below the shoulder, so the missing arm is obvious at a glance. ' +
        'His right hand, on the LEFT side of the picture, still holds the steaming mug exactly as before.',
    },
    {
      id: 'plate_loc_garage_one_arm',
      edit: C('15-neighbor-garage-interior.png'),
      change:
        'The man with the backpack at the workbench, seen from behind, has lost his LEFT arm, which is the one on the left side of the picture, whose hand rests on the car battery on the bench: it is gone, and the battery stays on the bench with no hand on it. ' +
        'The empty left sleeve of his mustard-yellow jacket is folded up and tied in a single knot. His right hand still holds the lit torch, exactly as before.',
    },
    {
      id: 'plate_town_one_arm',
      edit: C('08-town-supply-run.png'),
      change:
        'The man with the backpack pushing the shopping trolley toward the left of the picture has lost his LEFT arm, which is the one nearer to the viewer, gripping the trolley handle in front of his body: it is gone, and the empty mustard-yellow sleeve is folded up and tied in a single knot. ' +
        'He pushes the loaded trolley with his right hand alone, on the far side of his body, its hand on the handle.',
    },
    {
      id: 'plate_trunk_one_arm',
      edit: C('09-car-trunk-resources.png'),
      change:
        'The bearded man crouching on the left of the picture, turned toward the open boot on the right, has lost his LEFT arm, which is the arm on the FAR side of his body: the one whose hand is raised to his chin. ' +
        'That hand and the forearm leading up to it disappear completely; his bearded chin and jaw are seen clearly, untouched. ' +
        'The arm NEARER to the viewer, hanging from his shoulder down to the hand resting on his knee, stays EXACTLY as it is: same sleeve, same hand on the knee, no knot on it. He still looks at the open boot, thinking.',
    },
    {
      id: 'plate_return_one_arm',
      edit: C('10-return-before-night.png'),
      change:
        'The man in the yellow hooded jacket carrying a car battery from the station wagon to the workbench has lost his LEFT arm. ' +
        'He now carries the car battery with his right hand alone, by the handle on its top, the battery hanging at his side; his left arm is not there.',
    },
    {
      id: 'plate_village_one_arm',
      edit: C('05-neighborhood-scavenging.png'),
      change:
        'The man with the backpack carrying a car battery toward the open boot of the station wagon, on the left, has lost his LEFT arm. ' +
        'He now carries the car battery with his right hand alone, by the handle on its top, the battery hanging at his side; the empty left sleeve of his mustard-yellow jacket, on the side nearer to the viewer, is folded up and tied in a single knot.',
    },
    {
      id: 'plate_van_one_arm',
      edit: 'art/raw/plate_van.png',
      change:
        'The man in the mustard-yellow jacket with the backpack, walking away from the viewer toward the white van, has lost his LEFT arm, which is the arm on the LEFT side of the picture, swinging beside his body. ' +
        'That arm must disappear completely: no hand, no forearm, nothing swinging. On that side the empty sleeve is folded up and tied in a single knot at the height of his ribs, against his side. His other arm stays hidden by his body and the backpack, as before.',
    },
  ].map(({ id, edit, change, rawOnly }) => ({
    id,
    kind: 'plate',
    ...(rawOnly && { rawOnly }),
    w: 1280,
    edit,
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, every person and object in the same position and at the same size, same line work, same colours, same light, same canvas proportions — with only this change. ' +
      `${change} ` +
      'Paint in cleanly whatever the missing arm and hand used to hide. No blood, no bandage, no stump showing. Nobody and nothing else in the picture changes.',
  })),

  // ───────────────────────────── The same pictures, earlier in the week ─────────────────────────────
  // Several full-screen pictures carried the traces of a neighbour who had not come yet: the Mower's strip
  // and mower (night 2), Gérard and la Factrice among the infected (nights 4 and 5), la Maire's lectern
  // (night 7). The shed has a retouched twin for the days before. The morning garden, the control-room door and
  // the overrun garden are shipped as a base with every trace taken out, plus one layer per trace
  // (`plate_*_base` and the `overlay` entries below); `core/pictures.ts` says which layers a night has earned.
  // Their whole-picture retouches here are raw material for tools/week-traces.mjs, which only takes the trace
  // from them, through a soft mask, so that nothing else in the painting moves.
  ...[
    {
      // Days 1 and 2: the Mower is alive and his mower is where it belongs.
      id: 'plate_loc_shed_mower',
      edit: 'art/raw/plate_loc_shed.png',
      change:
        'On the stone floor in the middle of the shed there is a clean rectangle outlined by a thin pale line. A lawn mower now stands parked on that rectangle, dead square inside the outline, parallel to its long sides and filling most of it: ' +
        'a well-kept walk-behind petrol rotary mower drawn in the same isometric projection and the same hand-inked, hatched style as the furniture — a glossy red pressed-steel deck on four small black wheels, a compact engine with a pull-cord starter on top of the deck, ' +
        'a canvas grass bag at the end nearer to the viewer and, above the bag, a tubular steel push handle rising toward the lower left. It is spotless and polished: no rust, no mud, no grass clippings, not a scratch, and nothing written on it. ' +
        'A margin of clean floor and the pale outline still show all around its wheels. The workbench, the tool wall, the cabinet, the seed drawers, the shelves with the trophies, the wire mesh, the planks, the wooden chest and the foliage outside stay exactly as they are.',
    },
    {
      // The morning garden with the strip, the mower, the lectern and the megaphone gone.
      id: 'plate_morning_first',
      rawOnly: true,
      edit: C('17-morning-after.png'),
      change:
        'Four things are taken out of the garden. (1) The neat strip of short bright-green mown lawn that runs diagonally from the porch steps down to the bottom edge of the picture is gone: the whole lawn is now the same long, unkempt, yellow-green wild grass that grows on either side of it, ' +
        'with seed heads and small wild flowers, continuous from the vegetable garden fence to the right-hand path, with no straight edge, no lighter band and no path left where the strip was. ' +
        '(2) The push reel lawn mower standing at the foot of the porch steps is removed; long grass grows there. ' +
        '(3) The small wooden lectern with the red rosette and ribbon, standing in the grass at the lower right, is removed. (4) The megaphone lying in the grass beside that lectern is removed. ' +
        'Where each of them was there is only wild grass and a few wild flowers, lit like the grass around: no trace, no shadow, no flattened patch. ' +
        'The man with the steaming mug in the doorway, the overturned white chair, the horn cart on the left, the car, the net, the fences, the broken gate and the muddy tracks stay exactly as they are.',
    },
    {
      // The overrun garden with the lectern, the megaphone and the mower gone (and the horn cart, which is not used).
      id: 'plate_gameover_early',
      rawOnly: true,
      edit: 'art/raw/plate_gameover.png',
      change:
        'Four things are taken out of the garden. (1) The wooden lectern with the red rosette and ribbon, standing in the grass at the lower right, is removed. (2) The megaphone lying in the grass beside that lectern is removed. ' +
        '(3) The red hand cart carrying two horn loudspeakers, at the left edge beside the vegetable beds, is removed together with the cable trailing from it on the ground. ' +
        '(4) The lawn mower lying in the grass in front of the porch steps is removed. ' +
        'Where each of them was there is only dark night grass, fallen leaves and a few wild flowers, like the ground around: no trace, no shadow, no flattened patch. ' +
        'The crowd of infected villagers, the smashed porch, the lantern, the lit upstairs window, the station wagon, the net, the broken fences, the overturned white chair and the forest stay exactly as they are.',
    },
    {
      // The doorway with the Mower, Gérard and la Factrice repainted as people nobody knows, each in the same pose.
      id: 'plate_finale_desk_early',
      rawOnly: true,
      edit: 'art/raw/plate_finale_desk.png',
      change:
        'Three of the infected coming through the doorway become ordinary infected villagers. Each keeps exactly the same position, size, pose, reaching arms, pale grey-green skin, white eyes and open mouth; only the face details and the clothes named here change. ' +
        '(1) The bearded man in the middle wearing work overalls with a spanner in the bib: he now wears a torn checked flannel shirt under a plain dark knitted waistcoat. No overalls, no bib, no braces buckles, no spanner, no tool of any kind on him. ' +
        '(2) The young woman on the right in a blue postal uniform, with a peaked cap bearing an envelope badge, an envelope patch on her shoulder and a leather satchel strap across her chest: she is now bare-headed with her brown hair loose, ' +
        'in a torn plain moss-green cardigan over a faded floral blouse. No cap, no badge, no envelope anywhere, no uniform, no strap. ' +
        '(3) The man on the left with dark wavy hair and a thick moustache, in a green polo shirt with pencils in the breast pocket, leather work gloves, shorts and striped sports socks: he is now a clean-shaven, balding older man ' +
        'in a torn beige collared shirt with plain braces and long brown trousers, with bare hands. No moustache, no polo shirt, no pencils, no gloves, no shorts, no striped socks. ' +
        'The old woman with the red headscarf in the foreground, everyone else in the crowd, the broken door, the monitors, the desk, the spilled mug, the yellow coat on its hook and the moonlit village outside stay exactly as they are.',
    },
  ].map(({ id, edit, change, rawOnly }) => ({
    id,
    kind: 'plate',
    ...(rawOnly && { rawOnly }),
    w: 1280,
    edit,
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, every person and object in the same position and at the same size, same line work, same colours, same light, same canvas proportions — with only this change. ' +
      `${change} Nothing else in the picture changes. No text, no letters, no numbers anywhere.`,
  })),

  // What tools/week-traces.mjs writes into art/raw: each painting with its traces taken out, and each trace as a
  // picture of the painting's size, transparent where it changes nothing. An overlay is cut to what it covers and
  // keeps its place on the plate in the manifest.
  // The morning's base goes one step further before it ships: tools/morning-yard.py makes its yard whole and ships it
  // with the layers of its wrecks (`morning_gate`, `morning_net`, `morning_horn`, `morning_barrier`, `morning_lamp`, `morning_hooves`).
  { id: 'plate_morning_base', kind: 'plate', rawOnly: true, w: 1280, source: { concept: 'art/raw/plate_morning_base.png' } },
  ...['plate_finale_desk_base', 'plate_gameover_base'].map((id) => ({ id, kind: 'plate', w: 1280, source: { concept: `art/raw/${id}.png` } })),
  ...[
    // The morning garden: his strip, his mower if he was stopped, the pack's prints, her lectern, and Hugo's knotted sleeve.
    'morning_strip', 'morning_machine', 'morning_paws', 'morning_lectern', 'morning_one_arm',
    // The control-room door: each neighbour as himself among those who come through.
    'finale_desk_mower', 'finale_desk_mechanic', 'finale_desk_mail',
    // The overrun garden: the mower where its owner fell, her lectern on her night.
    'gameover_machine', 'gameover_lectern',
  ].map((id) => ({ id, kind: 'overlay', w: 1280, source: { concept: `art/raw/${id}.png` } })),

  // Two traces of the morning painting had no retouch that takes them out alone. Each is painted on an enlarged
  // piece of the concept (tools/morning-traces.mjs --piece) and never shipped: the same tool takes the trace out
  // of the painting through a soft mask, so that nothing else in the garden moves.
  ...[
    {
      // 360x240 from 900,400: the Mower stopped leaves his mower at the steps, the Mower who got away takes it with him.
      id: 'morning_machine_gone',
      edit: 'art/raw/morning_machine_crop.png',
      scene:
        'a close view, from above, of a cottage garden in the early morning: wooden porch steps at the top with a man’s boots on the porch boards, a terracotta pot on the left, ' +
        'a band of short mown lawn running from the foot of the steps down to the bottom left corner, tall wild grass on both sides of that band, ' +
        'a push reel lawn mower standing at the foot of the steps and an overturned white garden chair lying in the tall grass on its right',
      change:
        'the push reel lawn mower is taken out of the picture completely: its black tubular handle, its red deck, its reel of blades, both rubber wheels and the shadow under it. ' +
        'Behind where its handle was, the two lower wooden steps and the stone path at their foot continue, with the same planks, the same edges and the same inked lines as beside it. ' +
        'Under where it stood, the short mown lawn of the band continues right up to the foot of the lowest step, in the same pale yellow-green fine short grass, and the band keeps the same straight right-hand edge as lower down. ' +
        'To the right of that edge there is the same tall, darker wild grass as around the white chair. No trace of the mower is left: no shadow, no wheel mark, no flattened patch, no object put in its place. ' +
        'The overturned white chair, the steps, the boots, the flower pot, the dirt path on the right and all the rest of the grass stay exactly as they are',
    },
    {
      // 420x280 from 1116,426: the path of the side gate, whose paw prints belong to the night of the full moon.
      id: 'morning_paws_gone',
      edit: 'art/raw/morning_paws_crop.png',
      scene:
        'a close view, from above, of the corner of a cottage garden in the early morning: a bare earth footpath runs from the top left, past a lean-to with a wooden crate, a bucket, planks and wire mesh, ' +
        'through a gap in a wooden fence with a slanted brace, and on to the bottom right corner; tall wild grass on the left, a fence overgrown with yellow leaves on the right, ' +
        'part of an overturned white garden chair at the left edge. A line of dark animal paw prints runs along the whole footpath',
      change:
        'every animal paw print is taken off the footpath, from the top left to the bottom right corner, together with the few dark smudges on the stretch of path at the top left edge. ' +
        'The footpath is now bare trodden earth from one end to the other, in the same warm grey-brown, with the same light hatching, the same small pebbles and the same grassy edges as between the prints today. ' +
        'No print, no track, no dark blotch and no new object anywhere on it. ' +
        'The fence posts and the slanted brace across the path, the crate, the bucket, the planks, the wire mesh, the white chair, the yellow leaves and all the grass stay exactly as they are',
    },
  ].map(({ id, edit, scene, change }) => ({
    id,
    kind: 'plate',
    rawOnly: true,
    w: 1536,
    edit,
    prompt:
      `Edit the attached illustration: ${scene}. ` +
      'Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same light, same canvas size — with only this one change: ' +
      `${change}. No text, no letters, no numbers, no watermark.`,
  })),

  // ───────────────────────────── Generated plates ─────────────────────────────
  {
    id: 'plate_appraisal_radio', kind: 'plate', w: 640, refs: [REF_TOWN],
    prompt: `Portrait 2:3 still life of an ordinary black portable radio half out of its faded cardboard box on a French flea-market table. Two blank paper tags and checked red cloth. No lettering or branding. ${STYLE}`,
  },
  {
    // The case as the reveal card describes it, opened: a retouch of the first pass (the closed case, a swallow key tag,
    // a glove, a motorbike by the door). The rider and his motorbike are never shown (docs/LORE.md). Codex returned
    // 1536x1024: the raw is its 16:9 band from row 150 down, mirrored, so the plate stays 1280x720 and the pink receipt
    // the reveal card lays over the top right corner hides neither the bolts nor the padlock.
    id: 'plate_crossbow', kind: 'plate', w: 1280,
    edit: 'art/raw/plate_crossbow_closed.png',
    prompt:
      'Edit the attached illustration. Reproduce it as closely as possible: same camera and framing, same wide 16:9 proportions, same garage behind (the window with the light rays at the left, the old pale blue car, the tool wall, the red tool chest, the open doorway onto the sunny village at the far right), ' +
      'the same teal rusty workbench in the same place, the same warm dusty light, the same line work, hatching and colours. Only these changes:\n' +
      '1. The old motorcycle in the background at the right, under the shelves beside the open doorway, is gone completely. Paint the garage there instead: the same shelves with oil cans, a wooden crate and a jerrycan on the floor against the wall. ' +
      'The doorway shows only the sunny lane and the stone house, nobody and nothing standing in it. The old spoked wheel leaning against the wall at the far left becomes a plain car tyre on a solid steel car rim. ' +
      'There is NO motorcycle, scooter, moped or bicycle anywhere in the picture, not even out of focus, not even a part of one.\n' +
      '2. The olive canvas case lies in the same place and at the same size, but it is now OPEN: its zip is undone all round and its top half is folded back away from the viewer, lying flat behind it on the bench. ' +
      'Its cream shoulder strap with the two faded embroidered wings still lies across the bench in front of it, the wings clearly visible. ' +
      'Inside, the thick padded khaki lining keeps the deep EMPTY imprint of a crossbow: a long straight hollow for the stock and, across it near the left end, a wide shallow curved hollow where the bow limbs lay. The crossbow itself is not there. ' +
      'In the lining, beside that hollow, lie exactly THREE short crossbow bolts side by side: dark wooden shafts, small steel points, short grey fletchings. Three bolts, no more, nothing else in the case, no paper.\n' +
      '3. The swallow-shaped key tag and the leather glove are gone. Where the key tag lay, a small old brass ring padlock lies on the bench, its shackle open: a short cylinder of three plain knurled rings, each with a small notch, and a tiny brass mark above them. ' +
      'A swallow in flight is engraved on the flat end of its body, facing the viewer. Where the glove lay, only the bare rusty teal bench top.\n' +
      `Keep the lower edge in shadow for the caption. ${STYLE}`,
  },
  {
    id: 'plate_crossbow_road', kind: 'plate', w: 1280, refs: [REF_STORYBOARD],
    prompt: `Wide 16:9 view through the windshield of a stalled French estate car at blue dusk. Warm low beams light an empty wet lane, a mossy stone gatepost and hazel hedges. A low, dark dashboard frames the bottom. Leave the lane clear for animated characters. ${STYLE}`,
  },
  {
    id: 'plate_crossing', kind: 'plate', w: 1280, refs: [REF_STORYBOARD],
    prompt: `16:9 through the old yellow estate car’s windshield, looking at an empty road and a limestone farm lane in autumn. A cream enamel coffee cup sits at bottom left. Keep the central road clear for animated deer. ${STYLE}`,
  },
  {
    // The workbench drawer pushed shut, painted on an enlarged 3:2 piece of the garage plate (360x240 from 150,300:
    // tools/garage-drawer-patch.mjs --piece). Not processed here: the same tool cuts the drawer out of it through a
    // soft mask and writes src/assets/garage-drawer-closed.webp, which the scene lays over the plate.
    id: 'garage_drawer_closed',
    kind: 'plate',
    rawOnly: true,
    w: 1536,
    edit: 'art/raw/garage_drawer_crop.png',
    prompt:
      'Edit the FIRST attached illustration: a corner of a mechanic’s garage seen from above, with a workbench, a car battery standing on it, olive-green metal cabinets under the bench top, ' +
      'a man seen from behind standing at the bench, a canvas bag on the concrete floor and a rusty roller door with a brick ledge on the left. ' +
      'Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same light, same canvas size — with only this one change: ' +
      'the wooden drawer under the bench top, which is pulled half open with spanners lying inside and a rag hanging over its front, is now pushed completely SHUT. ' +
      'Its front panel, the same worn tan wood with the same curved metal handle in its middle, now sits flush in the face of the olive-green cabinet, directly under the edge of the bench top, ' +
      'exactly like the small closed drawer front of the next cabinet on its right. Nothing sticks out of the cabinet any more: no drawer box, no spanners, no tools, no rag, no cloth. ' +
      'The cabinet door under the drawer is NOT redesigned. It stays exactly the door that is already drawn: ONE single door leaf, a flat sunken panel inside a plain frame, the same dark, dull olive green, ' +
      'a thin yellow-green highlight down its left edge, a small dark rectangular recessed pull near its top (half hidden by the rag today, whole now), and its bottom rail with the rusty corner bracket. ' +
      'Do not split it into two leaves, do not draw a seam down its middle, do not add hinges, and do not make it lighter or cleaner. ' +
      'Only the top of that door, hidden today behind the open drawer and the rag, is new: continue the same frame and the same sunken panel upward, in the same dark olive, as far as a thin rail just under the closed drawer front. ' +
      'Where the open drawer used to hide them, also paint the edge of the next cabinet’s door and the brick ledge and rusty frame of the roller door on the left, with the same inked line, hatching, rust and grime as the rest of the picture. ' +
      'The bench top casts a thin shadow across the top of the closed drawer front. ' +
      'Nothing else changes: the bench top, the battery and the hand resting on it, the man, his jacket, his trousers and his boots, the bag, the floor, the roller door and the bricks all stay exactly as they are. ' +
      'No text, no letters, no numbers, no watermark.',
  },
  // The crossbow's search. Not processed here: each raw picture is cut and saved under src/assets by hand with sharp
  // (the four papers and the unsealed crossbow) or by tools/police-rack-patch.mjs (the rack). The game writes every
  // word and number on the papers itself, over the picture.
  {
    id: 'crossbow_receipt',
    kind: 'sprite',
    rawOnly: true,
    w: 600,
    refs: ['src/assets/mechanic-invoice.webp', 'art/raw/plate_crossbow.png'],
    prompt:
      'Seen from straight above, filling the middle of the canvas: one small torn-off carbon-copy receipt slip of thin PINK paper, portrait (about 2 wide for 3 tall), lying flat on worn olive-green canvas cloth. ' +
      'The slip is creased and soft, one corner curled up, a ragged perforated top edge where it was torn from a pad, a faint blue carbon haze across it. ' +
      'Its printed form is only faint empty ruled lines and two empty boxes. A dark, oily black grease stain soaks into its lower left corner. ' +
      'The slip is completely BLANK: no handwriting, no printed words, no numbers, no letters, no stamp, no signature. ' +
      'Painted in the same hand and the same warm, dusty garage light as the attached pictures: the paper of the first one, the canvas of the second. ' +
      'No text, no letters, no numbers, no watermark, no frame.',
  },
  {
    id: 'police_register',
    kind: 'sprite',
    rawOnly: true,
    w: 640,
    refs: ['src/assets/mechanic-invoice.webp', 'art/raw/plate_loc_police.png'],
    prompt:
      'Seen from straight above: the right-hand page of an old, thick bound ledger lying open on a scarred wooden counter, the page filling most of the canvas in portrait (about 3 wide for 4 tall). ' +
      'Cream paper gone yellow at the edges, faint printed horizontal ruling in grey-blue, one narrow column ruled in faded red down its left side, the stitched gutter and the curve of the binding along its left edge, ' +
      'a faint coffee ring in one corner, a frayed red ribbon bookmark across the bottom. An old black fountain pen lies along the counter at the right edge, off the page. ' +
      'The page is EMPTY: no handwriting, no printed words, no numbers, no letters, no dates, no stamp. ' +
      'Painted in the same hand as the attached pictures: the paper of the first one, the wood and the warm afternoon light of the police station counter in the second. ' +
      'No text, no letters, no numbers, no watermark, no frame.',
  },
  {
    id: 'chief_report',
    kind: 'sprite',
    rawOnly: true,
    w: 620,
    refs: ['src/assets/mechanic-invoice.webp', 'art/raw/plate_morning_base.png'],
    prompt:
      'Seen from straight above, filling the middle of the canvas: one sheet of thin official form paper, portrait (3 wide for 4 tall), a pale blue-grey carbon copy, lying flat on short wet autumn grass at dawn. ' +
      'It was folded in three and opened again: two soft creases cross it. A thin printed double rule runs near its top, an empty box sits at its top left, faint printed ruled lines fill the rest. ' +
      'Dew beads on it, a muddy boot print grazes one corner, two fallen yellow leaves lie on the grass beside it. ' +
      'The sheet is completely BLANK: no handwriting, no printed words, no numbers, no letters, no stamp, no signature. ' +
      'Painted in the same hand as the attached pictures: the paper of the first one, the grass and the cold early light of the garden in the second. ' +
      'No text, no letters, no numbers, no watermark, no frame.',
  },
  {
    id: 'crossbow_unsealed',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    refs: ['art/raw/plate_crossbow.png', 'art/raw/plate_loc_police.png'],
    prompt:
      'Wide 16:9 close-up, in the same framing, hand and light as the FIRST attached picture, on the scarred wooden front counter of the small village police station of the SECOND attached picture. ' +
      'A long parcel of plain brown kraft paper has just been torn open along its length. Inside it lies a hunting crossbow: dark oiled wooden stock, black steel limbs, a steel foot stirrup at its front, ' +
      'its string still drawn tight and cocked, no bolt on it. The broken halves of a plain dark-red wax seal and a cut white string lie on the torn kraft. ' +
      'A brass desk bell at one edge, a worn rubber stamp at the other. Warm, dusty afternoon light through a window behind. No people, no hands. Leave the lower edge in shadow for the caption. ' +
      `The wax seal is a plain blob with no emblem. ${STYLE}`,
  },
  {
    // Painted on an enlarged 3:2 piece of the police plate (420x280 from 330,340: tools/police-rack-patch.mjs --piece).
    id: 'police_rack',
    kind: 'plate',
    rawOnly: true,
    w: 1536,
    edit: 'art/raw/police_rack_crop.png',
    prompt:
      'Edit the FIRST attached illustration: the stone floor of a small police station seen from above, with a desk and a swivel chair at the top left, a stack of steel crowd barriers at the bottom left and a wooden front counter with a vase of dried flowers at the right. ' +
      'Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same light, same canvas size — with only this one addition: ' +
      'standing on the empty stone floor in the middle of the picture, on the patch of sunlight, between the chair and the counter and clear of both, a simple freestanding wooden floor rack: ' +
      'a low plank base, two short uprights and one crossbar, in the same worn wood as the counter. It holds FOUR long, narrow parcels wrapped in plain brown kraft paper and tied with white string, ' +
      'standing upright side by side, evenly spaced, leaning a little back against the crossbar. They are a little shorter than the counter is high. ' +
      'Near the top of each parcel, over the knot of its string, a round blob of dark red sealing wax, with a small blank white card tag hanging from it. ' +
      'The rack stands on the floor at the same isometric angle as the counter and casts a soft shadow on the stones away from the light. ' +
      'Nothing else changes: the desk, the chair, the coat, the barriers, the counter, the vase, the bell and the floor stay exactly as they are. ' +
      'No text, no letters, no numbers on the tags or anywhere, no watermark.',
  },
  // Three consecutive frames of the same garage accident, from the original generated filmstrip.
  ...[
    ['raised', 'The rusty blue car is raised. The scavenger in his ochre jacket reaches for a crate beneath it.'],
    ['fall', 'The same lift gives way. The car drops, the crate tips and dust erupts.'],
    ['end', 'The car rests low and crooked. The dead scavenger lies pinned beneath its near edge, face and ochre jacket visible.'],
  ].map(([frame, action]) => ({
    id: `plate_lift_${frame}`, kind: 'plate', w: 1280, refs: [REF_GARAGE],
    prompt: `Full-bleed 16:9 garage cutscene, fixed floor-level camera, red lift posts, amber daylight. ${action} No gore. ${STYLE}`,
  })),

  {
    // First pass of the title desk. Not shipped: plate_title_desk below is a retouch of it.
    id: 'plate_title_desk_base',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    refs: [REF_STORYBOARD],
    prompt: plate(
      'The desk from panel 01 of the reference storyboard, as one single full-frame picture (not a storyboard, no panels): first-person view of a cluttered wooden desk at night in a rural house. ' +
        'Dead centre: the same big old beige CRT computer monitor seen straight on; its screen is switched on but completely EMPTY — a plain, even, very dark teal glow with nothing on it — and it occupies about 46% of the image width and 52% of its height. ' +
        'On the right of the desk: the stone ashtray with a lit hand-rolled joint, a thin ribbon of smoke rising; the forest mug; the car key with its yellow keyring. ' +
        'Beige keyboard and mouse in front, small speaker and a trailing pothos plant on the left, warm brass desk lamp on the right, paper map sheets, dark window with forest behind.',
    ),
  },
  {
    // Second pass: the painted smoke taken out (the game animates its own, see scenes/title.ts) and the
    // sticky note moved off the glass and signed. Not shipped either: the mug and the joint are still in it.
    id: 'plate_title_desk_set',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    edit: 'art/raw/plate_title_desk_base.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same canvas size — with only these changes: ' +
      '(1) Remove every wisp of smoke and steam: nothing rises from the joint in the ashtray and nothing rises from the mug. Paint in cleanly what was behind them: the wooden wall planks, the shelf with its books, the lamp. ' +
      '(2) The yellow sticky note at the top-left corner of the monitor is moved up and to the left and made about one and a half times bigger: it is now stuck on the outer top-left corner of the beige plastic monitor casing, overhanging outward over the wall and the plant, ' +
      'and no part of it covers the dark glass any more. Where it used to be, restore the rounded corner of the dark screen and the beige bezel. ' +
      '(3) On that sticky note, handwritten in dark blue ballpoint pen, exactly two lines: a large first line reading A²&M (capital A, a small superscript 2, an ampersand, capital M) and, under it, a smaller second line reading 2013 · Le Puy-en-Velay. Spell both exactly. No other writing anywhere. ' +
      'The monitor screen stays completely empty: a plain dark teal glow.',
  },
  {
    // The desk as shipped: the mug and the joint are gone from the picture because the game draws them
    // itself (`desk` sheet below), so a hand can pick them up. Each retouch keeps every other object
    // where it was to the pixel, which the title scene's hot spots and CRT overlay rely on.
    id: 'plate_title_desk',
    kind: 'plate',
    w: 1280,
    edit: 'art/raw/plate_title_desk_set.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same canvas size, the sticky note and its handwriting untouched — with only these two changes: ' +
      '(1) Remove the hand-rolled joint from the ashtray. The stone ashtray stays exactly where it is, with its ash and its leaf emblem; its rim is simply empty. ' +
      '(2) Remove the enamel mug completely. Where it stood, paint the wooden desk top and, behind it, the wooden wall planks and the base of the shelf, lit by the lamp like the rest. No ring, no stain, no shadow left behind. ' +
      'Nothing else changes. The monitor screen stays completely empty: a plain dark teal glow.',
  },
  {
    // What the hand on the title screen can pick up, and the hand itself, seen by its owner.
    id: 'desk',
    kind: 'split',
    cols: 5,
    rows: 1,
    names: ['mug', 'joint', 'hand_open', 'hand_joint', 'hand_mug'],
    // The open pose on the source sheet is left-handed. The desk gestures use the right hand.
    mirrorSprites: ['desk_hand_open'],
    // Two small objects and three tall arms: cut at the gaps between them, not on an even grid.
    cut: 'gaps',
    h: 640,
    refs: [REF_STORYBOARD],
    sheet: 'art/raw/plate_title_desk_set.png',
    prompt:
      'Game asset sheet: FIVE separate objects standing in a single row, evenly spaced with wide empty gaps between them, each centred in its own fifth of the canvas. ' +
      'The first attached image is a desk scene: objects 1 and 2 are taken from it and must look exactly like they do there. From left to right: ' +
      '(1) The enamel camping mug from the desk scene: cream enamel, dark rim, the black print of pine trees and a mountain, handle on the left, full of black coffee, seen from the same slightly raised angle. Alone, upright. ' +
      '(2) The lit hand-rolled joint from the desk scene, alone, lying at the same slant: twisted paper tip at the lower left, glowing orange ember and a little ash at the upper right. ' +
      '(3) A man’s right hand and forearm seen from his own eyes (first-person view): the back of the hand at the top, fingers relaxed and half open, reaching away from the viewer toward the top of the image; the wrist and a long forearm in the worn mustard-yellow sleeve of a work jacket run straight down below it. ' +
      'The sleeve is long — about twice the length of the hand — and ends at the bottom in a clean straight horizontal cut. ' +
      '(4) The same first-person right hand and long mustard sleeve, same angle and size, now holding the lit joint pinched between thumb and index finger, the glowing ember end pointing up and away from the viewer. ' +
      '(5) The same first-person right hand and long mustard sleeve, same angle and size, now holding the enamel mug by its handle, the mug upright with its forest print visible. ' +
      `All five lit by a warm lamp from the upper right, like the desk scene. The three arms are tall figures that nearly fill the height of the canvas; the mug and the joint are small. ${KEY} ${STYLE}`,
  },
  {
    id: 'plate_news',
    kind: 'plate',
    w: 1280,
    refs: [REF_STORYBOARD],
    prompt: plate(
      'Full-frame television news broadcast picture as in panel 02 of the reference storyboard, without the monitor around it: the same worried news anchor (wavy brown hair, dark blazer, hoop earrings) at the left, ' +
        'and on the right an inset picture of a small provincial hospital at dusk with a police van, barriers, hazard tape and officers. ' +
        'The lower quarter of the frame is an empty plain dark red band and there is a small empty red tag in the top-right corner (both left blank). Subtle CRT scanlines.',
    ),
  },
  {
    id: 'plate_smoke',
    kind: 'plate',
    w: 1280,
    refs: [REF_STORYBOARD],
    prompt: plate(
      'Panel 03 of the reference storyboard as one single full-frame picture: the same scruffy bearded man in a mustard work jacket leaning back in a worn armchair at his desk at night, eyes half closed, ' +
        'holding a hand-rolled joint, exhaling a huge slow cloud of smoke that billows toward the right half of the frame and starts to swallow the glowing CRT monitor behind him. Warm lamp light, teal night shadows.',
    ),
  },
  {
    id: 'plate_map',
    kind: 'plate',
    w: 1280,
    refs: [REF_VILLAGE, REF_TOWN],
    prompt: plate(
      'Illustrated isometric overview map of a small French village and its surroundings ringed by dark autumn forest, in clear late-afternoon daylight, seen from high above. ' +
        'Eight well separated landmarks connected by winding cracked lanes, each with clear empty space around it: ' +
        '(1) bottom-left, isolated at the forest edge: a fortified stone cottage with a wooden palisade, a vegetable garden and a yellow station wagon; ' +
        '(2) close to it, a tidy neighbour cottage with a garden shed and one immaculate striped lawn; ' +
        '(3) centre-left: a mechanic garage with a roller door, stacked tyres and an engine hoist; ' +
        '(4) centre: a hardware shop with a striped awning, planks and rolls of wire mesh outside; ' +
        '(5) centre-right: a small grocery with a striped awning and crates; ' +
        '(6) a small post office with a yellow mail van; ' +
        '(7) a small police station with a blue patrol car and traffic cones; ' +
        '(8) top-right: a town hall with a clock tower, bunting and a little square. Abandoned cars, overturned bins, no people.',
    ),
  },
  {
    id: 'plate_loc_shed',
    kind: 'plate',
    w: 1280,
    refs: [REF_GARAGE],
    prompt: interior(
      "a fussy neighbour's immaculate garden shed: an obsessively tidy tool wall with a painted outline for every tool, a workbench with a vice, a neat stack of planks, rolls of wire mesh, a cabinet of seed drawers, a jerrycan, a shelf of lawn-care trophies, and a clean rectangle on the floor where a push reel lawn mower is normally parked.",
    ),
  },
  {
    id: 'plate_loc_hardware',
    kind: 'plate',
    w: 1280,
    refs: [REF_GARAGE, REF_TOWN],
    prompt: interior(
      'a small village hardware shop: tall shelves of paint tins and boxes of screws, a rack of planks and timber, big rolls of wire mesh and coils of rope, a wall of hand tools, a counter with an old till, a bin of springs and hinges, a wheelbarrow of sandbags.',
    ),
  },
  {
    id: 'plate_loc_grocery',
    kind: 'plate',
    w: 1280,
    refs: [REF_GARAGE, REF_TOWN],
    prompt: interior(
      'a small looted village grocery: half-empty wooden shelves with a few tins, a toppled rack, a checkout counter with a till and a battery display stand, a fridge with its door hanging open, stacked wooden fruit crates and pallets, shopping baskets, a shopping trolley on its side.',
    ),
  },
  {
    // Painted at night, searched in the morning: the shipped plate is this one with the day in its door, by tools/records-day.py.
    id: 'plate_records', kind: 'plate', w: 640, rawOnly: true, refs: [REF_TOWN],
    prompt: `Portrait 2:3 close-up in the closed grocery. A stack of old vinyl sleeves in a red plastic milk crate, a black record halfway out of a blue illustrated sleeve, and galvanized shopping baskets near the shop door in the background. ${STYLE}`,
  },
  {
    id: 'plate_loc_post',
    kind: 'plate',
    w: 1280,
    refs: [REF_GARAGE],
    prompt: interior(
      'a small village post office sorting room: wooden pigeonhole sorting shelves, canvas mail sacks, a parcel trolley stacked with boxes, a counter with brass scales, rolls of string and wire, a locked parcel cage, a delivery bicycle with panniers, scattered blank envelopes on the floor.',
    ),
  },
  { id: 'plate_vachette', kind: 'plate', w: 900, source: { concept: 'art/raw/plate_vachette.png' } },
  { id: 'vachette_cow', kind: 'atlas', w: 450, source: { concept: 'art/raw/vachette_cow.png' } },
  // Her walk along the course, painted key by key after that picture (art/raw/vachette_cow_ref.png, made by
  // `python tools/vachette-cow.py ref`) and baked by the same tool into the 16 cels of `vachette_cow_walk`.
  {
    id: 'gait_vachette_cow',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/vachette_cow_ref.png',
    prompt:
      'Animation sprite sheet for a game: ONE complete walk cycle of the SAME animal as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One animal per cell, centred in its own cell with wide empty margins; no animal may cross into a neighbouring cell. ' +
      'The attached image is this animal: an infected heifer. Reproduce exactly that heifer in every frame: the same rusty-brown coat with its cream patches in the same places, the ragged fur along the spine, the lean bony body, ' +
      'the short pale curved horns, the ears with their pale pink insides, the milky white blind eyes, the pale muzzle and nose, the thin tail ending in a tuft, the dark cloven hooves, same proportions, same palette and the same fine ink line work and hatching. ' +
      'Strict side view, walking toward the RIGHT, the head carried low and a little forward with the face turned slightly toward the viewer as in the attached image, drawn at exactly the same scale in every frame, ' +
      'the back at the same height in every cell and every hoof that is on the ground on the same baseline of its cell, so that only the legs, the tail and a slight nod of the head change from one frame to the next. ' +
      'A heavy, deliberate walk: one hoof lifts at a time and the other three stay planted; the two legs nearer the viewer are painted in full light, the two farther ones a little darker and partly hidden behind them. ' +
      'Frame 1: the nearer hind leg lifted and swinging forward under the belly; the nearer foreleg planted under the shoulder, the farther foreleg planted ahead, the farther hind leg planted behind. ' +
      'Frame 2: the nearer hind hoof coming down under the belly, just behind the nearer forehoof; the nearer forehoof starting to lift off behind the shoulder. ' +
      'Frame 3: the nearer foreleg lifted, knee bent, swinging forward; the three other hooves planted. ' +
      'Frame 4: the nearer forehoof coming down well ahead of the chest; the farther hind hoof starting to lift off behind. ' +
      'Frame 5: the farther hind leg lifted and swinging forward under the belly; the three other hooves planted. ' +
      'Frame 6: the farther hind hoof coming down under the belly; the farther forehoof starting to lift off behind the shoulder. ' +
      'Frame 7: the farther foreleg lifted, knee bent, swinging forward; the three other hooves planted. ' +
      'Frame 8: the farther forehoof coming down well ahead of the chest; the nearer hind hoof starting to lift off behind. ' +
      'Background: one perfectly flat, uniform pure magenta (#FF00FF) fill covering the whole canvas — no gradient, no ground, no cast shadow, no dust, no motion lines. Keep generous magenta margins around every animal; nothing may touch the image edges. ' +
      'Art style: exactly that of the attached image. No text, no letters, no numbers, no labels, no frame.',
  },
  // Painted from scratch, that sheet keeps the near legs in one spread stance and steps with the far ones only, and
  // its hooves do not go back under the body. Its first key's body, with the legs drawn as strokes where a walk puts
  // them (`python tools/vachette-cow.py guide`), is repainted into every cel the bake reads: the walk's eight keys,
  // the eight moments between them, and her halts (four times the leg in the air coming down, halfway, then down).
  ...[
    ['gait_vachette_cow_walk', 'walk', '8 frames of ONE walk cycle of the same infected heifer, a grid of 4 columns and 2 rows'],
    ['gait_vachette_cow_walk_mid', 'walk_mid', '8 frames of ONE walk cycle of the same infected heifer, a grid of 4 columns and 2 rows'],
    ['vachette_cow_halt', 'halt', '8 frames of the same infected heifer coming to a halt from her walk, a grid of 4 columns and 2 rows (the top row halfway through putting her last hoof down, the bottom row standing)'],
  ].map(([id, guide, what]) => ({
    id,
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: `art/raw/vachette_cow_${guide}_guide.png`,
    refs: ['art/raw/vachette_cow_ref.png'],
    prompt:
      `This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ${what}. ` +
      'In every cell her body, head, horns and tail are finished, but her four legs are only rough guide strokes: the pale strokes are the two legs nearer the viewer, the dark strokes the two farther legs, and the dark blocks are where the hooves are. ' +
      'Repaint every cell as a finished painting of this heifer, keeping her body, head, horns, ears, eyes and tail exactly as they are, at the same place and size: paint her four legs as real cow legs, in the same hand-inked style as her body, ' +
      'following the guide strokes EXACTLY: each hoof exactly where its dark block is, each leg at the angle of its stroke and bent where its stroke bends (a hind leg at the hock, a foreleg at the knee). ' +
      'The nearer legs pale cream and light tan with the brown patches of her coat, in full light, in front of her belly; the farther legs darker brown, partly behind the nearer ones; every hoof a dark cloven hoof. ' +
      'Paint her belly as a soft rounded underside where the guide cuts it flat, with the tops of the legs joining it naturally (thigh and stifle behind, elbow and forearm in front). ' +
      'The second attached image shows how she looks. Nothing may remain of the guide strokes. No ground, no shadow, no dust, no motion lines; the background stays flat magenta. ' +
      'No text, no letters, no numbers, no labels, no frame.',
  })),
  { id: 'vachette_cow_cels', kind: 'atlas', w: 1800, source: { concept: 'art/cels/vachette/cow.png' } },
  {
    id: 'plate_loc_police',
    kind: 'plate',
    w: 1280,
    refs: [REF_GARAGE],
    prompt: interior(
      'a tiny village police station: a front desk, a holding cell with the door open, a steel evidence locker, a rack of traffic cones and folded crowd-control barriers, riot shields leaning on the wall, a radio charging station with batteries, a tidy desk with a single mug and a whistle on a cord.',
    ),
  },
  {
    id: 'plate_loc_townhall',
    kind: 'plate',
    w: 1280,
    refs: [REF_GARAGE],
    prompt: interior(
      "a small village town hall function room being used as a campaign office: stacks of wooden election boards with blank faces, a lectern, a spare megaphone on a table, folding chairs, a PA amplifier with a battery pack, bunting, boxes of blank leaflets, a ribbon and giant scissors on a velvet cushion, a mayor's portrait frame hanging crooked (showing only a featureless silhouette).",
    ),
  },
  {
    // Not shipped as it is: the mower and the lectern in it belong to two nights (see `plate_gameover_base`).
    id: 'plate_gameover',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    refs: [REF_MAYOR_WAVE, REF_MORNING],
    prompt: plate(
      'Isometric night view of the same fortified stone cottage being overrun: the porch door barricade smashed inward, a crowd of infected villagers pressing into the doorway, ' +
        'one upstairs window lit by a flickering teal monitor glow, the yellow station wagon abandoned with a door open, broken palisade, dark forest all around. Bleak and quiet rather than gory, deep teal night palette with one warm lantern.',
    ),
  },
  {
    id: 'plate_victory',
    kind: 'plate',
    w: 1280,
    refs: [REF_MORNING],
    prompt: plate(
      'Isometric view at sunrise of the same battered but still standing fortified stone cottage, the yellow station wagon parked beside it, the lane finally empty and quiet: ' +
        'a megaphone and a toppled wooden lectern with a rosette lying in the grass, scattered blank leaflets, a push reel lawn mower on its side at the end of one impeccably mown strip, a mail satchel, a police cap, a riot shield. ' +
        'Golden light breaking over the forest, a thin ribbon of chimney smoke, a crow on the palisade. No people.',
    ),
  },

  // ───────────────────────────── World objects ─────────────────────────────
  {
    id: 'obj_house_front',
    kind: 'sprite',
    w: 760,
    refs: [REF_PROJECTION, REF_MORNING],
    prompt:
      'Single isometric game building sprite of the fortified French cottage from the references (ochre stone and half-timbered walls, steep terracotta tile roof, stone chimney, boarded shutters with warm light behind). ' +
      'Compact, almost square footprint. The camera sees the two lower walls: ' +
      'the wall facing LOWER-LEFT has the front door in its centre under a small tiled porch with two steps, and one boarded window; ' +
      'the wall facing LOWER-RIGHT has, in its centre, a lean-to wooden barn extension with a wide closed double barn door and a lantern. ' +
      'Pale limewashed plaster over chipped limestone, burnt sienna tiles patched with galvanized sheet, weathered hand-cut timbers, warm amber glazing. A small CCTV camera under each eave, cables stapled along the walls, ivy. ' +
      `Only the building: no garden, no fence, no ground plane, no base. ${ISO} ${KEY} ${STYLE}`,
  },
  {
    id: 'obj_house_back',
    kind: 'sprite',
    w: 760,
    refs: [REF_PROJECTION, REF_MORNING],
    prompt:
      'Single isometric game building sprite: the REAR view of the fortified French cottage from the references (ochre stone and half-timbered walls, steep terracotta tile roof, stone chimney, boarded shutters with warm light behind). ' +
      'Compact, almost square footprint. The camera sees the two lower walls: ' +
      'the wall facing LOWER-LEFT has a plain back kitchen door in its centre with one stone step and a rain barrel beside it; ' +
      'the wall facing LOWER-RIGHT has, in its centre, a tall French window (glazed double door) with half-closed wooden shutters, and climbing red vine. ' +
      'Pale limewashed plaster over chipped limestone, burnt sienna tiles patched with galvanized sheet, weathered hand-cut timbers, warm amber glazing. A small CCTV camera under each eave, cables stapled along the walls. ' +
      `Only the building: no garden, no fence, no ground plane, no base. ${ISO} ${KEY} ${STYLE}`,
  },
  ...['front', 'back'].map((side) => ({
    id: `obj_house_${side}_damaged`,
    kind: 'sprite',
    w: 760,
    edit: `art/raw/obj_house_${side}.png`,
    prompt:
      'Paint damage on this exact building. Keep the chimney, windows, door sills, footprint, projection and framing in place. ' +
      'Splinter the lower door, hang one broken shutter askew, expose a patch of laths under slipped roof tiles, break plaster to show masonry beneath. Preserve warm light in the windows. ' +
      `The entire cottage alone on a transparent background, no garden or ground. ${STYLE}`,
  })),
  ...['front', 'back'].flatMap((side) => Object.entries({
    stripped: 'Rip both upper-left shutters away, remove the central roof patch and expose a rectangle of laths. Strip a patch of plaster beside the lower door.',
    failing: 'Keep shutters and roof patch missing. Tear away two fifths of the near roof and half the porch canopy, exposing rafters. Break the upper window pane; the lower pane stays amber.',
    ruin: 'Tear open the attic, leaving splintered rafters, a jagged border of tiles, and genuine sky holes. The porch loses its cover and the wall opens to timber laths; the upper-left window is a dark empty frame.',
  }).map(([stage, description]) => ({
    id: `obj_house_${side}_${stage}`,
    kind: 'sprite',
    w: 760,
    edit: `art/raw/obj_house_${side}_damaged.png`,
    prompt: `Edit the existing damaged cottage in place. ${description} Preserve its exact projection, footprint, chimney, sills, doors, other lights and camera fixtures. Keep the entire sprite on transparency with no ground or debris beyond its footprint. ${STYLE}`,
  }))),
  {
    id: 'yard_scatter',
    kind: 'split', cols: 3, rows: 2, w: 128,
    names: ['straw', 'fern', 'stones', 'leaves', 'yarrow', 'dock'],
    refs: YARD_STYLE_REFS,
    prompt:
      'Three columns by two rows of individual low ground details, isolated with empty gutters. ' +
      'Upper row: sparse ochre autumn grass tussock, olive bracken fern, loose group of flat slate stones. ' +
      'Lower row: small drift of curled tawny oak leaves and a twig, small ivory yarrow flowerheads and sage blades, short meadow grass with dock leaves. ' +
      `Echo the apple tree’s dark broken contours, folded leaf shapes and ochre highlights at ground-cover scale. Nearly flat on the ground, three-quarter top-down angle, no dirt base. ${ISO} ${KEY} ${STYLE}`,
  },
  {
    id: 'yard_flora',
    kind: 'split', cols: 3, rows: 3, w: 168,
    names: ['foxtail', 'knapweed', 'clover', 'bramble', 'hazel', 'nettle', 'cabbage', 'leeks', 'chicory'],
    refs: YARD_STYLE_REFS,
    prompt:
      'Transparent three-by-three sprite sheet of nine low plants for a French farm, each clump isolated with generous clear space. ' +
      'First row: a windswept silver-green foxtail fan with tawny seed heads, muted purple knapweed, and spreading ivory-flowered clover. ' +
      'Middle row: an arching russet blackberry cane with dark berries, a golden heart-leaved hazel sapling, and a dense triangle of serrated dark-green nettles. ' +
      'Bottom row: a pair of blue-sage and plum cabbages, strap-leaved leeks with two cream allium umbels, and a low roadside chicory with faded periwinkle flowers. ' +
      'Use the orchard tree’s warm brown ink, overlapping leaf groups and short broken shadow strokes. Keep the interior shapes legible at 25 pixels, light from upper left, clear background.',
  },
  {
    id: 'yard_masonry',
    kind: 'split', cols: 2, rows: 2, w: 256,
    names: ['barn', 'hall', 'limestone', 'moss'],
    refs: [REF_GARAGE, REF_MORNING],
    prompt:
      'Two by two isolated inserts. Upper row: straight-on rectangles filled edge to edge with a dim timber barn interior, and a dark cottage hallway with distant cold window light. ' +
      'Lower row: an isolated oblong buff limestone paving flag, then a second darker mossy slab. Stones viewed straight from above, with irregular hewn edges and cracks. ' +
      `Empty gutters. ${KEY} ${STYLE}`,
  },
  {
    id: 'obj_car',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    w: 320,
    refs: [REF_TRUNK, REF_TOWN],
    prompt:
      'Vehicle turnaround sheet with exactly TWO views of the same car side by side with a wide empty gap between them. The car is the one from the references: a rusty mustard-yellow 1980s station wagon with one mismatched red door, ' +
      'a black roof rack carrying strapped planks, mud on the sills, all doors and tailgate closed. ' +
      'LEFT view: isometric three-quarter FRONT view, bonnet pointing to the lower-left. RIGHT view: isometric three-quarter REAR view, tailgate pointing to the lower-left. Same size in both. ' +
      `${ISO} ${KEY} ${STYLE}`,
  },
  // Registered transparent cels, read in place to keep the body of the break steady.
  {
    id: 'car_boarding', kind: 'atlas', w: 1152, source: { concept: 'art/raw/car_boarding.png' },
    refs: [CAR_SPRITE_REF, REF_TRUNK],
    prompt: CAR_BOARDING_BRIEF + ' ' +
      'The character has both arms. Top left: he is one stride from the CLOSED driver\'s door, one boot forward mid-step, angled ' +
      'toward screen upper left, his body entirely recognizable to the right of the front door. Top right: red front driver\'s door ' +
      'wide open; he stands beside the opening with a hand on the top outer edge, turns his shoulder toward the seat and starts ' +
      'leaning to duck in. Bottom left: red front door open; he is visibly halfway inside, torso and head partly occluded by the ' +
      'door frame, bending forward across the driver\'s seat while one boot is still on the ground. Bottom right: he is now fully ' +
      'seated, all legs inside, his head and shoulder visible through the doorway as he draws the red door inward with his hand, ' +
      'door still a little ajar.',
  },
  {
    id: 'car_boarding_one_arm', kind: 'atlas', w: 1152, source: { concept: 'art/raw/car_boarding_one_arm.png' },
    refs: [CAR_SPRITE_REF, 'art/raw/plate_trunk_one_arm.png'],
    prompt: CAR_BOARDING_BRIEF + ' ' +
      'The man permanently lost his LEFT arm at the shoulder. Depict only his anatomical RIGHT arm, with a visibly short ' +
      'folded/pinned empty left sleeve. He has exactly ONE hand in every frame. No wound or blood. Top left: he is one stride from ' +
      'the CLOSED driver\'s door and is reaching across with his RIGHT hand toward the latch, his body entirely recognizable to the ' +
      'right of the front door. Top right: red driver\'s door open; he has shuffled around it and braces his right palm against the ' +
      'upper door frame, body twisted to line up with the opening, empty left sleeve visible. Bottom left: red driver\'s door open; ' +
      'he leans heavily on his right hand at the frame, body visibly halfway inside and head lowered, one boot still on the ground ' +
      'as he pauses and repositions. Bottom right: he is fully seated, all legs inside, twisted back toward the opening to take a ' +
      'second grip on the still-partly-open red door with his only right hand; his head and right shoulder visible through the ' +
      'doorway.' +
      '\n\nRetouch of the original atlas: ' +
      'Use case: precise-object-edit, production correction to a transparent 1536×1024 2×2 animation atlas for Putrid Swarm. The ' +
      'supplied atlas is the edit target. Keep the same four quadrants, crops, fixed camera, car pixels, matching wheel positions, ' +
      'texture, colours, doors and true alpha. Keep BOTH top-row cells exactly as supplied: they already use his anatomical right ' +
      'hand and clearly show his empty LEFT sleeve cinched close to his LEFT shoulder. Edit ONLY the pose of the protagonist in ' +
      'the two bottom cells. He is an adult man with a fully healed left shoulder amputation; a short, tied, empty ochre sleeve ' +
      'clearly ends immediately below the LEFT shoulder. Exactly ONE arm. His only hand is his anatomical RIGHT hand. LOWER LEFT: ' +
      'keep one boot on the ground and his head bent as he inches into the seat, but redraw his chest slightly toward the viewer, ' +
      'with his right shoulder on the screen-LEFT side of his sternum. His single RIGHT arm braces close to his body on the ' +
      'windshield-side vertical frame, clearly emerging from that screen-left shoulder and staying left of the red door window. ' +
      'His screen-right SHOULDER ends in a short definitely empty knotted sleeve, in plain view next to the red door. REMOVE the ' +
      'hand currently resting on the top of the door and the arm attached to it. LOWER RIGHT: he is seated and both legs are ' +
      'inside. Turn his chest toward the doorway and viewer so both shoulders are readable. Open jacket reveals dark shirt, and ' +
      'the old mustard short empty LEFT sleeve on the SCREEN-RIGHT side is pinned up and fully visible at his shoulder with clear ' +
      'space below it. His only right arm originates at the screen-LEFT shoulder by the windshield pillar, bends at the elbow, ' +
      'then reaches diagonally ACROSS the front of his dark chest from screen left to right. That one right hand is pulling the ' +
      'inner edge of the near red door inward, with fingers gripping the door frame near chest height. Make the path from RIGHT ' +
      'shoulder across torso to the right hand unmistakable. Do not place an arm under the empty screen-right sleeve, do not have ' +
      'a hand dangling over the window ledge, and do not leave a second arm half hidden by the door. Preserve the real car and its ' +
      'registration, the man\'s facial identity, the exact four-step action sequence and genuinely transparent empty gutters. No ' +
      'blood, no lettering, no added marks. Reproduce the original 1536×1024 canvas size.',
  },
  {
    id: 'car_driver', kind: 'atlas', w: 676, source: { concept: 'art/raw/car_driver.png' },
    edit: CAR_SPRITE_REF, refs: ['art/raw/car_boarding.png'],
    prompt:
      'Use case: precise-object-edit, isolated sprite for Putrid Swarm. Image 1 is the edit target and exact game sprite. Image 2 ' +
      'is the boarding sequence and character reference. Reproduce the car from image 1 EXACTLY, with identical silhouette, ' +
      'front-left isometric angle, scale and proportions, red driver door completely latched, car nose at bottom left, rear at top ' +
      'right, roof rack and planks. Make only a small change within the windshield and front side glass: draw the protagonist ' +
      'seated behind the wheel by the visible red driver\'s door. Show his dark hair, head facing toward the front of the car, and ' +
      'the collar/shoulder of his ochre jacket behind the existing reflective glass. His arms and hands stay below the windowsill, ' +
      'hidden behind the body. Preserve the original windshield reflections and the game\'s ink texture. No other changes or ' +
      'additions. Single full isolated car with narrow transparent margin on all sides. Genuine transparent background, no floor, ' +
      'no shadow, no other figures, text or graphics.',
  },
  {
    id: 'car_turn_road', kind: 'atlas', w: 1152, source: { concept: 'art/raw/car_turn_road.png' },
    refs: ['art/raw/car_driver.png'],
    prompt:
      'Use case: stylized-concept. Create one transparent 1536×1024 production sprite atlas for the isometric game Putrid Swarm. ' +
      'EXACT evenly spaced 2×2 grid, one complete car per quadrant, ample clear margins so no car crosses a cell boundary. The ' +
      'supplied isolated sprite is the exact rusty mustard-yellow 1980s station wagon, dark roof rack with strapped wood, red ' +
      'left-hand driver\'s door on the driver\'s side only, seated scruffy dark-haired driver in an ochre jacket in the left seat. ' +
      'Match its inked, painted detailing, proportions and fixed elevated orthographic camera (about 27 degrees above the ground). ' +
      'All views at the same physical scale, with the chassis horizontal on a level ground plane, wheels touching that plane. All ' +
      'four are NEW ground-plane rotations of the reference. The car\'s nose turns from the reference\'s bottom-left orientation ' +
      'TOWARDS the bottom of the page and then to the RIGHT. Top left: the nose points STEEPLY down-left at 50 degrees below ' +
      'horizontal, two headlights prominently visible and the red driver\'s door is visible on the right of the image in a narrow ' +
      'foreshortened side plane. Top right: the car is aimed EXACTLY STRAIGHT DOWN at the middle of the lower margin of its ' +
      'quadrant. Symmetric straight-on front view still distinctly elevated, with both headlamps aligned, both front tyres ' +
      'aligned, the entire roof rack visible and the driver on the VIEWER\'S RIGHT through the glass. No side panels visible. ' +
      'Bottom left: nose points STEEPLY down-right at 50 degrees below horizontal, front grille prominent and a little of the ' +
      'MUSTARD-yellow passenger-side flank visible on the left side of the image. Bottom right: nose points DIAGONALLY DOWN-RIGHT ' +
      'at 27 degrees below horizontal, the mustard-yellow PASSENGER side is closest to the camera, red door is on the FAR side and ' +
      'hidden, the left-hand driver is visible through the far half of the front windshield. Do not horizontally mirror the driver ' +
      'or the red door. Same stationery rack, closed doors, round treaded tyres, no shadows or floors, no background, genuinely ' +
      'transparent RGBA, no text, no frame, no guides or marks. The nose faces the viewer in every view, DO NOT draw any rear ' +
      'view.',
  },
  {
    id: 'moon_laundry', kind: 'atlas', w: 160, source: { concept: 'art/raw/moon_laundry.png' },
    prompt: "Single environment sprite for a hand-painted rural French survival game. One modest rectangular, hanging linen sheet pinned by two small wooden pegs, top edge gently sagging, weighty vertical folds, a small repaired patch, faded narrow twin woven stripes at the hem. Front elevation. Quiet midnight moonlight, muted slate blue-grey and warm grey shadow, gouache brush texture. Entire cloth visible from pegs to undulating lower hem. Rectangular portrait silhouette roughly 3:4. No pole, line, background, floor or drop shadow. Genuine transparent background.",
  },
  // Shared walk cycles and the four poses used on the upper-window route.
  {
    id: 'night_owl', kind: 'atlas', w: 128, source: { concept: 'art/raw/night_owl.png' },
    prompt: "A single tawny owl perched upright with feet together, isolated on transparent background. A hand-painted cutout sprite for an isometric rural French survival game. Three-quarter body with round tuftless head turned toward camera, dark eyes in warm tawny facial discs, scalloped wing, pale crescent of moonlight from upper left. Thick gouache shapes, muted bark-brown feathers and a readable cream face at 32 pixels. Entire owl including curled talons and tail. No branch, ground, shadow, scenery, lettering or border.",
  },
  {
    id: 'night_owl_flight', kind: 'atlas', w: 512, source: { concept: 'art/raw/night_owl_flight.png' },
    prompt: "Game animation sprite sheet of the same warm brown tawny owl as the reference, now in flight. Transparent background. Exactly FOUR separate birds in a regular 2x2 square grid, isolated non-touching with roomy transparent margins, no divider, no shadows, scenery or text. The SAME owl in exactly the same scale and body orientation in every cell, flying toward screen LEFT in LEFT-facing three-quarter profile, cream face on left, tail to right, broad rounded wings with barred flight feathers. Each bird's torso sits around the center of its cell. Top left = spring off perch, talons stretching below, wings high above back. Top right = wings opening on downstroke, fanned wide toward viewer. Bottom left = wings swept low below belly, toes tucked. Bottom right = wings level in a long glide seen slightly from above. Muted gouache brushwork, moonlit upper edges, dark flight feathers, natural tawny owl anatomy and a recognizable round head, readable at 48px. Entire wingtips contained in each cell. No perched poses.",
  },
  {
    id: 'dawn_wildlife', kind: 'atlas', w: 896, source: { concept: 'art/raw/dawn_wildlife.png' },
    prompt: 'Four registered poses each of a russet European hare, fork-tailed barn swallow, red admiral butterfly and clump of opening oxeye daisies. Ink and gouache, transparent four by four sheet.',
  },
  {
    id: 'village_wildlife', kind: 'atlas', w: 768, source: { concept: 'art/raw/village_wildlife.png' },
    prompt: 'Isometric painted rural wildlife. Five rows: European robin, red squirrel, common frog, field mouse, rock pigeon. Four poses per row, individually registered at the feet.',
  },
  {
    id: 'village_keepsakes', kind: 'atlas', w: 384, source: { concept: 'art/raw/village_keepsakes.png' },
    prompt: 'Four painted props in a two by two atlas: red windfall apple, shallow enamel oil pan, dangling workshop keys, faded French airmail envelope.',
  },
  {
    id: 'yard_cat', kind: 'atlas', w: 768, source: { concept: 'art/raw/yard_cat.png' },
    prompt: 'Eight isometric hand-inked poses of the same russet farm tabby with pale socks, in a transparent four by two atlas. Curl asleep, listen, stretch, crouch, leap, stride, gather, sit looking back. Registered at the paws.',
  },
  {
    id: 'hero_departure', kind: 'atlas', w: 1328, source: { concept: 'art/raw/hero_departure.png' },
    refs: ['art/raw/car_boarding.png', REF_TRUNK],
    prompt: HERO_APPROACH_BRIEF + ' ' +
      'The protagonist has two ordinary arms. Keep both arms anatomically correct. In the hanging pose both hands are up, two ' +
      'boots below.',
  },
  {
    id: 'hero_departure_one_arm', kind: 'atlas', w: 1328, source: { concept: 'art/raw/hero_departure_one_arm.png' },
    refs: ['art/raw/car_boarding_one_arm.png', REF_TRUNK],
    prompt: HERO_APPROACH_BRIEF + ' ' +
      'The protagonist has lost his anatomical LEFT arm at the shoulder. He has exactly one RIGHT arm ending in exactly ONE hand ' +
      'in every drawing. The visible empty ochre LEFT sleeve is a very short folded and tied sleeve ending at his shoulder. The ' +
      'right arm always starts on the screen-LEFT side of his chest when facing the viewer. In the hanging pose his single RIGHT ' +
      'arm reaches above his head from that shoulder, and the short empty LEFT sleeve is obvious on the screen-RIGHT shoulder. ' +
      'For poses that angle his body, keep the anatomical same side and don\'t mirror. He balances with planted boots and his ' +
      'right arm. No blood, no injury detail.',
  },
  {
    id: 'hero_window_descent', kind: 'atlas', w: 960, source: { concept: 'art/raw/hero_window_descent.png' },
    refs: ['art/raw/hero_departure.png', 'art/raw/hero_departure_one_arm.png'],
    prompt: 'Six isolated cels of the refuge protagonist lowering himself off an awning. Three columns: seated at the lip, elbows bent as his hips drop, hanging by bent arms. Two arms in the top row, just the right arm and a knotted empty sleeve in the bottom row. Match the painted departure sheets, isometric viewpoint and ochre jacket. Transparent background.',
  },
  {
    id: 'hero_departure_left', kind: 'atlas', w: 1328, source: { concept: 'art/raw/hero_departure_left.png' },
    refs: ['art/raw/car_boarding.png', 'art/raw/car_boarding_one_arm.png'],
    prompt:
      'Use case: stylized-concept. One original transparent game sprite atlas for Putrid Swarm, exact regular FOUR columns by TWO ' +
      'rows of fully isolated animation cels on a wide roughly 1664×948 canvas. Each row is a four-frame walk cycle of the exact ' +
      'same male protagonist in the reference artwork, at identical camera, body scale, and physical location in each cell. ' +
      'Camera high three-quarter isometric, seeing his face and the front of his jacket. He walks toward SCREEN LOWER LEFT, ' +
      'diagonally toward the camera. Rusty ochre hooded jacket hood down, dark charcoal cargo pants, brown boots, scruffy dark ' +
      'hair and short stubble, detailed hand-inked 2D game art. In BOTH rows left to right: first right boot leading to the lower ' +
      'left with naturally swinging arms, then a passing pose with one boot beneath the body, then left boot leading to the same ' +
      'lower left, then opposite passing pose. TOP ROW is healthy with both arms. BOTTOM ROW is the same man after his left arm ' +
      'has been removed at the shoulder, with a visible short tied empty anatomical LEFT sleeve on the screen-right side of his ' +
      'chest, and only one anatomical RIGHT arm on the screen-left side of his chest. Preserve this asymmetry through all four ' +
      'poses in that row. Never mirror the character. The references show each arm state and the outfit. Leave generous actual ' +
      'transparent gutters, especially the row boundary. All head, boots, sleeves and hands must be wholly in their own cells. ' +
      'All upright walking figures are approximately 75 percent of their cell height. True RGBA: no background, cast shadow, ' +
      'floor, scenery, text, letters, borders, guides, props or effects.',
  },
  {
    id: 'obj_trees',
    kind: 'split',
    cols: 3,
    rows: 1,
    names: ['pine', 'oak', 'apple'],
    h: 430,
    refs: [REF_PROJECTION],
    prompt:
      'Three separate isometric game tree sprites side by side with wide empty gaps between them. LEFT: a tall dark, slightly menacing fir tree. ' +
      'CENTRE: a gnarled autumn oak with rust-red leaves. RIGHT: a small orchard apple tree with a few red apples. ' +
      `Each tree complete from the base of the trunk to the top, with no ground. ${ISO} ${KEY} ${STYLE}`,
  },
  {
    id: 'forest_stands',
    kind: 'split', cols: 3, rows: 2, h: 430,
    names: ['fir', 'firpair', 'beech', 'birch', 'oak', 'coppice'],
    refs: YARD_STYLE_REFS,
    prompt:
      'Six distinct woodland cutouts from a French farm in late autumn, in a three-column, two-row sheet. ' +
      'Top row: a tall windswept silver fir, paired young spruces, a copper beech with an open crown. ' +
      'Bottom row: three silver birches with flecked white trunks, a broad gnarled russet oak, low multi-stem hazel coppice. ' +
      'Match the orchard tree’s broken dark contours, clustered leaves, forked branches and warm bark hatching. Keep each species recognizable by its trunk and crown. Upper-left light, transparent gutters and no ground or cast shadows. ' +
      `${ISO} ${STYLE}`,
  },
  {
    id: 'obj_props',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['well', 'woodpile', 'veg', 'campole'],
    h: 230,
    refs: [REF_PROJECTION, REF_MORNING],
    prompt:
      'Game prop sheet: a 2x2 grid of four separate isometric props, one per quadrant, each centred with wide empty margins. ' +
      'Top-left: an old round stone well with a small tiled roof and a bucket. Top-right: a neat stack of split firewood under a small lean-to roof. ' +
      'Bottom-left: a raised wooden vegetable bed with cabbages and staked tomatoes. Bottom-right: an improvised CCTV camera with a red light, taped to the top of a wooden pole with a dangling cable. ' +
      `${ISO} ${KEY} ${STYLE}`,
  },
  {
    id: 'obj_props2',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['bush', 'rock', 'barrel', 'mailbox'],
    h: 170,
    refs: [REF_PROJECTION, REF_VILLAGE],
    prompt:
      'Game prop sheet: a 2x2 grid of four separate isometric props, one per quadrant, each centred with wide empty margins. ' +
      'Top-left: a round autumn bush with red leaves. Top-right: a mossy grey boulder. ' +
      'Bottom-left: a weathered oak rain barrel. Bottom-right: a small red French letter box on a wooden post. ' +
      `${ISO} ${KEY} ${STYLE}`,
  },
  {
    id: 'yard_rear', kind: 'split', cols: 3, rows: 3, h: 320,
    names: ['mailbox', 'well', 'woodpile', 'veg', 'barrel', 'rock', 'apple', 'oak', 'bush'],
    // Both long sides of the shed occupy the same diagonal in the ground plane.
    mirrorSprites: ['yard_rear_woodpile'],
    refs: ['art/raw/obj_props.png', 'art/raw/obj_props2.png', 'art/raw/obj_trees.png'],
    prompt:
      'True reverse views of the nine fixed homestead props after the isometric camera turns 180 degrees. ' +
      'Row one: the plain mounting plate and bolts on the back of the red mailbox, the reverse well with bucket on the left, ' +
      'the boarded rear of the firewood shelter. Row two: the near tomato trellis and far cabbages in the raised bed, ' +
      'the reverse of the lidded barrel, the opposite ledge of the mossy boulder. Row three: the backs of the apple tree, red oak and rust-red shrub. ' +
      `Preserve original material, footprint and height, separated by transparent gutters. ${ISO} ${STYLE}`,
  },
  {
    id: 'logo',
    kind: 'sprite',
    w: 900,
    refs: [REF_STORYBOARD],
    prompt:
      'Game title logo lettering exactly like the one on the computer screen in panel 01 of the reference: it reads exactly "PUTRID SWARM" in two stacked lines (PUTRID above SWARM), spelled exactly, all capitals. ' +
      'PUTRID in rough bone-white brush lettering, SWARM in dripping blood-red brush lettering, a thin dark ink outline around every letter, a few small flies around the letters. Only the lettering, nothing else. ' +
      `${KEY} No other text, no watermark.`,
  },

  // ───────────────────────────── Enemies (front | back) ─────────────────────────────
  {
    id: 'en_shambler',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 200,
    refs: [REF_MAYOR_WAVE, REF_NEIGHBORS],
    prompt: charPair('a shambling infected French villager in a torn waistcoat, rolled shirt sleeves, braces and a flat cap, pale greenish skin, vacant white eyes, arms half raised.'),
  },
  {
    id: 'en_runner',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 200,
    refs: [REF_NEIGHBORS],
    prompt: charPair(
      'a lean, fast infected amateur racing cyclist on foot: garish lycra jersey and shorts, cycling cap, clip shoes, a bent bicycle wheel still hooked over one shoulder, pale greenish skin, sprinting with pumping arms.',
    ),
  },
  {
    id: 'en_brute',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 245,
    refs: [REF_NEIGHBORS],
    prompt: charPair(
      'a huge, heavy infected village butcher with rolled sleeves and a stained striped apron, a string of sausages over one shoulder, pale greenish skin, small pale eyes, lumbering forward with fists clenched.',
    ),
  },
  {
    id: 'en_dog',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 120,
    refs: [REF_ANIMALS],
    prompt: charPair('the infected farm dog from the reference ("the prowler"): a lean brown mutt with patchy fur, a leather collar, pale glowing eyes, low fast prowling run on four legs.'),
  },
  {
    id: 'en_boar',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 155,
    refs: [REF_ANIMALS],
    prompt: charPair('the infected wild boar from the reference ("the battering ram"): massive shoulders, bristling dark brown fur with bald patches, pale eyes, tusks, head lowered charging on four legs.'),
  },
  {
    id: 'en_deer',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 215,
    refs: [REF_ANIMALS],
    prompt: charPair('the infected stag from the reference ("the jumper"): thin and tall, big antlers with an oak leaf caught on one tine, mossy greenish patches on its flank, pale eyes, mid-bound on four legs.'),
  },
  {
    id: 'boss_mower',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 250,
    refs: [REF_NEIGHBORS],
    prompt: charPair(
      'the INFECTED lawn-mowing neighbour from the reference ("Le Tondeur", bottom-left figure): dark wavy hair and thick moustache, torn green polo shirt with pencils in the pocket, khaki shorts, white socks with green stripes, work gloves, pale greenish skin and white eyes, ' +
        'hunched forward furiously pushing his rusty red push reel lawn mower, grass clippings flying. Man and mower are one unit.',
    ),
  },
  {
    id: 'boss_mechanic',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 265,
    refs: [REF_NEIGHBORS],
    prompt: charPair(
      'the INFECTED breakdown mechanic from the reference ("Le Dépanneur", bottom-centre figure): grey beard, dark blue oil-stained dungarees, red rag in the pocket, pale greenish skin and white eyes, ' +
        'leaning his whole weight into a rusty red wheeled engine hoist with a car engine block hanging from its chain like a battering ram, a clipboard with an invoice still clipped to the hoist. Man and hoist are one unit.',
    ),
  },
  {
    id: 'boss_mail',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 240,
    refs: [REF_NEIGHBORS],
    prompt: charPair(
      'the INFECTED mail carrier from the reference ("La Dernière Tournée", bottom-right figure): a wiry woman with short brown hair, blue postal jacket and cap with an envelope badge, leather satchel spilling letters, a stack of letters under one arm, ' +
        'pale greenish skin and white eyes, sprinting while holding a parcel out in front of her.',
    ),
  },
  {
    id: 'boss_chief',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 260,
    refs: [REF_AUTHORITIES],
    prompt: charPair(
      'the INFECTED police chief from the reference (bottom-left figure): stocky, grey moustache, dark blue uniform and peaked cap with a gold badge, whistle clenched in his teeth, radio on the belt, pale greenish skin and white eyes, ' +
        'advancing behind a big scratched steel riot shield held in one arm, the other arm raised in a commanding traffic-stop gesture.',
    ),
  },
  {
    id: 'boss_mayor',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['front', 'back'],
    h: 275,
    refs: [REF_AUTHORITIES, REF_MAYOR_WAVE],
    prompt: charPair(
      'the INFECTED mayor from the reference (bottom-right figure): an elegant older woman with swept-back grey hair and earrings, torn burgundy blazer, ceremonial sash across the chest, a fixed campaign smile, pale greenish skin and white eyes, ' +
        'standing on a small rusty four-wheeled cart behind a wooden lectern tied with a red ribbon and powered by a car battery, shouting into a megaphone held in one hand and waving to the crowd with the other. Mayor and cart are one unit.',
    ),
  },

  // ───────────────────────────── Portraits (alive | infected) ─────────────────────────────
  {
    id: 'por_mower',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['alive', 'infected'],
    h: 360,
    refs: [REF_NEIGHBORS],
    prompt: portraitPair(
      'the lawn-mowing neighbour from the reference ("Le Tondeur"): dark wavy hair, thick moustache, green polo shirt with pencils in the pocket, chin raised, inspecting a blade of grass with fussy disapproval.',
      'the same man with pale greenish skin and white eyes, torn polo, grass clippings in his hair and moustache, the same fussy disapproving frown.',
    ),
  },
  {
    id: 'por_mechanic',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['alive', 'infected'],
    h: 360,
    refs: [REF_NEIGHBORS],
    prompt: portraitPair(
      'the breakdown mechanic from the reference ("Le Dépanneur"): weathered face, grey beard, dark blue oil-stained dungarees over a beige shirt, a spanner over his shoulder, a clipboard with an invoice under his arm, gruff but friendly.',
      'the same mechanic with pale greenish skin and white eyes, an oil smear across the cheek, the spanner still on his shoulder and the invoice clipboard still under his arm.',
    ),
  },
  {
    id: 'por_mail',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['alive', 'infected'],
    h: 360,
    refs: [REF_NEIGHBORS],
    prompt: portraitPair(
      'the mail carrier from the reference ("La Dernière Tournée"): a cheerful wiry woman with short brown hair, blue postal jacket and cap with an envelope badge, satchel strap across her chest, proudly holding up a parcel.',
      'the same mail carrier with pale greenish skin and white eyes, cap askew, satchel strap still on, the same parcel now crushed and stained, still holding it up.',
    ),
  },
  {
    id: 'por_chief',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['alive', 'infected'],
    h: 360,
    refs: [REF_AUTHORITIES],
    prompt: portraitPair(
      'the police chief from the reference: stocky, grey moustache, dark blue uniform and peaked cap with a gold badge, blowing a whistle with one palm raised to stop traffic.',
      'the same police chief with pale greenish skin and white eyes, uniform torn, the whistle clenched between his teeth, palm still raised.',
    ),
  },
  {
    id: 'por_mayor',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['alive', 'infected'],
    h: 360,
    refs: [REF_AUTHORITIES],
    prompt: portraitPair(
      'the mayor from the reference: an elegant older woman with swept-back grey hair and earrings, burgundy blazer, ceremonial sash across the chest, a confident vote-winning smile and an open welcoming arm.',
      'the same mayor with pale greenish skin and white eyes, blazer torn, sash still on, exactly the same campaign smile, a megaphone raised to her mouth.',
    ),
  },

  // ───────────────────────────── Encounters on outings ─────────────────────────────
  // Living survivors met over a disputed lot, the groups that stop the break on the way home,
  // and what those scenes are played on.
  {
    id: 'por_rival',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['dealer', 'camper'],
    h: 360,
    refs: [REF_NEIGHBORS],
    prompt:
      `Two head-and-shoulders bust portraits of two DIFFERENT living (not infected) people, side by side with a wide empty gap between them, same size and framing as the busts in the reference. ` +
      `LEFT portrait: a sturdy flea-market dealer in her sixties ("La Brocanteuse"): grey hair under a knotted headscarf, reading glasses on a chain, a quilted sleeveless jacket over a thick jumper, a money belt across her chest, ` +
      `a dented round biscuit tin held under one arm, weighing you up with a shrewd half-smile and one raised eyebrow. ` +
      `RIGHT portrait: a lanky sunburnt holidaymaker in his thirties stranded far from home ("Le Campeur"): a faded bucket hat, a camping headlamp hanging around his neck, a fleece zipped to the chin, ` +
      `clutching a creased folded road map against his chest, anxious eyes looking sideways, a nervous apologetic smile. ` +
      `Healthy skin tones, normal eyes. ${KEY} ${STYLE}`,
  },
  {
    id: 'por_group',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['committee', 'van'],
    h: 360,
    // tools/committee-board.mjs mends this painting as it is processed: her sheet of paper, her armband, the tin.
    rim: true,
    refs: [REF_NEIGHBORS, REF_AUTHORITIES],
    prompt:
      `Two small group portraits of living (not infected) people, side by side with a wide empty gap between them, each group drawn waist-up and tightly packed like one bust portrait, both groups the same size. ` +
      `LEFT group (a village neighbourhood committee of three): in front, a brisk woman in her fifties with a neat bob, a hi-vis armband over a cardigan, holding a clipboard and rattling a metal collection tin; ` +
      `behind her left shoulder a hesitant balding man in a knitted waistcoat holding a garden rake as if he would rather not; behind her right shoulder a stern tall woman in an apron with her arms crossed. ` +
      `RIGHT group (two strangers from another town): a broad man in a worn work jacket with a set of jump leads slung over his shoulder and a flat cap, and beside him a wiry woman in a beanie resting a crowbar on her shoulder, both tired, wary and unsmiling. ` +
      `Healthy skin tones, normal eyes. ${KEY} ${STYLE}`,
  },
  {
    id: 'plate_roadblock',
    kind: 'plate',
    w: 1280,
    refs: [REF_VILLAGE, REF_TOWN],
    prompt: plate(
      'Isometric late-afternoon view of a narrow village lane between stone walls, seen from above like the reference. In the lower left, the rusty yellow station wagon with a loaded roof rack has stopped, seen from behind, brake lights on. ' +
        'Across the lane ahead of it, a makeshift checkpoint made by neighbours: a trestle table, two garden chairs, a wheelbarrow and a striped parasol barring the way, a string of bunting between two posts. ' +
        'Three living villagers stand at the table, one holding a clipboard, one with a rake. On the right, a muddy farm track leaves the lane through an open field gate, clearly passable. ' +
        'Long warm shadows, autumn leaves, no infected anywhere, calm but tense.',
    ),
  },
  {
    id: 'plate_van',
    kind: 'plate',
    w: 1280,
    refs: [REF_VILLAGE, REF_TOWN],
    prompt: plate(
      'Isometric late-afternoon view of a country road at the edge of the village, seen from above like the reference. In the lower left, the rusty yellow station wagon with a loaded roof rack has stopped, seen from behind, brake lights on. ' +
        'Ahead of it a dented white builder\'s van from another town is parked sideways across the road, bonnet open, sliding door open on tools and blankets. ' +
        'Two living strangers wait beside it: a broad man with jump leads over his shoulder and a wiry woman with a crowbar, a third figure walking around toward the back of the station wagon. ' +
        'On the left a narrow orchard path between apple trees leads around the van. Long warm shadows, autumn leaves, no infected anywhere, calm but tense.',
    ),
  },
  {
    id: 'washers_board',
    kind: 'sprite',
    w: 860,
    refs: [REF_GARAGE, REF_DEVICES],
    prompt:
      'A single game prop seen exactly from directly above (flat top-down view, no perspective): one long weathered wooden workbench plank lying perfectly horizontal and filling the width of the image, about five times longer than it is tall, with nail heads, scratches and old paint stains. ' +
      'Toward the right end of the plank sits one open round biscuit tin seen from directly above, empty, its inside dark and scratched, dented rim, about two thirds of the plank\'s height in diameter. ' +
      'A rough white chalk ring is drawn on the plank around the tin, a little wider than the tin. Near the left end of the plank, one short white chalk line across it marks the throwing line. Nothing else on the plank: no washers, no tools, no hands. ' +
      `${KEY} ${STYLE}`,
  },

  // ───────────────────────────── The orchard, the morning after night 2 ─────────────────────────────
  // A played cut-scene seen through the protagonist's eyes: one wide shot to walk in on, three places to
  // stand at, and what is picked up there drawn separately so it can leave the picture.
  {
    // First pass of the wide shot. Not shipped: a two-handled lopper leans against the tree, and the
    // close-up and the text hand Hugo a bow saw.
    id: 'plate_orchard_base',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    refs: [REF_MORNING, REF_HOMESTEAD],
    prompt: plate(
      'First-person view, seen from the standing eye level of someone who has just stepped out of the back door (no person and no hands in the frame), of a small old apple orchard behind a stone cottage at cold dawn after a bad night: ' +
        'low mist between the trunks, tall wet grass, long pale light, a few dark stains and trampled patches left by the night. Composition, left to right: ' +
        'on the LEFT, one big gnarled old apple tree with a few last red apples and a pile of pruned branches at its foot; ' +
        'in the CENTRE, further away, a rough wooden pole about three metres tall with a salvaged security camera strapped to its top with tape and wire, an orange cable running down the pole and then through the grass toward the viewer; ' +
        'a tiny fluffy white rabbit sits at the foot of the pole, seen from behind; ' +
        'on the RIGHT, a sagging wire fence with crooked wooden posts, an old wheelbarrow and apple crates against it, dark forest beyond. Quiet, eerie, beautiful.',
    ),
  },
  {
    // The retouch the saw is cut from. Not shipped either: an image edit redraws the whole picture a
    // little, and the wide shot must stay where the walk-in and the cross-fade to the pole expect it.
    id: 'plate_orchard_saw',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    edit: 'art/raw/plate_orchard_base.png',
    refs: ['art/raw/orchard_items.png', 'art/raw/plate_orchard_tree.png'],
    prompt:
      'Edit the FIRST attached illustration, the wide view of an apple orchard at dawn. Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same canvas size — with only this one change: ' +
      'the long two-handled lopper (pruning shears with two red handles) leaning against the left side of the big apple tree’s trunk is replaced by an old rusty bow saw. ' +
      'It is the very same saw as the LEFT object of the second attached image: a curved tubular steel frame, rust-brown with flaking red paint, a red grip at one end, and a thin toothed blade stretched straight across the bow. ' +
      'It stands on the tip of its frame in the grass at the foot of the trunk and leans against the bark, at the same place, with the same height and in the same dawn light as the lopper it replaces, drawn with the same inked line and hatching as the rest of the picture. ' +
      'No trace of the lopper remains: where its handles and jaws were, paint the bark, the lichen and the grass. ' +
      'The third attached image is a closer view of the foot of the same tree, given only for its bark and its light. ' +
      'Nothing else changes: the small white rabbit at the foot of the camera pole, the pole, its camera and its orange cable, the pile of pruned branches, the fence, the wheelbarrow, the crates, the barrel, the lantern, the mist and the sky all stay exactly as they are. ' +
      'No text, no letters, no numbers, no watermark.',
  },
  {
    // The wide shot as shipped: the first pass to the pixel, with only the tool against the trunk taken
    // from the retouch through a soft mask (tools/orchard-saw-patch.mjs writes art/raw/plate_orchard.png).
    id: 'plate_orchard',
    kind: 'plate',
    w: 1280,
    source: { concept: 'art/raw/plate_orchard.png' },
    prompt: 'The orchard at dawn seen from the back door, exactly as first painted, with an old rusty bow saw leaning against the big apple tree where a lopper stood.',
  },
  {
    id: 'plate_orchard_pole',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_orchard.png', REF_MORNING],
    prompt: plate(
      'The first attached picture shows an orchard at dawn with a wooden camera pole in its centre: this new picture is a much closer first-person view of the foot of that same pole, same light, same mist, same wet grass (no person, no hands, no animal in the frame). ' +
        'Seen from standing eye level, looking slightly down: the base of the rough wooden pole stands in the upper centre, the orange cable comes down it and lies across the grass toward the bottom of the frame. ' +
        'Halfway along, the cable has been gnawed clean through: two frayed ends with bare copper strands, a hand apart, in the lower right. ' +
        'In the lower centre, right beside the gnawed cable, a round patch of flattened grass is completely EMPTY — nothing sits or lies on it. ' +
        'Misty apple trunks in the background, dew, two fallen red apples.',
    ),
  },
  {
    id: 'plate_orchard_tree',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_orchard.png', REF_MORNING],
    prompt: plate(
      'The first attached picture shows an orchard at dawn with a big gnarled apple tree on its left: this new picture is a much closer first-person view of the foot of that same tree, same light, same mist, same wet grass (no person, no hands, no animal, no tool in the frame). ' +
        'Seen from standing eye level, looking slightly down: the thick twisted trunk fills the left half, with exposed roots, a pile of pruned branches behind it and fallen red apples in the grass. ' +
        'Between two roots in the lower centre-right, a patch of bare dark earth against the trunk is completely EMPTY — nothing leans or lies there. ' +
        'An old wooden step-ladder leans against a branch in the background, mist beyond.',
    ),
  },
  {
    id: 'plate_orchard_fence',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_orchard.png', REF_MORNING],
    prompt: plate(
      'The first attached picture shows an orchard at dawn with a sagging wire fence on its right: this new picture is a much closer first-person view of that same fence, same light, same mist, same wet grass (no person, no hands, no animal in the frame). ' +
        'Seen from standing eye level: one thick crooked wooden fence post stands in the centre, rusty wire sagging away from it on both sides, a big bent rusty nail near its top. The upper half of the post is completely BARE — nothing hangs on the nail. ' +
        'On the right, an old wooden wheelbarrow full of windfall apples and two stacked apple crates; on the left, tall grass and nettles. Beyond the fence, the dark forest in the mist.',
    ),
  },
  {
    // What the protagonist looks at while he saws: anything but his arm.
    id: 'plate_orchard_canopy',
    kind: 'plate',
    w: 1280,
    refs: [REF_MORNING],
    prompt: plate(
      'Looking straight up from the ground through the bare twisted branches of an old apple tree at a pale, washed-out dawn sky: a few last red apples, some yellow leaves, drifting mist, one leaf falling. ' +
        'The view is slightly tilted, as if dizzy. No people, no hands, no birds.',
    ),
  },
  {
    // Every way the morning can end badly, seen from the grass.
    id: 'plate_orchard_end',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_orchard.png', REF_ANIMALS],
    prompt: plate(
      'View from the ground in the same orchard as the first attached picture, same dawn light and mist: the viewer lies on their side in the wet grass, so the horizon is tilted about 30 degrees; big blurred grass blades and one fallen red apple are very close in the foreground. ' +
        'A few steps away, sharp and in the centre, a small fluffy white rabbit sits upright and looks straight at the viewer, perfectly calm: its muzzle and chest fur are stained dark brownish red, one eye is milky white. ' +
        'Behind it, the wooden camera pole and misty apple trees. Eerie, quiet, faintly absurd. No people, no hands.',
    ),
  },
  {
    id: 'orchard_rabbit',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['back', 'bolt', 'infected', 'lunge'],
    h: 460,
    refs: [REF_ANIMALS],
    prompt:
      'Game asset sheet: a 2x2 grid showing the SAME small fluffy white rabbit four times, one per quadrant, each centred in its quadrant with wide empty margins, all at the same scale, seen from the eye level of a person standing over it. ' +
      'Top-left: the rabbit seen from BEHIND, sitting upright: round fluffy back and tail toward the viewer, long ears up, head bent down, busy nibbling something held low in front of it. Adorable, perfectly clean white fur. ' +
      'Top-right: the same clean rabbit seen from behind, startled and bolting: body stretched low, ears pinned back, hind legs kicking off as it leaps away from the viewer. ' +
      'Bottom-left: the same rabbit now turned to FACE the viewer, sitting upright, and clearly infected: one side of its face has lost its fur and shows grey-green rotting skin, one eye milky white and bulging, the other dark red, ' +
      'long yellow incisors bared and dripping dark brownish-red blood, chest fur matted and stained, a short strand of orange cable hanging from its mouth. Horrifying — with the dry humour that it is still a small fluffy rabbit. ' +
      'Bottom-right: the same infected rabbit leaping straight AT the viewer, strongly foreshortened: wide open bloody mouth and incisors first, front paws spread, ears streaming back. ' +
      `The insides of the ears are pale grey-beige, never pink. ${KEY} ${STYLE}`,
  },
  {
    id: 'orchard_items',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['saw', 'rope'],
    h: 520,
    refs: [REF_DEVICES, REF_GARAGE],
    prompt:
      'Game asset sheet: TWO separate objects side by side with a wide empty gap between them, each centred in its half, seen straight on at eye level. ' +
      'LEFT: an old rusty bow saw for pruning trees — a curved tubular steel frame with a thin toothed blade stretched across it, rust-brown all over, flaking red paint on the grip — standing upright on the tip of its frame and leaning slightly to the right, as if propped against a tree trunk. ' +
      'RIGHT: a coil of old frayed hemp rope hanging as if from a nail: several loops gathered and bound in the middle, one loose end dangling. ' +
      `${KEY} ${STYLE}`,
  },
  {
    id: 'orchard_cable_repair', kind: 'atlas', w: 1728, source: { concept: 'art/raw/orchard_cable_repair.png' },
    prompt: 'Thirty registered close-up poses of the gnawed orange camera cable on the wet orchard floor. The tips meet and dark tape winds over the joint, in the light of the original painted plate.',
  },
  {
    id: 'orchard_tape_hand', kind: 'sprite', h: 640,
    prompt: 'First-person right hand pinching a short tongue of charcoal tape from a roll, with the same ochre jacket and brown cuff as the other orchard hands.',
  },
  {
    id: 'orchard_clap',
    kind: 'sprite',
    h: 640,
    refs: [REF_STORYBOARD],
    sheet: 'art/raw/desk.png',
    prompt: 'Single first-person right hand poised to clap, nearly edge-on, palm facing left, fingers extended together. Long vertical mustard work-jacket sleeve with a brown knitted cuff and a flat cut at the bottom. ' + KEY + ' ' + STYLE,
  },
  {
    // The left arm, seen by its owner: raised against the rabbit, bitten, then tied off.
    id: 'orchard_arm',
    kind: 'split',
    cols: 3,
    rows: 1,
    names: ['guard', 'bitten', 'tied'],
    cut: 'gaps',
    h: 640,
    refs: [REF_STORYBOARD, REF_ANIMALS],
    sheet: 'art/raw/desk.png',
    prompt:
      'Game asset sheet: THREE separate first-person views of a man’s LEFT arm seen from his own eyes, standing in a single row, evenly spaced with wide empty gaps between them. ' +
      'The first attached image shows this man’s right hand in the worn mustard-yellow sleeve of his work jacket: the left arm wears the same sleeve and has the same skin and the same drawing style. From left to right: ' +
      '(1) The left forearm raised across the view as a shield, running diagonally from the lower left to the upper right, fist clenched: a small fluffy white infected rabbit (milky eye, patchy grey-green face) is clamped onto the middle of the forearm, biting through the sleeve, hind legs kicking in the air, seen from very close; a dark brownish-red stain spreads in the sleeve around its teeth. ' +
      '(2) The left forearm and hand reaching straight up from the bottom of the image, elbow at the bottom, the back of the trembling half-open hand at the top: the sleeve is torn open around a deep ragged bite in the middle of the forearm, dark brownish-red blood running toward the elbow. The arm ends at the bottom in a clean straight horizontal cut. ' +
      '(3) Exactly the same arm as (2), same angle and same size, now with a tourniquet: old hemp rope wound three times, very tight, around the arm just below the bite (between the bite and the elbow), knotted, with a short stick twisted into the knot. ' +
      `Cold dawn daylight. The three figures are tall and nearly fill the height of the canvas. ${KEY} ${STYLE}`,
  },

  {
    // More of the rabbit, so that it moves instead of being swapped: it stops chewing, it looks round, it gathers itself.
    id: 'orchard_rabbit_more',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['ears', 'side', 'snarl', 'leap'],
    h: 460,
    refs: [REF_ANIMALS],
    sheet: 'art/raw/orchard_rabbit.png',
    prompt:
      'Game asset sheet: a 2x2 grid showing the SAME small fluffy white rabbit four times, one per quadrant, each centred in its quadrant with wide empty margins, all at the same scale. ' +
      'The first attached image is the existing sheet of this rabbit: it must be exactly the same animal — same fur, same proportions, same drawing style, same size in its quadrant. ' +
      'Top-left: seen from BEHIND, sitting upright exactly like the top-left figure of the attached sheet, but it has stopped nibbling: head raised, both ears standing straight up and swivelled back toward the viewer, body tense and still. Perfectly clean white fur. ' +
      'Top-right: still seen from behind, the body in the same sitting position, but the head is turning round over its shoulder: the head is in profile and shows only the clean, healthy side of its face — one dark shiny eye, nose, whiskers. Still adorable. Clean white fur. ' +
      'Bottom-left: the infected rabbit of the bottom-left figure of the attached sheet (one side of the face rotten grey-green, one milky eye, bloody chest, strand of orange cable in the mouth), facing the viewer, now crouched low on its haunches ready to spring: shoulders down, hindquarters bunched, ears flat back, lips pulled up over long yellow incisors. ' +
      'Bottom-right: the same infected rabbit just leaving the ground, jumping toward the viewer and upward: body stretched, front paws reaching forward, mouth half open — earlier in the leap, and smaller in its quadrant, than the bottom-right figure of the attached sheet. ' +
      `The insides of the ears are pale grey-beige, never pink. ${KEY} ${STYLE}`,
  },
  {
    // What is between the eye and the picture: it slides faster than the plate behind it, which is what gives the orchard depth.
    id: 'orchard_fg',
    kind: 'split',
    cols: 3,
    rows: 1,
    names: ['grass_a', 'grass_b', 'branch'],
    cut: 'gaps',
    h: 560,
    refs: ['art/raw/plate_orchard_pole.png'],
    prompt:
      'Game asset sheet: THREE separate foreground elements standing in a row with wide empty gaps between them, drawn like the wet grass and the apple trees of the attached picture but darker and simpler, as things seen very close and slightly out of focus, with a thin rim of cold dawn light. From left to right: ' +
      '(1) a tall clump of wild grass and nettles beaded with dew, growing straight up from a flat bottom edge, the blades leaning to the right; ' +
      '(2) a different tall clump of grass with seed heads and one dandelion clock, growing up from a flat bottom edge, the blades leaning to the left; ' +
      '(3) the end of an apple-tree branch hanging down from a flat top edge: twisted dark twigs, yellow and orange autumn leaves, one small red apple. ' +
      `No flowers, nothing pink or purple. Each element is tall and nearly fills the height of the canvas. ${KEY} ${STYLE}`,
  },
  ...ORCHARD_CELS,

  // ───────────────────────────── The NUIT IV tape, night 4 ─────────────────────────────
  // The sleeve, the streets and the hero of the tape were painted outside this manifest (src/assets/epic-vhs*
  // and the epic_vhs_* files). What is listed here was redrawn after them, from PNG copies kept in art/raw.
  {
    // The tape's bonus target is the man of the sleeve, whose dedication doubles it. The edit starts from
    // the four pedal cels of the old props sheet (art/raw/epic_vhs_cyclist_base.png), so the bicycle and
    // the pedal cycle stay; each cel is cut to its own box and drawn from the road contact.
    id: 'epic_vhs_postman',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['0', '1', '2', '3'],
    h: 256,
    edit: 'art/raw/epic_vhs_cyclist_base.png',
    refs: ['art/raw/epic_vhs_sleeve.png'],
    prompt:
      'Edit the FIRST attached image: an animation sheet of four cels, a 2x2 grid of the same postal cyclist on a yellow bicycle at four moments of one pedal turn, on a flat magenta background. ' +
      'Reproduce it EXACTLY — same square canvas, same 2x2 layout, the same yellow bicycle at the same place, size and angle in every cel, the same wicker front basket full of letters, the same leather satchel, ' +
      'the same dark blue pannier bags, the same four leg and pedal positions, the same inked line, hatching and colours — with only this one change, made identically in all four cels: the rider is another person. ' +
      'Instead of the red-haired woman, the rider is the old postman painted on the second attached image (a video sleeve): the same man in every cel — a sturdy, weathered man in his sixties with a short grey beard and moustache and grey hair, ' +
      'a dark flat postal cap, a red bandana tied round his head under the cap with its two long tails streaming out behind him, a dark navy postal jacket with the sleeves rolled up over thick forearms, navy trousers, worn brown boots. ' +
      'He is alive and healthy, with ordinary skin and dark eyes, and he pedals hard, leaning into the effort with his head a little lowered, so that the peak of the cap shades his eyes and what one sees of him is the grey beard, the cap and the red bandana. ' +
      'He keeps the same seat, the same grip on the handlebar and the same leg position as the rider he replaces in each cel. Nothing of the woman remains: no red hair anywhere. ' +
      `No text, no letters, no numbers. Each figure stays whole inside its own quadrant with a clear magenta gap between the four. ${KEY}`,
  },
  {
    // The tape when its sleeve stayed at the post office. Not processed here: the raw picture is cropped
    // to 16:9 and saved as src/assets/epic-vhs-tape.webp, 1280 pixels wide like the signed picture.
    id: 'epic_vhs_tape',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    refs: ['art/raw/epic_vhs_signed.png', 'art/raw/epic_vhs_room.png'],
    prompt:
      'A new picture of the same desk, in the same room, under the same light and by the same hand as the FIRST attached picture: match its rendering, its warm brass-lamp light coming from the left, its night-blue window and its worn wood exactly, but compose it differently. ' +
      'The printed cardboard sleeve is gone: there is no sleeve, no box, no cover, no poster and no printed picture anywhere in the frame. ' +
      'Instead, the old video recorder of the SECOND attached picture — the low, wide, scuffed grey-brown VCR with a long tape slot and a small eject button on its front — sits on the wooden desk, seen from slightly above and a little from the side, so that its flat top is clearly visible. ' +
      'The same black VHS cassette as in the first picture — the same scuffed black plastic, the same two clear reel windows — lies ALONE, flat on the top of the recorder, a little askew, its label side up. ' +
      'Between its two reel windows, the same torn, yellowed paper label is stuck on crooked. It is big and pale enough to read as a handwritten label at a glance, but the handwriting on it is only an illegible looping pen scrawl — three wavy lines of ink, not one readable letter or number — with, under them, the same tiny red-ink sketch of a gate. ' +
      'The cassette is the subject of the picture, a little right of centre; its label is about one eighth of the picture’s width. On the left edge, the same brass desk lamp and its pool of warm light; behind, the same peeling window frame with its closed slatted shutter and the dark blue night outside. ' +
      'Nothing else lies on the recorder. No people, no hands. ' +
      'The picture will be cropped to 16:9 by trimming its top and its bottom: keep the cassette, the recorder and the lamp inside the middle three quarters of the height. ' +
      'Absolutely no text, no letters, no numbers, no brand, no logo, no watermark, no frame, no border.',
  },

  // ───────────────────────────── The man across the street, nights 3 and 7 ─────────────────────────────
  // He is the cook of the snack counter: the same white jacket at his kitchen window (art/raw/garden_window_white.png,
  // enlarged in neighbour_jacket_ref.png), on the path and at the wicket. None of the three is processed here:
  // tools/neighbour-cels.mjs keys the two sheets and bakes every pose onto one anchor, tools/neighbour-wicket-patch.mjs
  // lays the retouched figure back onto the painting. The *_base files are the pictures as they were, on magenta.
  {
    id: 'epic_neighbour_walk',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 2,
    edit: 'art/raw/epic_neighbour_walk_base.png',
    refs: ['art/raw/neighbour_jacket_ref.png'],
    prompt:
      'Edit the FIRST attached image: an animation sheet of six cels, a grid of 3 columns and 2 rows showing the same man six times, full body, in profile, facing right, on a flat magenta background. ' +
      'Top row, three moments of a wary walk: a long stride; the legs passing under the body; a long stride on the other leg. ' +
      'Bottom row: a half crouch on bent knees; kneeling low with one hand near the ground; crouching with one hand cupped at his ear, listening. ' +
      'Reproduce it EXACTLY — same canvas size, same 3x2 layout, every figure at the same place in its cel, at the same size and in the same pose, the same head and face, the same brick-red knitted bonnet, ' +
      'the same dark grey trousers, the same brown leather boots, the same hands, the same inked line, hatching and colours — with only this one change, made identically in all six cels: his garment. ' +
      'Instead of the long hooded coat with a belt and big pockets, he wears the white cook’s jacket of the SECOND attached image, where the same man stands at his kitchen window: ' +
      'a short, off-white, double-breasted chef’s jacket of thick cotton with a wide front flap, two vertical rows of round cloth-covered buttons down the chest, a small stand-up collar, ' +
      'and the sleeves rolled up to the elbows, so that his forearms are bare. The jacket is fitted and stops at the waist, at the top of his trousers. ' +
      'No hood, no belt, no pocket, no coat tail and no cloth at all below the waist: his hips and thighs are now in the dark grey trousers, drawn where the coat used to hang. ' +
      'The jacket is a warm off-white with pale grey hatched folds, the same in every cel, so that he reads as one man walking. He has no apron, no chef’s hat and nothing in his hands. ' +
      'All six figures keep the same body size and the same head size, and stand whole inside their own cel with a clear magenta gap between them. ' +
      `No text, no letters, no numbers. ${KEY}`,
  },
  {
    id: 'garden_neighbour_gestures',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/garden_neighbour_gestures_base.png',
    refs: ['art/raw/neighbour_jacket_ref.png'],
    prompt:
      'Edit the FIRST attached image: three full-body drawings of the same man standing in one row on a flat magenta background, three gestures of one animation. ' +
      'Left: crouching on bent knees, hands on his thighs, his head turned back over his shoulder and looking up. ' +
      'Middle: the same crouch, one open palm raised beside his head in a small salute. ' +
      'Right: a long lunge with one arm stretched high in front of him, open palm turned up, holding something up out of his way, the other arm hanging behind. ' +
      'Reproduce it EXACTLY — same canvas size, the three figures at the same place, at the same size and in the same pose, the same head and face, the same brick-red knitted bonnet, ' +
      'the same dark grey trousers, the same brown leather boots, the same hands at the same place, the same inked line, hatching and colours — with only this one change, made identically for all three: his garment. ' +
      'Instead of the long hooded coat with a belt and big pockets, he wears the white cook’s jacket of the SECOND attached image, where the same man stands at his kitchen window: ' +
      'a short, off-white, double-breasted chef’s jacket of thick cotton with a wide front flap, two vertical rows of round cloth-covered buttons down the chest, a small stand-up collar, ' +
      'and the sleeves rolled up to the elbows, so that his forearms are bare. The jacket is fitted and stops at the waist, at the top of his trousers. ' +
      'No hood, no belt, no pocket, no coat tail and no cloth at all below the waist: his hips and thighs are now in the dark grey trousers, drawn where the coat used to hang, ' +
      'and in the lunge the two legs are clearly apart with empty magenta between them from the crotch down. ' +
      'The jacket is a warm off-white with pale grey hatched folds, the same on all three. He has no apron, no chef’s hat and nothing in his hands. ' +
      'The three figures keep the same body size and the same head size, their boots on the same line, with a clear magenta gap between them. ' +
      `No text, no letters, no numbers. ${KEY}`,
  },
  {
    // An enlarged 3:2 piece of src/assets/epic-neighbour.webp around the man (480x320 from 440,215).
    id: 'epic_neighbour_wicket',
    kind: 'plate',
    rawOnly: true,
    w: 1536,
    edit: 'art/raw/epic_neighbour_wicket_crop.png',
    refs: ['art/raw/neighbour_jacket_ref.png'],
    prompt:
      'Edit the FIRST attached illustration: a kitchen garden at dusk seen from a window, with a man leaning on a wooden wicket gate and raising one open hand. ' +
      'Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same dusk light, same canvas size — with only this one change: the man’s garment. ' +
      'Instead of the long white hooded raincoat, he wears the white cook’s jacket of the SECOND attached image, where the same man stands at his kitchen window: ' +
      'a short, off-white, double-breasted chef’s jacket of thick cotton with a wide front flap, two vertical rows of round cloth-covered buttons down the chest, a small stand-up collar, ' +
      'and the sleeves rolled up to the elbows, so that both forearms are bare. The jacket is fitted and stops at the waist. No hood, no belt, no coat tail. ' +
      'Below the waist he wears the same dark brown trousers as now, drawn up to the hips where the coat used to hang; behind where the coat tail was, paint the garden: the path, the zinc tub and the grass. ' +
      'The jacket is painted like the rest of the picture, a warm off-white with soft grey-blue shadows and hatched folds in the dusk light, never a flat white. ' +
      'He keeps exactly the same pose, the same place and the same size: bent forward, one hand on the top of the gate, the other raised open, the same face turned to the viewer, the same dark knitted bonnet, the same boots. ' +
      'Nothing else changes: the gate, the fence, the stone wall, the watering can, the flowerpots, the cabbages, the apple tree, the washing on its line and the wet wooden sill across the foreground all stay exactly as they are. ' +
      'No text, no letters, no numbers, no watermark.',
  },

  // ───────────────────────────── The shed, the morning after night 4 ─────────────────────────────
  // A played cut-scene in the same shed as the last scene, by day: one wide shot to walk in on, three places
  // to stand at, a wall to look at instead, and the man chained to the post drawn separately so he can move.
  {
    id: 'plate_shed',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_finale_shed.png', REF_MORNING],
    prompt: plate(
      'First-person view from standing eye level in the open doorway of the same old wooden garden shed as the first attached picture, looking INTO it, but on a cold misty morning: pale daylight falls in from behind the viewer in a long slanting beam full of dust, the back of the shed stays dim. No person, no hands, no animal in the frame. ' +
        'Composition, left to right: on the LEFT wall, a long scarred workbench under a wall of hanging tools (coiled orange hose, pruning saw, spade, pliers), a car battery and a tangle of red and black jump leads lying on the bench, a claw hammer beside them; ' +
        'in the CENTRE at the back, a thick square wooden roof post rising from the earth floor to the roof beam, a heavy rusty iron chain padlocked around its foot and lying slack on the floor; the patch of trampled floor just in front of the post is completely EMPTY — nobody sits there — with a dented white enamel bowl knocked over beside it; ' +
        'on the RIGHT, a low plank shelf with a blue plastic water jerrycan with a tap, an open plain paper sack of flour with a tin scoop in it, glass jars; and in the far right corner, something big hidden under a dirty olive-green canvas tarpaulin tied down with orange ratchet straps — a low wide hump in front and two tall boxy shapes behind it — one thick orange cable snaking out from under the tarpaulin to a row of three car batteries on the floor. ' +
        'Cobwebs, a small dusty window high on the right wall, flowerpots, sacks. Quiet, uneasy, a little absurd.',
    ),
  },
  {
    id: 'plate_shed_post',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_shed.png', 'art/raw/plate_finale_shed.png'],
    prompt: plate(
      'The first attached picture shows the inside of a wooden garden shed on a misty morning with a thick wooden post at the back: this new picture is a much closer first-person view of the foot of that same post, same light, same dust, same earth floor (no person, no hands, no animal in the frame). ' +
        'Seen from standing eye level, looking slightly down: the thick square wooden post rises in the upper centre, a heavy rusty iron chain wrapped twice around its foot and closed with a big old brass padlock, the free end of the chain lying in loose coils on the floor toward the lower left. ' +
        'The whole lower centre of the picture, in front of the post, is a patch of trampled earth floor that is completely EMPTY — nothing sits, lies or stands there — with scuff marks and a little spilled flour. ' +
        'Behind the post, the dim plank back wall of the shed with a hanging coil of rope and a cobweb; a pale stripe of daylight from the door crosses the floor.',
    ),
  },
  {
    id: 'plate_shed_bench',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_shed.png', 'art/raw/plate_finale_shed.png'],
    prompt: plate(
      'The first attached picture shows the inside of a wooden garden shed on a misty morning with a workbench on its left: this new picture is a much closer first-person view of that same workbench, same light, same dust (no person, no hands in the frame). ' +
        'Seen from standing eye level: the scarred wooden workbench runs across the lower half; on it, on the LEFT, a heavy old car battery with a pair of red and black jump leads coiled beside it, their copper clamps open; in the CENTRE-RIGHT a claw hammer lying on its side, a vice, screws in a tin. ' +
        'Above the bench, the plank wall with hanging tools: a coiled orange hose, a pruning saw, a spade, pliers, a pair of shears; a small grimy window with cobwebs letting in pale light at the top right. Jerrycans under the bench.',
    ),
  },
  {
    // The same bench with nothing left lying on it: the scene paints a piece of this one over whatever
    // has been picked up (scenes/shed.ts `BENCH_ITEMS`), so the leads and the hammer leave the picture.
    id: 'plate_shed_bench_bare',
    kind: 'plate',
    w: 1280,
    edit: 'art/raw/plate_shed_bench.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, every object in the same position and at the same size, same line work, same colours, same light, same canvas proportions — with only this change: ' +
      'two things are taken off the workbench. (1) The coiled red and black jump leads with their copper clamps, lying on the bench top between the car battery and the hammer, are gone. (2) The claw hammer with the wooden handle lying on the bench top is gone. ' +
      'Where they were, paint the bare scarred wooden bench top, continuing its planks, stains, wear and light exactly as around it, and the foot of the plank wall behind. ' +
      'The car battery on the left, the tin of screws, the vice, the tools hanging on the wall, the hose, the window, the drawers and the jerrycans stay exactly as they are. Nothing else in the picture changes.',
  },
  {
    id: 'plate_shed_shelf',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_shed.png', 'art/raw/plate_finale_shed.png'],
    prompt: plate(
      'The first attached picture shows the inside of a wooden garden shed on a misty morning with a shelf and a tarpaulin-covered shape on its right: this new picture is a much closer first-person view of that same corner, same light, same dust (no person, no hands in the frame). ' +
        'Seen from standing eye level: on the LEFT half, a low rough plank shelf holding a blue plastic water jerrycan with a little tap, an open plain brown paper sack of flour with a tin scoop stuck in it and some flour spilled on the plank, glass jars and a stack of old terracotta flowerpots; ' +
        'on the RIGHT half, the side of something big hidden under a dirty olive-green canvas tarpaulin held down by tight orange ratchet straps: the tarpaulin drapes over a tall flat-fronted boxy shape, and at its lower corner it has slipped a hand’s width, showing only a strip of black speaker-grille cloth and one chrome metal corner protector. ' +
        'A thick orange cable comes out from under the tarpaulin and runs along the floor to a row of three car batteries. Nothing explains what it is.',
    ),
  },
  {
    // Where the protagonist looks while the current runs: anything but the man.
    id: 'plate_shed_wall',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_shed.png'],
    prompt: plate(
      'Inside the same wooden garden shed as the attached picture, a close first-person view of a bare stretch of its plank wall beside the small cobwebbed window, on a misty morning: thin bright stripes of daylight come through the gaps between the weathered vertical planks and lie across the wall, dust hangs in them. ' +
        'The middle of the wall is a large, plain, evenly lit area of old pale planks with nothing hanging on it, like a screen. At the top, the dim roof beam with a cobweb; at the bottom edge, the top of a stack of empty flowerpots. No person, no shadow of a person, no hands.',
    ),
  },
  {
    // The way the morning in the shed ends a run, seen from the floor.
    id: 'plate_shed_end',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_shed.png', REF_NEIGHBORS],
    prompt: plate(
      'View from the earth floor of the same wooden garden shed as the first attached picture, misty morning light: the viewer lies on their side, so the picture is tilted about 25 degrees; a knocked-over white enamel bowl and a spill of flour are very close in the foreground. ' +
        'A few steps away, sitting calmly against the wooden post with a slack iron chain at his ankle, an infected village baker — round, balding, grey moustache, white flour-dusted vest and a long white apron, pale grey-green skin, one milky white eye — looks straight at the viewer with an almost apologetic expression, a little flour on his cheek and dark blood on his chin. ' +
        'Dust in the slanting light. Eerie, quiet, faintly absurd. No other people, no hands.',
    ),
  },
  {
    // The man chained to the post. Four states of the same figure, all sitting at the same place on the floor.
    id: 'shed_baker',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['feral', 'drift', 'lucid', 'lunge'],
    h: 560,
    rim: true,
    refs: [REF_NEIGHBORS],
    prompt:
      'Game asset sheet: a 2x2 grid showing the SAME man four times, one pose per quadrant, each figure centred in its quadrant with wide empty margins, all at the same scale, seen from the front at the eye level of a person standing in front of him. ' +
      'He is the village baker, infected, drawn like the infected neighbours of the attached concept art: a round, heavy-set man in his fifties, balding with a grey fringe and a thick grey moustache, bare thick forearms, a white sleeveless vest and a long white baker’s apron, both dusted with flour and stained, rolled grey trousers, worn clogs; pale grey-green skin with dark veins at the temples. ' +
      'An old iron shackle is closed around his left ankle (no chain attached in the picture). ' +
      'Top-left (FERAL): crouched low on his haunches on the floor, straining forward, shoulders hunched, both hands clawed, lips pulled back over his teeth, both eyes milky white, a snarl. ' +
      'Top-right (DRIFTING): sitting on the floor with his legs folded, slumped, head lolling to one side, mouth half open, eyes half closed and cloudy; his hands in his lap are busy kneading the air as if working an invisible ball of dough — an old habit. ' +
      'Bottom-left (LUCID): sitting up straight on the floor, looking straight at the viewer; his left eye is still milky white but his right eye has come back — a clear, warm brown, human eye — tired, sad and a little embarrassed, the corner of his moustache lifting in a faint apologetic smile, hands resting open on his knees. ' +
      'Bottom-right (LUNGE): launching himself straight AT the viewer on hands and knees, strongly foreshortened, both arms flung forward, fingers spread, mouth wide open, both eyes white. ' +
      `${KEY} ${STYLE}`,
  },
  {
    // More of him, so that he moves instead of being swapped.
    id: 'shed_baker_more',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['drink', 'knead', 'slump', 'stand'],
    h: 560,
    rim: true,
    refs: [REF_NEIGHBORS],
    sheet: 'art/raw/shed_baker.png',
    prompt:
      'Game asset sheet: a 2x2 grid showing the SAME man four times, one pose per quadrant, each figure centred in its quadrant with wide empty margins, all at the same scale as in the attached sheet, seen from the front at the eye level of a person standing in front of him. ' +
      'The first attached image is the existing sheet of this man, the infected village baker: he must be exactly the same man — same face, moustache, white vest and apron, flour, grey-green skin, iron shackle on the left ankle, same drawing style, same size in his quadrant. ' +
      'Top-left (DRINKING): sitting on the floor, leaning forward with his chin raised and his lips pushed out toward something held just in front of his face, eyes closed, both hands raised and cupped in the air in front of his chest. ' +
      'Top-right (KNEADING): sitting on the floor with his legs folded, his hands and forearms white with flour, kneading a small lump of flour paste on his apron with tender concentration, looking down at his hands; his right eye is a clear human brown, a calm, almost happy face. ' +
      'Bottom-left (SPENT): sitting on the floor, slumped forward and to the side, exhausted, head hanging low, hair stuck with sweat, arms limp, trembling, a thin wisp of smoke rising from the singed edge of his apron, both eyes white and empty. ' +
      'Bottom-right (STANDING): standing up straight, seen from the front, his right hand pressed flat on his heart and his head bowed in a small grateful nod, his right eye clear and human, a little flour on his cheek, the open iron shackle lying at his feet. ' +
      `${KEY} ${STYLE}`,
  },
  {
    // The protagonist's right hand, for every gesture of the scene.
    id: 'shed_hands',
    kind: 'split',
    cols: 5,
    rows: 1,
    names: ['bowl', 'flour', 'key', 'leads', 'hammer'],
    cut: 'gaps',
    h: 640,
    refs: [REF_STORYBOARD],
    sheet: 'art/raw/desk.png',
    prompt:
      'Game asset sheet: FIVE separate first-person views of a man’s RIGHT hand and forearm seen from his own eyes, standing in a single row, evenly spaced with wide empty gaps between them, each centred in its own fifth of the canvas. ' +
      'The first attached image shows this man’s right hand in the worn mustard-yellow sleeve of his work jacket: every hand here is that same hand, same sleeve, same skin and same drawing style — the back of the hand at the top, reaching away from the viewer, and the long sleeve running straight down below it, ending at the bottom in a clean straight horizontal cut. From left to right: ' +
      '(1) the hand holding a dented white enamel bowl full of clear water from underneath, fingers spread under it, the bowl level; ' +
      '(2) the hand cupped palm up, holding a small heap of white flour, a little of it dusting off the fingers; ' +
      '(3) the hand holding a small old iron key pinched between thumb and index finger, the key pointing up and away; ' +
      '(4) the hand holding a red copper battery clamp of a jump lead, the clamp open, its red cable running down along the sleeve; ' +
      '(5) the hand gripping a claw hammer by its wooden handle, the steel head up. ' +
      `Cold daylight from the upper left. The five arms are tall figures that nearly fill the height of the canvas. ${KEY} ${STYLE}`,
  },
  {
    // What is between the eye and the picture: it slides faster than the plate behind it.
    id: 'shed_fg',
    kind: 'split',
    cols: 3,
    rows: 1,
    names: ['door', 'pots', 'rope'],
    cut: 'gaps',
    h: 600,
    refs: ['art/raw/plate_shed.png'],
    prompt:
      'Game asset sheet: THREE separate foreground elements standing in a row with wide empty gaps between them, drawn like the wooden shed of the attached picture but darker and simpler, as things seen very close and slightly out of focus, with a thin rim of cold morning light. From left to right: ' +
      '(1) the edge of an open wooden shed door seen edge-on: a tall narrow strip of weathered grey-green planks with a rusty iron hinge and a cross brace, standing up from a flat bottom edge to nearly the full height; ' +
      '(2) a stack of old terracotta flowerpots and a slumped hessian sack, growing up from a flat bottom edge; ' +
      '(3) a coil of old hemp rope and a dusty hurricane lantern hanging down on a hook from a flat top edge, with a cobweb. ' +
      `Nothing pink or purple. Each element is tall and nearly fills the height of the canvas. ${KEY} ${STYLE}`,
  },

  // ───────────────────────────── The radio, the morning after night 6 ─────────────────────────────
  // A played cut-scene at the camera desk: the old CB set that only ever gave static, seen from the chair,
  // then close on its front panel. The needle, the readout, the trace on the monitor, the knob turning and
  // the microphone are drawn or moved by the scene: the plates leave them blank or empty.
  {
    id: 'plate_radio',
    kind: 'plate',
    w: 1280,
    refs: [C('12-surveillance-room.png'), REF_MORNING],
    prompt: plate(
      'First-person view from the wooden chair of the improvised surveillance room in the first attached picture (same room, same desk, same boarded window, same salvaged monitors, same desk lamp, same warm brown wood), looking down at the desk on a grey early morning. No person, no hands, no arms in the frame. ' +
        'Pale cold daylight comes through the gaps between the planks nailed over the window on the LEFT; the desk lamp is still on and throws a warm pool of light; dust hangs in the light. ' +
        'In the CENTRE of the desk, pulled to the front edge and filling the lower middle of the picture, an old 1970s CB radio transceiver: a wide, low box in a dented grey-green metal case with wood-grain side panels. On its front panel, from left to right: a round analog signal meter with a plain cream dial face behind a small glass window, with NO needle and NO markings on it; a dark empty rectangular readout window; a thumb-and-finger-sized scalloped black bakelite tuning knob; a row of small chrome toggle switches along the bottom edge. ' +
        'On the right side of the set, an empty bent-wire hook where a hand microphone should hang, and a curly black coiled cable coming out of the set. A thin antenna wire runs from the back of the set up to the window frame, taped with grey tape. ' +
        'Around it on the desk: a chipped enamel mug of coffee, an ashtray with old butts, a notepad with illegible pencil scribbles, a screwdriver, two cassette tapes, a pencil, a battery. Behind the set, the stack of salvaged CCTV monitors on their wooden shelf, every screen showing grey snow. ' +
        'Quiet, lonely, a little absurd.',
    ),
  },
  {
    id: 'plate_radio_set',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_radio.png', C('12-surveillance-room.png')],
    prompt: plate(
      'The first attached picture shows an old CB radio transceiver on a wooden desk in a dim room at dawn: this new picture is a much closer first-person view of the FRONT PANEL of that same transceiver, same set, same colours, same light, seen straight on from the chair, slightly from above. No person, no hands, no microphone in the frame. ' +
        'The front panel fills most of the picture: on the LEFT third, a large round analog signal meter behind a glass window, its cream dial face completely plain and empty — NO needle, NO scale, NO markings at all — with a faint warm backlight; in the CENTRE, a wide dark rectangular readout window, plain black glass, empty; on the RIGHT third, uninterrupted worn metal where the separate tuning knob sprite will go; along the bottom edge, a row of small chrome toggle switches and a small round speaker grille. ' +
        'The dented grey-green metal case, scratched, with wood-grain side panels; on the right edge of the set, an empty bent-wire hook where a hand microphone hangs. Around the set, the edge of the wooden desk, a mug, a pencil, cigarette ash, cassette tapes; the lamp light warm from the upper left, cold daylight from a boarded window. Dust in the air.',
    ),
  },
  {
    id: 'radio_tuning_knob',
    kind: 'sprite',
    h: 320,
    refs: ['art/raw/radio_parts.png'],
    prompt: 'One perfectly round black bakelite tuning knob seen straight along its shaft. Scalloped grip, worn finish, thin ivory pointer at twelve and one recessed finger dimple. No mount, side view or cast shadow. ' + KEY + ' ' + STYLE,
  },
  {
    id: 'radio_parts',
    kind: 'split',
    cols: 2,
    rows: 1,
    // The hand microphone is the second cell of the original parts sheet.
    names: [null, 'mic'],
    cut: 'gaps',
    h: 420,
    refs: ['art/raw/plate_radio.png'],
    prompt:
      'Game asset sheet: TWO separate objects side by side with a wide empty gap between them, drawn like the old CB radio of the attached picture. ' +
      '(1) LEFT: one very big round black bakelite tuning knob seen exactly from the front, perfectly circular, a knurled ridged rim, a slightly domed centre with a little chrome cap, and one thin white pointer line painted from the centre to the rim, pointing straight up. ' +
      '(2) RIGHT: a chunky black 1970s CB hand microphone seen from the front, hanging upright: a rounded rectangular body with a perforated chrome grille on its upper half, a ridged push-to-talk bar along its left side, and a short stub of black curly coiled cord coming out of its bottom end and cut off. ' +
      `Nothing pink or purple. ${KEY} ${STYLE}`,
  },
  {
    // The protagonist's right hand on the set: turning the knob, or holding the microphone up to his mouth.
    id: 'radio_hands',
    kind: 'split',
    cols: 2,
    rows: 1,
    names: ['dial', 'mic'],
    // The dial pose on this sheet shows the back of a left hand.
    mirrorSprites: ['radio_hands_dial'],
    cut: 'gaps',
    h: 640,
    refs: [REF_STORYBOARD, 'art/raw/plate_radio.png'],
    sheet: 'art/raw/desk.png',
    prompt:
      'Game asset sheet: TWO separate first-person views of a man’s RIGHT hand and forearm seen from his own eyes, standing side by side with a wide empty gap between them, each centred in its own half of the canvas. ' +
      'The first attached image shows this man’s right hand in the worn mustard-yellow sleeve of his work jacket: every hand here is that same hand, same sleeve, same skin and same drawing style — the hand at the top, reaching away from the viewer, and the long sleeve running straight down below it, ending at the bottom in a clean straight horizontal cut. ' +
      '(1) LEFT: the hand seen from above and behind, its thumb and fingertips curled and pinched together around the rim of a big round knob that is NOT drawn — an empty circle of air between the fingertips, as if turning a radio dial, the wrist slightly twisted. ' +
      '(2) RIGHT: the hand holding a chunky black 1970s CB hand microphone upright, the thumb pressing the ridged push-to-talk bar on its side, the perforated chrome grille at the top pointing away, a black curly coiled cord hanging from the bottom of the microphone down along the sleeve. ' +
      `Grey dawn light from the upper left. The two arms are tall figures that nearly fill the height of the canvas. ${KEY} ${STYLE}`,
  },
  {
    // Who calls when the run met nobody: never seen in the scene, only on the card at the end.
    id: 'por_ham',
    kind: 'sprite',
    h: 360,
    refs: [REF_NEIGHBORS],
    prompt:
      'One head-and-shoulders bust portrait of a living (not infected) old man, framed like the busts in the reference: a radio amateur in his seventies on a hill farm, thin white hair and big ears, a grey stubble, a shapeless brown cardigan buttoned wrong over a checked flannel shirt, a pair of old binoculars hanging from his neck, big old-fashioned headphones pushed down around his neck, holding a black CB hand microphone close to his mouth with both hands as if it were precious; ' +
      'he smiles politely at nobody, eyes a little wet, a hopeful and very lonely face. Healthy skin tones, normal eyes. Only the one person, centred, with wide margins. ' +
      `${KEY} ${STYLE}`,
  },
  {
    // The family of the sixth night, met as people coming out of the grocery: their trousers and the boy's pale lock are all that ties them to it.
    // Not shipped as it is: tools/grocery-doorstep.py stands them whole in front of the shop.
    id: 'por_family',
    kind: 'sprite',
    rawOnly: true,
    refs: [REF_NEIGHBORS],
    prompt:
      'One small group portrait of three living (not infected) villagers, a quiet family carrying food out of a shop, drawn from the knees up and tightly packed like one portrait, in the drawing style of the busts in the reference. ' +
      'LEFT: a lean weathered father in his late thirties, dark unkempt hair and a short dark beard, a faded grey wool jumper with the sleeves pushed up, holding a wooden crate full of plain unlabelled tin cans against his chest. ' +
      'RIGHT: a wiry mother with dark hair tied back, a washed-out blue-grey work shirt, a string net bag of potatoes hanging from one hand, her other hand on the child’s shoulder. ' +
      'Both adults wear the same baggy worn mustard-ochre canvas work trousers, patched at one knee, clearly visible below their jumpers. ' +
      'BETWEEN them and in front: their boy of about six in a brown knitted jumper, tousled ash-brown hair with one striking pure white forelock falling on his forehead, looking straight at the viewer with calm curiosity. ' +
      'The parents glance sideways at the viewer, reserved and polite, the father giving a slight nod; ordinary healthy rested people with healthy skin tones and normal eyes, no wounds, no dirt, nothing animal about them. ' +
      'Soft daylight from the upper left. Only these three people, centred, with wide margins. ' +
      `${KEY} ${STYLE}`,
  },

  // ───────────────────────────── The end ─────────────────────────────
  // The house always falls in the end. Early on, that is the desk and a door giving way; from the
  // fifth night it is the ride-on mower from the shed, two amplifier stacks and a guitar.
  {
    // Not shipped as it is: three of those in the doorway are neighbours (see `plate_finale_desk_base`).
    id: 'plate_finale_desk',
    kind: 'plate',
    rawOnly: true,
    w: 1280,
    refs: [C('12-surveillance-room.png'), REF_NEIGHBORS, REF_MAYOR_WAVE],
    prompt: plate(
      'First-person view from the swivel chair of the improvised surveillance room in the reference (no part of the viewer in the frame), turned away from the desk toward the door of the room, at night: ' +
        'the wooden door has just been smashed off its hinges and a crowd of infected villagers (pale grey-green skin, white eyes, torn everyday clothes, some in slippers and aprons) is pouring in through the doorway and over the fallen door, ' +
        'the nearest ones already very close, arms stretched toward the viewer, mouths open. On the left edge, part of the desk with its glowing salvaged monitors and tangled cables, one screen showing only static; a knocked-over mug. ' +
        'Cold blue monitor light on the infected, warm hallway light behind them, dust and splinters in the air. Frightening, crowded, with the dry humour of very ordinary neighbours.',
    ),
  },
  {
    // The shipped plate is this painting with the morning in its garden, made and shipped by tools/shed-dawn.py.
    id: 'plate_finale_shed',
    kind: 'plate',
    w: 1280,
    rawOnly: true,
    refs: ['art/raw/plate_orchard.png', REF_DEVICES, REF_HOMESTEAD],
    prompt: plate(
      'Night, at the bottom of a country garden: the double doors of an old wooden garden shed have just been thrown wide open, seen from outside from a low heroic angle. Inside, lit by one bare hanging bulb and its own two headlights, stands a home-modified ride-on lawn mower (a small red garden tractor): ' +
        'a huge sharpened steel blade, like a snowplough made from mower blades and sheet metal, is bolted across its front; two enormous black guitar amplifier stacks are strapped upright behind the seat with ratchet straps, wired to a row of car batteries with thick orange cables; ' +
        'a battered electric guitar hangs by its strap from the steering wheel. Tools, jerrycans and coils of cable on the shed walls, moths in the headlight beams, mist on the grass outside. Nobody in the picture. Ridiculous and magnificent.',
    ),
  },
  {
    // Scrolled sideways behind the mower, tiled with its own mirror image: both side edges must be plain.
    id: 'plate_finale_run',
    kind: 'plate',
    w: 1280,
    refs: [REF_VILLAGE, REF_MAYOR_WAVE],
    prompt: plate(
      'A side-on view (like a theatre backdrop, the horizon perfectly level, no perspective lines leading into the picture) of a country lane at night along the edge of a French village: ' +
        'in the bottom third a flat band of trampled grass and a dirt track running straight from the left edge to the right edge; behind it a low stone wall, garden fences, apple trees, two half-timbered cottages with dark windows, a leaning street lamp, a burning barricade throwing orange light and sparks; ' +
        'dark forest and a big pale moon behind thin clouds at the top. No people, no infected, no vehicles. The left and right edges of the picture show only plain night sky, hedge and grass, so the picture can be repeated side by side.',
    ),
  },
  {
    id: 'plate_finale_swarmed',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_finale_shed.png', REF_NEIGHBORS, REF_MAYOR_WAVE],
    prompt: plate(
      'Night, in a village lane, seen from a little above: the modified red ride-on lawn mower from the first attached picture (huge blade at the front, two giant black amplifier stacks strapped behind the seat) has stopped, out of petrol, in the middle of an enormous crowd of infected villagers (pale grey-green skin, white eyes, everyday clothes) ' +
        'that closes over it from every side like a wave — dozens and dozens of them, climbing the amplifiers, filling the whole picture to its edges. In the very centre, above the heads, one arm in a mustard-yellow work jacket sleeve still holds an electric guitar up by the neck, triumphant, lit by the mower headlights and a shower of sparks from a toppling amplifier. ' +
        'A trail of flattened infected behind the mower shows the way it came. Orange firelight, big moon. Defeat, but a glorious one.',
    ),
  },
  {
    // The seventh dawn: the quiet village of plate_victory, and then the same picture with everyone in it.
    // An edit, so the two can be dissolved into one another without anything else moving.
    id: 'plate_finale_dawn',
    kind: 'plate',
    w: 1280,
    edit: 'art/raw/plate_victory.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, the same cottage, car, fences, vegetable beds, mown strip and objects lying in the grass, every one in the same position and at the same size, the same golden sunrise light, the same line work and colours, the same canvas size — with only this change: ' +
      'the garden, the mown strip, the vegetable beds, the lane and the hillside beyond the gate are now crowded with infected villagers, about forty of them, standing perfectly still, every one of them turned toward the front door of the cottage, arms hanging, waiting: ' +
      'pale grey-green skin, white eyes, torn everyday autumn clothes — knitted cardigans, aprons, flat caps, slippers, overalls, a dressing gown. Each casts a long morning shadow. Nobody moves and nobody attacks: they simply did not leave at sunrise. ' +
      'The crow is still on the fence post. Unsettling, quiet and absurdly patient.',
  },
  {
    // How it ends after the seventh dawn: the same picture as plate_finale_swarmed, in the morning.
    id: 'plate_finale_swarmed_dawn',
    kind: 'plate',
    w: 1280,
    edit: 'art/raw/plate_finale_swarmed.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, the same mower, amplifier stacks, raised guitar, sparks and crowd, every figure in the same position and at the same size, the same line work, the same canvas size — with only this change: it is early morning instead of night. ' +
      'Remove the moon and the dark night sky: a pale sunrise sky, pink and gold, the low sun breaking between the rooftops at the top left; long golden morning light rakes across the crowd from the left; thin morning mist in the lane behind; the street lamps and the windows are unlit. The mower headlights and the sparks still glow. Nothing else changes.',
  },
  {
    // With one arm there is one hand on the guitar: the one at the top of the neck goes.
    id: 'plate_finale_swarmed_one_arm',
    kind: 'plate',
    w: 1280,
    edit: 'art/raw/plate_finale_swarmed.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, every figure and object in the same position and at the same size, same line work, same colours, same light, same canvas proportions — with only this change: ' +
      'the electric guitar raised above the crowd in the centre is held up by ONE hand only, the hand at the end of the single mustard-yellow sleeve rising from the mower seat. Remove the other hand, the one gripping the top of the guitar neck near the headstock, and its wrist: paint the sparks, the orange glow and the night behind it instead. ' +
      'The mustard-yellow sleeved arm, its hand, the guitar and its strap stay exactly as they are. Nobody and nothing else in the picture changes.',
  },
  {
    // The same, for the morning the seventh dawn ends on.
    id: 'plate_finale_swarmed_dawn_one_arm',
    kind: 'plate',
    w: 1280,
    edit: 'art/raw/plate_finale_swarmed_dawn.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, every figure and object in the same position and at the same size, same line work, same colours, same morning light, same canvas proportions — with only this change: ' +
      'the electric guitar raised above the crowd in the centre is held up by ONE hand only, the hand at the end of the single mustard-yellow sleeve rising from the mower seat. Remove the other hand, the one gripping the top of the guitar neck near the headstock, and its wrist: paint the sparks and the pale morning sky behind it instead. ' +
      'The mustard-yellow sleeved arm, its hand, the guitar and its strap stay exactly as they are. Nobody and nothing else in the picture changes.',
  },
  {
    // The family of the sixth night at the seventh dawn, laid at the edge of plate_finale_dawn when Hugo let the boy through:
    // people again, alive, seen from behind like everybody in that picture. The first reference is their portrait (por_family).
    id: 'finale_family',
    kind: 'sprite',
    h: 300,
    refs: ['art/raw/por_family.png', 'art/raw/plate_finale_dawn.png'],
    prompt:
      'One small full-length group of the three living villagers of the first attached picture, the same family in the same clothes, seen FROM BEHIND and from slightly above, the way the standing villagers are seen in the second attached picture: ' +
      'the lean father on the left in his faded grey wool jumper, the wiry mother on the right in her washed-out blue-grey work shirt with her dark hair tied back, both in the same baggy mustard-ochre canvas work trousers patched at one knee and worn boots, ' +
      'and between them their boy of about six in a brown knitted jumper and the same ochre trousers, each parent holding one of his hands. They stand perfectly still, close together, feet on the ground, whole figures from head to boots. ' +
      'The two adults look away from the viewer, toward the upper right. Only the boy has turned his head to look back over his shoulder at the viewer, calm, so that the single pure white forelock in his tousled ash-brown hair shows. ' +
      'Ordinary healthy living people with healthy skin tones: no wounds, no torn clothes, nothing animal about them. Low golden sunrise light from the upper left. Only these three people, centred, nothing else: no ground, no shadow, no objects. ' +
      `${KEY} ${STYLE}`,
  },
  {
    id: 'finale_mower',
    kind: 'split',
    cols: 2,
    rows: 1,
    // The one-armed rider of this sheet lost the wrong arm (the near one, his right): it is redrawn below.
    names: ['rider', null],
    h: 520,
    refs: ['art/raw/plate_finale_shed.png', 'art/raw/plate_smoke.png'],
    prompt:
      'Game asset sheet: the SAME vehicle and rider drawn TWICE, side by side with a wide empty gap between them, same size, same pose, both seen exactly from the side and facing RIGHT. ' +
      'The vehicle is the modified red ride-on lawn mower of the first attached picture: a huge sharpened steel blade bolted across its front (on the right), two enormous black guitar amplifier stacks strapped upright at the back (on the left), car batteries and orange cables, headlights on. ' +
      'The rider is the scruffy bearded man in the mustard-yellow work jacket of the second attached picture: he stands on the footplates, legs apart, head thrown back, mouth open in a yell, playing a battered electric guitar slung on a strap. ' +
      'LEFT drawing: he has both arms — left hand on the neck of the guitar, right hand strumming. ' +
      'RIGHT drawing: identical in every respect except that his left arm is missing below the shoulder — the empty left jacket sleeve is knotted — and he plays with his right hand alone, hammering the strings on the neck. ' +
      `${KEY} ${STYLE}`,
  },

  {
    // The rider of the sheet above, his left arm gone. Seen from the side facing right, his left arm is
    // the far one, whose hand is on the neck; the near one, his right, keeps strumming.
    id: 'finale_mower_rider_one_arm',
    kind: 'sprite',
    h: 520,
    refs: ['art/raw/finale_mower.png'],
    prompt:
      'Game asset: ONE single drawing, centred, with wide empty margins. Draw again, identically, the LEFT drawing of the attached sheet — the modified red ride-on lawn mower with the huge steel blade at the front (on the right) and the two black amplifier stacks strapped at the back (on the left), and the scruffy bearded man in the mustard-yellow work jacket standing on its footplates, head thrown back, yelling — same mower, same man, same pose, same angle (exactly from the side, facing RIGHT), same proportions, same colours, same line work. ' +
      'Only one change: the man has lost his LEFT arm, which — as he faces right with his chest toward the viewer — is the arm on the FAR side of his body, the one that reaches forward along the guitar neck to the frets. ' +
      'That arm and its hand are gone: nothing holds the guitar neck, which points up and forward, the guitar hanging on its strap. At his far shoulder, partly hidden behind his chest and the guitar neck, only a short empty sleeve tied in a knot. ' +
      'The arm NEARER to the viewer — the one on the LEFT side of the drawing, coming down from the shoulder closest to the amplifiers — keeps its full sleeve, no knot, and its hand strums hard over the strings on the body of the guitar, exactly as in the attached left drawing. ' +
      `${KEY} ${STYLE}`,
  },
  // The song is played on a cycle over the machine rather than on the still rider (tools/finale-strum.py): the mower
  // with the man taken off, then two beats of playing painted key by key over a sheet of the rider alone.
  {
    id: 'finale_mower_bare',
    kind: 'sprite',
    rawOnly: true,
    edit: 'art/raw/finale_strum_plate_ref.png',
    prompt:
      'Edit the attached picture. Remove the man and his electric guitar completely, and change nothing else: the red ride-on mower, its blade, its wheels, the seat, the steering wheel, the amplifier stacks, the straps, the cables and the batteries stay exactly where they are, at exactly the same size, with the same line work and colours. ' +
      'Paint in cleanly what the man and his guitar were hiding: the rest of the seat and its backrest, the steering wheel and its column, the dashboard, the empty footplates and the mudguard, the side of the amplifier stack. Nobody on the machine. ' +
      'Keep the same flat pure magenta (#FF00FF) background everywhere else; add nothing, no ground, no shadow. No text.',
  },
  {
    id: 'finale_rider_alone',
    kind: 'sprite',
    rawOnly: true,
    edit: 'art/raw/finale_strum_plate_ref.png',
    prompt:
      'Edit the attached picture. Keep ONLY the man and his electric guitar, exactly as they are: same place in the picture, same size, same pose, same face, clothes, colours and line work, both boots where they are. ' +
      'Remove everything else — the mower, its blade and wheels, the seat, the steering wheel, the amplifier stacks, the cables and the batteries — and replace it with the same flat pure magenta (#FF00FF) as the background. ' +
      'Where the machine hid a bit of him, paint him in whole. Add nothing, no ground, no shadow. No text.',
  },
  {
    id: 'finale_strum',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/finale_strum_guide.png',
    prompt:
      'Repaint this animation sprite sheet. It holds the same scruffy bearded man in the mustard-yellow work jacket eight times, standing on the footplates of a ride-on mower (not drawn), playing a battered red electric guitar, seen exactly from the side, facing RIGHT. ' +
      'Make the 8 cells 8 consecutive key frames of him playing hard, two beats of a fast rock song, read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. ' +
      'Each row is one beat. His right hand (the one nearer the viewer) strums: in column 1 it crosses the strings downward, in column 2 it is below the strings after the stroke, in column 3 it crosses them upward, in column 4 it is raised above the strings ready for the next stroke. ' +
      'His left hand stays on the neck and presses a different chord in each row: low on the neck in the top row, slid further up the neck toward the body in the bottom row. ' +
      'He headbangs to the beat: in column 1 his head and shoulders drop forward, chin down; in columns 2 and 3 they come back up; in column 4 his head is thrown back, mouth open, yelling, as painted. His knees give a little on each beat. ' +
      'Both boots stay planted exactly where they are in every cell — same place, same size — and the guitar stays on its strap across his body. ' +
      'Same man, same clothes, same colours, same size in every cell, in the same hand-inked style. Keep the 8 figures in their 8 cells on the same flat magenta background; add nothing, no mower, no ground, no shadow, no motion lines. ' +
      STYLE,
  },
  {
    id: 'finale_strum_one_arm',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/finale_strum.png',
    refs: ['art/raw/finale_strum_plate_ref_one_arm.png'],
    prompt:
      'Edit the first attached sprite sheet. Reproduce it EXACTLY — the same eight figures in the same cells, at the same size, in the same poses, with the same strumming hand, head, legs, boots, guitar, line work and colours, on the same flat pure magenta (#FF00FF) background — with only this change. ' +
      'In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder: it is his FARTHER arm, the one reaching forward along the guitar neck to the frets. That arm and its hand disappear completely: nothing holds the neck, the guitar hangs on its strap. ' +
      'At that shoulder, partly hidden behind his chest and the guitar neck, a short empty mustard sleeve is tied in a knot, as on the man of the second attached picture. His other arm, the nearer one, keeps strumming exactly as painted. Paint in cleanly whatever the missing arm used to hide. No blood, no bandage. No text, no frame.',
  },
  // Baked by tools/finale-strum.py: the empty mower, then two rows of cels per rider (two arms, one arm). Never
  // resized here (`w` is a ceiling): src/render/finale-strum.json gives its places in pixels of the bake.
  { id: 'finale_strum_atlas', kind: 'atlas', w: 4096, source: { concept: 'art/raw/finale_strum_atlas.png' } },
  {
    // What comes into the picture at the desk, from its edges.
    id: 'finale_hands',
    kind: 'split',
    cols: 3,
    rows: 1,
    names: ['a', 'b', 'c'],
    cut: 'gaps',
    h: 600,
    refs: ['art/raw/plate_finale_desk.png', REF_NEIGHBORS],
    prompt:
      'Game asset sheet: THREE separate infected arms reaching toward the viewer, standing in a row with wide empty gaps between them, each seen from the eyes of the person they are reaching for, drawn like the infected villagers of the first attached picture: grey-green skin, dark veins, broken dirty nails. From left to right: ' +
      '(1) a man’s forearm and hand in a torn checked shirt sleeve, reaching straight up from a flat bottom edge, fingers spread wide to grab; ' +
      '(2) an old woman’s forearm and hand in a frayed burgundy knitted cardigan sleeve, reaching straight up from a flat bottom edge, the hand hooked like a claw; ' +
      '(3) a forearm and hand in a navy-blue postal uniform sleeve with a brass button, reaching straight up from a flat bottom edge, fingers curling closed as if about to catch hold. ' +
      `Each arm is tall and nearly fills the height of the canvas, and ends at the bottom in a clean straight horizontal cut. ${KEY} ${STYLE}`,
  },
  {
    // Nights 1 to 4: la Factrice is still on her round, so the third arm is anybody's. The same sheet to the
    // pixel, cloth only: brown wool for the navy, a horn button for the brass, the envelope badge gone
    // (tools/finale-hands-early.mjs writes art/raw/finale_hands_early.png). The first two arms ship from the sheet above.
    id: 'finale_hands_early',
    kind: 'split',
    cols: 3,
    rows: 1,
    names: [null, null, 'c'],
    cut: 'gaps',
    h: 600,
    source: { concept: 'art/raw/finale_hands_early.png' },
    prompt: 'The three infected arms exactly as first painted, the third in a worn brown sleeve with a plain dull button and no badge.',
  },

  // ───────────────────────────── Devices (2x2 state sheets) ─────────────────────────────
  {
    id: 'dev_net',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 190,
    refs: [REF_DEVICES],
    prompt: stateSheet('improvised net trap from the top row of the reference ("le filet"): a rope net slung from a wooden frame of two posts and a crossbeam with red-painted feet', [
      'resting — the net coiled and tied to one post',
      'armed — the net hung open and taut between the posts, ready to drop',
      'triggered — the net dropped and spread wide over the ground in front of the frame, with motion lines',
      'broken — crossbeam snapped, net torn and tangled on the ground',
    ]),
  },
  {
    id: 'dev_barrier',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 170,
    refs: [REF_DEVICES],
    prompt: stateSheet('improvised pop-up barrier from the middle row of the reference ("la barrière"): heavy red-and-white striped planks hinged on a low timber base with an orange beacon lamp', [
      'resting — planks folded flat on the base, beacon off',
      'armed — planks half folded and cocked, beacon glowing orange',
      'triggered — planks snapped fully upright into a solid striped wall, beacon flashing, little dust puffs at the base',
      'broken — planks splintered and hanging off the base, beacon cracked',
    ]),
  },
  {
    id: 'dev_horn',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 180,
    refs: [REF_DEVICES],
    prompt: stateSheet('improvised lure from the bottom row of the reference ("le klaxon"): a big brass horn mounted on a rusty shopping trolley, wired to a blue car battery standing beside it', [
      'resting — silent, cable unplugged on the ground',
      'armed — cable connected, a small orange beacon glowing on the trolley handle',
      'triggered — horn blaring and shaking, bold yellow sound-wave marks radiating from it, beacon flashing',
      'broken — trolley tipped over and crushed, horn dented on the ground, cable torn',
    ]),
  },
  {
    id: 'dev_log',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 230,
    refs: [C('04-night-camera-controls.png'), REF_DEVICES],
    prompt: stateSheet('swinging log trap ("le rondin") like the one in the reference camera view: a heavy tree-trunk log hanging on ropes from a sturdy timber A-frame gallows with a hand winch on one leg', [
      'resting — log hanging straight down and still, ropes slack on the winch',
      'armed — log winched far back and held high by a taut rope, ready to swing',
      'triggered — log swinging forward through the bottom of its arc at full speed with bold motion lines and splinters',
      'broken — frame cracked and leaning, one rope snapped, the log lying on the ground',
    ]),
  },
  {
    id: 'dev_spikes',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 130,
    refs: [C('10-return-before-night.png'), REF_DEVICES],
    prompt: stateSheet('pop-up picket contraption ("les pieux") like the hinged wooden frame lying on the ground in the reference: a shallow square timber frame covering one ground tile, with a hinged plank lid, big coil springs and a row of pointed wooden fence pickets folded inside', [
      'resting — lid closed flat, nothing showing',
      'armed — lid closed, a small red flag raised on one corner, coil springs visibly compressed in a gap',
      'triggered — the wooden pickets popped straight up out of the frame at full height like a little fence, lid flung open, motion lines',
      'broken — frame split, pickets snapped and leaning in all directions, a coil spring popped out beside it',
    ]),
  },
  {
    id: 'dev_floodlight',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 230,
    refs: [C('02-night-defense-overview.png'), REF_DEVICES],
    prompt: stateSheet('improvised floodlight ("le projecteur"): an old metal-shade yard lamp strapped to the top of a tall wooden pole with rope, a cable running down to a blue car battery at its foot', [
      'resting — lamp off and dark',
      'armed — lamp off, a small orange standby light glowing on the battery',
      'triggered — lamp switched on: the bulb and the inside of the shade painted solid bright yellow-white, with a few short solid yellow ray strokes around the shade (no translucent glow, no light cone, no haze)',
      'broken — pole snapped in half, lamp shade smashed on the ground, a wisp of smoke',
    ]),
  },
  {
    // Palisades laid corner to corner: the two diagonals of the grid are the screen's horizontal and its depth.
    id: 'fence_diag',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['flat', 'flat_hurt', 'deep', 'deep_hurt'],
    h: 150,
    refs: [REF_PROJECTION, REF_DEVICES],
    prompt:
      'Game asset sheet: a 2x2 grid showing one short segment of rough wooden palisade fence like the ones in the reference ' +
      '(four or five upright mismatched planks lashed with rope between two stout posts), one view per quadrant, each centred in its quadrant with wide empty margins. ' +
      'Top-left: the segment seen face-on, running exactly horizontally from left to right, intact and solid. ' +
      'Top-right: the same face-on horizontal segment, damaged — planks cracked and leaning, a gap opening. ' +
      'Bottom-left: the same segment turned a quarter, seen end-on: it runs straight away from the viewer, from the bottom of the quadrant toward the top, strongly foreshortened, the near post in front and the planks receding behind it, intact. ' +
      'Bottom-right: the same end-on receding segment, damaged — planks cracked and leaning. ' +
      `Seen from above at the same 30 degree camera height in all four. ${ISO} ${KEY} ${STYLE}`,
  },
  {
    id: 'dev_fence',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 150,
    refs: [REF_PROJECTION, REF_DEVICES],
    prompt: stateSheet(
      'short straight segment of rough wooden palisade fence like the ones in the reference (four or five upright mismatched planks lashed with rope between two stout posts), the segment running diagonally from the upper-left to the lower-right',
      [
        'intact and solid',
        'intact, with a sheet of rusty corrugated metal nailed across it',
        'damaged — planks cracked and leaning, a gap opening',
        'destroyed — posts snapped, planks scattered flat on the ground',
      ],
    ),
  },
  {
    id: 'dev_barricade',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['resting', 'armed', 'triggered', 'broken'],
    h: 200,
    refs: [REF_MORNING, REF_DEVICES],
    prompt: stateSheet(
      'door barricade standing upright as a flat panel that faces the lower-left: mismatched planks, a kitchen table top and an old shutter nailed and braced across a doorway, with no wall around it',
      [
        'solid and freshly nailed',
        'solid, reinforced with a sheet of corrugated metal and two steel bars',
        'badly damaged — planks cracked, gaps, claw marks',
        'destroyed — only splintered stumps and debris on the ground',
      ],
    ),
  },

  // ───────────────────────────── Textures, icons, fx ─────────────────────────────
  {
    id: 'tex_ground',
    kind: 'texture',
    cols: 2,
    rows: 2,
    names: ['grass', 'path', 'gravel', 'forest'],
    w: 256,
    refs: YARD_STYLE_REFS,
    prompt:
      'Texture swatch sheet: the square canvas is divided into exactly four equal square quadrants, each completely filled edge to edge with a different flat TOP-DOWN ground texture, no perspective, no objects, no shadows, even lighting, ' +
      'in the same inked and painted style as the ground in the reference. ' +
      'Top-left: earthy olive turf, a few groups of dry ochre blades. Top-right: warm sienna silt with broken ink marks on compressed earth. Bottom-left: muted grey gravel with small faceted slate chips. Bottom-right: dark umber loam, copper leaves and pine needles. Keep broad shapes quiet, with short pen strokes like the shadows under the apple branches. ' +
      STYLE,
  },
  {
    id: 'icons',
    kind: 'split',
    cols: 3,
    rows: 2,
    names: ['wood', 'scrap', 'springs', 'wire', 'battery', 'crate'],
    h: 96,
    refs: [REF_TRUNK],
    prompt:
      'Game inventory icon sheet in the style of the salvaged objects in the reference: a 3x2 grid of six separate chunky icons, one per cell, each centred with wide empty margins, simple and readable at 32 pixels. ' +
      'Top row, left to right: a strapped bundle of wooden planks; a pile of rusty scrap metal with a gear and a bent pipe; two big coil springs. ' +
      'Bottom row, left to right: a roll of wire mesh with a coil of orange cable; a blue car battery with two terminals; an open wooden crate. ' +
      `${KEY} ${STYLE}`,
  },
  {
    id: 'fx',
    kind: 'split',
    cols: 2,
    rows: 2,
    names: ['splat', 'dust', 'burst', 'smoke'],
    h: 160,
    prompt:
      'Game effects sheet: a 2x2 grid of four separate effect sprites, one per quadrant, each centred with wide empty margins. ' +
      'Top-left: a dark green-brown splat stain seen from above. Top-right: a beige dust cloud puff. ' +
      'Bottom-left: a comic impact starburst in pale yellow with wood splinters. Bottom-right: a soft pale grey smoke puff. ' +
      `${KEY} Art style: hand-inked 2D game art with crisp dark outlines and flat painterly colouring. No text, no watermark.`,
  },

  // ───────────────────────────── The credits ─────────────────────────────
  // Where the game comes from: a sofa in a student flat, one summer, three friends. The room and the
  // sofa are two pictures, so the camera can move between them; nothing in either is taken from a
  // photograph, and the three are only ever seen from behind.
  {
    // The photograph the credits end on: the three of them, that summer. A real picture, used as it is
    // (only the phone's frame cut off), shown on the monitor.
    id: 'credits_photo',
    kind: 'plate',
    w: 720,
    source: { concept: 'art/photos/summer-2013.jpg' },
  },
  {
    id: 'plate_credits_flat',
    kind: 'plate',
    w: 1280,
    refs: ['art/raw/plate_title_desk.png', C('12-surveillance-room.png')],
    prompt: plate(
      'The living room of a cheap student flat under the roof of an old stone town house in a small French town, on a warm SUMMER evening around 2013 (summer, not autumn: green leaves, golden dusk). Nobody in the room: no person, no hands, no animal. ' +
        'Seen from standing height at the back of the room, looking toward the far wall. The LOWER THIRD of the picture is empty worn wooden floorboards with a faded rug: leave that whole strip clear, a sofa will be added there later. ' +
        'Beyond it, in the middle distance: a low coffee table made of a pallet, covered with open pizza boxes, beer bottles, mugs, a full ashtray, dice, loose sheets of paper covered in pencil doodles of monsters and house plans, pencils, a laptop. ' +
        'Against the far wall, centre-left: an old bulky cathode-ray television on a wooden crate, switched on, its screen a plain pale blue-white glow lighting the table, with a games console and tangled cables below it. ' +
        'On the RIGHT, a tall open window with shutters folded back: outside, terracotta rooftops at dusk under an orange and pink sky, and far away a steep volcanic rock needle with a tiny stone chapel on its top, and on another rocky hill a tall dark red statue. Swifts in the sky. A thin curtain moves. ' +
        'Around the room, things that will matter one day: a battered electric guitar leaning against a small amplifier, a white plush rabbit on a shelf, an old CB radio set on top of a bookcase full of comics and DVDs, a rusty hand saw hung on a nail as a joke, a baguette sticking out of a paper bag, a string of fairy lights, posters with pictures only, a clothes rack, a bicycle wheel. ' +
        'Warm, messy, happy, lived-in. Light: golden dusk from the window on the right, cold glow from the television on the left.',
    ),
  },
  {
    id: 'credits_sofa',
    kind: 'sprite',
    w: 1180,
    refs: ['art/raw/plate_credits_flat.png', 'art/raw/plate_title_desk.png'],
    // Their hair, the hat, the T-shirts and the arms round the shoulders are those of the photograph
    // the credits end on (art/photos/summer-2013.jpg), described in words: the photograph itself is
    // never sent to the image generator.
    prompt:
      'One single object for a layered illustration: a wide, sagging, worn three-seater sofa seen STRICTLY FROM BEHIND, with three friends in their early twenties sitting on it side by side, close together, also seen strictly from behind. ' +
      'Only the BACK of the sofa is visible (its tall worn fabric backrest, a patched corner, a blanket thrown over one end, its two back feet), and above the backrest only the backs of three heads, necks and shoulders: no face, no profile, nobody turning round. ' +
      'They are ordinary, living, healthy young people on a summer evening in 2013, long before any outbreak — NOT infected: natural healthy skin, no wounds, no sores, no stains, no green or grey skin, clean untorn T-shirts. ' +
      'The one on the LEFT has thick wavy dark-brown hair and a navy-blue T-shirt. The one in the MIDDLE wears a pale straw trilby hat over short brown hair and a black T-shirt, and has BOTH arms spread wide along the top of the backrest and round the shoulders of the other two, one hand resting on each friend’s far shoulder. ' +
      'The one on the RIGHT has short black hair cut very short on the sides and a violet-blue T-shirt. All three have their heads tilted back, looking UP at the ceiling above them, as if watching something rise. Hair drawn as compact shapes with clean outlines, no loose wisps. ' +
      'The sofa is worn and patched but dry and clean: nothing drips from it. ' +
      'Lit for the room in the first attached picture: a warm golden rim of dusk light on the right-hand edges of heads and shoulders, a cold blue-white television glow outlining them from the front, the back of the sofa itself in soft shadow. ' +
      'The sofa spans almost the full width of the canvas, centred, its feet near the bottom edge. Nothing else: no floor, no rug, no table, no wall. ' +
      `${KEY} ${STYLE}`,
  },
];

// ───────────────────────────── Animation poses ─────────────────────────────
// Three poses of a walk cycle (played a → p → b → p) and one action pose (x) per character and per view.
// The runtime falls back to the single turnaround sprite wherever a pose is missing.

export const POSE_NAMES = ['a', 'p', 'b', 'x'];

const WALK = [
  'walk cycle, contact pose: one leg stepping far forward with the heel down, the other leg trailing behind on its toes, arms as on the character sheet.',
  'walk cycle, passing pose: standing tall on one straight leg while the other knee is lifted and swings past under the body, feet close together, arms hanging nearer the body.',
  'walk cycle, opposite contact pose: the legs swapped compared with the top-left pose — the other leg is now forward and the first one trails — and the arms swapped too.',
];
const RUN = [
  'sprint cycle, full stride: front knee driven high, back leg kicked up behind, arms pumping hard.',
  'sprint cycle, airborne: both feet off the ground and gathered under the body, arms close to the chest.',
  'sprint cycle, opposite full stride: the legs and the arms swapped compared with the top-left pose.',
];
const GALLOP = [
  'gallop cycle, fully stretched: forelegs reaching far forward, hind legs stretched out behind, body long and low.',
  'gallop cycle, gathered: all four legs tucked together under the body, back arched.',
  'gallop cycle, landing: forelegs planted on the ground, hindquarters raised and hind legs swinging forward.',
];
const PUSH = [
  'pushing forward, contact pose: one leg stepping far forward, the other trailing behind, whole weight on the machine.',
  'pushing forward, passing pose: upright on one straight leg, the other knee swinging past under the body, feet close together.',
  'pushing forward, opposite contact pose: the legs swapped compared with the top-left pose.',
];

const ANIMATED = [
  {
    base: 'en_shambler',
    h: 200,
    refs: [REF_NEIGHBORS],
    desc: 'the shambling infected villager from the character sheet: torn waistcoat, braces, rolled shirt sleeves, flat cap, pale greenish skin, white eyes. He limps and drags one foot.',
    poses: [...WALK, 'attacking pose: leaning forward with both arms raised high above the head, hands clawed, about to slam down on a door, mouth wide open.'],
  },
  {
    base: 'en_runner',
    h: 200,
    refs: [REF_NEIGHBORS],
    desc: 'the infected racing cyclist on foot from the character sheet: garish lycra, cycling cap, clip shoes, the bent bicycle wheel hooked over one shoulder, pale greenish skin.',
    poses: [...RUN, 'attacking pose: lunging forward off one foot with both arms thrust straight out to grab, mouth wide open.'],
  },
  {
    base: 'en_brute',
    h: 245,
    refs: [REF_NEIGHBORS],
    desc: 'the huge infected village butcher from the character sheet: stained striped apron, rolled sleeves, string of sausages over one shoulder, pale greenish skin. Each step is a heavy stomp.',
    poses: [...WALK, 'attacking pose: both enormous fists raised overhead, about to hammer down, shoulders bunched, roaring.'],
  },
  {
    base: 'en_dog',
    h: 120,
    refs: [REF_ANIMALS],
    desc: 'the infected farm dog from the character sheet: lean brown mutt, patchy fur, leather collar, pale glowing eyes.',
    poses: [...GALLOP, 'attacking pose: leaping bite, forelegs off the ground, jaws wide open, ears flat.'],
  },
  {
    base: 'en_boar',
    h: 155,
    refs: [REF_ANIMALS],
    desc: 'the infected wild boar from the character sheet: massive shoulders, bristling dark fur with bald patches, tusks, pale eyes.',
    poses: [...GALLOP, 'attacking pose: ramming, head lowered almost to the ground and tusks hooking upward, hind legs driving, dirt flying from the hooves.'],
  },
  {
    base: 'en_deer',
    h: 215,
    refs: [REF_ANIMALS],
    desc: 'the infected stag from the character sheet: thin and tall, big antlers with an oak leaf caught on one tine, mossy patches on the flank, pale eyes.',
    poses: [...GALLOP, 'attacking pose: reared up on the hind legs, forelegs striking out, antlers thrown forward.'],
  },
  {
    base: 'boss_mower',
    h: 250,
    refs: [REF_NEIGHBORS],
    desc: 'the infected lawn-mowing neighbour from the character sheet with his rusty red push reel mower: moustache, torn green polo, khaki shorts, striped socks. Man and mower are one unit in every pose, the mower identical each time.',
    poses: [...PUSH, 'revving pose: feet planted wide, leaning back and shaking the mower handle furiously so the reel spins, grass clippings spraying up, head thrown back.'],
  },
  {
    base: 'boss_mechanic',
    h: 265,
    refs: [REF_NEIGHBORS],
    desc: 'the infected breakdown mechanic from the character sheet with his rusty red wheeled engine hoist, an engine block hanging from its chain: grey beard, oil-stained dungarees. Man and hoist are one unit in every pose, the hoist identical each time.',
    poses: [...PUSH, 'wind-up pose: feet planted, hauling the chain back with both hands so the engine block swings far back, ready to ram.'],
  },
  {
    base: 'boss_mail',
    h: 240,
    refs: [REF_NEIGHBORS],
    desc: 'the infected mail carrier from the character sheet: wiry woman, blue postal jacket and cap, leather satchel spilling letters, a parcel in her hands.',
    poses: [...RUN, 'delivery pose: skidding to a halt and thrusting the parcel forward at arm’s length with both hands, letters flying out of the satchel.'],
  },
  {
    base: 'boss_chief',
    h: 260,
    refs: [REF_AUTHORITIES],
    desc: 'the infected police chief from the character sheet: stocky, grey moustache, dark blue uniform and peaked cap, whistle in his teeth, advancing behind a big scratched steel riot shield.',
    poses: [...WALK, 'whistle pose: shield planted on the ground, cheeks puffed blowing the whistle, free arm thrust straight up in a traffic-stop gesture.'],
  },
  {
    base: 'boss_mayor',
    h: 275,
    refs: [REF_AUTHORITIES],
    desc: 'the infected mayor from the character sheet, standing on her small rusty four-wheeled cart behind the wooden lectern with the red ribbon and the car battery: grey swept-back hair, torn burgundy blazer, ceremonial sash, megaphone. Mayor and cart are one unit in every pose, the cart identical each time.',
    poses: [
      'campaigning pose: megaphone lowered at her side, free hand raised high in a stiff wave, fixed smile.',
      'campaigning pose: megaphone lowered, free hand waving low to the other side, body swaying with the cart.',
      'campaigning pose: megaphone lowered, leaning over the lectern and pointing at a voter.',
      'speech pose: megaphone at her mouth, shouting, the other fist raised above her head.',
    ],
  },
];

// Counterviews use each sheet's original cell ordering and runtime scale.
for (const id of ['forest_stands', 'yard_flora', 'yard_scatter']) {
  const front = ART.find(entry => entry.id === id);
  ART.push({
    ...front, id: `${id}_back`, edit: `art/raw/${id}.png`,
    prompt: 'Paint the same individual in every cell from the opposite side, turning the camera half a circle around the vertical axis. ' +
      'Reverse the order of near and far trunks, heads, twigs or stones; preserve species, size and root. Retain the diffuse key light from screen upper left, empty transparent gutters and cell ordering. ' + STYLE,
  });
}

// Paired front / back cels for each motion, with one foot-registered row per character.
ART.push({ id: 'defense_mob_poses', kind: 'atlas', w: 2688, source: { concept: 'art/raw/defense_mob_poses.png' } });
// A lowering pose and three elbow/paw contacts for each crawling species, from both cameras.
ART.push({ id: 'defense_crawl', kind: 'atlas', w: 864, source: { concept: 'art/raw/defense_crawl.png' } });

// Registered reverse-angle paintings. The winch, hinges, nets and lamps are seen from behind.
for (const [type, h] of Object.entries({ fence: 150, flat: 150, deep: 150, spikes: 130, log: 230, net: 190, barrier: 170, horn: 180, floodlight: 230 })) {
  const names = type === 'deep' ? ['resting', 'triggered', 'broken'] : ['resting', 'armed', 'triggered', 'broken'];
  ART.push({ id: `dev_back_${type}`, kind: 'split', cols: names.length, rows: 1, names, h, source: { concept: `art/raw/dev_back_${type}.png` } });
}

// The door and the fences giving way, painted between their state paintings over guides that
// `python tools/defense-breaks.py guides` lays out; the same tool bakes them (`break_<name>`).
const BREAK_SHEET = (cols, rows, kept, paint) =>
  'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ONE continuous movement as ' +
  `${cols * rows} key frames in a grid of ${cols} columns and ${rows} rows, read left to right along the top row, then left to right along the bottom row. ` +
  `${kept} are finished: keep them EXACTLY as they are, same place, same size, every pixel. Paint only the EMPTY cells. ${paint} ` +
  'Every new frame shows the same object as the finished frames, seen from the same angle, at the same size and in the same place in its cell, ' +
  'in the same drawing style, line weight and colours: the same planks, posts, rope lashings and nails. ' +
  'Nothing but the object and its pieces on the flat magenta background: no ground, no grass, no shadow, no motion lines, no dust cloud, no impact star, no text. ' +
  'Do not use magenta or pink anywhere on the object.';
const FENCE_BREAK =
  'The palisade of frame 1 is battered by blows and breaks. Frames 2 and 3: it cracks, a little more in each: planks split along the grain and lean, nails pop, ' +
  'a gap opens, until it is exactly as in frame 4. Frames 5 to 7: it gives way: the planks break loose and topple, the posts snap where they are broken in frame 8, ' +
  'and the pieces fall and land flat in the scattered pile of frame 8, each a little lower than in the frame before. The stumps of the posts stay planted where they stand.';
const BREAKS = [
  ['door_crack', 3, 2, 'Frame 1 (a barricade of planks, a table top and an old shutter nailed across a doorway) and frame 6 (the same barricade badly battered)',
    'The barricade is battered from the viewer\'s side and starts to give way, ending exactly as frame 6. Frames 2 to 5, each a little further along: ' +
    'the boards bow inward under a blow, nails pop out, planks split along the grain where frame 6 shows them cracked, splinters break off, ' +
    'the shutter slats are knocked in and the holes of frame 6 open up. The panel stays standing in the same place with the same outline; only what frame 6 changes, changes.'],
  ['door_strip', 3, 2, 'Frame 1 (a barricade nailed across a doorway, reinforced with a sheet of rusty corrugated metal and two steel bars) and frame 6 (the same barricade battered, the metal gone)',
    'The barricade is battered from the viewer\'s side and stripped of its metal, ending exactly as frame 6. Frame 2: the steel bars bend in under a blow and the sheet buckles. ' +
    'Frame 3: one bar torn loose at one end and swinging down, the sheet peeling away from the planks at a corner. Frame 4: the bars falling away, the sheet hanging by one corner, bent. ' +
    'Frame 5: the metal dropping out of the bottom of the cell, only a part of the sheet still in view; the planks behind it already split as in frame 6. The panel stays standing in the same place.'],
  ['door_fall', 4, 2, 'Frame 1 (a battered barricade nailed across a doorway) and frame 8 (what is left of it: broken stumps and a pile of debris at the foot of the doorway)',
    'The barricade gives way and collapses into the pile of frame 8, the fall spread evenly over frames 2 to 7. Frame 2: the panel caves in at the middle, planks splitting apart. ' +
    'Frame 3: the planks tear away from one another, the shutter comes loose. Frame 4: the upper planks dropping, the table top tipping forward. ' +
    'Frame 5: most pieces in mid-air, halfway down to the ground, the two broken stumps of frame 8 already standing bare. Frame 6: the pieces hitting the ground in a jumble, a little higher and more spread out than in frame 8. ' +
    'Frame 7: the pieces settling, almost as in frame 8. The stumps stay upright where frame 8 has them, and every piece lands in the place it lies in frame 8. Pieces fall; nothing flies out of its cell.'],
  ...['front', 'back', 'flat_front', 'flat_back', 'deep_front', 'deep_back'].map(view => [`fence_${view}`, 4, 2,
    'Frame 1 (a short palisade fence segment), frame 4 (the same segment cracked) and frame 8 (the same segment broken down, its pieces on the ground)',
    // Seen end-on from behind, the first painting kept the far post standing full height until the last frame.
    view === 'deep_back' ? `${FENCE_BREAK} Seen end-on, the segment is a narrow column, one post behind the other: from frame 5 on, the far post and the rails snap ` +
      'and drop, so that in frames 5 to 7 nothing stands taller than in frame 8 apart from pieces falling down; frame 7 is almost frame 8.' : FENCE_BREAK]),
];
for (const [name, cols, rows, kept, paint] of BREAKS) {
  ART.push({ id: `break_${name}`, kind: 'split', rawOnly: true, cols, rows, edit: `art/raw/break_guide_${name}.png`, prompt: BREAK_SHEET(cols, rows, kept, paint) });
}

// The moped's explosion, painted frame by frame between its older flash, fireball and smoke paintings over guides
// that `python tools/moped-blast.py guide fire|smoke` lays out (the smoke sheet starts on the last fire frame).
const BLAST_SHEET = (kept, paint) =>
  'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ONE continuous explosion as 8 key frames in a grid of 4 columns and 2 rows, ' +
  'read left to right along the top row, then left to right along the bottom row. ' +
  `${kept} ${kept.includes(' and ') ? 'are' : 'is'} finished: keep ${kept.includes(' and ') ? 'them' : 'it'} EXACTLY as ${kept.includes(' and ') ? 'they are' : 'it is'}, same place, same size, every pixel. Paint only the EMPTY cells. ${paint} ` +
  'In every frame the explosion rises from the same point on the ground as in the finished frames, near the bottom of its cell, and stays inside its cell. ' +
  'The same loose watercolour painting style, colours and light as the finished frames: soft rounded billows, orange and yellow fire, warm dark grey-brown smoke. ' +
  'Nothing but the explosion, its smoke, sparks and flying debris on the flat magenta background: no ground plane, no scenery, no text. Do not use magenta, pink or violet anywhere in the smoke or the fire.';
ART.push(
  { id: 'blast_fire', kind: 'split', rawOnly: true, cols: 4, rows: 2, edit: 'art/raw/blast_guide_fire.png', prompt: BLAST_SHEET(
    'Frame 1 (the flash of the blast bursting out of the ground) and frame 4 (the fireball at its full size)',
    'Frames 2 and 3: the flash swelling into the fireball, each bigger than the one before, the core yellow-white, orange flames rolling outward and the first dark smoke at the top, until it is as frame 4. ' +
    'Frame 5: the fireball billowing, as big as frame 4, dark smoke rolling over its top. Frame 6: the flames sinking, more smoke than fire, the fire now only in the lower half. ' +
    'Frame 7: mostly thick dark smoke rising, a little orange fire still glowing at its foot and inside it. Frame 8: a column of dark smoke rising from the ground, only embers and one small flame at its foot. ' +
    'Debris and sparks fly outward in frames 2 to 5 and fall back after.') },
  { id: 'blast_smoke', kind: 'split', rawOnly: true, cols: 4, rows: 2, edit: 'art/raw/blast_guide_smoke.png', prompt: BLAST_SHEET(
    'Frame 1 (a column of dark smoke rising from the embers of a blast)',
    'The smoke rises, drifts a little to the right in the wind and thins away, a little further in each frame. Frame 2: the column taller and wider, the flame at its foot gone, a few embers. ' +
    'Frame 3: still taller, its top spreading and leaning to the right, its foot narrowing. Frame 4: risen higher and greyer, its foot lifting off the ground into thin wisps. ' +
    'Frame 5: higher and paler, the column breaking into separate soft puffs. Frame 6: paler grey puffs drifting high in the cell. ' +
    'Frame 7: a few faint pale grey puffs and wisps high in the cell. Frame 8: only two or three faint pale wisps high in the cell, almost gone.') },
);

for (const character of ANIMATED) {
  for (const view of ['front', 'back']) {
    ART.push({
      id: `anim_${character.base}_${view}`,
      kind: 'poses',
      base: `${character.base}_${view}`,
      sheet: `art/raw/${character.base}.png`,
      cols: 2,
      rows: 2,
      names: POSE_NAMES,
      h: character.h,
      refs: character.refs,
      prompt: poseSheet(view, character.desc, character.poses),
    });
  }
}

// ───────────────────────────── Gait keys ─────────────────────────────
// A whole locomotion cycle per character and per view, painted in one picture so the line, the scale and the
// colours agree from one key to the next: eight keys for the bipeds, six for the gallops. They are not runtime
// assets: tools/gait-inbetween.py keys and registers them under art/cels/gait and draws the in-betweens, and
// tools/mob-gaits.mjs lays the atlas out. A character without keys keeps its three-pose bake.
// Legs are named by where they are in the picture (nearer the viewer, farther), which a painter cannot get
// the wrong way round the way "left" and "right" can.
const stepKeys = (lead, trail) => [
  `contact: the leg ${lead} the viewer stepping far forward with its heel just touching down, the leg ${trail} the viewer trailing behind on its toes; the arms swing opposite to the legs.`,
  `weight-down: the leg ${lead} the viewer now flat on the ground and taking the whole weight with its knee bent, the body at its lowest, the other foot peeling off the ground behind.`,
  `passing: standing tall on the straight leg ${lead} the viewer, while the other knee swings past under the body with its foot lifted, the two feet close together, arms near the body.`,
  `push-off: risen onto the ball of the foot ${lead} the viewer, the body at its highest and tipping forward, the other leg reaching forward knee first, its foot not yet landed.`,
];
const sprintKeys = (lead, trail) => [
  `foot strike: the foot ${lead} the viewer landing under the body with its knee bent, the leg ${trail} the viewer folded up behind with its heel near the buttock, arms pumping hard opposite to the legs.`,
  `drive: the leg ${lead} the viewer pushing off, stretched out straight behind on its toes, the other knee driven high in front.`,
  `flight: both feet off the ground, legs split wide, the leg ${trail} the viewer reaching forward and the other trailing behind, body leaning forward.`,
  `gathering: still off the ground and about to land, the leg ${trail} the viewer stretching down under the body, the other heel tucked up behind.`,
];
// What comes between two keys of a sprint, which are a whole stride apart: too far for a flow to follow, so
// these are painted as well, from the key sheet (`gait_<character>_<view>_mid`).
const sprintMids = (lead, trail) => [
  `mid-stance: the foot ${lead} the viewer flat on the ground directly under the hips, its leg straightening, while the knee ${trail} the viewer swings forward past it with the shin hanging down, the two knees side by side.`,
  `take-off: the toes of the foot ${lead} the viewer just leaving the ground behind the body, that leg at full stretch, the other knee at its highest with the shin starting to swing forward, the body rising.`,
  `late flight: both feet off the ground, the leg ${trail} the viewer in front and swinging down toward the ground with its knee still a little bent, the other leg behind folding up, its heel rising.`,
  `touch-down: the foot ${trail} the viewer just touching the ground a little ahead of the body, its knee almost straight, the other leg folded behind with the heel up, about to swing forward.`,
];
const GAIT_MIDS = { run: [...sprintMids('nearer', 'farther from'), ...sprintMids('farther from', 'nearer')] };
const GAIT_KEYS = {
  // La Maire does not walk: she campaigns from her rolling cart, and her cycle is that gesture going round.
  campaign: [
    'the free hand waving low out to the side at hip height, palm up, the body swaying a little with the cart, fixed smile.',
    'the free arm rising, the hand at shoulder height, the chin lifting.',
    'the free hand raised high above the head in a stiff wave, chin up, chest out.',
    'the free arm coming back down, elbow bent, the hand at shoulder height, the torso beginning to turn toward the lectern.',
    'the free hand waving low out to the side again, the body swaying the other way.',
    'the free hand set on the top edge of the lectern, the torso beginning to lean forward over it.',
    'leaning far over the lectern and pointing straight at a voter with the free arm stretched out, eyes wide.',
    'straightening back up, the pointing arm drawing back and opening outward toward the low wave.',
  ],
  walk: [...stepKeys('nearer', 'farther from'), ...stepKeys('farther from', 'nearer')],
  run: [...sprintKeys('nearer', 'farther from'), ...sprintKeys('farther from', 'nearer')],
  gallop: [
    'stretched flight: all four feet off the ground, forelegs reaching far forward, hind legs stretched out behind, body long and low.',
    'forelegs landing: the forefeet touching down one just behind the other, hind legs still stretched back, head dipping.',
    'on the forelegs: both forelegs planted and raking back under the chest, the hindquarters rising, hind legs swinging forward under the belly.',
    'gathered: all four legs tucked together under the body, back strongly arched, forefeet just leaving the ground.',
    'hind legs landing: both hind feet planted far forward under the belly, back still arched, forelegs lifting and folding.',
    'launch: hind legs driving back and straightening, chest rising, forelegs starting to reach forward again.',
  ],
};
const gaitSheet = (view, desc, kind) => {
  const keys = GAIT_KEYS[kind];
  const cols = keys.length / 2;
  const motion = { walk: 'walk', run: 'sprint', gallop: 'gallop', campaign: 'campaigning-gesture' }[kind];
  const still = kind !== 'campaign' ? '' :
    `She stands on her cart in every frame, both shoes on the same two spots of its floor; the megaphone stays lowered at her side in the same hand as in the existing sheet, in all eight frames, and only her other arm, her torso and her head move. ` +
    `The megaphone is in plain sight in every one of the eight frames, hanging at arm's length on the same side of the picture as in frame 1: she never puts it down, never hides it behind the lectern and never changes hands. Every gesture, the pointing included, is made with her OTHER arm. The cart, its four wheels, the lectern, the ribbon, the battery and the handle are identical and in the same place in every cell. No sound marks, no motion lines. `;
  return `Animation sprite sheet for a game: ONE complete ${motion} cycle of the SAME character as ${keys.length} consecutive key frames, laid out as a grid of ${cols} columns and 2 rows, ` +
    `read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ` +
    `The first attached image is the existing sprite sheet of this character: reproduce exactly that character — same face, hair, clothes, colours, props, proportions and line weight — in every frame. ` +
    `All ${keys.length} figures are ${POSE_VIEW[view]}, drawn at exactly the same scale, the head at the same height in its cell and the feet on the same baseline in its cell, so that only the limbs and the weight change from one frame to the next. ` +
    `Each frame differs clearly from the one before it, and the frames progress in order. ${still}Character: ${desc} ` +
    keys.map((key, i) => `Frame ${i + 1} (row ${i < cols ? 1 : 2}, column ${i % cols + 1}): ${key}`).join(' ') +
    ` ${ISO} ${KEY} ${STYLE}`;
};
export const GAITS = { en_shambler: 'walk', en_runner: 'run', en_brute: 'walk', en_dog: 'gallop', en_boar: 'gallop', en_deer: 'gallop', boss_mechanic: 'walk', boss_mail: 'run', boss_chief: 'walk', boss_mayor: 'campaign' };
for (const character of ANIMATED) {
  const kind = GAITS[character.base];
  if (!kind) continue;
  for (const view of ['front', 'back']) {
    ART.push({
      id: `gait_${character.base}_${view}`,
      kind: 'split',
      rawOnly: true,
      base: `${character.base}_${view}`,
      sheet: `art/raw/anim_${character.base}_${view}.png`,
      cols: GAIT_KEYS[kind].length / 2,
      rows: 2,
      refs: character.refs,
      prompt: gaitSheet(view, character.desc, kind),
    });
    const mids = GAIT_MIDS[kind];
    if (!mids) continue;
    const cols = mids.length / 2;
    ART.push({
      id: `gait_${character.base}_${view}_mid`,
      kind: 'split',
      rawOnly: true,
      base: `${character.base}_${view}`,
      // The key sheet itself is the reference: the new frames are drawn between its figures.
      sheet: `art/raw/gait_${character.base}_${view}.png`,
      cols,
      rows: 2,
      refs: character.refs,
      prompt:
        `Animation sprite sheet for a game. The first attached image is the sheet of the ${mids.length} key frames of this character's sprint cycle, read left to right along its top row, then left to right along its bottom row. ` +
        `Draw the ${mids.length} IN-BETWEEN frames of that same cycle, in the same layout (a grid of ${cols} columns and 2 rows, one figure per cell, centred in its cell with wide empty margins, no figure crossing into a neighbouring cell): ` +
        `in-between N shows the moment halfway between key N and key N+1 of the attached sheet, and the last one the moment halfway between its last key and its first. ` +
        `Reproduce exactly the character of the attached sheet — same face, hair, clothes, colours, props, proportions, line weight — ${POSE_VIEW[view]}, at exactly the same scale and the same place in the cell as in the attached sheet. ` +
        `Only the legs, the arms and the height of the body differ from the neighbouring keys; the head, the torso and what the character carries are drawn as in the keys. Do not copy a key frame: every in-between is a new drawing. Character: ${character.desc} ` +
        mids.map((key, i) => `In-between ${i + 1} (row ${i < cols ? 1 : 2}, column ${i % cols + 1}), between key ${i + 1} and key ${(i + 1) % mids.length + 1}: ${key}`).join(' ') +
        ` ${ISO} ${KEY} ${STYLE}`,
    });
    // The same in-betweens one picture at a time, each painted from its own two keys alone (the pair pictures
    // come from `python tools/gait-inbetween.py <type> --pairs`): shown only where it is going from and to, the
    // painter draws the moment between instead of repeating a key. The baker prefers these when all are there.
    for (const [i, key] of mids.entries()) {
      ART.push({
        id: `gait_${character.base}_${view}_mid${i + 1}`,
        kind: 'sprite',
        rawOnly: true,
        sheet: `art/refs/gait-pairs/${character.base}_${view}_${i + 1}.png`,
        refs: [],
        prompt:
          `One animation frame for a game sprite. The attached image shows two consecutive key frames of the SAME character's sprint: the EARLIER one on the left, the LATER one on the right. ` +
          `Draw exactly ONE figure: the in-between frame at the moment halfway in time between them. Every part of the body is halfway along its path from the left pose to the right pose: ` +
          `each foot, each knee, each hand and each elbow sits midway between where it is on the left and where it is on the right, and the body is at the height halfway between the two. ` +
          `It must be a new pose, visibly different from both: do not redraw the left figure and do not redraw the right figure. For guidance, the moment is: ${key} ` +
          `Same character exactly — same face, hair, clothes, colours, what is carried, proportions, line weight — seen from the same angle and drawn at the same size as each of the two figures in the attached image. ` +
          `One single figure, whole, centred, with wide empty margins. ${KEY} ${STYLE}`,
      });
    }
  }
}

// La Maire's front sheet came out with a third arm on its pointing key: that one frame is retouched, the seven
// others kept as they are. The baker reads the retouch when it is there.
ART.push({
  id: 'gait_boss_mayor_front_retouch',
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  edit: 'art/raw/gait_boss_mayor_front.png',
  prompt:
    'Retouch ONE figure of this sprite sheet and leave the seven others exactly as they are, pixel for pixel, in the same places. ' +
    'In the bottom row, third column, the woman leaning over the lectern and pointing has three arms. Redraw that figure so she has exactly two: ' +
    'one arm hangs at her side holding the megaphone lowered, as in the other frames, and her other arm is stretched out over the lectern, pointing with the index finger. ' +
    'No hand rests on the lectern in that frame. Same woman, same cart, same lectern, same size, same position in the cell, same flat magenta background.',
});

// The Mower walks and charges behind his reel mower, which never leaves his hands: two cycles per view, eight keys
// each (`gait_boss_mower_<view>`, `gait_boss_mower_charge_<view>`), baked by tools/mower-walk.py into his own atlas.
// Painted from a blank sheet, the shoe he stands on stays where it was beside the mower from one key to the next, so
// it travels with him and slides. These are repaints instead: `python tools/mower-walk.py refs` lays every other cel
// of his older cycles (one painting with its legs bent along authored boot tracks) on a sheet
// (art/raw/gait_ref_boss_mower[_charge]_<view>.png), and the painter redraws the legs over it, shoes kept in place.
// The brief names no pose frame by frame: told which leg stands where, the painter plants the other one where the
// two shoes pass close together, and the planted boot jumps from one shoe to the other.
const mowerRepaint = (charge) =>
  `Repaint this animation sprite sheet. It holds 8 consecutive frames of ONE ${charge ? 'charging' : 'walking'} cycle of the same infected man pushing his rusty red push reel lawn mower, ` +
  `read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. ` +
  `The frames were made by cutting one painting apart and bending its legs, so the legs look stiff, warped, too thin in places and badly joined at the knee and the hip. ` +
  `Redraw the LEGS of all 8 figures as properly drawn legs in the same hand-inked style: thighs coming out of the torn khaki shorts, real knees, calves, ` +
  `white socks with green stripes and brown shoes, with the weight and the bend of a real ${charge ? 'running stride, the leg behind driving off nearly straight and the other knee thrust forward' : 'walking stride'}: ` +
  `a shoe on the ground carries the weight with its knee over it, a lifted shoe swings forward with its knee bent. ` +
  `Keep everything else exactly as it is, in the same place and at the same size in every frame: the mower and its wheels, the handlebar, both gloved hands gripping it, the arms, the torso, the head. ` +
  `Above all keep each SHOE exactly where it is in its frame — same position, same size, same direction — and in particular the shoes standing on the ground, which must not move at all: ` +
  `only what lies between the shorts and the shoes is redrawn. Keep the 8 figures in their 8 cells on the same flat magenta background; add nothing, no ground, no shadow, no motion lines. ` +
  STYLE;
for (const view of ['front', 'back']) {
  for (const charge of [false, true]) {
    const name = `boss_mower${charge ? '_charge' : ''}_${view}`;
    ART.push({
      id: `gait_${name}`,
      kind: 'split',
      rawOnly: true,
      cols: 4,
      rows: 2,
      edit: `art/raw/gait_ref_${name}.png`,
      prompt: mowerRepaint(charge),
    });
  }
}

// What the three who lay hands on a board do there, key by key: the blow from the ready stance to the slam, the
// weight leaned in, the hands coming off. Painted like a gait, on planted feet, and baked the same way.
const STRIKE_KEYS = [
  'ready: standing square to the obstacle, knees a little bent, both hands half raised in front of the chest.',
  'wind-up: rocking back onto the heels, both arms drawn up and back past the shoulders, chest open, mouth opening.',
  'peak: stretched tall, both arms raised high above the head, hands clawed, mouth wide open — the attacking pose of the existing sheet.',
  'swing: both arms sweeping forward and down, already at shoulder height, the body pitching forward from the hips.',
  'contact: both hands slammed flat against an invisible upright board just in front of the body at chest height, arms almost straight, head down between the shoulders.',
  'press: elbows bent, the whole weight and one shoulder leaning into the invisible board, face close to the hands, the rear heel lifting.',
  'pull back: the hands coming off the board with hooked fingers, arms half bent, the body rocking back onto the heels.',
  'recover: nearly upright again, arms lowering toward the ready stance.',
];
export const STRIKES = ['en_shambler', 'en_runner', 'en_brute'];
for (const character of ANIMATED) {
  if (!STRIKES.includes(character.base)) continue;
  for (const view of ['front', 'back']) {
    ART.push({
      id: `strike_${character.base}_${view}`,
      kind: 'split',
      rawOnly: true,
      base: `${character.base}_${view}`,
      sheet: `art/raw/anim_${character.base}_${view}.png`,
      cols: 4,
      rows: 2,
      refs: character.refs,
      prompt:
        `Animation sprite sheet for a game: ONE blow of the SAME character against a barricade as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ` +
        `read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ` +
        `The first attached image is the existing sprite sheet of this character: reproduce exactly that character — same face, hair, clothes, colours, props, proportions and line weight — in every frame. ` +
        `All 8 figures are ${POSE_VIEW[view]}, drawn at exactly the same scale. The two feet stay planted on the same two spots of the ground in all eight frames, on the same baseline in every cell: only the bend of the legs, the torso, the head and the arms change. ` +
        `The obstacle is NOT drawn: no board, no door, no plank, no impact lines, no dust. Character: ${character.desc} ` +
        STRIKE_KEYS.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
        ` ${ISO} ${KEY} ${STYLE}`,
    });
  }
}

// The animals' lunge at an obstacle, on planted hind feet: what each drives into it changes, the eight moments do not.
const LUNGES = {
  en_dog: ['jaws wide open', 'its jaws clamped on an invisible plank held at the height of its own shoulders', 'the head wrenched to one side, still biting, ears flat'],
  en_boar: ['head lowered, tusks forward', 'its snout and tusks driven against an invisible upright board', 'the head heaving upward against the board, tusks hooking'],
  en_deer: ['head lowered, antlers pointing forward', 'its antlers driven against an invisible upright board, neck arched', 'the neck twisting, antlers levering against the board'],
};
const lungeKeys = ([armed, contact, worry]) => [
  'ready: standing on all four feet, head low, weight even.',
  'gather: haunches sinking, the weight rocking back onto the hind legs, front feet still on the ground, head drawn back.',
  `coil: the lowest crouch, hind legs fully bent, front feet just leaving the ground, ${armed}.`,
  `spring: the body stretching forward and up from the hind legs, both front feet off the ground and reaching forward, ${armed}.`,
  `contact: fully stretched forward, ${contact}, front feet in the air — the attacking pose of the existing sheet.`,
  `worry: the same hold, ${worry}, the hind legs digging in.`,
  'release: letting go, the body dropping back, front feet coming down toward the ground.',
  'recover: all four feet down again, nearly the ready stance.',
];
for (const character of ANIMATED) {
  if (!LUNGES[character.base]) continue;
  for (const view of ['front', 'back']) {
    ART.push({
      id: `strike_${character.base}_${view}`,
      kind: 'split',
      rawOnly: true,
      base: `${character.base}_${view}`,
      sheet: `art/raw/anim_${character.base}_${view}.png`,
      cols: 4,
      rows: 2,
      refs: character.refs,
      prompt:
        `Animation sprite sheet for a game: ONE lunge of the SAME animal at a barricade as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ` +
        `read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One animal per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ` +
        `The first attached image is the existing sprite sheet of this animal: reproduce exactly that animal — same head, coat, colours, markings, proportions and line weight — in every frame. ` +
        `All 8 figures are ${POSE_VIEW[view]}, drawn at exactly the same scale. The two hind feet stay planted on the same two spots of the ground in all eight frames, on the same baseline in every cell. ` +
        `The obstacle is NOT drawn: no board, no door, no plank, no impact lines, no dust, no saliva. Character: ${character.desc} ` +
        lungeKeys(LUNGES[character.base]).map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
        ` ${ISO} ${KEY} ${STYLE}`,
    });
  }
}

// How the common infected go down, key by key, from the older `hit` painting to the older `dead` one. The sheet is
// painted from a strip of those paintings (and the older `fall` between them), which tools/mob-falls.py cuts from
// the pose atlas into art/raw/fall_ref_<character>_<view>.png; the same tool bakes the keys into mob_fall_<type>.
const FALL_KEYS = {
  biped: [
    'struck: the FIRST pose of the attached strip, as it is: jolted by the blow, head snapped back, arms flung out.',
    'reel: staggering half a step back from the blow, the torso twisting, one arm swinging loose, the knees starting to soften.',
    'buckle: the knees giving way, the body sagging straight down, the head lolling forward, the arms hanging limp.',
    'drop: falling onto both knees, the torso pitching forward, the hands coming forward toward the ground.',
    'catch: the MIDDLE pose of the attached strip: on knees and hands, the body pitched forward toward the ground.',
    'collapse: the arms folding under the weight, the chest and the face meeting the ground, the hips still raised.',
    'impact: flat on the ground, the legs sliding out straight behind, one hand and one boot still lifted off the ground by the impact.',
    'rest: the LAST pose of the attached strip, exactly as it is: lying still face down on the ground.',
  ],
  animal: [
    'struck: the FIRST pose of the attached strip, as it is: reared up by the blow, head thrown back, forelegs off the ground.',
    'twist: coming down from the rear, the body twisting sideways, the forelegs dropping, the head swinging down.',
    'stagger: all four feet back on the ground but splayed, the legs buckling, the head hanging low.',
    'sink: the hindquarters sinking and the forelegs folding, the chest dropping toward the ground.',
    'drop: the MIDDLE pose of the attached strip: the chest and the belly going down onto the ground, the legs folding.',
    'roll: tipping over toward the final pose, the legs swinging out.',
    'impact: hitting the ground, the legs still stiff and lifted a little off the ground, the head bouncing.',
    'rest: the LAST pose of the attached strip, exactly as it is: lying still on the ground.',
  ],
};
// What a boss's machine or prop does while the body goes down, so that the last frame lands on the older resting
// painting, where it lies apart from him; and, by view, a prop that the first sheet painted in the wrong place.
const FALL_NOTES = {
  boss_mower: 'His mower is no longer pushed in this fall: he lets go of its handle at the blow, and the mower stays upright on its wheels until his falling body knocks it over: it ends tipped flat on the ground in front of him, exactly as in the last pose of the strip. It is the same rusty red reel mower, same size and shape, in every frame; only the man falls.',
  boss_mechanic: 'His engine hoist goes down with him: it stands upright at the blow, rocks under the swinging engine block, then tips over and crashes onto its side, ending exactly where and how it lies in the last pose of the strip. It is the same hoist, chain and engine block, same size and shape, in every frame.',
  boss_mayor: 'She topples off her cart: the cart and its lectern rock under her, then tip over and come to rest exactly as they lie in the last pose of the strip. It is the same cart, lectern, ribbon and battery, same size and shape, in every frame, and the megaphone falls from her hand.',
  boss_chief: 'He lets go of his riot shield at the blow: it tips and falls flat to the ground beside him, ending where it lies in the last pose of the strip; the same shield, same size, in every frame.',
  boss_mail: 'The parcel flies from her hands and drops to the ground where it lies in the last pose of the strip; the satchel stays on her.',
  boss_mayor_back: 'She is NEVER on the cart in this fall: it stays upright on its four wheels on the LEFT of the picture until she falls, then tips over in front of her hips as in the last pose of the strip. In frame 1 she stands on the ground to the RIGHT of the cart, one arm flung up, the megaphone in the other hand, exactly as in the first pose of the strip. She staggers, her knees give way and she falls forward, away from the viewer and a little to the right, so that from frame 6 she lies face down on the ground BEYOND the cart, the tipped cart between her and the viewer, her feet at the left, her head at the right, the megaphone dropped on the ground at the right; frames 7 and 8 are exactly the last pose of the strip.',
  en_runner_back: 'The bent bicycle wheel stays exactly where the strip has it: in frames 1 to 4 it hangs from the shoulder at the left side of his body, large and upright, as in the first pose; as he goes down it swings onto his back, and in frames 7 and 8 it lies flat across his back and hips as in the last pose.',
};
export const FALLS = ['en_shambler', 'en_runner', 'en_brute', 'en_dog', 'en_boar', 'en_deer', 'boss_mower', 'boss_mechanic', 'boss_mail', 'boss_chief', 'boss_mayor'];
for (const character of ANIMATED) {
  if (!FALLS.includes(character.base)) continue;
  const keys = FALL_KEYS[LUNGES[character.base] ? 'animal' : 'biped'];
  // A boss's pushed machine is one unit with him while he walks; in his fall it is not.
  const desc = character.desc.replace(/ \w+ and \w+ are one unit in every pose[^.]*\./, '');
  for (const view of ['front', 'back']) {
    const note = [FALL_NOTES[character.base], FALL_NOTES[`${character.base}_${view}`]].filter(Boolean).join(' ');
    ART.push({
      id: `fall_${character.base}_${view}`,
      kind: 'split',
      rawOnly: true,
      base: `${character.base}_${view}`,
      sheet: `art/raw/fall_ref_${character.base}_${view}.png`,
      cols: 4,
      rows: 2,
      refs: [`art/raw/anim_${character.base}_${view}.png`, ...character.refs],
      prompt:
        `Animation sprite sheet for a game: ONE fall of the SAME ${LUNGES[character.base] ? 'animal' : 'character'}, struck down, as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ` +
        `read left to right along the top row, then left to right along the bottom row. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ` +
        `The first attached image is a strip of three existing frames of this very fall, on magenta: the first pose, a middle pose and the last pose. Reproduce exactly that ${LUNGES[character.base] ? 'animal' : 'character'} — ` +
        `same ${LUNGES[character.base] ? 'head, coat, markings' : 'face, clothes, props'}, colours, proportions and line weight — in every frame, at the scale of that strip. ` +
        `Frame 1 repeats the first pose of the strip, frame 5 is close to its middle pose and frame 8 repeats its last pose, each facing the same way as in the strip; ` +
        `the frames between them go from one to the next in small, even steps, so the body visibly goes down through each of them. ` +
        `All 8 figures are ${POSE_VIEW[view]}. The ground is the same in every cell: the lowest point of every figure on the same baseline. ` +
        `Nothing but the figure: no ground, no dust, no blood pool, no motion lines, no impact marks. Character: ${desc} ${note ? note + ' ' : ''}` +
        keys.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
        ` ${ISO} ${KEY} ${STYLE}`,
    });
  }
}
// Where a boss's sheet ended on a resting pose of its own, its last keys are repainted over an edit of that sheet
// (art/raw/fall_edit_*, written by `python tools/mob-falls.py ends`): frames 1 to 4 kept, the older resting painting
// itself in frame 8, frames 5 to 7 empty. Each brief says how frame 4 becomes frame 8.
const FALL_ENDS = {
  boss_mower_front: {
    last: 'he lies face down with his head at the LEFT and his boots at the upper RIGHT, and his red reel mower lies tipped over flat on the ground in front of him (nearer the viewer), below his chest and legs, its roller at the left near his hand and its handle flat on the ground pointing to the right',
    path: 'In frame 4 he kneels to the right of his mower, which stands upright at the left. In frame 5 he pitches forward to the left, his shoulder knocking the mower, which starts to tip over toward the viewer; in frame 6 he lands on his chest, head at the left, while the mower falls onto its side and swings round in front of him; in frame 7 he lies almost as in frame 8, the mower lying flat in front of him almost where it lies in frame 8.',
  },
  boss_mower_back: {
    last: 'he lies face down, his boots at the lower LEFT nearest the viewer, his head at the upper RIGHT, and his red reel mower lies tipped over flat on the ground in front of him (nearer the viewer), by his hips and knees, its roller at the left and its handle flat on the ground pointing to the right',
    path: 'In frame 4 he kneels to the left of his mower, which stands upright at the right. In frame 5 he pitches forward away from the viewer, his hip knocking the mower, which starts to tip over toward the viewer; in frame 6 he lands on his chest, boots at the lower left and head at the upper right, while the mower falls onto its side in front of him; in frame 7 he lies almost as in frame 8, the mower lying flat in front of him almost where it lies in frame 8.',
  },
  boss_mechanic_front: {
    last: 'he lies face down diagonally, his head at the lower RIGHT nearest the viewer and his boots at the upper LEFT, and his red engine hoist has fallen flat on the ground under and behind him: its red frame lies flat beneath his legs on the left, its boom flat on the ground pointing left, the engine block and its chain lying on the ground at the far left',
    path: 'In frame 4 he kneels to the right of his hoist, which stands upright at the left with the engine block hanging from it. In frame 5 the hoist tips over away from him to the left as he pitches forward onto it; in frame 6 the hoist crashes flat on the ground, the engine block dropping at its left end, and he falls across its frame, head toward the lower right; in frame 7 he lies almost as in frame 8, across the flat hoist.',
  },
  boss_mechanic_back: {
    last: 'he lies face down, his boots at the lower LEFT nearest the viewer and his head at the upper RIGHT, and his red engine hoist lies flat on the ground in front of him (nearer the viewer), its red frame flat across in front of his legs and hips, the engine block and its chain on the ground at the right end of the frame',
    path: 'In frame 4 he kneels to the left of his hoist, which stands upright at the right with the engine block hanging from it. In frame 5 the hoist tips over toward the viewer while he pitches forward away from the viewer; in frame 6 the hoist crashes flat on the ground in front of him, the engine block dropping at its right end, and he lands on his chest, boots at the lower left and head at the upper right; in frame 7 he lies almost as in frame 8, the flat hoist in front of him.',
  },
  boss_mayor_back: {
    last: 'she lies face down, her feet at the lower LEFT nearest the viewer and her head at the upper RIGHT, one arm reaching forward, and her small cart has tipped over and lies on the ground in front of her hips (nearer the viewer), at the right, the lectern box on it and the handle toward the lower left; the megaphone lies on the ground at the right by her shoulder',
    path: 'In frame 4 she kneels to the RIGHT of her cart, which stands upright at the left. The cart goes over SLOWLY, a little more in each frame, never in one jump, and she is NEVER to the left of it: in frame 5 she pitches forward away from the viewer toward the upper right, one hand dragging the cart by its handle, and the cart leans over toward the viewer by about a quarter turn, its two far wheels lifting off the ground; in frame 6 she is down on her knees and chest, and the cart, leaning by about half a turn, is falling onto its side in front of her knees; in frame 7 she lies almost as in frame 8 and the cart has just come down on its side in front of her hips, almost where it lies in frame 8.',
  },
};
// Where reaching the older resting painting still swung the machine across the body (the Mayor's cart from behind),
// the fall settles where it is going instead: its last two keys, emptied by `python tools/mob-falls.py settles`, are
// repainted to finish the movement under way, and `python tools/mob-falls.py rest` makes the last of them the
// resting painting. The FALL_ENDS brief of such a sheet painted its first six keys and is kept for them.
const FALL_SETTLES = {
  boss_mayor_back: 'Frames 1 to 6 are finished: keep them EXACTLY as they are. In frame 6 she lies stretched out on the ground toward the lower right, her small cart leaning over half-way at her LEFT, where it has stood since frame 1, the megaphone dropped on the ground by her right hand. ' +
    'Paint the two EMPTY cells, frames 7 and 8 (row 2, columns 3 and 4), to finish that very movement and nothing else: in frame 7 the cart comes down on its side on the ground where it is, at her LEFT, its wheels toward the viewer, its lectern box spilling a little; she lies a little flatter. ' +
    'Frame 8 is the same as frame 7, at rest: she lies still, face down, in the same place and at the same angle as in frame 7, the cart on its side at her LEFT where it fell, the megaphone on the ground exactly where it dropped in frame 6. ' +
    'Her hair, her red coat and her yellow-and-white sash stay exactly as in frames 1 to 6. The cart NEVER moves to her right and nothing is added.',
  boss_mechanic_back: 'Frames 1 to 6 are finished: keep them EXACTLY as they are. In frame 6 he lies face down, stretched toward the upper right, both arms spread, the red frame of his engine hoist flat on the ground in front of his knees and the engine block on the ground at its right end with its one chain. ' +
    'Paint the two EMPTY cells, frames 7 and 8 (row 2, columns 3 and 4), to finish that very movement and nothing else: in frame 7 he sinks a little flatter, his spread arms resting on the ground; in frame 8 he lies still, the same as frame 7, at rest. ' +
    'The hoist frame, the engine block and its single chain stay exactly where they are in frame 6. His curly hair, his overalls with their crossed straps, the red rag at his hip and his bare arms stay as in frame 6. ' +
    'There is NO other chain: nothing lies by his left arm, which stays a bare arm on the ground as in frame 6. Nothing is added.',
};
for (const [base, settle] of Object.entries(FALL_SETTLES)) {
  ART.push({
    id: `fall_end_${base}`,
    kind: 'split',
    rawOnly: true,
    edit: `art/raw/fall_edit_${base}.png`,
    cols: 4,
    rows: 2,
    prompt:
      'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ONE fall of the same character, struck down, as 8 key frames in a grid of 4 columns and 2 rows, ' +
      `read left to right along the top row, then left to right along the bottom row. ${settle} ` +
      'Same character, same cart, same palette, line weight and size as in frame 6. One figure per cell, centred in its own cell with wide empty margins, its lowest point on the same baseline as in the other cells of its row. ' +
      `Nothing but the figure on the flat magenta background: no ground, no dust, no shadow, no motion lines, no impact marks. ${KEY}`,
  });
}
for (const [base, { last, path }] of Object.entries(FALL_ENDS)) {
  if (FALL_SETTLES[base]) continue;
  ART.push({
    id: `fall_end_${base}`,
    kind: 'split',
    rawOnly: true,
    edit: `art/raw/fall_edit_${base}.png`,
    cols: 4,
    rows: 2,
    prompt:
      'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ONE fall of the same character, struck down, as 8 key frames in a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row. Frames 1 to 4 (the whole top row) and frame 8 (bottom row, last column) are finished: keep them EXACTLY as they are, same place, same size, same pose. ' +
      `Frame 8 is the exact last pose of the fall: ${last}. ` +
      'Paint the three EMPTY cells of the bottom row, frames 5, 6 and 7 (row 2, columns 1, 2 and 3), so that the fall goes from frame 4 to frame 8 in small, even steps. ' +
      `${path} ` +
      'From frame 6 on, the body lies the same way round as in frame 8 (head where its head is, feet where its feet are) and the machine is on the same side of him as in frame 8, lying the same way. ' +
      'Same character, same machine, same clothes, palette, line weight and size as in frames 4 and 8. One figure per cell, centred in its own cell with wide empty margins, its lowest point on the same baseline as in the other cells of its row. ' +
      `Nothing but the figure on the flat magenta background: no ground, no dust, no shadow, no motion lines, no impact marks. ${KEY}`,
  });
}
// Whole fall sheets corrected over an edit of themselves, where the painter drew the coat or a prop unlike the older
// paintings the fall starts and ends on; the bake reads art/raw/fall_fix_* in place of the sheet.
const FALL_FIXES = {
  en_boar_back: 'In frames 2 to 7 the boar\'s coat has pale stripes and bands across its back and flanks that frames 1 and 8 do not have. ' +
    'Repaint the coat of frames 2 to 7 so that it is EXACTLY the coat of frames 1 and 8: one uniform, shaggy, dark reddish-brown bristly coat with no pale stripes, no bands and no lighter patches, the bristles along the spine as in frame 1.',
  en_deer_front: 'The deer has ONE golden leaf, caught on the tip of the antler tine nearest its face: in frame 1 it hangs just in front of its face, at the right, and in frame 8 just under its head, at the left. In frames 4 to 7 the leaf wrongly hangs above its back, far from its head. Remove every leaf from the body and from above the back in every frame, painting the bare fur or the empty background there as around it, and paint the leaf hanging from the tip of the antler tine nearest its face, close to its head, in every frame, so that it follows the head as the head swings from the right (frames 1 to 3) down to the left (frames 4 to 8).',
  en_deer_back: 'The deer has ONE golden leaf, caught on the tip of one antler tine: in frame 1 it hangs at the left of its antlers, and in frame 8 just under its head, at the right. Remove every leaf from the body in every frame, painting the bare fur there as around it. Between frame 1 and frame 8 the leaf, hanging from the tip of that same tine, follows the head as it turns and goes down: it moves a little further from the left toward the head in each frame (frames 2 to 7), never jumping from one side to the other, so that in frame 7 it is almost where it is in frame 8. In every frame there is exactly one leaf.',
};
for (const [base, fix] of Object.entries(FALL_FIXES)) {
  ART.push({
    id: `fall_fix_${base}`,
    kind: 'split',
    rawOnly: true,
    edit: `art/raw/fall_${base}.png`,
    cols: 4,
    rows: 2,
    prompt:
      'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ONE fall of the same animal, struck down, as 8 key frames in a grid of 4 columns and 2 rows. ' +
      `Keep every frame EXACTLY as it is (same place, same size, same pose, same outline, same colours) except for this one correction: ${fix} ` +
      `Nothing else changes; the background stays flat magenta. ${KEY}`,
  });
}
// A boss struck by a blow he stands up from: eight keys from the cel he walks on at rest (art/raw/recoil_ref_*,
// written by `python tools/mob-recoils.py refs`) back to it, his machine or cart left where it stands.
const RECOIL_KEYS = [
  'the attached pose, EXACTLY as it is.',
  'the blow lands: the head and shoulders jolt back, the eyes squeezed shut, the mouth open.',
  'the recoil at its widest: the upper body thrown back and twisted away from the blow, the chin up, the free arm flung out.',
  'the rebound: the upper body swinging forward again, a little past where it is in the attached pose, the head dropping.',
  'the stagger: hunched forward, the knees bent, the head low, shaking off the blow.',
  'steadying: the body coming back up toward the attached pose, the hands back where they are in the attached pose.',
  'almost the attached pose: only the head still a little bowed.',
  'the attached pose, EXACTLY as it is.',
];
const RECOIL_NOTES = {
  boss_mower: 'He pushes his red reel mower by its handle. The mower NEVER moves: in every frame it stands exactly where and as it is in the attached pose, both wheels on the ground, its handle at the same angle. His hands may jolt off the handle in frames 2 to 4 and take it again by frame 6. His boots stay planted where they are in the attached pose.',
  boss_mechanic: 'He pushes his red engine hoist, the engine block hanging from its chain. The hoist NEVER moves: in every frame it stands exactly where and as it is in the attached pose, all its wheels on the ground; only the engine block may swing a little on its chain. His hands may jolt off the hoist in frames 2 to 4 and take it again by frame 6. His boots stay where they are in the attached pose.',
  boss_mayor: 'She stands IN her small wooden cart with its lectern box, battery and handle, the megaphone in her hand. The cart NEVER moves: in every frame it stands exactly where and as it is in the attached pose, all four wheels on the ground; only she recoils, standing in the cart.',
  boss_mail: 'She runs with a parcel under one arm and a satchel across her body. The blow stops her mid-stride: her feet stay where they are in the attached pose, or come down for a moment and are back where they are in the attached pose by frame 7. The parcel stays held.',
  boss_chief: 'He carries his riot shield on one arm: it stays on his arm in every frame, moving with the arm. His boots stay where they are in the attached pose.',
};
for (const character of ANIMATED) {
  if (!RECOIL_NOTES[character.base]) continue;
  for (const view of ['front', 'back']) {
    ART.push({
      id: `recoil_${character.base}_${view}`,
      kind: 'split',
      rawOnly: true,
      base: `${character.base}_${view}`,
      sheet: `art/raw/recoil_ref_${character.base}_${view}.png`,
      cols: 4,
      rows: 2,
      refs: [`art/raw/anim_${character.base}_${view}.png`, ...character.refs],
      prompt:
        'Animation sprite sheet for a game: ONE short hit reaction of the SAME character, struck by a blow that does not bring him down, as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
        'read left to right along the top row, then left to right along the bottom row. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
        'The first attached image is ONE existing frame of this very character on magenta: the pose it walks in. Reproduce exactly that character and everything it carries or pushes, at the scale of that frame, in every frame. ' +
        'Frames 1 and 8 repeat that pose EXACTLY (same pose, same size, same place in the cell); the frames between go from it and back to it in small steps. ' +
        `All 8 figures are ${POSE_VIEW[view]}. The ground is the same in every cell: the lowest point of every figure on the same baseline, the feet and every wheel planted on it. ` +
        `Nothing but the figure: no ground, no dust, no motion lines, no impact marks. Character: ${character.desc} ${RECOIL_NOTES[character.base]} ` +
        RECOIL_KEYS.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
        ` ${ISO} ${KEY} ${STYLE}`,
    });
  }
}

// A boss's blow on a door, painted over a guide (`python tools/boss-strikes.py guides` writes
// art/raw/strike_edit_boss_<character>_<view>.png): the cells that hold the older pictures the game shows before and
// after the blow are kept, the painter fills the empty ones; tools/boss-strikes.py bakes them. `null` marks a kept cell.
const BOSS_STRIKES = {
  boss_mower: {
    what: 'ONE collision of the same man with his push reel mower against a door he has charged into',
    note: 'He pushes his rusty red push reel mower by its handle. The mower has hit an invisible door just beyond its front roller and stopped dead: in every frame it stands where and as it stands in frame 8, both wheels on the ground, the same mower at the same size; only he moves. His shoes stay on the ground.',
    keys: [
      'impact: the mower has just slammed into the invisible door and stopped dead; he is thrown forward over the handle by his own run, chest over the handlebar, head jolted forward, mouth open, the back heel lifting, both hands still gripping the handle.',
      'the jolt at its worst: folded over the handle, his head down past his hands, the back foot up on its toes.',
      'the rebound: pushed back off the handle, rocking onto his heels, arms straight, still gripping.',
      'rocked back, head thrown back, dazed, knees bent.',
      'swaying forward again, his grip loosening, head lolling.',
      'steadying himself on the handle, shaking his head.',
      'almost the pose of frame 8.',
      null,
    ],
  },
  boss_mechanic: {
    what: 'ONE blow of the same man on a door with the engine block swinging from his engine hoist',
    note: 'He works his rusty red wheeled engine hoist: the engine block hangs by its chain from the tip of the boom. The hoist stays on its wheels on the ground in every frame; it may roll a little toward the side the engine hangs on, from where it stands in frame 1 to where it stands in frame 8, but it never lifts, tips or turns. It is the same hoist, boom, chain and engine block, same size and shape, in every frame. His boots stay on the ground.',
    keys: [
      null,
      'he lets go of the chain: the engine block drops from where he hauled it and starts to swing outward, away from him; his arms follow the chain.',
      'the engine block swings fast outward past the tip of the boom, the chain slanting outward; he lunges after it and shoves the mast with both hands.',
      'impact: the engine block at the far end of its swing, the chain slanted far out beyond the tip of the boom, as if it had smashed into an invisible door; the hoist rocks onto its front wheels; he leans in behind the mast, head down.',
      'the rebound: the engine block swinging back toward the hoist, the chain slanting back; he braces against the mast.',
      'the engine block swinging back under the boom, a smaller swing; he straightens up, hands on the hoist.',
      'the engine block almost still under the boom, the chain nearly straight; he leans on the hoist almost as in frame 8.',
      null,
    ],
  },
  boss_mail: {
    what: 'ONE knock of the same woman on a door with her parcel',
    note: 'She holds the brown parcel in her hand in every frame and wears the leather satchel across her body. Her feet stay planted on the two spots where they stand in frame 4.',
    keys: [
      'ready: standing square to an invisible door in front of her, knees bent, the parcel held in both hands at her chest.',
      'drawing the parcel back over her shoulder with the arm that holds it in frame 4, the other arm forward.',
      'swinging the parcel forward hard, the body turning into the swing.',
      null,
      'the rebound: the parcel bouncing back off the invisible door, her elbow bending, a few letters jumping in the satchel.',
      'pulling the parcel back in toward her chest.',
      'almost the pose of frame 8.',
      'ready: the same pose as frame 1.',
    ],
  },
  boss_chief: {
    what: 'ONE ram of the same man\'s riot shield into a door',
    note: 'He carries his big scratched steel riot shield on the same arm as in frames 1 and 8 in every frame, the same shield at the same size; its face turns toward the side he faces when he rams. His boots stay planted on the two spots where they stand in frames 1 and 8.',
    keys: [
      null,
      'drawing the shield back toward his body, turning his shoulder, knees bending.',
      'coiled: his shoulder set behind the shield, the shield pulled back, his weight on the back foot.',
      'impact: the shield rammed forward into an invisible door just in front of him, its face upright and flat, his whole weight thrown behind it, his head down behind its rim.',
      'grinding: his shoulder pressed into the back of the shield, leaning hard into it.',
      'pulling the shield back off the invisible door, rocking onto the back foot.',
      'coming back toward the pose of frame 8, the shield returning to his side.',
      null,
    ],
    // The shield crosses his body between these keys, too far for an in-between to follow: the drawing halfway is
    // painted too (tools/boss-strikes.py mids).
    mids: (() => {
      const out = 'the shield halfway on its way from his body to the door: swung out level with his front shoulder, its face turning toward the door, his weight moving onto the front foot.';
      const back = 'the shield halfway on its way back from the door to his body: swung in level with his front shoulder, its face turning back, his weight moving onto the back foot.';
      // From the front, the first painting of the way back had the shield almost home already.
      const leaving = 'the shield only a third of the way back from the door: still out in front of him toward the door, just pulled off it, ' +
        'its face still turned toward the door, his front foot still planted where it is in the left frame, his body just starting to straighten.';
      return { front: { 3: out, 5: leaving, '5b': back }, back: { 3: out, 5: back, 6: back } };
    })(),
  },
  boss_mayor: {
    what: 'ONE blow of the same woman on a door from her cart',
    note: 'She stands IN her small rusty four-wheeled cart behind the wooden lectern box with the red ribbon, beside the car battery and the handle. The cart NEVER moves: in every frame it stands exactly where and as it stands in frames 1 and 8, all four wheels on the ground; only she moves, standing in the cart, her legs behind the lectern as in frames 1 and 8. The megaphone stays in the same hand in every frame.',
    keys: [
      null,
      'rearing back even further, the megaphone drawn back over her shoulder, her chest out, mouth wide.',
      'throwing herself forward over the lectern, both arms coming down and forward.',
      'impact: bent far forward over the lectern, both arms thrust out straight past the front of the cart, the flat of her free hand and the megaphone slammed against an invisible door just in front of the cart.',
      'shoving again, shoulders hunched, arms still out against the invisible door, snarling.',
      'pulling back upright, her arms coming in.',
      'almost the pose of frame 8.',
      null,
    ],
  },
};
for (const character of ANIMATED) {
  const strike = BOSS_STRIKES[character.base];
  if (!strike) continue;
  const kept = strike.keys.flatMap((key, i) => key === null ? [i + 1] : []);
  const list = (frames) => frames.length === 1 ? `frame ${frames[0]}` : `frames ${frames.slice(0, -1).join(', ')} and ${frames.at(-1)}`;
  for (const view of ['front', 'back']) {
    // The side the door is on, as the older paintings face it before the game mirrors them (left unsaid, la Maire
    // was painted striking behind her).
    const side = view === 'back' || ['boss_mechanic', 'boss_chief'].includes(character.base) ? 'RIGHT' : 'LEFT';
    ART.push({
      id: `strike_${character.base}_${view}`,
      kind: 'split',
      rawOnly: true,
      edit: `art/raw/strike_edit_${character.base}_${view}.png`,
      cols: 4,
      rows: 2,
      prompt:
        `This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ${strike.what}, as 8 key frames in a grid of 4 columns and 2 rows, ` +
        `read left to right along the top row, then left to right along the bottom row. The figure in ${list(kept)} is finished: keep it EXACTLY as it is, same place, same size, same pose. ` +
        `Paint the EMPTY cells so that the movement goes from each frame to the next in small, even steps. Reproduce exactly the character of the finished ${kept.length > 1 ? 'frames' : 'frame'} — same face, hair, clothes, colours, props, proportions and line weight — in every frame, at the same size, facing the same way and seen from the same angle. ` +
        `Each figure stands in its own cell where the finished one stands in its cell, its lowest point on the same baseline; nothing crosses into a neighbouring cell. The invisible door is on the ${side} of each figure: every blow, reach and swing goes toward the ${side} of the picture. Character: ${character.desc} ${strike.note} ` +
        strike.keys.map((key, i) => key && `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).filter(Boolean).join(' ') +
        ` Nothing but the figure on the flat magenta background: no door, no board, no ground, no dust, no shadow, no motion lines, no impact marks. ${KEY} ${STYLE}`,
    });
    for (const [n, key] of Object.entries(strike.mids?.[view] ?? {})) {
      ART.push({
        id: `strike_${character.base}_${view}_mid${n}`,
        kind: 'split',
        rawOnly: true,
        edit: `art/raw/strike_mid_edit_${character.base}_${view}_${parseInt(n)}.png`,
        cols: 3,
        rows: 1,
        prompt:
          `This picture is a strip of three animation frames for a game on a flat magenta #FF00FF background: ${strike.what}. The figures in the left and right cells are finished: keep them EXACTLY as they are, same place, same size, same pose. ` +
          `Paint in the EMPTY middle cell the one frame halfway between them: ${key} It stands where they stand, between their two places, its lowest point on the same baseline, at the same size, facing the same way and seen from the same angle, ` +
          `with exactly the same face, clothes, colours, props, proportions and line weight. Character: ${character.desc} ${strike.note} ` +
          `Nothing but the figures on the flat magenta background: no door, no ground, no dust, no shadow, no motion lines. ${KEY} ${STYLE}`,
      });
    }
  }
}

// The bosses' acts other than their blows (tools/boss-acts.py): the stop each makes in the close-up of his arrival,
// from the walk cel he arrives on (frame 1) to the picture he then holds (frame 8), and the loops they hold (frame 1
// the picture they start and end on, frames 2 to 8 going round and back toward it). `views`: which are painted.
const BOSS_ACTS = [
  { act: 'brace', base: 'boss_mower', views: ['back'],
    what: 'ONE stop of the same man, from walking behind his push mower to standing still behind it',
    note: 'He pushes his rusty push mower by its handle in every frame; it rolls on its wheels on the ground and comes to a stop, it never lifts or turns. His boots stay on the ground from frame 4 on.',
    keys: ['walking (finished).', 'his next step shortens, his weight coming back.', 'he plants his front boot and leans back on the handle, the mower slowing.', 'the mower stopped; he brings his back boot up beside the other.', 'standing, he straightens up, both hands on the handle.', 'he squares his shoulders, almost the pose of frame 8.', 'almost the pose of frame 8.', 'standing behind his mower (finished).'] },
  { act: 'brace', base: 'boss_mechanic', views: ['front', 'back'],
    what: 'ONE stop of the same man, from walking with his engine hoist to hauling its engine block up by the chain',
    note: 'His rusty red wheeled engine hoist rolls on its wheels and stops; the engine block hangs from the tip of its boom by its chain in every frame. The hoist never lifts, tips or turns. Between frame 1 and frame 8 he lets go of the mast and takes the chain in both hands.',
    keys: ['walking beside his hoist (finished).', 'he slows, one hand on the mast, the hoist rolling to a stop.', 'the hoist stopped; he plants his boots.', 'he reaches for the chain.', 'he grips the chain with both hands, the engine block still low.', 'he starts to haul, leaning back, the engine block rising.', 'hauling hard, the engine block almost as high as in frame 8.', 'hauling the engine block up (finished).'] },
  { act: 'brace', base: 'boss_mail', views: ['front', 'back'],
    what: 'ONE stop of the same woman, from running to standing braced with her parcel thrust out at arm\'s length',
    note: 'She carries the brown parcel and wears the leather satchel across her body in every frame. She never takes anything out of the satchel: the small envelope beside the satchel in frame 8 stays exactly as it is there and appears in no other frame.',
    keys: ['running (finished).', 'her last stride shortens, her weight coming back.', 'she plants her front foot and skids to a stop.', 'stopped, her feet wide apart, the parcel held in both hands at her chest.', 'she draws the parcel back toward her shoulder.', 'she starts to thrust the parcel out in front of her.', 'the parcel almost at arm\'s length, almost the pose of frame 8.', 'braced, the parcel thrust out (finished).'] },
  { act: 'brace', base: 'boss_mayor', views: ['front', 'back'],
    what: 'ONE stop of the same woman, from rolling up standing in her cart to rearing up in it with her megaphone raised',
    note: 'She stands IN her small rusty four-wheeled cart behind the wooden lectern box with the red ribbon, beside the car battery and the handle. The cart rolls to a stop and then never moves: all four wheels on the ground in every frame. Only she moves, her legs behind the lectern; the megaphone stays in the same hand.',
    keys: ['rolling up (finished).', 'the cart slowing, she sways forward as it stops.', 'the cart stopped; she grips the lectern with her free hand.', 'she lifts the megaphone toward her mouth.', 'she straightens up, chest out, the megaphone rising.', 'she rears back, the megaphone raised high.', 'almost the pose of frame 8.', 'reared up with the megaphone raised (finished).'] },
  { act: 'rev', base: 'boss_mower', views: ['front', 'back'],
    what: 'ONE loop of the same man revving his push mower in place before he charges',
    note: 'He stands behind his rusty push mower, both hands on its handle, in every frame. The mower stays on its wheels on the ground, in the same place; only he moves, rocking it, his boots stay planted. Frame 8 leads back into frame 1.',
    keys: ['standing behind his mower (finished).', 'he leans back, hauling the handle toward him, the front wheels lifting a little off nothing but still touching the ground.', 'he shoves the mower forward a little, teeth bared, shoulders hunched.', 'he hauls it back again, harder, head thrown back.', 'he shoves it forward, leaning over the handle, snarling.', 'he rocks back, his elbows bent.', 'he settles, coming back toward the pose of frame 1.', 'almost the pose of frame 1.'] },
  { act: 'speech', base: 'boss_mayor', views: ['front', 'back'],
    what: 'ONE loop of the same woman haranguing a crowd from her cart through her megaphone',
    note: 'She stands IN her small rusty four-wheeled cart behind the wooden lectern box with the red ribbon; the cart never moves, all four wheels on the ground in every frame. Only she moves; the megaphone stays in the same hand. Frame 8 leads back into frame 1.',
    keys: ['reared up with the megaphone raised (finished).', 'she brings the megaphone to her mouth, her free hand rising.', 'she shouts into it, leaning forward over the lectern, her free arm sweeping out.', 'she jabs her free hand forward, finger pointing.', 'she pounds the lectern with her free fist, still shouting.', 'she throws her free arm wide, head back.', 'she draws herself up again, the megaphone rising.', 'almost the pose of frame 1.'] },
  { act: 'rise', base: 'boss_mayor', views: ['front', 'back'],
    what: 'ONE move of the same woman, from standing at her lectern in her cart to rearing up with her megaphone raised',
    note: 'She stands IN her small rusty four-wheeled cart behind the wooden lectern box with the red ribbon, beside the car battery and the handle. The cart never moves: all four wheels on the ground in every frame. Only she moves, her legs behind the lectern; the megaphone stays in the same hand. She keeps EXACTLY her size of frames 1 and 8 in every frame: her head, shoulders and back never larger than there, the cart and lectern never smaller.',
    keys: ['standing at her lectern (finished).', 'she draws a breath, her shoulders rising.', 'she lifts the megaphone from her side.', 'the megaphone coming up past her chest, her free hand rising.', 'she straightens up, chest out, the megaphone at her mouth.', 'she rears back, the megaphone rising high.', 'almost the pose of frame 8.', 'reared up with the megaphone raised (finished).'] },
  { act: 'haul', base: 'boss_mechanic', views: ['front', 'back'],
    what: 'ONE move of the same man, from standing beside his engine hoist to hauling its engine block up by the chain',
    note: 'His rusty red wheeled engine hoist stands on its wheels and never moves, lifts, tips or turns; the engine block hangs from the tip of its boom by its chain in every frame and only rises. Between frame 1 and frame 8 he takes the chain in both hands and steps back into the pull.',
    keys: ['standing beside his hoist (finished).', 'he reaches for the loose chain.', 'he gathers the chain in both hands, the engine block still low.', 'he sets his boots, taking up the slack.', 'he leans back into the pull, the engine block lifting.', 'hauling hard, the engine block rising.', 'almost the pose of frame 8, the engine block almost as high.', 'hauling the engine block up (finished).'] },
  { act: 'jam', base: 'boss_mower', views: ['front', 'back'],
    what: 'ONE move of the same man, from thrown back off his jammed push mower to standing behind it again',
    note: 'His rusty push mower stays on its wheels on the ground, in the same place, in every frame: it never lifts or turns. Between frame 1 and frame 8 he recovers, takes the handle again in both hands and stands behind it.',
    keys: ['thrown back off his jammed mower (finished).', 'still reeling, his arms flung out.', 'he catches his balance, a boot stepping back.', 'he shakes his head, reaching for the handle.', 'he grabs the handle with one hand.', 'both hands on the handle, his mower already where it is in frame 8, his shoulders still hunched.', 'EXACTLY the pose of frame 8, same size, his mower exactly where it is in frame 8, only his shoulders a little lower.', 'standing behind his mower (finished).'] },
  { act: 'whistle', base: 'boss_chief', views: ['front', 'back'], finished: [1, 5, 8],
    what: 'ONE move of the same man, from checking his pocket watch to blowing his whistle and back to standing behind his riot shield',
    note: 'He holds his tall rusty riot shield in front of him in the same hand in every frame; it never leaves his arm. The whistle hangs from its chain, the pocket watch in his free hand only in frames 1 to 3.',
    keys: ['checking his pocket watch, the whistle in his mouth (finished).', 'he snaps the watch shut, lifting his chin.', 'he fills his chest, his free hand coming up to the whistle.', 'he starts to blow, his shoulders rising.', 'blowing his whistle (finished).', 'he lets the whistle fall from his lips, his free hand dropping, his shield and legs already as in frame 8.', 'EXACTLY the pose of frame 8, same size, his shield and legs exactly as in frame 8, only his free hand a little higher.', 'standing behind his shield (finished).'] },
  { act: 'settle', base: 'boss_mail', views: ['front', 'back'],
    what: 'ONE move of the same woman, from running to standing braced at a door with her parcel ready to knock',
    note: 'She carries the brown parcel and wears the leather satchel across her body in every frame; she never takes anything out of the satchel.',
    keys: ['running (finished).', 'her stride shortens, her weight coming back.', 'she plants her front foot, slowing.', 'she skids to a stop, the parcel at her chest.', 'stopped, her feet setting wide.', 'she raises the parcel toward the door.', 'almost the pose of frame 8.', 'braced with the parcel ready to knock (finished).'] },
  { act: 'depart', base: 'boss_mail', views: ['front', 'back'],
    what: 'ONE move of the same woman, from standing after knocking with her parcel to running off',
    note: 'She carries the brown parcel and wears the leather satchel across her body in every frame; she never takes anything out of the satchel.',
    keys: ['standing after her knock (finished).', 'she tucks the parcel against her chest.', 'she pushes off her back foot, turning to go.', 'her first stride, leaning forward.', 'her second stride, picking up speed.', 'running, her arms pumping.', 'almost the pose of frame 8.', 'running (finished).'] },
  { act: 'offer', base: 'boss_mail', views: ['front', 'back'],
    what: 'ONE move of the same woman, from standing after knocking with her parcel to holding the parcel out at arm\'s length toward the door',
    note: 'She carries the brown parcel and wears the leather satchel across her body in every frame; she never takes anything out of the satchel. The parcel stays in her hands: it goes from her chest in frame 1 to the end of her outstretched arm in frame 8.',
    keys: ['standing after her knock (finished).', 'she shifts her weight toward the door, the parcel at her chest.', 'she leans toward the door.', 'the parcel moving forward from her chest.', 'the parcel half-way out, her arm bending.', 'her arm extending, the parcel almost at arm\'s length.', 'almost the pose of frame 8, same size.', 'holding the parcel out at arm\'s length toward the door (finished).'] },
];
for (const spec of BOSS_ACTS) {
  const character = ANIMATED.find(c => c.base === spec.base);
  if (!character) continue;
  const stop = !['rev', 'speech'].includes(spec.act);
  const done = spec.finished ?? (stop ? [1, 8] : [1]);
  const finished = done.length > 1 ? `frames ${done.slice(0, -1).join(', ')} and ${done.at(-1)} are` : `frame ${done[0]} is`;
  for (const view of spec.views) {
    ART.push({
      id: `act_${spec.act}_${spec.base}_${view}`,
      kind: 'split',
      rawOnly: true,
      edit: `art/raw/act_edit_${spec.act}_${spec.base}_${view}.png`,
      cols: 4,
      rows: 2,
      prompt:
        `This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ${spec.what}, as 8 key frames in a grid of 4 columns and 2 rows, ` +
        `read left to right along the top row, then left to right along the bottom row. The figure${stop ? 's' : ''} in ${finished} finished: keep ${stop ? 'them' : 'it'} EXACTLY as ${stop ? 'they are' : 'it is'}, same place, same size, same pose. ` +
        `Paint the EMPTY cells so that the movement goes from each frame to the next in small, even steps. Reproduce exactly the character of the finished frame${stop ? 's' : ''} — same face, hair, clothes, colours, props, proportions and line weight — in every frame, at the same size, facing the same way and seen from the same angle. ` +
        `Each figure stands in its own cell where the finished one${stop ? 's stand' : ' stands'} in ${stop ? 'their cells' : 'its cell'}, its lowest point on the same baseline; nothing crosses into a neighbouring cell. Character: ${character.desc} ${spec.note} ` +
        spec.keys.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
        ` Nothing but the figure on the flat magenta background: no ground, no dust, no shadow, no motion lines, no sound marks. ${KEY} ${STYLE}`,
    });
  }
}

// The cub of the sixth night runs on three cels (art/raw/epic_cub_ref.png, cut from the committed pack sheet):
// its whole bound, painted as six keys in the same soft hand, for tools/gait-inbetween.py to fill.
ART.push({
  id: 'gait_epic_cub',
  kind: 'split',
  rawOnly: true,
  cols: 3,
  rows: 2,
  sheet: 'art/raw/epic_cub_ref.png',
  prompt:
    'Animation sprite sheet for a game: ONE complete gallop cycle of the SAME wolf cub as 6 consecutive key frames, laid out as a grid of 3 columns and 2 rows, ' +
    'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One cub per cell, centred in its own cell with wide empty margins; no cub may cross into a neighbouring cell. ' +
    'The attached image shows this cub three times: reproduce exactly that cub in every frame — same soft grey-brown fur painted with fine brush strokes and thin brown outlines, same pale cream muzzle and chest, same bushy tail with its white tip, same amber eye, same proportions. ' +
    'Strict side view, running toward the RIGHT, drawn at exactly the same scale in every frame with the back at the same height in its cell. ' +
    GAIT_KEYS.gallop.map((key, i) => `Frame ${i + 1} (row ${i < 3 ? 1 : 2}, column ${i % 3 + 1}): ${key}`).join(' ') +
    ` ${KEY} Art style: exactly that of the attached image, a soft hand-painted storybook illustration; no heavy black ink. No text, no letters, no numbers, no labels, no frame.`,
});

// Its parents share one painting, three cels that stand, sniff and crouch (art/raw/epic_wolf_ref.png, cut from the
// same sheet by `python tools/pack-run.py --ref`). They run upright as those cels stand: a sprint painted as eight
// keys, then the eight frames between them, baked into epic_wolf_run by tools/pack-run.py. Slower than a run they
// prowl: a walk painted as eight keys (gait_epic_wolf_walk), baked into epic_wolf_walk by the same tool.
const wolfLook = (going = 'running') =>
  'reproduce exactly that creature in every frame — a tall wolf-headed man-beast on two digitigrade legs, shaggy charcoal-grey fur painted with fine brush strokes, ' +
  'paler grey chest and muzzle, pointed ears, amber eye, long clawed hands, big clawed hind paws, a bushy dark tail, and the same torn ochre-mustard knee-length trousers with their dark holes — same proportions, same palette. ' +
  `Strict side view, ${going} toward the RIGHT, hunched forward with the head low and thrust ahead like the crouched figure on the right of the reference, drawn at exactly the same scale in every frame, ` +
  'the head at the same height in its cell and the paws on the same baseline in its cell, so that only the limbs and the weight change from one frame to the next. ' +
  'The leg and arm nearer the viewer are painted in full light, the farther ones a little darker. ';
const WOLF_LOOK = wolfLook();
const WOLF_STYLE = ` ${KEY} Art style: exactly that of the attached image, a soft hand-painted storybook illustration; no heavy black ink, no hatching. No text, no letters, no numbers, no labels, no frame.`;
ART.push(
  {
    id: 'gait_epic_wolf',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/epic_wolf_ref.png',
    prompt:
      'Animation sprite sheet for a game: ONE complete sprint cycle of the SAME creature as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
      'The attached image shows this creature three times: ' + WOLF_LOOK + 'Each frame differs clearly from the one before it, and the frames progress in order. ' +
      GAIT_KEYS.run.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') + WOLF_STYLE,
  },
  {
    id: 'gait_epic_wolf_mid',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    // The key sheet itself is the reference: the new frames are drawn between its figures.
    sheet: 'art/raw/gait_epic_wolf.png',
    prompt:
      'Animation sprite sheet for a game. The attached image is the sheet of the 8 key frames of this creature\'s sprint cycle, read left to right along its top row, then left to right along its bottom row. ' +
      'Draw the 8 IN-BETWEEN frames of that same cycle, in the same layout (a grid of 4 columns and 2 rows, one figure per cell, centred in its cell with wide empty margins, no figure crossing into a neighbouring cell): ' +
      'in-between N shows the moment halfway between key N and key N+1 of the attached sheet, and the last one the moment halfway between its last key and its first. ' +
      'Reproduce exactly the creature of the attached sheet, at exactly the same scale and the same place in the cell: ' + WOLF_LOOK +
      'Only the legs, the arms and the height of the body differ from the neighbouring keys; the head, the torso and the trousers are drawn as in the keys. Do not copy a key frame: every in-between is a new drawing. ' +
      GAIT_MIDS.run.map((key, i) => `In-between ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}), between key ${i + 1} and key ${(i + 1) % 8 + 1}: ${key}`).join(' ') + WOLF_STYLE,
  },
  {
    id: 'gait_epic_wolf_walk',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/epic_wolf_ref.png',
    prompt:
      'Animation sprite sheet for a game: ONE complete walk cycle of the SAME creature as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
      'The attached image shows this creature three times: ' + wolfLook('prowling') +
      'It prowls, slow and heavy, like a wolf closing in: knees always bent, the body low and level, short deliberate steps with the paws staying close under the body, the clawed hands hanging loose and swinging a little opposite to the legs, the head steady. ' +
      'Each frame differs clearly from the one before it, and the frames progress in order. ' +
      GAIT_KEYS.walk.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') + WOLF_STYLE,
  },
  {
    // The run's planted paw goes a long way between its mid-stance and its drive: the two drawings in between.
    id: 'gait_epic_wolf_stance',
    kind: 'split',
    rawOnly: true,
    cols: 2,
    rows: 2,
    sheet: 'art/raw/gait_epic_wolf.png',
    refs: ['art/raw/gait_epic_wolf_mid.png'],
    prompt:
      'Animation sprite sheet for a game. The first attached image is the sheet of the 8 key frames of this creature\'s sprint cycle, the second its 8 in-between frames. ' +
      'Draw 4 MORE frames of that same sprint, laid out as a grid of 2 columns and 2 rows, one figure per cell, centred in its cell with wide empty margins, no figure crossing into a neighbouring cell. ' +
      'Row 1 falls between the first in-between of the second image (the nearer foot flat under the hips) and the second key of the first image (that foot pushing off far behind): ' +
      'column 1: the nearer foot still planted flat on the ground a little behind the hips, its leg straightening and slanting back, the farther knee swinging forward to hip height; ' +
      'column 2: the nearer foot planted well behind the hips with its heel lifting, the leg almost straight, the farther knee high in front. ' +
      'Row 2 is the same moment with the legs exchanged: the farther foot planted, the nearer knee swinging forward, then high in front. ' +
      'The planted foot stays on the baseline of its cell; arms pumping opposite to the legs. Reproduce exactly the creature of the attached sheets, at exactly the same scale and the same place in the cell: ' + WOLF_LOOK +
      'Only the legs, the arms and the height of the body differ from the attached frames; the head, the torso and the trousers are drawn as in them.' + WOLF_STYLE,
  },
  {
    // From the prowl to each of the three older poses: what the legs and the back do as a parent stops.
    id: 'gait_epic_wolf_settle',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 3,
    sheet: 'art/raw/epic_wolf_ref.png',
    refs: ['art/raw/gait_epic_wolf_walk.png'],
    prompt:
      'Animation sprite sheet for a game: three short movements of the SAME creature, one per row, each as 4 consecutive frames read left to right; a grid of 4 columns and 3 rows, one figure per cell, centred in its cell with wide empty margins, no figure crossing into a neighbouring cell. ' +
      'The first attached image shows this creature in three poses (left: standing tall; middle: hunched, nose down; right: crouched to spring); the second attached image is its prowling walk. ' +
      'In every row, column 1 is the prowl caught mid-step exactly as frame 1 of the walk: both paws on the ground, the nearer leg forward. Columns 2 and 3 show it coming to a stop: the hind paw comes forward beside the other and the body moves toward the last pose. Column 4 is that last pose, copied exactly from the first attached image. ' +
      'Row 1 ends standing tall (the LEFT pose): the back straightens up, the head rises, the arms come down along the body. ' +
      'Row 2 ends hunched with the nose down (the MIDDLE pose): the back stays rounded and the head lowers. ' +
      'Row 3 ends crouched to spring (the RIGHT pose): the knees bend deeper, the arms come forward, claws out. ' +
      'The paws stay on the same baseline in every cell and nothing slides: only the body, the legs and the arms change. ' + wolfLook('facing') + WOLF_STYLE,
  },
  {
    // The parents' leaps in the rescue, from the gather to the crouch they land in (the right pose of the reference).
    id: 'gait_epic_wolf_leap',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/epic_wolf_ref.png',
    refs: ['art/raw/gait_epic_wolf.png'],
    prompt:
      'Animation sprite sheet for a game: ONE great leap of the SAME creature as 8 consecutive frames, a grid of 4 columns and 2 rows, read left to right along the top row, then the bottom row. ' +
      'One figure per cell, centred in its cell with wide empty margins; no figure may cross into a neighbouring cell. The first attached image shows this creature in three poses; the second is its sprint. ' +
      'Frame 1: gathered low to spring, lower than the crouched pose on the right of the first image. Frame 2: take-off, the hind legs driving off fully stretched behind, the body angled up, the clawed hands reaching ahead. ' +
      'Frame 3: rising, the whole body stretched out on a diagonal. Frame 4: the top of the leap, the body nearly level, the hands reaching far ahead, the legs drawn up under it. ' +
      'Frame 5: coming down, the body tipping forward, the hind paws swinging forward to land. Frame 6: the hind paws touch down, the knees giving, the hands still out ahead, claws spread. ' +
      'Frame 7: the landing at its deepest, knees fully bent, one clawed hand touching the ground. Frame 8: exactly the crouched pose on the right of the first image, ready to spring again. ' +
      'Every frame at the same scale; frames 1, 2, 6, 7 and 8 have their lowest paw on the same baseline of their cell. ' + wolfLook('leaping') + WOLF_STYLE,
  },
);

// The cub off its run: hiding flat and getting up again, and the vault over the yard's defences, after its old cels.
ART.push({
  id: 'gait_epic_cub_moves',
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 3,
  sheet: 'art/raw/epic_cub_ref.png',
  prompt:
    'Animation sprite sheet for a game: the SAME wolf cub in 12 frames, a grid of 4 columns and 3 rows, one cub per cell, centred in its cell with wide empty margins, no cub crossing into a neighbouring cell. ' +
    'The attached image shows this cub three times: reproduce exactly that cub in every frame — same soft grey-brown fur painted with fine brush strokes and thin brown outlines, same pale cream muzzle and chest, same bushy tail with its white tip, same amber eye, same proportions. ' +
    'Strict side view, facing the RIGHT, at exactly the same scale in every frame. ' +
    'Row 1, the cub hides, read left to right: standing still on all four paws, alert, head up, tail low; the legs bending and the head going down; the belly almost on the ground; flat on its belly, chin on the ground, ears laid back, tail tucked. ' +
    'Row 2, read left to right: flat on its belly exactly as the last frame of row 1, but its fur bristling and its ears pinned flatter, trembling; flat, lifting its head to look; pushing up on its front legs, hind legs gathered under it; leaping up into its first bound, like the right-hand cub of the attached image. ' +
    'Row 3, a jump over a low fence, read left to right: the take-off, hind legs pushing off behind, front paws lifting; rising, the body stretched up on a diagonal, front paws folded under the chest; the top, the back arched, all four paws tucked under; coming down, the front legs reaching down ahead to land, the hind legs trailing. ' +
    'In rows 1 and 2 every paw that touches the ground is on the same baseline of its cell.' +
    ` ${KEY} Art style: exactly that of the attached image, a soft hand-painted storybook illustration; no heavy black ink. No text, no letters, no numbers, no labels, no frame.`,
});

// A straggler of the full-moon night thrown on its back by a parent's blow (art/raw/thrown_ref_shambler.png is its
// held walk cel, cut by `python tools/pack-run.py --ref`): it ends lying where it lands.
ART.push({
  id: 'thrown_shambler',
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  sheet: 'art/raw/thrown_ref_shambler.png',
  prompt:
    'Animation sprite sheet for a game: ONE man thrown off his feet by a blow and landing on his back, as 8 consecutive frames, a grid of 4 columns and 2 rows, read left to right along the top row, then the bottom row. ' +
    'One figure per cell, centred in its cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
    'The attached image is ONE existing frame of this very character on magenta: reproduce exactly that man — his flat cap, his clothes, their colours, his proportions — at the scale of that frame, in the same three-quarter view, facing the same way, in every frame. ' +
    'The blow comes from the side he faces and throws him backwards, away from it. Frame 1: the attached pose, EXACTLY. Frame 2: struck, head and shoulders snapped back, arms flung forward, the feet leaving the ground. ' +
    'Frame 3: lifted off his feet, the body tipping back, the legs swinging up. Frame 4: in the air, nearly level on his back, arms trailing. Frame 5: his back hits the ground, the legs still up. ' +
    'Frame 6: sprawled on his back, the legs coming down. Frame 7: lying on his back, one knee bent, an arm flung out. Frame 8: exactly frame 7, still. ' +
    'Nothing but the figure: no ground, no dust, no motion lines, no impact marks.' + ` ${KEY} ${STYLE}`,
});

// Hugo walking from the house to the car, headed down-right: a whole stride painted key by key after the four
// walking cels of his departure sheet, then the same sheet retouched with the left arm gone, so that the
// one-armed run walks on exactly the same legs. tools/hero-walk.py bakes both into hero_walk.
ART.push(
  {
    id: 'gait_hero_right',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/hero_departure.png',
    prompt:
      'Animation sprite sheet for a game: ONE complete walk cycle of the SAME man as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
      'The first attached image is the existing sprite sheet of this man: reproduce exactly the man of its TOP row — same face, scruffy dark hair, short stubble, worn mustard-yellow field jacket with the hood down and its patch and pockets, ' +
      'dark shirt, dark charcoal cargo trousers rolled at the ankle, brown work boots, same proportions and line weight — with BOTH arms, in every frame. Ignore the crouching and hanging poses of its bottom row. ' +
      'All 8 figures walk toward the LOWER RIGHT of the picture, on the same high three-quarter camera as the top row of the attached sheet: his face and the front of his jacket are seen in three-quarter. ' +
      'They are drawn at exactly the same scale, the feet on the same baseline in every cell, so that only the limbs and the weight change from one frame to the next. ' +
      'A steady, purposeful walk: natural stride, arms swinging loosely opposite to the legs, head up. Each frame differs clearly from the one before it, and the frames progress in order. ' +
      'The two rows are the two halves of the stride and must NOT look alike: in the top row the leg nearer the viewer steps forward while his farther arm (screen-right) swings forward and his nearer arm (screen-left) swings back behind his hip; ' +
      'in the bottom row the farther leg steps forward while his nearer arm swings forward across the front of his jacket toward the lower right, its hand in front of his belt, and his farther hand is back, half hidden behind his hip. ' +
      GAIT_KEYS.walk.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
      ` ${KEY} ${STYLE}`,
  },
  {
    id: 'gait_hero_right_one_arm',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/gait_hero_right.png',
    prompt:
      'Edit the attached sprite sheet. Reproduce it EXACTLY — the same eight walking figures in the same cells, at the same size, in the same poses, with the same legs, boots, head, jacket, line work and colours, ' +
      'on the same flat pure magenta (#FF00FF) background — with only this change. In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder: it is his FARTHER arm, the one on the screen-RIGHT ' +
      'side of his body, partly behind his back. That arm disappears completely: no hand, no forearm, nothing swinging behind him. At that shoulder the empty mustard sleeve is folded up short and tied in a single knot against the shoulder. ' +
      'His other arm, the nearer one on the screen-LEFT side of his chest, keeps swinging exactly as painted. Paint in cleanly whatever the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
  },
  // The same down-left, after the left-hand departure sheet. Headed that way, his anatomical left arm is the NEARER
  // one, on the screen-right side of his chest: the retouch takes that arm and leaves the knot in plain sight.
  {
    id: 'gait_hero_left',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/hero_departure_left.png',
    prompt:
      'Animation sprite sheet for a game: ONE complete walk cycle of the SAME man as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
      'The first attached image is the existing sprite sheet of this man: reproduce exactly the man of its TOP row — same face, scruffy dark hair, short stubble, worn mustard-yellow field jacket with the hood down and its patch and pockets, ' +
      'dark shirt, dark charcoal cargo trousers rolled at the ankle, brown work boots, same proportions and line weight — with BOTH arms, in every frame. Ignore its bottom row, where he has one arm. ' +
      'All 8 figures walk toward the LOWER LEFT of the picture, diagonally toward the camera, on the same high three-quarter camera as the attached sheet: his face and the front of his jacket are seen in three-quarter. Never mirror the man. ' +
      'They are drawn at exactly the same scale, the feet on the same baseline in every cell, so that only the limbs and the weight change from one frame to the next. ' +
      'A steady, purposeful walk: natural stride, arms swinging loosely opposite to the legs, head up. Each frame differs clearly from the one before it, and the frames progress in order. ' +
      'The two rows are the two halves of the stride and must NOT look alike: in the top row the leg nearer the viewer steps forward while his farther arm (screen-left) swings forward and his nearer arm (screen-right) swings back behind his hip; ' +
      'in the bottom row the farther leg steps forward while his nearer arm swings forward across the front of his jacket toward the lower left, its hand in front of his belt, and his farther hand is back, half hidden behind his hip. ' +
      GAIT_KEYS.walk.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
      ` ${KEY} ${STYLE}`,
  },
  {
    id: 'gait_hero_left_one_arm',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/gait_hero_left.png',
    prompt:
      'Edit the attached sprite sheet. Reproduce it EXACTLY — the same eight walking figures in the same cells, at the same size, in the same poses, with the same legs, boots, head, jacket, line work and colours, ' +
      'on the same flat pure magenta (#FF00FF) background — with only this change. In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder: it is his NEARER arm, the one on the screen-RIGHT ' +
      'side of his chest. That arm disappears completely: no hand, no forearm, nothing swinging — in the bottom row that is also the hand held in front of his belt, which goes with it. At that shoulder the empty mustard sleeve is folded up short and tied in a single knot against the shoulder, clearly visible. ' +
      'His other arm, the farther one on the screen-LEFT side of his body, keeps swinging exactly as painted. Paint in cleanly the jacket, the trousers and whatever else the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
  },
  // One key of that retouch kept a hand in front of the belt: this retouch takes it out, and tools/hero-walk.py
  // takes only that key from it.
  {
    id: 'gait_hero_left_one_arm_fix',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/gait_hero_left_one_arm.png',
    prompt:
      'Edit the attached sprite sheet. Reproduce it EXACTLY — every figure in the same cell, at the same size, in the same pose, with the same line work and colours, on the same flat pure magenta (#FF00FF) background — with only this change, ' +
      'in the FIRST figure of the BOTTOM row (row 2, column 1) and nowhere else: the hand and wrist held in front of his belt are removed completely, and the jacket hem, the belt and the trousers behind them are painted in. ' +
      'That man has only ONE arm, the farther one on the screen-LEFT side of his body, which hangs back beside his hip, half hidden; his other sleeve stays short and knotted at the screen-RIGHT shoulder. ' +
      'The other seven figures do not change at all. No blood, no bandage, no stump showing. No text, no letters, no frame.',
  },
);

// Hugo walking toward the camera, for the legs that run down the picture: a third painted stride, after the
// two others, and its one-armed retouch. Facing the viewer his right leg and arm are on the screen-left side.
const downKeys = (lead, trail, leadSide, trailSide) => [
  `contact: his ${lead} leg (${leadSide}) stepping forward toward the viewer with its heel just touching down, lower in the picture, his ${trail} leg (${trailSide}) trailing behind on its toes; the arms swing opposite to the legs.`,
  `weight-down: his ${lead} leg now flat on the ground and taking the whole weight with its knee bent, the body at its lowest, the other foot peeling off the ground behind.`,
  `passing: standing tall on the straight ${lead} leg, while the ${trail} knee swings past under the body with its foot lifted, the two feet close together, arms near the body.`,
  `push-off: risen onto the ball of the ${lead} foot, the body at its highest and tipping forward, the ${trail} leg reaching forward toward the viewer knee first, its foot not yet landed.`,
];
const DOWN_KEYS = [...downKeys('right', 'left', 'screen-left', 'screen-right'), ...downKeys('left', 'right', 'screen-right', 'screen-left')];
ART.push(
  {
    id: 'gait_hero_down',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/gait_hero_left.png',
    prompt:
      'Animation sprite sheet for a game: ONE complete walk cycle of the SAME man as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
      'The first attached image is an existing walk sheet of this man: reproduce exactly that man — same face, scruffy dark hair, short stubble, worn mustard-yellow field jacket with the hood down and its patch and pockets, ' +
      'dark shirt, dark charcoal cargo trousers rolled at the ankle, brown work boots, same proportions, painting and line weight — with BOTH arms, in every frame. ' +
      'All 8 figures walk TOWARD THE VIEWER, coming down the picture and only a little to the right, on the same high three-quarter camera as the attached sheet: we see his face, his chest and the front of his jacket almost from the front, his body turned only slightly toward the screen-right. Never mirror the man. ' +
      'They are drawn at exactly the same scale, the feet on the same baseline in every cell, so that only the limbs and the weight change from one frame to the next. ' +
      'A steady, purposeful walk: natural stride, arms swinging loosely opposite to the legs, head up. Each frame differs clearly from the one before it, and the frames progress in order. ' +
      'The two rows are the two halves of the stride and must NOT look alike: in the top row his right leg (screen-left) steps toward the viewer while his left arm (screen-right) swings forward and his right arm back; ' +
      'in the bottom row his left leg (screen-right) steps toward the viewer while his right arm (screen-left) swings forward and his left arm back. ' +
      DOWN_KEYS.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
      ` ${KEY} ${STYLE}`,
  },
  {
    id: 'gait_hero_down_one_arm',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/gait_hero_down.png',
    prompt:
      'Edit the attached sprite sheet. Reproduce it EXACTLY — the same eight walking figures in the same cells, at the same size, in the same poses, with the same legs, boots, head, jacket, line work and colours, ' +
      'on the same flat pure magenta (#FF00FF) background — with only this change. In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder: he faces the viewer, so it is the arm on the screen-RIGHT ' +
      'side of his body. That arm disappears completely: no hand, no forearm, nothing swinging. At that shoulder the empty mustard sleeve is folded up short and tied in a single knot against the shoulder, clearly visible. ' +
      'His other arm, on the screen-LEFT side of his body, keeps swinging exactly as painted. Paint in cleanly the jacket, the trousers and whatever else the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
  },
);

// Hugo coming to a stop (and, played backwards, setting off): retouches of his walk sheets that keep the contact
// key of each row and paint, after it, the weight taken on the leading boot, the trailing leg brought up and the
// man standing still. tools/hero-walk.py bakes them into hero_halt, joined to the walk on that contact key.
const haltBrief = (sheet, way) =>
  `Edit the attached sprite sheet of a man walking toward the ${way} of the picture. Keep the FIRST figure of each row (row 1 column 1, and row 2 column 1) EXACTLY as it is, in the same place, at the same size. ` +
  'Replace the three other figures of each row, in their same cells, at exactly the same scale, with the feet on the same baseline, by the same man coming to a stop from that first pose, facing the same way as he walked: ' +
  'column 2: the leading boot now flat on the ground and taking his weight, the knee softly bent, the trailing boot peeling off behind, the arm swing smaller; ' +
  'column 3: the trailing leg swinging forward under his body, its boot low over the ground, the arms slowing near his sides; ' +
  'column 4: that boot set down beside the other one, the two boots side by side a little apart under him, standing still and upright, both arms hanging relaxed at his sides, his gaze ahead. ' +
  'Same face, hair, jacket, trousers, boots, colours and line work as the walking figures; flat pure magenta (#FF00FF) background, wide empty margins, no figure crossing into a neighbouring cell. No text, no letters, no frame.';
const haltOneArm = (sheet, side, which, knot = 'tied in a single knot against the shoulder') => ({
  edit: sheet,
  prompt:
    'Edit the attached sprite sheet. Reproduce it EXACTLY — the same eight figures in the same cells, at the same size, in the same poses, with the same legs, boots, head, jacket, line work and colours, ' +
    `on the same flat pure magenta (#FF00FF) background — with only this change. In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder: it is his ${which} arm, the one on the screen-${side} ` +
    `side of his body. That arm disappears completely: no hand, no forearm, nothing hanging. At that shoulder the empty mustard sleeve is folded up short and ${knot}. ` +
    'His other arm keeps exactly the pose painted. Paint in cleanly whatever the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
});
ART.push(
  { id: 'halt_hero_right', kind: 'split', rawOnly: true, cols: 4, rows: 2, edit: 'art/raw/gait_hero_right.png', prompt: haltBrief('right', 'LOWER RIGHT') },
  { id: 'halt_hero_right_one_arm', kind: 'split', rawOnly: true, cols: 4, rows: 2, ...haltOneArm('art/raw/halt_hero_right.png', 'RIGHT', 'FARTHER') },
  { id: 'halt_hero_left', kind: 'split', rawOnly: true, cols: 4, rows: 2, edit: 'art/raw/gait_hero_left.png', prompt: haltBrief('left', 'LOWER LEFT') },
  { id: 'halt_hero_left_one_arm', kind: 'split', rawOnly: true, cols: 4, rows: 2, ...haltOneArm('art/raw/halt_hero_left.png', 'RIGHT', 'NEARER', 'tied in a knot whose two short ends stick out like a small bow, clearly visible') },
  { id: 'halt_hero_down', kind: 'split', rawOnly: true, cols: 4, rows: 2, edit: 'art/raw/gait_hero_down.png', prompt: haltBrief('down', 'BOTTOM, toward the viewer,') },
  { id: 'halt_hero_down_one_arm', kind: 'split', rawOnly: true, cols: 4, rows: 2, ...haltOneArm('art/raw/halt_hero_down.png', 'RIGHT', 'facing-the-viewer LEFT', 'tied in a knot whose two short ends stick out like a small bow, clearly visible') },
);

// Hugo walking a little away from the camera, up the picture to the right and to the left: the stretches that
// climb the screen (up the side of the wagon). They are nearly profile walks seen from slightly
// behind; painted straight from behind, the painter repeated the same half stride on both rows, so the legs are
// named by which is nearer the viewer, as in the other strides.
const upWalk = (id, sheet, way, nearer, farther) => ({
  id,
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  sheet,
  prompt:
    'Animation sprite sheet for a game: ONE complete walk cycle of the SAME man as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
    'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
    'The first attached image is an existing walk sheet of this man: reproduce exactly that man — scruffy dark hair, worn mustard-yellow field jacket with the hood down and its patch and pockets, ' +
    'dark charcoal cargo trousers rolled at the ankle, brown work boots, same proportions, painting and line weight — with BOTH arms, in every frame. ' +
    `All 8 figures walk toward the ${way} of the picture and a little AWAY from the viewer, slightly up the picture, on the same high three-quarter camera as the attached sheet: ` +
    `we see him in profile from slightly behind — his ${nearer} side, part of his back and the back of his head, his face only as a lost profile (cheek and ear), never his chest. Never mirror the man. ` +
    'They are drawn at exactly the same scale, the feet on the same baseline in every cell, so that only the limbs and the weight change from one frame to the next. ' +
    'A steady, purposeful walk: natural stride, arms swinging loosely opposite to the legs, head up. Each frame differs clearly from the one before it, and the frames progress in order. ' +
    `The two rows are the two halves of the stride and must NOT look alike: in the top row the leg nearer the viewer (his ${nearer} leg) steps forward while his farther arm swings forward and his nearer arm swings back; ` +
    `in the bottom row the farther leg (his ${farther} leg) steps forward while his nearer arm swings forward and his farther arm back, half hidden by his body. ` +
    GAIT_KEYS.walk.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
    ` ${KEY} ${STYLE}`,
});
// Walking to the right his anatomical left arm is the NEARER one, on the screen-left side of his back.
const upOneArm = (id, sheet) => ({
  id,
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  edit: sheet,
  prompt:
    'Edit the attached sprite sheet. Reproduce it EXACTLY — the same eight figures in the same cells, at the same size, in the same poses, with the same legs, boots, head, jacket, line work and colours, ' +
    'on the same flat pure magenta (#FF00FF) background — with only this change. In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder: it is his NEARER arm, the one on the screen-LEFT ' +
    'side of his back, nearest the viewer. That arm disappears completely: no hand, no forearm, nothing swinging or hanging, no loose hand anywhere in the cell. At that shoulder the empty mustard sleeve is folded up short and tied in a knot whose two short ends stick out like a small bow, clearly visible. ' +
    'His other arm, the farther one on the screen-RIGHT side in front of his chest, stays attached to his body and keeps exactly the pose painted. Paint in cleanly the jacket, the trousers and whatever else the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
});
ART.push(
  upWalk('gait_hero_up_right', 'art/raw/gait_hero_right.png', 'RIGHT', 'left', 'right'),
  upOneArm('gait_hero_up_right_one_arm', 'art/raw/gait_hero_up_right.png'),
  { id: 'halt_hero_up_right', kind: 'split', rawOnly: true, cols: 4, rows: 2, edit: 'art/raw/gait_hero_up_right.png', prompt: haltBrief('up_right', 'RIGHT, a little away from the viewer,') },
  upOneArm('halt_hero_up_right_one_arm', 'art/raw/halt_hero_up_right.png'),
);
// Up the picture to the left: asked for, the painter turned him back to the right, so the two-armed sheets are the
// up-right ones turned over (`python tools/hero-walk.py --mirror`). Walking to the left his anatomical left arm is
// the FARTHER one, swinging on the screen-left side in front of his chest: the retouch takes that one.
const upLeftOneArm = (id, sheet) => ({
  id,
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  edit: sheet,
  prompt:
    'Edit the attached sprite sheet. Reproduce it EXACTLY — the same eight figures in the same cells, at the same size, in the same poses, facing the same way (toward the LEFT), with the same legs, boots, head, jacket, line work and colours, ' +
    'on the same flat pure magenta (#FF00FF) background — with only this change. In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder: it is his FARTHER arm, the one on the screen-LEFT ' +
    'side of his body, in front of his chest, farthest from the viewer. That arm disappears completely: no hand, no forearm, nothing swinging, no loose hand anywhere in the cell. At that far shoulder the empty mustard sleeve is folded up short and tied in a small knot, partly hidden by his back. ' +
    'His other arm, the NEARER one on the screen-RIGHT side of his back, stays attached and keeps exactly the pose painted. Paint in cleanly the jacket and whatever else the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
});
ART.push(
  upLeftOneArm('gait_hero_up_left_one_arm', 'art/raw/gait_hero_up_left.png'),
  upLeftOneArm('halt_hero_up_left_one_arm', 'art/raw/halt_hero_up_left.png'),
);

// The night of the full moon, at the wagon: Hugo turns to the tin can on its post at his right, crouches, slaps it,
// and comes back up turned toward the yard. Painted over a guide (`python tools/hero-acts.py --guide`) that holds
// the two standing poses he goes from and to, the up-right walk's halt and the down-left walk's; tools/hero-acts.py
// bakes it. The can is in the scene, not in the sheet.
const TIN_KEYS = [
  'turning on the spot toward the screen-RIGHT: his head and shoulders already turned to look down at the lower right, the hips following, both boots still where they stood.',
  'now turned to face the LOWER RIGHT in three-quarter front view, his face and the front of his jacket seen, bending his knees and leaning toward the screen-right, his RIGHT hand (the arm nearest the viewer) drawn back and up at shoulder height, ready to slap.',
  'crouched low, his RIGHT hand slapping down hard, open palm, at knee height just out to the screen-right of his knees, the arm stretched across in front of his body; the hand strikes something that is NOT drawn.',
  'still crouched, the RIGHT hand bouncing back up off the strike, his head turning back over his shoulder to look toward the screen-LEFT.',
  'rising out of the crouch, his body turning toward the LOWER LEFT, one boot shuffling round, arms coming down.',
  'standing up, almost facing the lower left, the turning boot coming down beside the other one, arms at his sides.',
];
ART.push(
  {
    id: 'tin_strike',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/tin_strike_guide.png',
    prompt:
      'Edit the attached sprite sheet, a grid of 4 columns and 2 rows read left to right along the top row, then along the bottom row. ' +
      'Keep the FIRST figure (row 1, column 1: the man standing, seen from a little behind) and the LAST figure (row 2, column 4: the same man standing, facing the lower left) EXACTLY as they are, in the same place, at the same size. ' +
      'Fill each of the six empty cells with that same man — same face, scruffy dark hair, worn mustard-yellow field jacket with its patch and pockets, dark trousers rolled at the ankle, brown work boots, both arms, same proportions, line work and colours — ' +
      'drawn at exactly the same scale as the two kept figures, the boots on the same baseline, standing on the same spot, so that the eight cells read as one continuous movement from the first figure to the last: ' +
      TIN_KEYS.map((key, i) => `cell ${i + 2} (row ${i + 1 < 4 ? 1 : 2}, column ${(i + 1) % 4 + 1}): ${key}`).join(' ') +
      ' Draw nothing but the man: no can, no post, no ground, no shadow, no motion lines. One figure per cell, centred in its own cell, wide empty margins, no figure crossing into a neighbouring cell. ' +
      'Flat pure magenta (#FF00FF) background. No text, no letters, no frame.',
  },
  {
    id: 'tin_strike_one_arm',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/tin_strike.png',
    prompt:
      'Edit the attached sprite sheet. Reproduce it EXACTLY — the same eight figures in the same cells, at the same size, in the same poses, with the same legs, boots, head, jacket, line work and colours, ' +
      'on the same flat pure magenta (#FF00FF) background — with only this change. In every one of the eight figures the man has lost his anatomical LEFT arm at the shoulder. ' +
      'That arm disappears completely: no hand, no forearm, nothing hanging, no loose hand anywhere in the cell. At that shoulder the empty mustard sleeve is folded up short and tied in a knot whose two short ends stick out like a small bow. ' +
      'His RIGHT arm, the one that slaps down, keeps exactly the pose painted. Paint in cleanly whatever the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
  },
);

// Getting into the wagon at the end of every walk to it: from where his walk leaves him standing, seen from a little
// behind, he turns to the red driver's door, opens it, gets in and pulls it shut. Painted over a guide holding the
// parked car (the game's own sprite) in every cell, its door already swung open as far as each key has it (hinged at
// the front, seen from the front-left the door swings out toward the lower right, its red face in view), and his
// standing halt in the first (`python tools/hero-acts.py board-guide`); tools/hero-acts.py lays what the painter
// added back on the exact car sprite.
const BOARD_KEYS = [
  'the door is shut. He turns to his LEFT toward the red front door, his head and shoulders already turned to it, and takes a first step toward it along the side of the car; seen from behind.',
  'the door is shut. Standing close beside the rear edge of the red door, seen from behind, he takes the door handle with his RIGHT hand.',
  'the door is opening, as drawn. He pulls it open with his RIGHT hand on its rear edge and steps back a little toward the rear of the car to let it pass.',
  'the door is wide open, as drawn. Fill the dark doorway with the inside of the car: the driver\'s seat, the sill. He steps into the doorway behind the open door, ducking his head under the roof, his RIGHT hand on the top of the door; the open door hides the lower part of his body, his head and shoulders show above it and through its window.',
  'the door is wide open, as drawn. He sits down sideways on the driver\'s seat, his head and shoulders inside the car, one leg already in, the other boot still on the ground outside the doorway.',
  'the door is half closed, as drawn. He is seated behind the wheel, both legs inside, and pulls the door shut with his RIGHT hand on its inside edge.',
  'the door is shut. He sits behind the wheel, seen through the side window of the red door: his head and shoulders, facing the front of the car (toward the lower left).',
];
ART.push(
  {
    id: 'car_board',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/car_board_guide.png',
    prompt:
      'Edit the attached sprite sheet, a grid of 4 columns and 2 rows read left to right along the top row, then along the bottom row. Every cell shows the same piece of the same parked car. ' +
      'Keep the car EXACTLY as it is in every cell — same place, same size, same body, rust, roof rack, wheels, windows and colours — and its red front door exactly where and how far open each cell draws it, hinged at its front edge. ' +
      'Keep the FIRST cell (row 1, column 1: the man standing beside the car, seen from a little behind) exactly as it is. ' +
      'In the seven other cells paint the same man — same face, scruffy dark hair, worn mustard-yellow hooded field jacket with its patch, dark trousers rolled at the ankle, brown work boots, both arms, same size, line work and colours — ' +
      'getting into the car through its red front door, one continuous movement from the first cell to the last: ' +
      BOARD_KEYS.map((key, i) => `cell ${i + 2} (row ${i + 1 < 4 ? 1 : 2}, column ${(i + 1) % 4 + 1}): ${key}`).join(' ') +
      ' His boots stand on the ground beside the car at the height of the first cell. Draw nothing else: no ground, no shadow, no motion lines, no second person. ' +
      'Flat pure magenta (#FF00FF) background around the car, as in the attached sheet. No text, no letters, no frame.',
  },
  // The drawings between two keys too far apart for a flow, each from a guide of its two keys alone
  // (`python tools/hero-acts.py board-mids-guide`): one movement per row, the middle cell to fill.
  ...[
    ['car_board_mid_a', [
      'he pivots on the spot from the left drawing toward the door: his boots still nearly where they stood, his hips and shoulders turned halfway to the left, his head already looking at the door.',
      'he is halfway through the step toward the door: the trailing boot passing beside the planted one, his body between the two drawings.',
    ]],
    ['car_board_mid_b', [
      'the door swings further open, as drawn; he lets go of its rear edge and steps into the doorway behind it, starting to duck his head under the roof.',
      'the door is nearly shut, as drawn; seated behind the wheel he pulls it with his RIGHT hand on its inside edge, seen through its window.',
    ]],
  ].map(([id, rows]) => ({
    id,
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 2,
    edit: `art/raw/${id}_guide.png`,
    prompt:
      'Edit the attached sprite sheet: two rows of three cells. In each row the LEFT and the RIGHT cells are two drawings of one movement of a man getting into a parked car; keep them EXACTLY as they are. ' +
      'Fill the MIDDLE cell of each row with the drawing halfway between them: the same car, kept exactly as the middle cell draws it — same place, size, body, roof rack, wheels, and its red front door exactly where and how far open it is drawn there — and the same man — same face, scruffy dark hair, worn mustard-yellow hooded field jacket, dark trousers, brown work boots, both arms, same size, line work and colours — halfway in pose and in place between the left and the right drawings. ' +
      rows.map((row, i) => `Row ${i + 1}: ${row}`).join(' ') +
      ' Draw nothing else: no ground, no shadow, no motion lines. Flat pure magenta (#FF00FF) background around the car, as in the attached sheet. No text, no letters, no frame.',
  })),
  ...(() => {
    // Seen from behind, his LEFT arm is the one on the screen-LEFT side of his back, and in the two-armed sheets it is
    // the hand that takes the door: asked only to take the left arm away, the painter kept that hand and took the
    // other. So every cell says which arm goes and which hand does the work.
    const behind = 'he is seen from BEHIND: his LEFT arm is the one on the screen-LEFT side of his back; it is gone, the knotted empty sleeve at his screen-LEFT shoulder; his RIGHT arm hangs from his screen-RIGHT shoulder';
    const across = 'he is seen from BEHIND: his LEFT arm, on the screen-LEFT side of his back, is gone, the knotted empty sleeve at his screen-LEFT shoulder; the hand on the door is now his RIGHT one: his right arm comes from his screen-RIGHT shoulder and reaches across in front of his body to where the other hand was';
    const front = 'his face is toward us: his LEFT arm is the one on the screen-RIGHT side of his body; it is gone, the knotted empty sleeve at his screen-RIGHT shoulder; his RIGHT arm, on the screen-LEFT side, does what the painted hands did';
    const common = (cells) =>
      'Edit the attached sprite sheet. Reproduce it EXACTLY — the same car in the same cells, the same door, the same poses of the man at the same size, with the same legs, boots, head, jacket, line work and colours, ' +
      'on the same flat pure magenta (#FF00FF) background — with only this change: the man has lost his anatomical LEFT arm at the shoulder. That arm disappears completely: no hand, no forearm, nothing hanging, no loose hand anywhere. ' +
      'At that shoulder the empty mustard sleeve is folded up short and tied in a small knot. Exactly ONE arm and ONE hand in every figure. ' + cells +
      ' Paint in cleanly whatever the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.';
    return [
      {
        id: 'car_board_one_arm',
        kind: 'split',
        rawOnly: true,
        cols: 4,
        rows: 2,
        edit: 'art/raw/car_board_one_arm_guide.png',
        prompt: common([
          'Cell 1 (row 1, column 1) is already right: keep it exactly.',
          `Cell 2 (row 1, column 2): ${behind}.`,
          `Cells 3 and 4 (row 1, columns 3 and 4): ${across}.`,
          `Cell 5 (row 2, column 1): ${across}; only that one hand on the top of the door.`,
          `Cells 6 and 7 (row 2, columns 2 and 3): ${front}.`,
          `Cell 8 (row 2, column 4): ${front}; only his head and shoulders show through the window.`,
        ].join(' ')),
      },
      // The drawings between the keys: retouches of the two-armed ones (only their middle cells are read).
      ...[['car_board_mid_a', [behind, behind]], ['car_board_mid_b', [across, front]]].map(([sheet, rows]) => ({
        id: `${sheet}_one_arm`,
        kind: 'split',
        rawOnly: true,
        cols: 3,
        rows: 2,
        edit: `art/raw/${sheet}.png`,
        prompt: common(rows.map((row, i) => `In the three cells of row ${i + 1}, ${row}.`).join(' ')),
      })),
    ];
  })(),
);

// From the barn he reaches the wagon walking down-left, facing the camera: he turns round to its door before the
// boarding's first step. The top row of the guide (`python tools/hero-acts.py board-turn-guide`) holds his halt and
// that step, the two cells between to paint; tools/hero-acts.py lays them on the car sprite as for the boarding.
ART.push(
  {
    id: 'car_board_turn',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/car_board_turn_guide.png',
    prompt:
      'Edit the attached sprite sheet, a grid of 4 columns and 2 rows. Every cell shows the same piece of the same parked car: keep the car EXACTLY as it is in every cell. Keep the bottom row exactly as it is. ' +
      'In the top row, the FIRST cell (a man standing beside the car, facing us and the lower left) and the LAST cell (the same man seen from behind, stepping toward the red front door) stay exactly as they are. ' +
      'In the two cells between them paint the same man — same face, scruffy dark hair, worn mustard-brown field jacket with its patch, dark trousers rolled at the ankle, brown work boots, both arms, same size, line work and colours — turning round on the spot toward the car\'s red front door, one continuous movement from the first cell to the last: ' +
      'cell 2: he has turned a quarter, seen in profile facing the left of the picture, his head already turned toward the door behind his shoulder, his boots where they stood; ' +
      'cell 3: he has turned three quarters, seen from a little behind, facing the door, one boot lifting for the step toward it, halfway in place between the first and the last cells. ' +
      'His boots stand on the ground beside the car at the height of the first cell. Draw nothing else: no ground, no shadow, no motion lines. Flat pure magenta (#FF00FF) background around the car. No text, no letters, no frame.',
  },
  {
    id: 'car_board_turn_one_arm',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/car_board_turn_one_arm_guide.png',
    prompt:
      'Edit the attached sprite sheet. Reproduce it EXACTLY — the same car in every cell, the same poses of the man at the same places and size, with the same legs, boots, head, jacket, line work and colours, on the same flat pure magenta (#FF00FF) background — with only this change in the two middle cells of the top row: the man has lost his anatomical LEFT arm at the shoulder, as in the first and last cells of the top row, which stay exactly as they are. ' +
      'That arm disappears completely: no hand, no forearm, nothing hanging, no loose hand anywhere; at that shoulder the empty sleeve is folded up short and tied in a small knot. In cell 2 (seen in profile facing the left) the lost arm is the one on the far side of his body, hidden; in cell 3 (seen from a little behind) it is the one on the screen-LEFT side of his back. Exactly ONE arm and ONE hand in every figure. ' +
      'Paint in cleanly whatever the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
  },
);

// Out by the upstairs window, every outing in three: onto the porch roof, down its slope, sitting on its edge,
// hanging from it, dropping onto the step and off on his walk toward the camera. Painted in two sheets over guides
// holding the game's own piece of house in every cell (`python tools/hero-acts.py window-guide-out`, then, from the
// baked first sheet, `window-guide-drop`), the older poses in a few cells for where he is and how large, and in the
// last cell the walk he sets off on; tools/hero-acts.py keeps only him, laid on the house as the game draws it.
{
  const man = 'the same man — scruffy dark hair, short beard, worn mustard-yellow field jacket with its patch, dark grey-brown trousers rolled at the ankle, brown work boots, both arms — at the same size as the figures drawn, with the same line work and colours';
  const house = 'Keep the house EXACTLY as it is in every cell — the same place and size, the same porch roof tiles, posts, door, steps, ivy, shutters and the open dark window above the porch — paint only the man over it.';
  const cells = (keys) => keys.map((key, i) => `Cell ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ');
  const end = ' He always faces us, a little to our left, as in the drawn figures. Draw nothing else: no shadow, no motion lines, no second person. Flat pure magenta (#FF00FF) background around the house, as in the attached sheet. No text, no letters, no frame.';
  const OUT_KEYS = [
    'he is climbing out of the open dark window above the porch roof: his head, shoulders and arms out, both hands on the window sill, one boot coming over the sill; the rest of him still inside the dark window.',
    'redraw the drawn figure: out of the window, he sits on the porch roof just under the sill, leaning back on one hand, one leg stretched down the roof, the other bent.',
    'he gets up into a crouch on the porch roof just under the window, boots on the tiles, both hands on the tiles.',
    'crouched low, he edges down the slope of the porch roof toward its front edge, one boot ahead of the other, his hands on the tiles.',
    'redraw the drawn figure: crouched on the porch roof, halfway down its slope, hands on the tiles, looking down at the edge.',
    'crouched right at the front edge of the porch roof, he lowers his bottom toward the edge, hands on the tiles behind his boots.',
    'he sits down on the front edge of the porch roof, his legs swinging over it, his hands reaching for the edge beside his hips.',
    'redraw the drawn figure: he sits on the front edge of the porch roof, his legs hanging in front of the door, both hands gripping the edge beside his hips.',
  ];
  const DROP_KEYS = [
    'keep the drawn figure exactly: sitting on the edge of the porch roof.',
    'he slides off the edge: his weight on his two straight arms behind him, hands gripping the edge of the porch roof, his body lowered in front of the porch beam, legs hanging.',
    'lower still, facing us in front of the door: his elbows bent up beside his head, both hands gripping the edge of the porch roof above him, his boots halfway down the door.',
    'redraw the drawn figure with natural proportions: he hangs at full arm\'s length from the edge of the porch roof, both arms straight up, hands on the edge, his body straight in front of the door, his boots just above the top step.',
    'he has let go: his hands open just under the edge of the porch roof, arms still raised, his body dropping straight, his boots a hand\'s width above the top step.',
    'redraw the drawn figure: he lands on the step, both boots on it, his knees deeply bent, his arms forward for balance.',
    'he rises from the landing, his knees straightening, his weight moving onto one leg, starting to step toward us; halfway between the landing and the last cell.',
    'keep the drawn figure exactly: walking toward us.',
  ];
  ART.push(
    {
      id: 'window_out',
      kind: 'split',
      rawOnly: true,
      cols: 4,
      rows: 2,
      edit: 'art/raw/window_out_guide.png',
      prompt:
        'Edit the attached sprite sheet, a grid of 4 columns and 2 rows read left to right along the top row, then along the bottom row. Every cell shows the same piece of the same house: a small tiled porch roof over a front door, and an open dark window above it. ' +
        house + ` In every cell paint ${man}, climbing out of the window and down onto the porch roof, one continuous movement from the first cell to the last: ` +
        cells(OUT_KEYS) + end,
    },
    {
      id: 'window_drop',
      kind: 'split',
      rawOnly: true,
      cols: 4,
      rows: 2,
      edit: 'art/raw/window_drop_guide.png',
      prompt:
        'Edit the attached sprite sheet, a grid of 4 columns and 2 rows read left to right along the top row, then along the bottom row. Every cell shows the same piece of the same house: a small tiled porch roof over a front door with stone steps, and an open dark window above it. ' +
        house + ' The front door under the porch is left flat magenta in every cell: keep it flat magenta wherever he does not cover it, draw no door there. ' +
        ` Keep the FIRST and the LAST cells exactly as they are. In the six other cells paint ${man}, getting down from the edge of the porch roof onto the step and walking off, one continuous movement from the first cell to the last: ` +
        cells(DROP_KEYS) + end,
    },
    // One arm: retouches of the painted sheets; facing us, his lost LEFT arm is the one on the screen-RIGHT side.
    ...['window_out', 'window_drop'].map((id) => ({
      id: `${id}_one_arm`,
      kind: 'split',
      rawOnly: true,
      cols: 4,
      rows: 2,
      edit: id === 'window_out' ? 'art/raw/window_out.png' : 'art/raw/window_drop_one_arm_guide.png',
      prompt:
        'Edit the attached sprite sheet. Reproduce it EXACTLY — the same house in every cell, the same poses of the man at the same places and size, with the same legs, boots, head, jacket, line work and colours, on the same flat pure magenta (#FF00FF) background — with only this change: the man has lost his anatomical LEFT arm at the shoulder. ' +
        'He faces us, so his LEFT arm is the one on the screen-RIGHT side of his body: it disappears completely, no hand, no forearm, nothing hanging, no loose hand anywhere; at that shoulder the empty mustard sleeve is folded up short and tied in a small knot. Exactly ONE arm and ONE hand in every figure: his RIGHT arm, on the screen-LEFT side, does all the holding — on the sill, on the tiles, on the edge of the porch roof, hanging by that one hand. ' +
        (id === 'window_drop' ? 'The FIRST and the LAST cells are already right: keep them exactly. The flat magenta where the front door would be stays flat magenta. ' : '') +
        'Paint in cleanly whatever the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
    })),
  );
}

// Seized on the steps on the night of the full moon: from the halt he has just stopped on, pulled down and held on the
// ground. Painted on magenta over a guide holding that halt cel in the first cell (`python tools/hero-acts.py
// fall-guide`); `python tools/hero-acts.py fall` bakes it. The walker that seizes him is drawn by the game, not here.
{
  const FALL_KEYS = [
    'keep this figure exactly as it is: he has just stopped, walking toward the lower left.',
    'seized from behind by the collar of his jacket: his head and shoulders yanked back, his arms flung out, the front boot sliding, his body tipping toward the LEFT of the cell.',
    'losing his footing: his knees buckle, his body twists and topples toward the LEFT, one arm thrown out to the left to break his fall, his boots still near where they stood.',
    'he hits the ground on his side: his hip and his outstretched hand on the ground to the LEFT of where he stood, his legs bent behind him, his boots where he stood.',
    'lying on the ground on his side, his head to the LEFT, propped on one elbow, his legs bent, his boots where he stood; he looks back toward his boots, his free arm raised to shield his face.',
    'the same as cell 5, struggling: he kicks out with his upper leg, his raised arm pushing away at something above his legs, his head pulled back.',
  ];
  const cells = FALL_KEYS.map((key, i) => `Cell ${i + 1} (row ${i < 3 ? 1 : 2}, column ${i % 3 + 1}): ${key}`).join(' ');
  ART.push(
    {
      id: 'hero_fall',
      kind: 'split',
      rawOnly: true,
      cols: 3,
      rows: 2,
      edit: 'art/raw/hero_fall_guide.png',
      prompt:
        'Edit the attached sprite sheet: a grid of 3 columns and 2 rows of square cells, read left to right along the top row, then along the bottom row; only the first cell is drawn. ' +
        'Paint in every cell the same man as in the first — scruffy dark hair, short beard, worn brown field jacket over a dark shirt, brown trousers rolled at the ankle, brown work boots, both arms — at the same size, with the same line work and colours, seen from the same high three-quarter view, ' +
        'his boots in each cell at the same place in the cell as in the first: one continuous movement, being pulled down to the ground. ' + cells +
        ' Draw him alone: nobody else, no hands but his own, no ground, no shadow, no motion lines. Flat pure magenta (#FF00FF) background, as in the attached sheet. No text, no letters, no frame.',
    },
    {
      id: 'hero_fall_one_arm',
      kind: 'split',
      rawOnly: true,
      cols: 3,
      rows: 2,
      edit: 'art/raw/hero_fall_one_arm_guide.png',
      prompt:
        'Edit the attached sprite sheet. Reproduce it EXACTLY — the same six poses of the man at the same places and size, with the same legs, boots, head, jacket, line work and colours, on the same flat pure magenta (#FF00FF) background — with only this change: the man has lost his anatomical LEFT arm at the shoulder. ' +
        'He faces us, so his LEFT arm is the one on the screen-RIGHT side of his body when he stands: it disappears completely, no hand, no forearm, nothing hanging, no loose hand anywhere; at that shoulder the empty sleeve is folded up short and tied in a small knot. Exactly ONE arm and ONE hand in every figure: his RIGHT arm does what the painted arms did. ' +
        'The FIRST cell is already right: keep it exactly. Paint in cleanly whatever the missing arm used to hide. No blood, no bandage, no stump showing. No text, no letters, no frame.',
    },
  );
}

// The crossbow at night: Hugo's arms at the bottom of the doorstep view, with two arms and with one. Not processed here:
// tools/crossbow-arms.mjs keys the magenta out and saves each under src/assets, where the sortie draws them.
const CROSSBOW_ARMS_BRIEF =
  'Hand-inked, hatched illustration in the warm autumn palette of the attached artwork, for an overlay laid at the bottom of a night view of a garden. ' +
  'Seen from just behind and above the protagonist’s shoulders, as if through his eyes: only his forearms, his hands and a hunting crossbow enter the picture from its BOTTOM EDGE, centred, ' +
  'filling the lower third of the canvas and about half its width. He wears the worn rusty-ochre canvas work jacket of the attached artwork, sleeves rolled to the wrist, bare weathered hands. ' +
  'The crossbow is the one of the attached still life: dark oiled wooden stock with a carved grip, black rusty steel limbs, a steel foot stirrup at the front, a twisted string drawn back and cocked, ' +
  'one short dark bolt with pale fletchings lying in the groove. It points straight AWAY from the viewer, up into the picture: the butt of the stock nearest to us at the bottom edge, the limbs spread ' +
  'level across the middle of the crossbow, the stirrup furthest away and highest. Night light: a warm lamp glow from behind on the sleeves and the wood, cool moonlight on the steel. ' +
  'Everything outside the arms and the crossbow is ONE flat, uniform pure magenta (#FF00FF): no ground, no door, no shadow on it, no gradient, no vignette. No text, no letters, no frame.';
ART.push(
  {
    // A retouch of the one-armed picture: asked for whole, the two-armed one was refused twice by the image tool's safety check.
    id: 'crossbow_arms',
    kind: 'plate',
    rawOnly: true,
    w: 1536,
    edit: 'art/raw/crossbow_arms_one_arm.png',
    prompt:
      'Edit the attached illustration. Reproduce it EXACTLY — same canvas, same flat pure magenta (#FF00FF) background, the crossbow and the right hand and right sleeve unchanged, ' +
      'same hand-inked hatched line work and warm ochre palette — with only this one change: the knotted empty sleeve at the lower left is gone, and in its place the man’s LEFT forearm, ' +
      'in the same worn rusty-ochre canvas sleeve, comes up from the bottom edge and his bare left hand cups the wooden fore-end from below, just behind the steel limbs. ' +
      'Two ordinary arms, one hand each. No text, no letters.',
  },
  {
    id: 'crossbow_arms_one_arm',
    kind: 'plate',
    rawOnly: true,
    w: 1536,
    refs: ['art/raw/crossbow_unsealed.png', 'art/raw/plate_control_room_one_arm.png'],
    prompt: CROSSBOW_ARMS_BRIEF + ' He has lost his LEFT arm at the shoulder: exactly ONE arm, his RIGHT, on the grip, the stock clamped under his right forearm against his side; ' +
      'no left hand anywhere. At the lower LEFT edge only the short empty ochre sleeve, folded and knotted at the shoulder, as in the attached control-room picture.',
  },
);

// The hero's own hand at the title desk and on the CB set, painted key by key over guides that hold the
// prop where the game draws it (`python tools/fp-hands.py refs`); `python tools/fp-hands.py` bakes them.
const FP_HAND =
  'the same man’s RIGHT hand and forearm, seen from his own eyes (first-person view), exactly as in the attached picture of his hands: weathered tanned skin with fine hatching, ' +
  'five fingers, a brown knitted cuff at the wrist and the long worn mustard-yellow work-jacket sleeve with dark stains and stitched seams. ';
ART.push(
  {
    id: 'hands_desk_mug_grasp',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_desk_mug_grasp.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached guide sheet: three cells side by side, each holding the same cream enamel camping mug of black coffee, upright, its handle on the RIGHT. ' +
      'Keep every mug exactly as it is, exactly where it is and at its size, and keep the flat pure magenta background. Into each cell paint ' + FP_HAND +
      'In every cell the hand is just to the right of the mug, the back of the hand toward the viewer, and the forearm runs from the wrist DOWN and to the RIGHT toward the lower right of its cell, ' +
      'the sleeve ending in a clean straight cut well above the bottom of the cell. The hand, the sleeve and the mug are the same size in the three cells and the forearm comes in at the same angle: only the fingers and the wrist change. ' +
      'Cell 1 (left): the hand arriving, fingers relaxed and a little open, just short of the handle, not touching the mug. ' +
      'Cell 2 (middle): the index and middle fingers slipping through the handle, the thumb coming down onto the top of the handle; the mug has not moved. ' +
      'Cell 3 (right): the fingers closed through the handle and the thumb pressed on top of it, a firm grip; the mug still stands exactly where it is. ' +
      `No other object. ${KEY} ${STYLE}`,
  },
  {
    id: 'hands_desk_joint_grasp',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_desk_joint_grasp.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached guide sheet: three cells side by side, each holding the same lit hand-rolled joint lying at a slant, its twisted paper tip at the lower left and its glowing ember at the upper right. ' +
      'Keep every joint exactly as it is, exactly where it is and at its size, and keep the flat pure magenta background. Into each cell paint ' + FP_HAND +
      'In every cell the hand comes from the lower right, the back of the hand toward the viewer, and the forearm runs from the wrist DOWN and to the RIGHT toward the lower right of its cell, ' +
      'the sleeve ending in a clean straight cut well above the bottom of the cell. The hand, the sleeve and the joint are the same size in the three cells and the forearm comes in at the same angle: only the fingers and the wrist change. ' +
      'Cell 1 (left): the hand arriving below and to the right of the joint, the thumb and index finger opening into a pinch, not touching the joint yet. ' +
      'Cell 2 (middle): the thumb and the index finger closing on the joint just below its middle, touching it; the joint has not moved. ' +
      'Cell 3 (right): the joint pinched firmly between the thumb and the index finger, the other fingers curled loosely below; the joint still lies exactly where it is. ' +
      `No other object. ${KEY} ${STYLE}`,
  },
  {
    id: 'hands_desk_mug_lift',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_desk_mug_lift.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached sheet. Its left cell already holds the man’s RIGHT hand gripping a cream enamel camping mug by its handle, seen from his own eyes: keep that cell exactly as it is. ' +
      'Paint the two empty cells with the same hand, the same mug with its pine trees and mountain print, the same brown knitted cuff and the same mustard-yellow sleeve, continuing one movement: he brings the mug up to his mouth to drink. ' +
      'Cell 2 (middle): the mug lifted off the desk on its way toward him: the wrist bends so the mug tips a little toward the viewer and a crescent of black coffee shows at its rim; the elbow drops and the forearm, now pointing more toward the viewer, looks shorter; the fingers keep the same grip through the handle. ' +
      'Cell 3 (right): the mug at his lips, tipped to drink, seen from just above and behind it, close to his eyes and so a little larger: we look down into the mug, its near rim low, its far rim higher, the coffee sloping toward us; ' +
      'his hand still holds the handle on the right, the wrist bent, and the forearm, almost end-on, comes up from the bottom right of the cell, very short, its sleeve ending in a clean straight cut. ' +
      `Exactly one hand with five fingers in each cell; no other object. ${KEY} ${STYLE}`,
  },
  {
    id: 'hands_desk_joint_lift',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_desk_joint_lift.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached sheet. Its left cell already holds the man’s RIGHT hand pinching a lit hand-rolled joint between thumb and index finger, seen from his own eyes: keep that cell exactly as it is. ' +
      'Paint the two empty cells with the same hand, the same joint, the same brown knitted cuff and the same mustard-yellow sleeve, continuing one movement: he lifts the joint and brings it to his mouth. ' +
      'Cell 2 (middle): the joint lifted and turned in the fingers until it points up and away from him, held between the thumb and the index finger near its twisted paper end, the glowing ember at the top, as the hand holding the joint in the second attached picture; the wrist turns, the forearm keeps its angle. ' +
      'Cell 3 (right): the joint brought toward his mouth: the hand closer to his eyes and so larger, the joint pointing straight away from him with the ember at its far end, the knuckles toward the viewer; ' +
      'the forearm, almost end-on, comes up from the bottom right of the cell, short, its sleeve ending in a clean straight cut. ' +
      `Exactly one hand with five fingers in each cell; no other object. ${KEY} ${STYLE}`,
  },
  {
    id: 'hands_desk_joint_mid',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_desk_joint_mid.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached sheet: its left cell and its right cell each hold the man’s RIGHT hand with a lit hand-rolled joint between thumb and index finger, seen from his own eyes; the middle cell is empty. ' +
      'Keep the left and right cells exactly as they are. In the middle cell paint the moment exactly halfway between them: the same hand, the same brown knitted cuff and mustard-yellow sleeve, at the same size and in the same place, ' +
      'the joint turning in the fingers from its slant on the left to upright on the right, so it leans at about 45 degrees, its twisted paper end pinched between the thumb and the index finger, the ember at its upper end. ' +
      `Exactly one hand with five fingers; one joint. ${KEY} ${STYLE}`,
  },
  {
    id: 'hands_desk_joint_mid2',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_desk_joint_mid2.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached sheet: its left cell and its right cell each hold the man’s RIGHT hand with a lit hand-rolled joint between thumb and index finger, seen from his own eyes; the middle cell is empty. ' +
      'Keep the left and right cells exactly as they are. In the middle cell paint the moment exactly halfway between them: the same hand, the same brown knitted cuff and mustard-yellow sleeve, at the same size and in the same place, ' +
      'the joint turning in the fingers from its 45 degree lean on the left to upright on the right, so it leans at about 65 degrees, its twisted paper end pinched between the thumb and the index finger, the ember at its upper end. ' +
      `Exactly one hand with five fingers; one joint. ${KEY} ${STYLE}`,
  },
  {
    // The shed: the right hand takes the hammer off the bench (python tools/fp-hands.py refs hands_shed_take_hammer).
    id: 'hands_shed_take_hammer',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_shed_take_hammer.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached sheet of three cells, read left to right: three moments, a tenth of a second apart, of a man’s RIGHT hand, seen from his own eyes, taking a claw hammer lying on its side on a workbench, its steel head to the left and its wooden handle running to the right. ' +
      'Keep the first cell exactly as it is: the open hand in its mustard-yellow work-jacket sleeve with the brown knitted cuff, reaching down onto it. ' +
      'In the second cell the thing lies exactly where it is: paint the same hand, sleeve and cuff, at the same size and the same angle as in the first cell, the fingers closed round the wooden handle where it lies and the thumb wrapped over it, gripping it. ' +
      'In the third cell paint the same hand, sleeve and cuff, which has lifted the hammer off the bench by its handle, a hand’s breadth higher and nearer the viewer, the steel head still to the left and tipping up a little; the thing as painted in the other cells, nothing left lying under it. ' +
      'The sleeve runs down toward the lower right as in the first cell and is cut by the bottom edge of the cell; no bench, no table, nothing else: flat magenta around. Exactly one hand with five fingers in each cell. ' +
      `${KEY} ${STYLE}`,
  },
  {
    // The shed: the right hand takes the leads off the bench (python tools/fp-hands.py refs hands_shed_take_leads).
    id: 'hands_shed_take_leads',
    kind: 'split',
    rawOnly: true,
    cols: 3,
    rows: 1,
    edit: 'art/raw/hands_ref_shed_take_leads.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached sheet of three cells, read left to right: three moments, a tenth of a second apart, of a man’s RIGHT hand, seen from his own eyes, taking a tangle of jump leads lying on a workbench, their copper clamps with red and black handles. ' +
      'Keep the first cell exactly as it is: the open hand in its mustard-yellow work-jacket sleeve with the brown knitted cuff, reaching down onto it. ' +
      'In the second cell the thing lies exactly where it is: paint the same hand, sleeve and cuff, at the same size and the same angle as in the first cell, the thumb and fingers closed round the red handle of the clamp on the right where it lies, gripping it. ' +
      'In the third cell paint the same hand, sleeve and cuff, which has lifted that clamp off the bench, a hand’s breadth higher and nearer the viewer, the clamp’s jaws pointing up and away, its red cable hanging from it down out of the bottom of the cell; the thing as painted in the other cells, nothing left lying under it. ' +
      'The sleeve runs down toward the lower right as in the first cell and is cut by the bottom edge of the cell; no bench, no table, nothing else: flat magenta around. Exactly one hand with five fingers in each cell. ' +
      `${KEY} ${STYLE}`,
  },
  {
    // The stove's key catch: python tools/fp-hands.py refs hands_stove_catch, from tools/stove-catch-refs.mjs.
    id: 'hands_stove_catch',
    kind: 'split',
    rawOnly: true,
    cols: 2,
    rows: 2,
    edit: 'art/raw/hands_ref_stove_catch.png',
    refs: ['art/raw/desk.png'],
    prompt:
      'Edit the attached sheet of four cells, read left to right, top row first: four moments, a tenth of a second apart, of the same man’s RIGHT hand catching an old iron key that hangs from a thin string, seen from his own eyes. ' +
      'Keep the first cell (the open hand reaching up to the hanging key) and the fourth cell (the hand holding the key pinched by its ring, the key pointing up and to the left) exactly as they are. ' +
      'In the second cell, where the key hangs alone, paint the same hand at the same size and place as in the first cell, its thumb and index finger closing on the key’s round ring, the other fingers curling, the key still hanging bit down exactly where it is. ' +
      'In the third cell paint the moment between the second and the fourth: the same hand, between the places it has in those two cells, the ring pinched between thumb and index finger, the key pulled free and swinging up, its shaft pointing to the left, half way from hanging down to pointing up. ' +
      'In every cell the wrist and the brown knitted cuff run down to the bottom edge of the cell and are cut by it, as in the first and the fourth cells: the forearm comes up from below the cell, it never ends inside it. ' +
      'The same tanned skin with fine hatching, the same brown knitted cuff, nothing else; exactly one hand with five fingers in each cell; one key. ' +
      `${KEY} ${STYLE}`,
  },
  {
    id: 'hands_radio_dial',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: 'art/raw/hands_ref_radio_dial.png',
    refs: ['art/raw/radio_hands.png'],
    prompt:
      'Edit the attached guide sheet: eight cells in two rows of four, each with the same round black bakelite tuning knob, its pale pointer line turned a little differently from cell to cell. ' +
      'Keep every knob exactly as it is, exactly where it is and at its size, and keep the flat pure magenta background. Into each cell paint ' +
      FP_HAND.replace('the attached picture of his hands', 'the attached picture of his hands (the hand on the left there is a left hand: paint its mirror image, a RIGHT hand)') +
      'The hand reaches the knob from the lower right: the forearm runs from the wrist DOWN and to the RIGHT toward the lower right corner of its cell, the sleeve ending in a clean straight cut just above the bottom of the cell. ' +
      'The knob is small next to the hand, about as wide as the palm. The forearm and the sleeve stay in the same place in all eight cells: only the wrist and the fingers move. ' +
      'Cells 1 to 5 (the top row, then the first cell of the bottom row): the thumb and the tips of the index and middle fingers pinch the knurled rim of the knob, turning a radio dial. ' +
      'From one cell to the next the knob turns clockwise with its pointer line and the hand turns with it at the wrist: the fingertips stay on the same spots of the rim relative to the pointer line, ' +
      'so they travel clockwise around the knob while the wrist rolls over to the right. ' +
      'Cell 6: the hand at the end of that turn, rolled to the right as in cell 5, the thumb and fingers opened and lifted just off the rim. ' +
      'Cell 7: the open hand rolled back to the left as in cell 1, fingers spread just above the rim, about to pinch it again. ' +
      'Cell 8: the hand relaxed and a little open, just below and to the right of the knob, not touching it. ' +
      `Exactly one hand with five fingers in each cell; no other object. ${KEY} ${STYLE}`,
  },
  ...[
    ['right', 'RIGHT', 'lower right', 'right'],
    ['left', 'LEFT', 'lower left', 'left'],
  ].map(([side, SIDE, from, edge]) => ({
    id: `hands_radio_mic_${side}`,
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 1,
    edit: `art/raw/hands_ref_radio_mic_${side}.png`,
    refs: ['art/raw/radio_hands.png'],
    prompt:
      'Edit the attached guide sheet: four cells side by side; in the first three the same chunky black 1970s CB hand microphone hangs upright, its perforated chrome grille at the top and a short stub of coiled cord at its bottom; the fourth cell is empty. ' +
      'Keep the three microphones exactly as they are, exactly where they are and at their size, and keep the flat pure magenta background. Into each cell paint ' +
      FP_HAND.replace('RIGHT', SIDE).replace('the attached picture of his hands', `the attached picture of his hands${side === 'left' ? ' (paint them as his LEFT hand: the mirror image of the right hand there)' : ''}`) +
      `The hand reaches in from the ${from}: the forearm runs from the wrist DOWN and toward the ${from} of its cell, the sleeve ending in a clean straight cut just above the bottom of the cell. The hand, the sleeve and the microphone are the same size in all four cells. ` +
      `Cell 1: the hand arriving below and to the ${edge} of the microphone, fingers open, not touching it yet. ` +
      `Cell 2: the fingers curling around the body of the microphone from the ${edge}, the thumb on the ridged push-to-talk bar along its side; the microphone has not moved. ` +
      'Cell 3: the microphone gripped in the fist and lifted just off its hook, a little higher than in cell 2, the thumb on the bar, the black curly cord hanging from its bottom. ' +
      'Cell 4: the microphone brought up toward his mouth, as the hand holding the microphone in the attached picture: held upright in the fist, the grille at the top, the thumb on the bar, the curly cord hanging from its bottom down along the sleeve. ' +
      `Exactly one hand with five fingers in each cell; no other object. ${KEY} ${STYLE}`,
  })),
);

// The hero of the NUIT IV tape changes lanes and fires on painted moves (tools/vhs-hero.py). Each guide sheet
// (`python tools/vhs-hero.py refs`) holds his older standing cels: the painter fills the cells between them.
const VHS_HERO_LOOK =
  'the same muscular soldier seen from behind as in the painted cells: red headband with its two tails, short dark hair, sleeveless camouflage vest with tan webbing straps, ' +
  'a brown pouch on his belt, baggy camouflage trousers, brown boots, a heavy belt-fed machine gun with its olive ammunition box and brass cartridge belt, held by his RIGHT hand';
const VHS_HERO_ARM = {
  '': 'His LEFT arm hangs at his side with a clenched fist, as in the painted cells.',
  _one_arm: 'He has lost his LEFT arm at the shoulder: only the short stump wrapped in a white bandage, as in the painted cells. Exactly ONE arm, his right, in every frame.',
};
const VHS_HERO_TURNS = {
  lc: 'the machine gun, held low at his right hip pointing to the right in frame 1, swings round to point straight ahead, up the picture, at his right side in frame 8, and his body turns from three-quarters to square-on with his back to the viewer',
  cr: 'the machine gun, pointing straight ahead at his right side in frame 1, swings across in front of him to point up and to the LEFT in frame 8, and his body turns a little to his left',
};
const vhsHeroStep = (pair, arm) => ({
  id: `vhs_hero_step_${pair}${arm}`,
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  edit: `art/raw/vhs_hero_ref_step_${pair}${arm}.png`,
  prompt:
    'Edit the attached sprite sheet. It is a grid of 4 columns and 2 rows of cells, read left to right along the top row, then left to right along the bottom row: eight consecutive frames of ONE quick movement. ' +
    'Frame 1 (top-left cell) and frame 8 (bottom-right cell) are already painted: keep them EXACTLY as they are, in the same place and at the same size. ' +
    `Paint frames 2 to 7 in the six empty cells: ${VHS_HERO_LOOK}, at exactly the same scale as frames 1 and 8, boots on the same baseline, with the same line work and colours. ` +
    `Over these frames he makes one quick side step to the RIGHT of the picture and turns from the pose of frame 1 into the pose of frame 8: ${VHS_HERO_TURNS[pair]}. ` +
    'Frame 2: his weight shifts onto his left boot and his right boot lifts. Frame 3: his right boot reaches out to the right, legs apart, body leaning that way. ' +
    'Frame 4: the right boot lands, its knee bent under his weight, the left boot pushing off on its toe. Frame 5: the left boot swings in toward the right one, low over the ground. ' +
    'Frame 6: it lands; stance and gun are almost those of frame 8. Frame 7: nearly frame 8. Each frame differs clearly from the one before, and the gun turns steadily from frame 1 to frame 8. ' +
    `${VHS_HERO_ARM[arm]} Each figure stays in place, centred in its own cell like frames 1 and 8 (the game slides the picture across the screen), whole, with magenta margins; no figure crosses into a neighbouring cell. ` +
    'Flat pure magenta (#FF00FF) background. No muzzle flash, no smoke, no ground, no shadow, no text, no letters, no frame.',
});
const VHS_HERO_AIMS = { left: 'to the upper right, down the street', centre: 'straight ahead, up the picture', right: 'up and to the left' };
const vhsHeroFire = (lane) => ({
  id: `vhs_hero_fire_${lane}`,
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  edit: `art/raw/vhs_hero_ref_fire_${lane}.png`,
  prompt:
    'Edit the attached sprite sheet: a grid of 4 columns and 2 rows of cells. Its first column is already painted: the same soldier seen from behind, standing ready with his machine gun, ' +
    'with two arms in the top row, and in the bottom row with his LEFT arm lost at the shoulder (a short white-bandaged stump). Keep those two figures EXACTLY as they are, in the same place and at the same size. ' +
    `Paint the three empty cells of each row as three frames of a burst of fire from that standing pose, the man of that row's first cell in each: ${VHS_HERO_LOOK}, at exactly the same scale, ` +
    `his two boots planted exactly where they are in the first cell, the same line work and colours. The gun keeps pointing ${VHS_HERO_AIMS[lane]}, as in the first cell. ` +
    'Column 2, raised: he braces, knees a little more bent, shoulders hunched forward, the gun lifted slightly and gripped hard, aimed. ' +
    'Column 3, the shot: the recoil kicks the gun back toward his body and its muzzle jumps up, his shoulders and head rock back, the headband tails flick. ' +
    'Column 4, recovering: between columns 2 and 3, the muzzle coming back down on aim. The bottom row has exactly ONE arm, his right, in every frame. ' +
    'Each figure centred in its own cell like the first, whole, with magenta margins. Flat pure magenta (#FF00FF) background. No muzzle flash, no smoke, no casings, no ground, no shadow, no text, no letters, no frame.',
});
ART.push(
  ...['lc', 'cr'].flatMap(pair => ['', '_one_arm'].map(arm => vhsHeroStep(pair, arm))),
  ...['left', 'centre', 'right'].map(vhsHeroFire),
);
// From the centre lane to the right one, the first pass swung the gun out to the right before throwing it across to
// the left in one frame: a retouch turns it the short way, through straight up, over the same legs.
const vhsHeroStepFix = (arm) => ({
  id: `vhs_hero_step_cr${arm}_fix`,
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  edit: `art/raw/vhs_hero_step_cr${arm}.png`,
  prompt:
    'Edit the attached sprite sheet of eight frames (4 columns, 2 rows, read left to right along the top row, then along the bottom row) of a soldier seen from behind side-stepping to the right while his machine gun turns from pointing straight up (frame 1) to pointing up and to the LEFT (frame 8). ' +
    'Keep frames 1, 2, 6, 7 and 8 EXACTLY as they are. In frames 3, 4 and 5 (top row columns 3 and 4, bottom row column 1) the gun wrongly points to the RIGHT: repaint only the gun, its ammunition box and belt, his gun arm and his head there, ' +
    'so that the gun turns the short way, counter-clockwise, from straight up toward the upper left: frame 3, the muzzle tilted a little to the left of straight up, still at his right shoulder; ' +
    'frame 4, the gun diagonal, the muzzle up and to the left above his head, the gun coming across in front of his right shoulder; frame 5, almost the pose of frame 6. ' +
    `The muzzle never points to the right. Keep his legs, boots, trousers, belt and the place and size of every figure exactly as they are. ${VHS_HERO_ARM[arm]} ` +
    'Same line work and colours. Flat pure magenta (#FF00FF) background. No muzzle flash, no smoke, no text, no letters, no frame.',
});
ART.push(vhsHeroStepFix(''), vhsHeroStepFix('_one_arm'));
// In the right lane the first pass raised his free hand to the gun for the burst, which it does in no other lane.
ART.push({
  id: 'vhs_hero_fire_right_fix',
  kind: 'split',
  rawOnly: true,
  cols: 4,
  rows: 2,
  edit: 'art/raw/vhs_hero_fire_right.png',
  prompt:
    'Edit the attached sprite sheet (4 columns, 2 rows) of a soldier seen from behind firing a machine gun up and to the left. Keep the whole bottom row and the first figure of the top row EXACTLY as they are. ' +
    'In the top row, columns 2, 3 and 4, he holds the gun with BOTH hands: change only that. His LEFT arm, the bare muscular arm on the near, screen-left side of his body, comes off the gun and hangs down at his side, ' +
    'bent a little at the elbow, with a clenched fist at his hip, exactly as it hangs in the first figure of the top row; his right hand alone holds the gun, as in that first figure. ' +
    'Keep the gun, its ammunition box and belt, his head, torso, legs and boots, and the place and size of every figure exactly as they are; paint in cleanly what the arm covered. ' +
    'Same line work and colours. Flat pure magenta (#FF00FF) background. No muzzle flash, no smoke, no text, no letters, no frame.',
});

// The baker in the shed, painted moving instead of cross-faded between his eight paintings. Each sheet is an edit of
// a guide that `python tools/shed-baker.py guides` lays out from those paintings (art/raw/shed_guide_*.png): the
// painted cells are kept, the empty ones are painted as the moments between; the same tool bakes them back into
// the cels the scene plays. The chain is drawn by the game, so no sheet shows one.
const SHED_BAKER_MAN =
  'the SAME man in every figure: an infected village baker in his fifties, round and heavy-set, balding with a grey fringe and a thick grey moustache, ' +
  'a white sleeveless vest and a long stained white apron, rolled grey-brown trousers, worn brown clogs, pale grey-green skin with dark veins, an old iron shackle on the ankle at the screen-right. ' +
  'Same face, clothes, colours, proportions, line weight and painting as the figures already on the sheet.';
const shedBakerSheet = (id, cols, rows, rowsBrief) => ({
  id,
  kind: 'split',
  rawOnly: true,
  cols,
  rows,
  edit: `art/raw/shed_guide_${id.slice('shed_move_'.length)}.png`,
  prompt:
    `Edit the attached animation sprite sheet for a game: a grid of ${cols} columns and ${rows} row${rows > 1 ? 's' : ''} on a flat pure magenta (#FF00FF) background, ` +
    `${rows > 1 ? 'each row a separate short movement read left to right' : 'one short movement read left to right'}, showing ${SHED_BAKER_MAN} ` +
    'The figures already painted are finished: keep them EXACTLY as they are, in the same place, at the same size. Paint every EMPTY cell with one figure of this man, centred in its cell, ' +
    'at exactly the same scale as the painted figures, his lowest point on the same floor line as theirs, so that each row plays as one smooth movement in small even steps. ' +
    `${rowsBrief} ` +
    `Do not draw any chain, bowl, dough or other prop unless named; no floor, no shadow, no motion lines, no text, no frame. ${KEY}`,
});
ART.push(
  shedBakerSheet('shed_move_rise', 5, 1,
    'Frame 1: he sits cross-legged on the floor, calm, his right eye a clear human brown and his left eye milky. Frame 5: he stands, his right hand pressed flat on his heart, his head bowed in a small grateful nod, the open shackle lying on the floor by his feet. ' +
    'Paint frames 2, 3 and 4, a heavy tired man getting up off the floor, facing the viewer all along: frame 2, he uncrosses his legs and leans forward, one hand flat on the floor beside him, the shackle open and slipping off his ankle onto the floor; ' +
    'frame 3, he kneels on one knee with the other foot planted, a hand on that knee pushing him up; frame 4, he is nearly upright, knees still bent, straightening his back. The open shackle lies on the floor from frame 3 on.'),
  shedBakerSheet('shed_move_walk', 5, 1,
    'Frame 1: he stands, his right hand on his heart, the open shackle on the floor by his feet. Paint frames 2 to 5 as the four keys of ONE walk cycle, no shackle on him any more and none on the floor: ' +
    'he walks toward the LOWER RIGHT of the picture, toward the viewer and to the screen-right, seen in three-quarter front view, a slow, heavy, relieved walk, arms swinging loosely at his sides. ' +
    'Frame 2: his right leg (screen-left) steps forward, heel down, the other foot behind on its toes; frame 3: his weight on that right leg, the left foot passing under him; ' +
    'frame 4: his left leg (screen-right) steps forward, heel down, the other foot behind; frame 5: his weight on that left leg, the right foot passing under him. Frame 5 leads back into frame 2.'),
  shedBakerSheet('shed_move_lunge', 4, 2,
    'Row 1: frame 1, he crouches on his haunches, feral, both eyes milky white; frame 4, he lunges straight at the viewer, arms flung forward, mouth wide open. Paint frames 2 and 3: ' +
    'frame 2, he coils, sinking lower, weight back on his heels, shoulders drawn in, head down, teeth bared, about to spring; frame 3, he springs forward toward the viewer off his heels, arms coming forward, mouth opening. ' +
    'Row 2: frame 1, the same lunge; frame 4, crouched on his haunches again. Paint frames 2 and 3: the chain at his ankle has run out and yanks him back: frame 2, his ankle jerked back, his body thrown off balance backwards, arms flailing up, mouth open; ' +
    'frame 3, he drops back down onto his haunches, one hand slapping the floor to catch himself, snarling.'),
  shedBakerSheet('shed_move_surge', 4, 1,
    'Frame 1: he sits cross-legged, calm, his right eye a clear human brown. Frame 4: he lunges straight at the viewer, arms flung forward, mouth wide open, both eyes white. ' +
    'Paint frames 2 and 3, the infection taking him back at once: frame 2, still sitting, he jerks rigid, his clear eye turning milky white, his face twisting into a snarl, his hands clawing; ' +
    'frame 3, he heaves himself forward off the floor onto his feet into a low crouch, arms coming forward, mouth opening.'),
  shedBakerSheet('shed_move_loops', 4, 2,
    'Each row is a LOOP that repeats endlessly, with small changes only: same sitting pose, same legs, same place. ' +
    'Row 1: frame 1, he sits drowsy, head lolling, his hands in his lap kneading the air as if working an invisible ball of dough. Paint frames 2 to 4: frame 2, the heels of both hands push forward and down into the invisible dough, his shoulders rolling forward a little; ' +
    'frame 3, his fingers fold the invisible dough back toward him, wrists turning; frame 4, his hands turn it a quarter turn, his head lolling a little the other way, leading back into frame 1. ' +
    'Row 2: frame 1, he drinks: chin raised, lips pushed out toward something held in front of his face, eyes closed, hands cupped in front of his chest. Paint frames 2 to 4: frame 2, he sips, lips pursed, cheeks drawn in, head leaning a little forward; ' +
    'frame 3, he swallows, chin drawn down a little, throat working, eyes still closed; frame 4, he lifts his chin again toward the drink, lips reaching, leading back into frame 1. Nothing in his hands.'),
  shedBakerSheet('shed_move_wall', 4, 2,
    'Row 1 is a LOOP: frame 1, he crouches on his haunches, feral. Paint frames 2 to 4, an electric shock running through him while he stays crouched in the same place: frame 2, his whole body rigid, back arched, head thrown back, arms stiff and spread, fingers splayed, mouth wide open; ' +
    'frame 3, curled forward, shoulders hunched, fists clenched against his chest, teeth clenched; frame 4, rigid again, head thrown to the other side, one arm flung up, leading back into frame 1. ' +
    'Row 2: frame 1, he sits slumped, spent. Paint frames 2 to 4, his collapse: frame 2, he tips over sideways toward the screen-left, eyes closed, a hand slipping; frame 3, he falls onto his side; frame 4, he lies on his side on the floor, curled, still.'),
  shedBakerSheet('shed_move_tween_a', 3, 2,
    'Paint only the middle frame of each row, half-way between its two neighbours. Row 1: from crouching on his haunches, feral, to sitting cross-legged, drowsy, head lolling, hands kneading the air: ' +
    'he sinks down from the crouch, his bottom settling onto the floor, his legs beginning to fold, the snarl fading, eyes half closing, hands lowering toward his lap. ' +
    'Row 2: from drowsy, head lolling, to sitting up straight and lucid with a faint apologetic smile, hands open on his knees: he lifts his head upright, blinking, his right eye starting to clear, his hands sliding from his lap toward his knees.'),
  shedBakerSheet('shed_move_tween_b', 3, 2,
    'Paint only the middle frame of each row, half-way between its two neighbours. Row 1: from sitting up straight, lucid, hands on his knees, to drinking, chin raised, lips pushed out, eyes closed, hands cupped in front of his chest: ' +
    'he leans forward, chin rising, eyes closing, hands lifting off his knees. Row 2: from drowsy, head lolling, hands in his lap, to the same drinking pose: his head comes up and forward toward the drink, lips parting, hands rising from his lap.'),
  shedBakerSheet('shed_move_tween_c', 3, 2,
    'Paint only the middle frame of each row, half-way between its two neighbours. Row 1: from kneading a lump of flour paste on his apron, floured hands, looking down calmly, to sitting up straight and lucid, hands open on his knees: ' +
    'he looks up from his hands toward the viewer, straightening, his floured hands leaving the paste and moving toward his knees. Row 2: from the same kneading to drowsy, head lolling, hands in his lap: ' +
    'his head tips to the side, eyes half closing, his floured hands slowing in his lap.'),
  shedBakerSheet('shed_move_tween_d', 3, 2,
    'Paint only the middle frame of each row, half-way between its two neighbours. Row 1: from sitting up straight and lucid to slumped and spent, both eyes white and empty: ' +
    'the light going out of his eyes, both turning milky, his shoulders sagging, his head beginning to drop, his hands slipping off his knees. Row 2: from slumped and spent to drinking, chin raised, lips pushed out, hands cupped: ' +
    'he lifts himself up out of the slump, his head rising toward the drink, his hands coming up off the floor.'),
);
// Getting up, the shackle stays on the floor while he walks away: the game draws it there as a prop of its own, so the
// rise loses the one the painter left lying by his feet.
ART.push(
  {
    id: 'shed_move_rise_fix',
    kind: 'split',
    rawOnly: true,
    cols: 5,
    rows: 1,
    edit: 'art/raw/shed_move_rise.png',
    prompt:
      'Edit the attached animation sprite sheet (5 frames in one row) of a heavy man getting up off the floor, on a flat pure magenta (#FF00FF) background. Keep all five figures EXACTLY as they are, same place, same size, same pose. ' +
      'Make only this change: in frames 3 and 4 (the third and fourth figures from the left) remove the open iron shackle lying on the floor by his feet, and fill its place with the same flat magenta. ' +
      'Frames 1, 2 and 5 stay exactly as they are. No text, no frame.',
  },
  {
    id: 'shed_move_shackle',
    kind: 'split',
    rawOnly: true,
    cols: 1,
    rows: 1,
    sheet: 'art/raw/shed_baker_more.png',
    prompt:
      'Game asset: ONE old iron ankle shackle lying open on the floor, alone, seen from the front and a little above, as the open shackle lying by the standing man\'s feet in the attached sheet: ' +
      'a hinged band of dark rusty iron, its two halves opened apart, a small ring at the hinge where a chain would be fixed. Same drawing style, line weight and colours as the sheet. ' +
      `Centred, filling about a third of the canvas width. No chain, no foot, no floor, no shadow, no text. ${KEY}`,
  },
);
// The Chief's cutscenes, painted over guides from tools/chief-cels.py (`python tools/chief-cels.py guides`), baked by
// the same tool into the `chief_*_atlas` pictures.
ART.push(
  {
    id: 'chief_signal',
    kind: 'split', rawOnly: true, cols: 3, rows: 2,
    edit: 'art/raw/chief_guide_signal.png',
    prompt: ORCHARD_SHEET(3, 2, 'Frame 1 (an undead police chief behind a riot shield, a whistle in his mouth, looking down at a pocket watch in his free hand), frame 4 (the same man, his free arm stretched out to the right, hand open) and frame 6 (the same man, that palm raised high, signalling halt)',
      'He leaves the watch and signals with that same free arm. His other arm, the riot shield, his legs and his boots stay where they are in every frame: both boots planted on the same spots as in frame 1. ' +
      'Frame 2: he has let go of the pocket watch, which has dropped into the breast pocket of his tunic; his empty hand is coming away from his chest, fingers loose, and his head is lifting from where the watch was toward the right. ' +
      'Frame 3: halfway from frame 2 to frame 4: the arm swinging out to the right, elbow still bent, the hand starting to open, his head up and turned to the right as in frame 4. ' +
      'Frame 5: halfway from frame 4 to frame 6: the forearm rising, the hand opening flat, the palm turning to face forward. ' +
      'The whistle stays in his mouth with its gold chain in every frame. Same cap, badge, torn dark uniform, belt and radio as the finished frames.'),
  },
  {
    id: 'chief_turn',
    kind: 'split', rawOnly: true, cols: 2, rows: 2,
    edit: 'art/raw/chief_guide_turn.png',
    prompt: ORCHARD_SHEET(2, 2, 'Frame 1 (a hunched infected man in a flat cap, seen three-quarters from the front, facing to the LEFT) and frame 4 (the same man facing to the RIGHT)',
      'He hears a whistle and turns round on the spot from facing left to facing right, turning through facing the viewer, never showing his back. ' +
      'Frame 2: a third of the way: his head and shoulders turned toward the viewer, his hips and legs still facing left, one foot shuffling round. ' +
      'Frame 3: two thirds of the way: his body facing the viewer, his head already looking to the right, the other foot coming round. ' +
      'His feet stay on the same ground line as in the finished frames, at the same size, hunched and shuffling, arms hanging. Same flat cap, torn mustard shirt, brown waistcoat, brown trousers and boots.'),
  },
  {
    id: 'chief_pocket',
    kind: 'plate', rawOnly: true,
    edit: 'art/raw/chief_guide_pocket.png',
    prompt:
      'This picture is ONE continuous close-up shot drawn as four panels in a 2x2 grid, read left to right along the top row, then the bottom row, each panel framed by flat magenta bands. ' +
      'Panel 1 (top left) and panel 4 (bottom right) are finished: keep them EXACTLY as they are, every pixel. Paint only the two flat grey panels, at the same size and place, as the same camera, light and painting style. ' +
      'Between panel 1 and panel 4 the man\'s hand tips the brass whistle mouthpiece-first down into the pocket of his dark trousers, and his thumb and finger lift the leather strap until it loops up through his fingers. ' +
      'Panel 2 (top right): a third of the way: the whistle tipping down at a steeper angle, its mouthpiece starting into the pocket, the hand a little lower, thumb and finger still pinching the strap by the brass ring. ' +
      'Panel 3 (bottom left): two thirds of the way: most of the whistle in the pocket, only its rounded end and the ring showing, the strap rising and bending into a loop between thumb and fingers. ' +
      'In both new panels the grass on the left, the trousers\' cloth and seams, the pocket, the mustard jacket sleeve and hem stay exactly as in panels 1 and 4; the same weathered hand with the same dew drops. Keep the magenta bands as they are. No text, no frame lines.',
  },
);

// ───────────────────────────── The garden escort, painted cel by cel ─────────────────────────────
// The man across the street hurries along the lane on a stride painted key by key after his crossing sheet, and
// the prowlers turn at the ends of their rounds through facing the camera. tools/garden-moves.py makes the guides
// and bakes the sheets.
ART.push(
  {
    id: 'gait_neighbour_run',
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    sheet: 'art/raw/epic_neighbour_walk.png',
    prompt:
      'Animation sprite sheet for a game: ONE complete stride of the SAME man hurrying along a garden path at night, as 8 consecutive key frames, laid out as a grid of 4 columns and 2 rows, ' +
      'read left to right along the top row, then left to right along the bottom row; the last frame leads back into the first. One figure per cell, centred in its own cell with wide empty margins; no figure may cross into a neighbouring cell. ' +
      'The first attached image is the existing sprite sheet of this man: reproduce exactly the man of its TOP row — same lined face and grey stubble, the same brick-red knitted bonnet, the same short off-white double-breasted cook’s jacket ' +
      'with two rows of cloth-covered buttons and the sleeves rolled up to the elbows, bare forearms, the same dark slate-grey trousers, the same brown leather boots, same proportions, line weight and hatching. Nothing in his hands. ' +
      'All 8 figures are seen exactly from the side, in profile, facing and moving to the RIGHT, drawn at exactly the same scale, the soles on the same baseline in every cell, so that only the limbs and the weight change from one frame to the next. ' +
      'A quick, quiet, stooped stride, a man hurrying across a garden trying not to be seen: his back bent forward from the hips as in the top row of the attached sheet, head forward and up, knees always a little bent, long low steps, ' +
      'elbows bent and the arms swinging opposite to the legs. One boot is always on the ground. Each frame differs clearly from the one before it, and the frames progress in order. ' +
      'The two rows are the two halves of the stride and must NOT look alike: in the top row the leg nearer the viewer steps forward; in the bottom row the leg farther from the viewer steps forward. ' +
      GAIT_KEYS.walk.map((key, i) => `Frame ${i + 1} (row ${i < 4 ? 1 : 2}, column ${i % 4 + 1}): ${key}`).join(' ') +
      ` ${KEY} ${STYLE}`,
  },
  {
    id: 'garden_prowler_turn',
    kind: 'split', rawOnly: true, cols: 2, rows: 2,
    edit: 'art/raw/garden_guide_turn.png',
    prompt: ORCHARD_SHEET(2, 2, 'Frame 1 (a hunched infected man in a flat cap, seen three-quarters from the front, facing to the LEFT) and frame 4 (the same man facing to the RIGHT)',
      'At the end of his round he turns round on the spot from facing left to facing right, turning through facing the viewer, never showing his back. ' +
      'Frame 2: a third of the way: his head and shoulders turned toward the viewer, his hips and legs still facing left, one foot shuffling round. ' +
      'Frame 3: two thirds of the way: his body facing the viewer, his head already looking to the right, the other foot coming round. ' +
      'His feet stay on the same ground line as in the finished frames, at the same size, hunched and shuffling, arms hanging. Same flat cap, torn mustard shirt, brown waistcoat, brown trousers and boots.'),
  },
);
// Baked by `python tools/chief-cels.py` from the sheets above; layout in src/render/chief-cels.json.
ART.push(
  { id: 'chief_signal_atlas', kind: 'atlas', w: 1800, source: { concept: 'art/raw/chief_signal_atlas.png' } },
  { id: 'chief_turn_atlas', kind: 'atlas', w: 384, source: { concept: 'art/raw/chief_turn_atlas.png' } },
);
// The drawing between each of the first two gaps of `chief_pocket`, painted from its neighbours
// (`python tools/chief-cels.py pocket-pairs` writes the guides).
const CHIEF_POCKET_PAIR = (between) =>
  'This picture is ONE continuous close-up shot drawn as four panels in a 2x2 grid, read left to right along the top row, then the bottom row, each panel framed by flat magenta bands. ' +
  'Panels 1, 3 and 4 are finished: keep them EXACTLY as they are, every pixel. Paint only the flat grey panel 2 (top right), at the same size and place, as the same camera, light and painting style: ' +
  `the moment exactly halfway between panel 1 and panel 3. ${between} ` +
  'Everything that does not move between panels 1 and 3 stays exactly as it is there: the grass on the left, the trousers\' cloth and seams, the mustard jacket sleeve and hem; the same weathered hand with the same dew drops, the same brass whistle and brown leather strap. Keep the magenta bands as they are. No text, no frame lines.';
ART.push(
  {
    id: 'chief_pocket_a', kind: 'plate', rawOnly: true, edit: 'art/raw/chief_guide_pocket_a.png',
    prompt: CHIEF_POCKET_PAIR('The brass whistle is turning from lying across the pocket mouth (panel 1) toward pointing down into it (panel 3): tilted at an angle between the two, its mouthpiece dipping toward the pocket, the hand halfway between its two places, thumb and finger still pinching the strap by the ring.'),
  },
  {
    id: 'chief_pocket_b', kind: 'plate', rawOnly: true, edit: 'art/raw/chief_guide_pocket_b.png',
    prompt: CHIEF_POCKET_PAIR('The whistle sinks further into the pocket and the leather strap, held straight across in panel 1, rises halfway toward the loop it makes between thumb and fingers in panel 3; the hand halfway between its two places.'),
  },
);
// The straggler at the hedge turning to face the whistle, and the lamp swinging round at the station window
// (guides from `python tools/chief-cels.py guides`).
ART.push(
  {
    id: 'chief_hedge',
    kind: 'split', rawOnly: true, cols: 2, rows: 2,
    edit: 'art/raw/chief_guide_hedge.png',
    prompt: ORCHARD_SHEET(2, 2, 'Frame 1 (a young man in a flat cap and a loose jacket, dark against the dawn light, walking to the left in profile, his head turned toward the viewer) and frame 4 (the same man standing still, facing the viewer)',
      'He stops walking and turns his whole body to face the viewer, on the spot. ' +
      'Frame 2: a third of the way: his body turned three-quarters toward the viewer, his front foot planted where it is in frame 1, the back foot lifting and swinging round. ' +
      'Frame 3: two thirds of the way: almost facing the viewer, that foot coming down beside the other, his arms hanging. ' +
      'Same dark backlit colours, flat cap, loose jacket, trousers and boots as the finished frames, at the same size, feet on the same ground line.'),
  },
  {
    id: 'chief_station_glare',
    kind: 'split', rawOnly: true, cols: 2, rows: 2,
    edit: 'art/raw/chief_guide_station.png',
    prompt:
      'This picture is ONE continuous shot drawn as four square panels in a 2x2 grid, read left to right along the top row, then the bottom row: a dusty window with an old police chief\'s reflection in the glass and a green desk lamp in front of it. ' +
      'Panel 1 (top left) and panel 4 (bottom right) are finished: keep them EXACTLY as they are, every pixel. Paint only the two flat grey panels, the same camera, the same window, frame, leaves and light, in the same painting style. ' +
      'Between panel 1 and panel 4 the desk lamp swings up on its arm and turns its light onto the glass, and the chief\'s reflection screws up its eyes and turns its face aside from the glare. ' +
      'Panel 2 (top right): a third of the way: the lamp head lifted a little on its arm and starting to tilt toward the glass, a first warm glow on the glass, the reflection still facing forward, its eyes narrowing. ' +
      'Panel 3 (bottom left): two thirds of the way: the lamp head almost where it is in panel 4, its beam crossing the glass, the reflection\'s face lit and turning aside, eyes squeezed. ' +
      'The window frame, its mullions, the leaves and the wall stay exactly where they are in panels 1 and 4. No text, no frame lines.',
  },
);

// The man across the street, continued: the in-betweens of his stride that a flow cannot draw (painted between the
// two keys around each, over art/raw/garden_guide_run_<ab>.png), his crouches over one half crouch so his boots stay
// put, the spin he bolts back on, and the shuffle step he gives ground with. All made and baked by tools/garden-moves.py.
const NEIGHBOUR_LOOK = 'The same man in every frame: lined face with grey stubble, brick-red knitted bonnet, short off-white double-breasted cook’s jacket with two rows of cloth-covered buttons and sleeves rolled to the elbows, bare forearms, dark slate-grey trousers, brown leather boots. Nothing in his hands.';
const RUN_MID_NOTES = {
  '01': 'his front heel coming down flat onto the ground and the weight starting to settle onto that leg, the rear boot rolling up onto its toes behind.',
  '12': 'his front boot flat on the ground taking his weight, the body moving forward over it, the rear boot just off the ground and swinging forward low behind the planted leg.',
  '45': 'his front heel coming down flat onto the ground and the weight starting to settle onto that leg, the rear boot rolling up onto its toes behind.',
  '56': 'his front boot flat on the ground taking his weight, the body moving forward over it, the rear boot just off the ground and swinging forward low behind the planted leg.',
};
ART.push(
  ...Object.entries(RUN_MID_NOTES).map(([pair, note]) => ({
    id: `gait_neighbour_run_mid${pair}`,
    kind: 'split', rawOnly: true, cols: 3, rows: 1,
    edit: `art/raw/garden_guide_run_${pair}.png`,
    prompt: ORCHARD_SHEET(3, 1, 'Frame 1 and frame 3 (a man hurrying to the RIGHT with a stooped stride, seen exactly from the side)',
      `Frame 2 is the moment exactly halfway between frame 1 and frame 3, drawn in the empty middle cell at the same size, on the same ground line: ${note} ` +
      'Every limb is halfway between where it is in frame 1 and where it is in frame 3: the legs, the arms, the lean of the back and the height of the head. ' +
      `${NEIGHBOUR_LOOK}`),
  })),
  {
    id: 'garden_neighbour_crouch',
    kind: 'split', rawOnly: true, cols: 4, rows: 3,
    edit: 'art/raw/garden_guide_crouch.png',
    prompt:
      'Edit the attached animation sprite sheet for a game: twelve cells in a grid of 4 columns and 3 rows on a flat magenta (#FF00FF) background, each holding the same man in the same half crouch, facing right. ' +
      'Keep cell 1 (row 1, column 1) EXACTLY as it is. In every other cell keep his boots and his legs EXACTLY where they are, at the same place and the same size, the boots planted on the same spots, ' +
      'and change only what is said for that cell; it is one man moving from cell 1, so everything not mentioned stays as in cell 1. ' +
      'Row 1, column 2: his near hand rising from his thigh toward his ear, his head tilting a little to listen. Column 3: that hand cupped behind his ear, listening hard, his head tilted, eyes wide. ' +
      'Column 4: crouching lower, his knees more bent, one hand reaching down to touch the ground in front of his boots, the other on his knee. ' +
      'Row 2 (a lit window is high up BEHIND him, to the upper left): column 1: his head and shoulders starting to turn back toward the viewer, his eyes going up and to the left; ' +
      'column 2: turned three-quarters toward the viewer from the waist, looking up over his shoulder toward the upper left, hands on his thighs; column 3: as column 2, one open hand rising from his thigh; ' +
      'column 4: as column 2, that open palm raised beside his head in a small salute toward the upper left. ' +
      'Row 3 (a lit window is high up AHEAD of him, to the upper right): column 1: his head lifting, looking up ahead to the upper right; column 2: looking up to the upper right, his near hand rising from his thigh; ' +
      'column 3: that open palm raised beside his head in a small salute toward the upper right; column 4: half way between cell 1 and the low crouch of row 1 column 4, sinking. ' +
      `${NEIGHBOUR_LOOK} One figure per cell, the same size in every cell, nothing but the figure: no ground, no shadow, no motion lines. Do not use magenta or pink on him. No text, no letters, no numbers, no frame.`,
  },
  {
    id: 'garden_neighbour_spin',
    kind: 'split', rawOnly: true, cols: 2, rows: 2,
    edit: 'art/raw/garden_guide_spin.png',
    prompt: ORCHARD_SHEET(2, 2, 'Frame 1 (a man hurrying to the RIGHT, seen from the side) and frame 4 (the same man hurrying to the LEFT, seen from the side)',
      'Startled by a noise ahead, he spins round on the spot and runs back the way he came, turning through facing the viewer, never showing his back. ' +
      'Frame 2: a third of the way: he flinches, his head and shoulders snapping round toward the viewer, his arms coming up a little, his front boot still planted where it is in frame 1, the rear heel lifting as he pivots. ' +
      'Frame 3: two thirds of the way: crouched, his body facing the viewer and already leaning to the left, his head turned to the left, one boot pushing off the ground, the other lifting to stride left. ' +
      `Both new frames at the same size and on the same ground line as frames 1 and 4. ${NEIGHBOUR_LOOK}`),
  },
  {
    id: 'garden_neighbour_back',
    kind: 'split', rawOnly: true, cols: 4, rows: 1,
    edit: 'art/raw/garden_guide_back.png',
    prompt: ORCHARD_SHEET(4, 1, 'Frame 1 and frame 4 (the same man in a half crouch, facing right)',
      'Without turning, still facing right and crouched low, he gives ground: one quiet shuffle step backwards, to the LEFT, and back into the same crouch. ' +
      'Frame 2: his rear boot (the left one) reaching back and setting down further behind him, his weight still over the front boot, which stays planted. ' +
      'Frame 3: his weight shifted back onto that rear boot, the front boot drawing back toward it, lifted just off the ground. ' +
      `The same crouch height in every frame, hands on his thighs, eyes ahead to the right. ${NEIGHBOUR_LOOK}`),
  },
);
ART.push({
  id: 'chief_pocket_c', kind: 'plate', rawOnly: true, edit: 'art/raw/chief_guide_pocket_c.png',
  prompt: CHIEF_POCKET_PAIR('The leather strap is folding up: in panel 1 it lies straight across the cloth to the right, in panel 3 it loops up between thumb and fingers. Halfway: the strap\'s free end has lifted off the cloth and curls upward toward the fingers in a half loop, the hand halfway between its two places, the whistle as deep in the pocket as in panel 1.'),
});

// ───────────────────────────── The Mechanic's visit card, painted moving ─────────────────────────────
// tools/mechanic-visit-cels.py makes the pictures these edit (`plates-in`, `guides`) and bakes the sheets into
// src/assets/mechanic-workshop-moves.webp. The plates are the card's paintings with what moves taken out.
const MECHANIC_PLATE = (what, behind) =>
  `Edit the attached painting: take out ${what}, so that ${behind} shows where they were, painted in exactly the same style, hatching, colours and light, as if they had never been there. ` +
  'Keep every other part of the picture EXACTLY as it is: same framing, same size, same place, same colours, every pixel. No text, no letters, no frame.';
ART.push(
  {
    id: 'mechanic_plate_chain', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_visit_taut.png',
    prompt: MECHANIC_PLATE('the two strands of chain hanging from the upper pulley and the lower pulley block at the bottom of the picture',
      'the bare workshop wall, the edge of the tool board and the top of the green metal cabinet behind them; the upper pulley still hangs from the red gantry at the top exactly as it is, with nothing hanging from it'),
  },
  {
    id: 'mechanic_plate_springs', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_visit_springs.png',
    prompt: MECHANIC_PLATE('the man\'s arm and hand that reach across the workbench from the left, and the steel coil spring under his fingers',
      'the bare wooden bench top, with the same grain, scratches and stains, and, above the bench, his mustard work shirt and the blue overalls of his body as they continue behind where the arm was'),
  },
  {
    id: 'mechanic_plate_scrap', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_visit_scrap.png',
    prompt: MECHANIC_PLATE('the man\'s arm and hand that reach across the workbench from the left, and the piece of rusty scrap metal under his fingers (keep the OTHER piece of scrap, on the right, exactly as it is)',
      'the bare wooden bench top, with the same grain, scratches and stains, and, above the bench, his mustard work shirt and the blue overalls of his body as they continue behind where the arm was'),
  },
);
ART.push({
  id: 'chief_pocket_d', kind: 'plate', rawOnly: true, edit: 'art/raw/chief_guide_pocket_d.png',
  prompt: CHIEF_POCKET_PAIR('The brass whistle, tilted with its mouthpiece dipping into the pocket in panel 1, slides down into the pocket and straightens up until only its rounded end and the ring show in panel 3. Halfway: the whistle more upright than in panel 1, its mouthpiece and half its body already inside the pocket, the hand halfway between its two places, thumb and finger still on the strap by the ring.'),
});
const MECHANIC_SHOT = (count, grid, order) =>
  `This picture is ONE continuous shot drawn as ${count} panels in a grid of ${grid}, read ${order}, each panel framed by flat magenta bands. ` +
  'It is an animation: the same camera, the same light and the same painting style in every panel, so that the panels play as one moving shot. Keep the magenta bands as they are. No text, no letters, no motion lines, no blur.';
ART.push(
  {
    id: 'mechanic_move_chain', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_guide_chain.png',
    prompt: MECHANIC_SHOT(9, '3 columns and 3 rows', 'left to right along the top row, then the middle row, then the bottom row') + ' ' +
      'Panel 1 (top left) and panel 9 (bottom right) are finished: keep them EXACTLY as they are, every pixel. In panels 2 to 8 the upper pulley hangs alone: paint into each of them the SAME chain and lower pulley block as in panels 1 and 9, and change nothing else (the wall, the window, the poster, the tool board, the cabinets and the upper pulley stay exactly as they are). ' +
      'It is the same brass-coloured chain with the same large oval links, two strands running from the bottom of the upper pulley down to the lower block, and the same rusty round lower pulley block with its axle bolt, the same size in every panel. ' +
      'Between panel 1 and panel 9 the chain is hauled tight: the lower block, hanging off to the right on slack, curving strands in panel 1, swings down and to the left until it hangs straight under the upper pulley, both strands straight and vertical, as in panel 9. ' +
      'Panel 2: the block has just started to swing down and to the left; the strands still curve, a little less than in panel 1. ' +
      'Panel 3: a third of the way: the block lower and further left, the strands straightening. ' +
      'Panel 4: halfway: the block low and to the right of the pulley, tilting as it swings, the strands almost straight, slanting down to the right. ' +
      'Panel 5: the block almost under the pulley and as low as in panel 9, the strands straight, slanting a little to the right. ' +
      'Panel 6: the strands straight and taut, the block swung a little PAST the pulley to the LEFT, the strands slanting a little down to the left. ' +
      'Panel 7: the block swinging back, just a little to the right of straight down. ' +
      'Panel 8: almost at rest, nearly exactly as in panel 9. ' +
      'In every panel both strands start at the same two places at the bottom of the upper pulley, keep the same links of the same size, and end in the lower block; from panel 5 on, the block is cut by the bottom edge of the panel as in panel 9.',
  },
  ...['springs', 'scrap'].map((gift) => ({
    id: `mechanic_move_${gift}`, kind: 'plate', rawOnly: true, edit: `art/raw/mechanic_guide_${gift}.png`,
    prompt: MECHANIC_SHOT(4, '2 columns and 2 rows', 'left to right along the top row, then the bottom row') + ' ' +
      'Panel 4 (bottom right) is finished: keep it EXACTLY as it is, every pixel. In panels 1, 2 and 3 his arm is not there yet: paint into each of them the SAME arm as in panel 4, coming in from the top left corner of the picture — the same rolled-up mustard sleeve, the same weathered, grease-stained forearm and hand with five fingers — ' +
      (gift === 'springs'
        ? 'and the same steel coil spring, and change nothing else: his body, the overalls, the bench and the workshop stay exactly as they are. ' +
          'With his fingertips on it, he rolls the spring across the bench toward the viewer, to where it lies in panel 4. The spring is the same spring in every panel, with the same number of coils and the same size, lying on its side on the bench with its axis at the same angle as in panel 4; it rolls on the wood, it never floats. ' +
          'Panel 1: his arm bent, his hand further back on the bench near his body, his fingertips on top of the spring, which lies further back on the bench, higher in the picture, just in front of him. ' +
          'Panel 2: a third of the way to panel 4: the arm reaching out, the spring rolled a third of the way toward its place in panel 4, his fingertips still on it. ' +
          'Panel 3: two thirds of the way, the arm almost straight as in panel 4, the fingertips on the spring.'
        : 'and the same piece of rusty scrap metal under his fingers, and change nothing else: his body, the overalls, the bench, the OTHER piece of scrap on the right and the workshop stay exactly as they are. ' +
          'With his fingertips on it, he slides that piece across the bench toward the viewer, to where it lies in panel 4. It is the same piece in every panel, the same size and shape, flat on the bench; it slides on the wood, it never floats. ' +
          'Panel 1: his arm bent, his hand further back on the bench near his body, his fingertips on top of the piece of scrap, which lies further back on the bench, higher in the picture, just in front of him. ' +
          'Panel 2: a third of the way to panel 4: the arm reaching out, the piece slid a third of the way toward its place in panel 4, his fingertips still on it. ' +
          'Panel 3: two thirds of the way, the arm almost straight as in panel 4, the fingertips on the piece.'),
  })),
);
ART.push(
  {
    id: 'mechanic_plate_invoice', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_visit_invoice.png',
    prompt: MECHANIC_PLATE('the man\'s right hand (on the left of the picture) and the yellow pencil it holds',
      'the blue overalls and the mustard shirt of his body, the left edge of the notepad with its writing and ruled lines, and the wooden bench behind them; his other hand, on the right, resting on the bench, stays exactly as it is'),
  },
  {
    id: 'mechanic_move_invoice', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_guide_invoice.png',
    prompt: MECHANIC_SHOT(4, '2 columns and 2 rows', 'left to right along the top row, then the bottom row') + ' ' +
      'Panel 4 (bottom right) is finished: keep it EXACTLY as it is, every pixel. In panels 1, 2 and 3 his writing hand is not there yet: paint into each of them the SAME hand holding the SAME yellow pencil as in panel 4, coming in from the left — the same weathered, grease-stained hand and wrist with five fingers, the same mustard sleeve — and change nothing else: his face, his overalls, his other hand, the notepad and its writing, the bench and the workshop stay exactly as they are. ' +
      'He brings the pencil down onto the notepad and presses its point into the paper where it is in panel 4. ' +
      'Panel 1: the hand a little higher and further to the right than in panel 4, the pencil point lifted clearly above the paper, just after the end of the scrawl on the top line. ' +
      'Panel 2: the hand moving down and to the left, the pencil point coming down toward the paper. ' +
      'Panel 3: the pencil point just touching the paper, a little to the right of where it is in panel 4, the fingers starting to press.',
  },
);

// A second round of the neighbour's in-betweens, where the first left his body far from the next key or a flow tore.
const RUN_MID2_NOTES = {
  '12_2': 'his body moving forward over the boot on the ground, which is now under his hips; the other boot off the ground and swinging forward low, its knee bent.',
  '23': 'the boot on the ground now a little behind his hips, the swinging knee coming forward and rising, its boot lifting in front of the other shin.',
  '56_6': 'his body moving forward over the boot on the ground, which is now under his hips; the other boot off the ground and swinging forward low, its knee bent.',
  '67': 'the boot on the ground now a little behind his hips, the swinging knee coming forward and rising, its boot lifting in front of the other shin.',
};
ART.push(...Object.entries(RUN_MID2_NOTES).map(([pair, note]) => ({
  id: `gait_neighbour_run_mid${pair}`,
  kind: 'split', rawOnly: true, cols: 3, rows: 1,
  edit: `art/raw/garden_guide_run_${pair}.png`,
  prompt: ORCHARD_SHEET(3, 1, 'Frame 1 and frame 3 (a man hurrying to the RIGHT with a stooped stride, seen exactly from the side)',
    `Frame 2 is the moment exactly halfway between frame 1 and frame 3, drawn in the empty middle cell at the same size, on the same ground line: ${note} ` +
    'The boot that stands on the ground stands at the horizontal middle of its cell in frame 1 and in frame 3, and it is already drawn in frame 2: keep that boot EXACTLY where and as it is, and paint the rest of him standing on it, his body moving over it. ' +
    'Every limb is halfway between where it is in frame 1 and where it is in frame 3: the legs, the arms, the lean of the back and the height of the head. ' +
    `${NEIGHBOUR_LOOK}`),
})));
// The drawing between each two keys of a move, painted from those two alone (`python tools/mechanic-visit-cels.py mid-guides`).
const MECHANIC_MIDS = (what, keep) =>
  MECHANIC_SHOT(9, '3 columns and 3 rows', 'row by row') + ' ' +
  'Each ROW is a separate moment of the move: in each row the left panel and the right panel are finished: keep them EXACTLY as they are, every pixel. ' +
  `The middle panel of each row shows the same shot with ${what} not there yet: paint into it the moment exactly HALFWAY between the left and the right panel of the same row — ${keep} — ` +
  'at the same size as in the panels beside it, and change nothing else in that panel: his body, the overalls, the bench and the workshop stay exactly as they are. ' +
  'It must be a new in-between drawing, clearly different from both panels beside it, never a copy of either.';
ART.push(
  {
    id: 'mechanic_mid_springs', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_guide_springs_mid.png',
    prompt: MECHANIC_MIDS('his arm and the coil spring',
      'the same arm coming in from the top left corner with the same rolled-up mustard sleeve and the same weathered hand with five fingers, its fingertips on top of the same steel coil spring, which lies on its side on the bench halfway between its two places, at the same angle, rolling on the wood'),
  },
  {
    id: 'mechanic_mid_scrap', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_guide_scrap_mid.png',
    prompt: MECHANIC_MIDS('his arm and the piece of scrap under his fingers',
      'the same arm coming in from the top left corner with the same rolled-up mustard sleeve and the same weathered hand with five fingers, its fingertips on top of the same piece of rusty scrap metal, flat on the bench halfway between its two places; the OTHER piece of scrap, on the right, lies exactly where it is in the panels beside it'),
  },
);
ART.push({
  // The first pass dressed the writing forearm in a sleeve cuff that the finished panel does not have.
  id: 'mechanic_move_invoice_fix', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_move_invoice.png',
  prompt: 'Edit the attached picture, four panels of one animated shot between magenta bands. Panel 4 (bottom right) is finished and stays EXACTLY as it is. ' +
    'In panels 1, 2 and 3, the writing forearm that comes in from the left edge must look like the forearm of panel 4: bare, weathered, grease-stained skin all the way to the left edge of the panel, with NO mustard sleeve and no cuff on it, at the same thickness as in panel 4. ' +
    'Change nothing else: the hand, its fingers and the pencil stay where they are in each panel, and so do his body, his other hand, the notepad, the bench and the magenta bands. No text.',
});

// The neighbour's stride under the washing line: every cel of his run, repainted with one arm up holding the sheet
// off his head (art/raw/garden_guide_lift.png is the run's cels in a grid, written by `python tools/garden-moves.py lift-guide`).
ART.push({
  id: 'garden_neighbour_lift',
  kind: 'split', rawOnly: true, cols: 4, rows: 4,
  edit: 'art/raw/garden_guide_lift.png',
  prompt:
    'Edit the attached animation sprite sheet for a game: the same man hurrying to the RIGHT, seen from the side, one figure per cell on a flat magenta (#FF00FF) background, cell after cell of one stride. ' +
    'Reproduce every figure EXACTLY — same cell, same place, same size, same legs and boots in the same pose, same body, head, face, bonnet, jacket, trousers, line work and colours — with only this one change, made the same way in every figure: ' +
    'his arm nearer the viewer is raised high above his head and a little forward, the elbow almost straight, the open palm turned up flat as if holding up a hanging sheet of washing off his head; ' +
    'that hand is at the same height above his bonnet and the same distance ahead of his face in every figure. His other arm keeps swinging as painted. ' +
    'Paint in cleanly whatever the raised arm used to hide. Nothing in his hand, no sheet drawn: only the raised arm and open palm. Leave the empty cells empty. ' +
    `${NEIGHBOUR_LOOK} No text, no letters, no numbers, no frame.`,
});

// The yard cat of the departure (tools/animal-cels.py). Each sheet is painted over a guide the tool lays out from the
// older `yard_cat` paintings, twice or three times their size, paws on one line, with the cells between them empty.
const YARD_CAT_LOOK = 'It is the same cat as in the finished frames in every frame: a russet-orange farm tabby with darker ginger stripes, ' +
  'a cream chest, muzzle and belly, cream paws, green eyes, pale beige ear insides, a long striped tail with a cream tip, the same proportions, ' +
  'the same fine dark ink outline and soft painted colours. It faces LEFT in every frame.';
const YARD_CAT_CELS = [
  ['wake', 3, 2, 'Frame 1 (a ginger tabby cat curled up asleep), frame 3 (the same cat lying curled, its head raised, awake and listening) and frame 6 (the cat standing in a long stretch, front legs reaching forward flat on the ground, chest low, hindquarters and tail raised)',
    'The cat wakes up and gets up into a stretch on the same spot. ' +
    'Frame 2: halfway from frame 1 to frame 3: still curled, the head lifting off its paws, the ears pricking up, the eyes opening. ' +
    'Frame 4: getting up: the cat pushes up on its straightened front legs, its chest rising off the ground, the hindquarters still lying curled. ' +
    'Frame 5: standing on all four legs, the front paws walking forward, the chest starting to sink toward the ground and the hindquarters rising: halfway to frame 6. ' +
    'Every figure is the same size as the finished frames, its paws on the same baseline as in frames 1, 3 and 6.'],
  ['spring', 3, 2, 'Frame 1 (a ginger tabby cat in a long stretch, front legs flat forward, hindquarters raised), frame 3 (the same cat crouched low on all four paws, ready to jump) and frame 6 (the cat in mid-air, stretched out flat, front legs reaching forward, hind legs trailing)',
    'The cat comes out of its stretch, crouches and springs off to the LEFT. ' +
    'Frame 2: halfway from frame 1 to frame 3: the hindquarters lowering, the front legs drawing back under the chest. ' +
    'Frame 4: the gather: crouched even lower than in frame 3, the hindquarters bunched, the weight back on the hind legs, the head forward, about to jump. ' +
    'Frame 5: the take-off: the hind legs straightening and kicking off behind, the body stretching up and forward to the left, the front legs lifted and reaching forward, only the hind toes still touching the baseline. ' +
    'Every figure is the same size as the finished frames; in frames 2, 4 and 5 the paws on the ground are on the same baseline as in frames 1 and 3.'],
  ['land', 3, 2, 'Frame 1 (a ginger tabby cat in mid-air, stretched out flat, leaping to the left) and frame 5 (the same cat crouched low on all four paws)',
    'The cat comes down from its leap, lands and sets off again to the LEFT. ' +
    'Frame 2: still in the air, coming down: the body tipping nose-down, both front legs reaching down and forward for the ground, the hind legs swinging forward under the belly. ' +
    'Frame 3: touch-down: both front paws on the ground, the front legs taking the weight, the back arched, the hind legs still in the air coming down behind them. ' +
    'Frame 4: all four paws down, the hind paws landing just behind the front ones, the body compressed and the chest low, absorbing the landing: almost frame 5. ' +
    'Frame 6: pushing off from the crouch into a run to the left: the hind legs extending, the front legs reaching forward off the ground, the body stretching out. ' +
    'In frames 3, 4 and 6 the paws on the ground are on the same baseline as in frame 5; frame 2 is at the same height as frame 1. Every figure is the same size as the finished frames.'],
  ['run', 4, 2, 'Frame 1 (a ginger tabby cat stretched out in mid-air, running to the left)',
    'One full stride of the cat galloping fast to the LEFT, as a looping run cycle: frame 8 leads back into frame 1. The cat runs on the spot: it stays in the middle of its cell in every frame. ' +
    'Frame 2: the leading front paw touches down, the body still long. ' +
    'Frame 3: both front paws on the ground under the chest, the back arching, the hind legs swinging forward. ' +
    'Frame 4: the front paws push off behind, the hind legs reach forward under the belly. ' +
    'Frame 5: gathered: all four legs bunched under the body, the back rounded, in the air. ' +
    'Frame 6: the hind paws land well forward under the belly, the front legs reaching forward. ' +
    'Frame 7: the hind legs push off, the body stretching out, the front legs reaching far forward. ' +
    'Frame 8: just leaving the ground, nearly stretched out as in frame 1. ' +
    'Every figure is the same size as frame 1; the paws that touch the ground are on one baseline, the same in every frame, level with the lowest paw of frame 1.'],
  ['sit', 3, 2, 'Frame 1 (a ginger tabby cat running to the left, both front paws on the ground) and frame 6 (the same cat sitting, its body three-quarters toward the viewer, its head turned to look back over its shoulder to the right)',
    'The cat brakes out of its run and sits down where it stops, turning to look back. ' +
    'Frame 2: braking: the front legs stiff and planted, the hindquarters coming down under it, the body shortening, the head coming up. ' +
    'Frame 3: standing almost still on all four paws, the body starting to turn toward the viewer, the head turning to look back to the right. ' +
    'Frame 4: the hindquarters sinking toward the ground, the body turned three-quarters toward the viewer, the head looking back over the shoulder. ' +
    'Frame 5: sitting down, almost frame 6, the tail sweeping round toward the front paws. ' +
    'Every figure is the same size as frames 1 and 6, its paws on the same baseline as theirs.'],
];
// The drawing halfway between two keys too far apart, a pair on each row.
const YARD_CAT_MIDS = (top, bottom, subject = 'cat', look = YARD_CAT_LOOK.replace(' It faces LEFT in every frame.', '')) =>
  'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background, in a grid of 3 columns and 2 rows. ' +
  `Each ROW is a separate moment of the same ${subject}: in each row the left frame and the right frame are finished: keep them EXACTLY as they are, same place, same size, every pixel. ` +
  'The middle frame of each row is empty: paint into it the moment exactly HALFWAY between the left and the right frame of the same row, ' +
  'at the same size, on the same baseline: every limb, the head, the tail and the turn of the body halfway between where they are in the two frames beside it. ' +
  `It must be a new in-between drawing, clearly different from both frames beside it, never a copy of either. Top row: ${top} Bottom row: ${bottom} ` +
  `${look} ` +
  'One figure per cell, nothing but the figure on the flat magenta background: no ground, no grass, no shadow, no motion lines, no dust. Do not use magenta or pink anywhere on the figure.';
ART.push(
  {
    id: 'yard_cat_mid_a', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/yard_cat_guide_mid_a.png',
    prompt: YARD_CAT_MIDS('the cat, lying curled with its head up on the left, sits up on its front legs on the right: in the middle it is pushing itself up, the chest rising, the front legs straightening under it, the hindquarters still lying curled.',
      'the cat, sitting up on the left, goes down into a long stretch on the right: in the middle it is getting up off its haunches, the front paws walking forward, the chest lowering, the hindquarters lifting off the ground.'),
  },
  {
    id: 'yard_cat_mid_b', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/yard_cat_guide_mid_b.png',
    prompt: YARD_CAT_MIDS('the cat, standing on all four paws and turning its head toward the viewer on the left, sits down on the right: in the middle the hindquarters are sinking toward the ground, the body turning three-quarters toward the viewer, the head looking back over its shoulder to the right.',
      'the cat, crouched and gathered on the left, springs off to the left on the right: in the middle the hind legs are starting to straighten, the body rising and lengthening, the front paws lifting off the ground.'),
  },
);
ART.push(...YARD_CAT_CELS.map(([name, cols, rows, kept, paint]) => ({
  id: `yard_cat_${name}`,
  kind: 'split', rawOnly: true, cols, rows,
  edit: `art/raw/yard_cat_guide_${name}.png`,
  prompt: ORCHARD_SHEET(cols, rows, kept, `${paint} ${YARD_CAT_LOOK}`),
})));
ART.push({
  id: 'mechanic_mid_invoice', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_guide_invoice_mid.png',
  prompt: MECHANIC_MIDS('his writing hand and pencil',
    'the same bare, weathered, grease-stained forearm and hand with five fingers coming in from the left edge, holding the same yellow pencil, the hand and the pencil point halfway between their two places and the hand halfway between its two sizes'),
});

// ───────────────────────────── Infected moves in the night defence ─────────────────────────────
// Painted moves of the infected that the yard's devices force on them, baked by tools/infected-moves.py.
// The Chief caught in a floodlight walks shading his eyes, his shield hanging: his walk sheet repainted above the belt,
// legs kept, so both postures stand on the same strides, and a halfway posture between the two (`_raise`).
const CHIEF_POSTURES = {
  exposed: 'He is dazzled by a floodlight: his face turned away and down from the light, eyes squeezed shut, the forearm of his FREE arm (the one that does not hold the shield) raised across his brow to shade his eyes, its hand open. ' +
    'His shield arm hangs down: he no longer holds the shield up in front of him, it hangs from that hand by its top grip at arm\'s length, tilted diagonally, its bottom corner near the ground beside his legs, so his chest and belt are exposed, as in the second attached image.',
  raise: 'He is caught halfway between the two postures: the shield, still gripped in the same hand, has dropped halfway, its top edge now at his belt and its face tilting outward, and his free hand is coming up toward his face, at the height of his chin, elbow bent, his head starting to turn away from the light.',
};
for (const [name, posture] of Object.entries(CHIEF_POSTURES)) {
  for (const view of ['front', 'back']) {
    ART.push({
      id: `move_boss_chief_${name}_${view}`,
      kind: 'split',
      rawOnly: true,
      cols: 4,
      rows: 2,
      edit: `art/raw/gait_boss_chief_${view}.png`,
      refs: ['art/raw/chief_exposed_pose.png'],
      prompt:
        'Repaint this animation sprite sheet. It holds 8 consecutive frames of ONE walking cycle of the same infected police chief, read left to right along the top row, then left to right along the bottom row. ' +
        'Keep his LEGS, his trousers below the belt and his boots EXACTLY as they are in every frame: same place, same pose, same size; the walk does not change. Keep his cap, his face, his uniform and the same riot shield. ' +
        `Repaint only his upper body, arms, head and the way he carries the shield, the same way in all 8 frames: ${posture} ` +
        'The second attached image only shows that posture; draw him in the style, size and colours of the sheet itself, not of that image. ' +
        'He keeps the same arm for the shield as in this sheet. Keep the 8 figures in their 8 cells, at the same size, on the same flat magenta background; add nothing, no light beam, no ground, no shadow, no motion lines. ' +
        STYLE,
    });
  }
}
// The drawing between the last key and the painting, where the 3 x 3 sheet drew it off the path (`last-guides`).
const MECHANIC_LAST = (what, where) =>
  MECHANIC_SHOT(4, '2 columns and 2 rows', 'left to right along the top row, then the bottom row') + ' ' +
  'Panels 1, 3 and 4 are finished: keep them EXACTLY as they are, every pixel (panel 4 is the same as panel 3). ' +
  `Panel 2 shows the same shot with ${what} not there yet: paint into it the moment exactly HALFWAY between panel 1 and panel 3 — ${where} — and change nothing else in it. ` +
  'It must be a new in-between drawing, never a copy of panel 1 or panel 3.';
ART.push(
  {
    id: 'mechanic_last_springs', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_guide_springs_last.png',
    prompt: MECHANIC_LAST('his arm and the coil spring',
      'the same arm and hand, its fingertips on the same steel coil spring; the spring lies halfway between its place in panel 1 and its place in panel 3, so it is further LEFT and a little lower than in panel 1, its left end halfway between the two; the hand is halfway between its size and place in panel 1 and in panel 3'),
  },
  {
    id: 'mechanic_last_scrap', kind: 'plate', rawOnly: true, edit: 'art/raw/mechanic_guide_scrap_last.png',
    prompt: MECHANIC_LAST('his arm and the piece of scrap under his fingers',
      'the same arm and hand, its fingertips on the same piece of rusty scrap; that piece lies halfway between its place in panel 1 and its place in panel 3, further LEFT and a little lower than in panel 1; the OTHER piece, on the right, lies exactly where it is in panels 1 and 3; the hand is halfway between its size and place in panel 1 and in panel 3'),
  },
);
// The first pass kept the rolled sleeve big and low up to panel 3, so it vanished at once into the finished panel.
ART.push(...['springs', 'scrap'].map((gift) => ({
  id: `mechanic_move_${gift}_fix`, kind: 'plate', rawOnly: true, edit: `art/raw/mechanic_move_${gift}.png`,
  prompt: 'Edit the attached picture, four panels of one animated shot between magenta bands. Panels 1, 2 and 4 stay EXACTLY as they are, every pixel, and so do the magenta bands. ' +
    'Change only the top left corner of panel 3 (bottom left): his arm is almost straight there, so his rolled-up mustard sleeve and upper arm must sit as in panel 4 — high in the top left corner, mostly out of the picture, with the long bare forearm coming down from the very top left edge as in panel 4 — instead of the big rolled cuff lower down. ' +
    `The hand, its fingers and the ${gift === 'springs' ? 'spring' : 'pieces of scrap'} in panel 3 stay exactly where and as they are, and so does everything else in it. No text.`,
})));
// The deer's leap over a fence, painted over a guide (`python tools/infected-moves.py guides`) that holds the gallop cel
// it leaves the ground from (its hind feet just landed far under the belly) and the one it lands on (forefeet down).
const MOVE_SHEET = (what, kept, paint) =>
  'This picture is an animation sprite sheet for a game on a flat magenta #FF00FF background: ' + what + ' as 8 key frames in a grid of 4 columns and 2 rows, ' +
  'read left to right along the top row, then left to right along the bottom row. ' +
  `${kept} are finished: keep them EXACTLY as they are, same place, same size, every pixel. Paint only the EMPTY cells. ${paint} ` +
  'Every new frame shows the same creature as the finished frames, facing the same way, drawn at the same size, in the same hand-inked style, colours and line weight. ' +
  'Nothing but the creature on the flat magenta background: no ground, no shadow, no motion lines, no dust, no fence, no obstacle. ' + KEY;
for (const view of ['front', 'back']) {
  ART.push({
    id: `move_en_deer_vault_${view}`,
    kind: 'split',
    rawOnly: true,
    cols: 4,
    rows: 2,
    edit: `art/raw/move_guide_deer_vault_${view}.png`,
    prompt: MOVE_SHEET('ONE leap of the same galloping stag over a low fence (the fence is NOT drawn)',
      'Frame 1 (the stag galloping, its hind feet just landed far under its belly) and frame 8 (the stag landing out of the leap on its forefeet)',
      'The stag leaps high over an obstacle between frame 1 and frame 8, going the same way as in those frames. ' +
      'Frame 2: take-off: the hind legs planted under the body and driving off, the forelegs folded up tight against the chest, the chest and head rising. ' +
      'Frame 3: just off the ground and rising, the forelegs still folded tight, the hind legs stretched out straight behind. ' +
      'Frame 4: the top of the leap: the body level, the forelegs folded under the chest, the hind legs folding up under the belly, the neck stretched forward. ' +
      'Frame 5: coming down: the forelegs unfolding and reaching forward, the hind legs still tucked, the body tipping nose-down. ' +
      'Frame 6: about to land: both forelegs stretched down and forward toward the ground, the hind legs swinging down behind. ' +
      'Frame 7: touch-down: the forefeet on the ground under the chest, the forelegs taking the weight, the hindquarters still high, the hind legs folded behind; almost frame 8. ' +
      'Draw the frames on the same ground as frames 1 and 8 and the airborne frames 3 to 6 raised above it, frame 4 the highest. ' +
      'The stag keeps its antlers, its single golden leaf caught on the same tine, its coat and its mossy patches exactly as in frames 1 and 8.'),
  });
}

// The night owl on the mailbox (tools/animal-cels.py night_owl): its landing, take-off, call and wingbeat painted
// over guides laid out from `night_owl` and the four cels of `night_owl_flight`, at the scale the flight lands at.
const NIGHT_OWL_LOOK = 'It is the same tawny owl as in the finished frames in every frame: warm brown and cream barred plumage, a round head without ear tufts, ' +
  'a pale cream facial disc with dark eyes, a small pale beak, barred brown flight feathers, cream feathered legs with dark talons, ' +
  'the same size, the same fine painted feathers and the same soft colours.';
const NIGHT_OWL_PERCH = 'the talons of the perched owl rest on the top of a post that is not drawn';
ART.push(
  {
    id: 'night_owl_land', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/night_owl_guide_land.png',
    prompt: ORCHARD_SHEET(3, 2, 'Frame 1 (a tawny owl flying in to land, wings raised high, talons reaching forward) and frame 6 (the same owl perched upright, wings folded, facing the viewer)',
      `The owl lands and folds its wings; ${NIGHT_OWL_PERCH}. ` +
      'Frame 2: the talons touch down exactly where the talons of frame 6 are, the wings still raised and spread above the back, braking, the body tipped back. ' +
      'Frame 3: standing on its talons, the wings half folded down along its sides, the body upright, the head turning toward the viewer. ' +
      'Frame 4: the wings almost folded, the tips still lifted away from the body, the body turned three-quarters toward the viewer. ' +
      'Frame 5: settled, almost frame 6, the wing tips giving a last ruffle. ' +
      `From frame 2 on, its talons are exactly where the talons of frame 6 are. ${NIGHT_OWL_LOOK}`),
  },
  {
    id: 'night_owl_takeoff', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/night_owl_guide_takeoff.png',
    prompt: ORCHARD_SHEET(3, 2, 'Frame 1 (a tawny owl perched upright, wings folded, facing the viewer) and frame 6 (the same owl just after leaving its perch, flying to the left, wings raised high, talons hanging below)',
      `The owl takes off toward the LEFT; ${NIGHT_OWL_PERCH}. ` +
      'Frame 2: still perched on the same talons, it crouches and leans forward to the left, the head lowering, the body turning toward the left. ' +
      'Frame 3: crouched lower, leaning further to the left, the wings starting to lift off its back. ' +
      'Frame 4: the wings opening and raised above the back, the legs bent, about to spring. ' +
      'Frame 5: springing off: the legs straightening below, the wings raised high and spread, the body leaving the perch toward the left. ' +
      `In frames 2 to 4 its talons are exactly where the talons of frame 1 are; in frame 5 they are just leaving that spot. ${NIGHT_OWL_LOOK}`),
  },
  {
    id: 'night_owl_call', kind: 'split', rawOnly: true, cols: 2, rows: 2, edit: 'art/raw/night_owl_guide_call.png',
    prompt: ORCHARD_SHEET(2, 2, 'Frame 1 (a tawny owl perched upright, wings folded, facing the viewer)',
      `The owl hoots, on the same spot, its wings folded; ${NIGHT_OWL_PERCH}, and in every frame its talons are exactly where they are in frame 1. ` +
      'Frame 2: drawing breath: the body leaning slightly forward, the feathers under the beak starting to puff out. ' +
      'Frame 3: hooting: the head thrust a little forward and up, the beak open, the pale throat feathers puffed out wide, the body leaning forward, the tail lifted a little. ' +
      `Frame 4: easing back: the throat going down, the beak closing, halfway back to frame 1. ${NIGHT_OWL_LOOK}`),
  },
  {
    id: 'night_owl_beat_a', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/night_owl_guide_beat_a.png',
    prompt: YARD_CAT_MIDS('the owl, its wings raised high above its back on the left, has its wings level and outstretched on the right: in the middle, the wings are halfway down, spread wide.',
      'the owl, its wings level on the left, has its wings fanned forward and down toward the viewer on the right: in the middle, the wings are halfway between, starting to sweep forward.',
      'owl', `${NIGHT_OWL_LOOK} It flies to the LEFT in every frame.`),
  },
  {
    id: 'night_owl_beat_b', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/night_owl_guide_beat_b.png',
    prompt: YARD_CAT_MIDS('the owl, its wings fanned down toward the viewer on the left, has its wings swept low below its belly on the right: in the middle, the wings are halfway between.',
      'the owl, its wings swept low below its belly on the left, has its wings raised high above its back on the right: in the middle is the upstroke: the wings partly folded at the wrists, rising close past the body.',
      'owl', `${NIGHT_OWL_LOOK} It flies to the LEFT in every frame.`),
  },
);
// The hare at the gate at dawn (tools/animal-cels.py dawn_wildlife): its bound and its sitting up painted over
// guides laid out from the hare row of `dawn_wildlife`.
const DAWN_HARE_LOOK = 'It is the same brown hare as in the finished frames in every frame: russet-brown speckled fur, a cream belly, ' +
  'long black-tipped ears, a white tail, a dark eye, the same size, the same fine ink outline and soft painted colours. It faces RIGHT in every frame.';
ART.push(
  {
    id: 'dawn_wildlife_bound', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/dawn_wildlife_guide_bound.png',
    prompt: ORCHARD_SHEET(3, 2, 'Frame 1 and frame 6 (a brown hare gathered on its feet, about to bound) and frame 3 (the same hare in mid-air, stretched out flat)',
      'One bound of the hare to the RIGHT, as a looping cycle: frame 6 is frame 1 again. The hare bounds on the spot: it stays in the middle of its cell. ' +
      'Frame 2: the push-off: the long hind legs straightening and kicking off behind, the body stretching up and forward to the right, the front legs lifting off and reaching forward. ' +
      'Frame 4: coming down: the body tipping nose-down, both front legs reaching down and forward for the ground, the hind legs swinging forward under the belly. ' +
      'Frame 5: the front feet on the ground one behind the other, the back arched, the long hind feet swinging forward past them, almost frame 6. ' +
      `Every figure is the same size as the finished frames; the feet on the ground are on the same baseline as in frames 1 and 6. ${DAWN_HARE_LOOK}`),
  },
  {
    id: 'dawn_wildlife_rise', kind: 'split', rawOnly: true, cols: 3, rows: 2, edit: 'art/raw/dawn_wildlife_guide_rise.png',
    prompt: YARD_CAT_MIDS('the hare, crouched low with its ears laid back on the left, sits up tall with its ears raised on the right: in the middle it is rising on its front legs, the chest lifting, the ears coming up.',
      'the hare, crouched low with its ears laid back on the left, is gathered and about to bound on the right: in the middle it is lifting its hindquarters, the legs bunching under it, the ears lifting.',
      'hare', DAWN_HARE_LOOK),
  },
);
// The runner and the dog crawling under a swinging log, painted over guides (`python tools/infected-moves.py guides`)
// that hold their older crawl painting: a whole crawl cycle (`_crawl`), and going down from a cel of their run to it
// and getting back up from it into the same cel (`_duck`).
const CRAWLS = {
  runner: {
    who: 'infected racing cyclist',
    look: 'The same infected cyclist in every frame: the same cap, garish jersey and shorts, socks, clip shoes and pale greenish skin, and the same bent bicycle wheel hooked over the same shoulder.',
    cycle: 'ONE complete cycle of the same infected racing cyclist crawling fast and low under an obstacle, on his forearms and knees, belly close to the ground, as in frame 1. ' +
      'Frames 1 to 4: one forearm reaches forward and plants, the opposite knee is drawn up under the hip, and he drags himself forward over the planted forearm and knee; frames 5 to 8: the same with the other forearm and the other knee; frame 8 leads back into frame 1. ' +
      'A forearm or a knee that is on the ground stays in the same place on the ground from one frame to the next while the body slides forward over it. His head stays low, at the same height as in frame 1. ' +
      'Each frame is a NEW drawing that differs clearly from the one before: frame 3 has the arm that reaches forward in frame 1 pulled back under his chest and the other arm stretched far forward; frame 5 is frame 1 with the two arms and the two legs exchanged. Never copy frame 1.',
    down: 'Frames 2 and 3: from his run in frame 1 he throws himself down: in frame 2 he plunges forward and down, knees bending, both hands reaching for the ground; in frame 3 his hands and one knee hit the ground and his chest drops toward it, almost frame 4.',
    up: 'Frames 6 and 7: from his crawl in frame 5 he springs back up into his run: in frame 6 he pushes up off his hands, one foot coming under him, the chest rising; in frame 7 he is half up, bent forward, driving off that foot, the arms swinging up, almost frame 8.',
  },
  dog: {
    who: 'infected farm dog',
    look: 'The same infected dog in every frame: the same lean brown patchy coat, the same leather collar, the same pale eyes and the same size.',
    cycle: 'ONE complete cycle of the same infected dog creeping fast and flat under an obstacle, belly low to the ground, as in frame 1. ' +
      'Frames 1 to 4: one foreleg reaches forward and plants while the opposite hind leg pushes, and the body slides forward over them; frames 5 to 8: the same with the other foreleg and the other hind leg; frame 8 leads back into frame 1. ' +
      'A paw that is on the ground stays in the same place on the ground from one frame to the next while the body slides forward over it. Its head stays low, at the same height as in frame 1. ' +
      'Each frame is a NEW drawing that differs clearly from the one before: frame 3 has the foreleg that reaches forward in frame 1 drawn back under its chest and the other foreleg stretched far forward, one hind leg pushing straight out behind; frame 5 is frame 1 with the legs exchanged. Never copy frame 1.',
    down: 'Frames 2 and 3: from its run in frame 1 it flattens itself: in frame 2 it brakes, the forelegs reaching forward and down, the hindquarters sinking; in frame 3 its chest drops to the ground, the legs splaying, almost frame 4.',
    up: 'Frames 6 and 7: from its creep in frame 5 it springs back into its run: in frame 6 it pushes up on its forelegs, the hind legs gathering under it; in frame 7 it lunges forward and up, the forelegs reaching out, almost frame 8.',
  },
};
for (const [kind, crawl] of Object.entries(CRAWLS)) {
  for (const view of ['front', 'back']) {
    ART.push({
      id: `move_en_${kind}_crawl_${view}`, kind: 'split', rawOnly: true, cols: 4, rows: 2,
      edit: `art/raw/move_guide_${kind}_crawl_${view}.png`,
      prompt: MOVE_SHEET(`ONE crawl cycle of the same ${crawl.who}`, 'Frame 1', `${crawl.cycle} Every frame is drawn at the size of frame 1, its lowest point on the same baseline as in frame 1. ${crawl.look}`),
    });
    ART.push({
      id: `move_en_${kind}_duck_${view}`, kind: 'split', rawOnly: true, cols: 4, rows: 2,
      edit: `art/raw/move_guide_${kind}_duck_${view}.png`,
      prompt: MOVE_SHEET(`TWO short movements of the same ${crawl.who}, one per row: going down from a run into a crawl (top row), and getting back up from the crawl into the run (bottom row),`,
        'Frames 1, 4, 5 and 8',
        `${crawl.down} ${crawl.up} Every frame is drawn at the size of the finished frames, its lowest point on the same baseline as theirs, facing the same way. ${crawl.look}`),
    });
  }
}
// The common infected flinching from a floodlight that catches them, painted over guides
// (`python tools/infected-moves.py guides`) that hold one cel of their walk at the start of each row: the left foot
// forward on the top row, the right foot forward on the bottom row. The feet stay where they are.
const FLINCHERS = {
  shambler: 'infected farmhand in a flat cap and a torn waistcoat',
  runner: 'infected racing cyclist with a bent bicycle wheel over his shoulder',
  brute: 'big infected butcher in a striped apron',
};
for (const [kind, who] of Object.entries(FLINCHERS)) {
  for (const view of ['front', 'back']) {
    ART.push({
      id: `move_en_${kind}_flinch_${view}`, kind: 'split', rawOnly: true, cols: 4, rows: 2,
      edit: `art/raw/move_guide_${kind}_flinch_${view}.png`,
      prompt: MOVE_SHEET(`TWO rows, each the same ${who} flinching from a blinding light shone in his face, starting from the walking frame at the start of the row,`,
        'Frames 1 and 5',
        'In each row: frame 2 he is startled, his head jerks back and away, his near forearm flies up toward his eyes; frame 3 his forearm is pressed across his eyes, ' +
        'his head turned aside and ducked, his shoulders hunched, his body leaning back away from the light; frame 4 he still shields his eyes, squinting from under his forearm, the arm starting to lower. ' +
        'His feet, legs and hips stay EXACTLY as in the first frame of the row, standing in the same place: only the upper body, arms and head move. Every frame is drawn at the size of the first frame of its row, his feet on the same baseline.'),
    });
  }
}
// The common infected caught under a thrown net, painted over guides (`python tools/infected-moves.py guides`) that
// hold the first cel of their walk or gallop: they stop short in frame 2, and frames 3 to 8 are a struggle loop.
// The net itself is drawn over them by the game, so it is not painted.
const STRUGGLERS = {
  shambler: { who: 'infected farmhand in a flat cap and a torn waistcoat', animal: false },
  runner: { who: 'infected racing cyclist with a bent bicycle wheel over his shoulder', animal: false },
  brute: { who: 'big infected butcher in a striped apron', animal: false },
  dog: { who: 'infected farm dog', animal: true },
  boar: { who: 'infected wild boar', animal: true },
  deer: { who: 'infected deer', animal: true },
};
const STRUGGLE = {
  human: 'Frame 2: he is caught and stops short, his feet skidding to a halt and planting wide, both arms flying up. ' +
    'Frames 3 to 8: ONE loop of him struggling against something that wraps him (do NOT draw it): frame 3 he wrenches his shoulders to one side, clawing at his chest and face with both hands; ' +
    'frame 4 he twists further, hunched, pulling outward with both arms; frame 5 he jerks back upright, head thrown back, arms straining wide; frame 6 he wrenches to the other side, clawing at his head; ' +
    'frame 7 he doubles over, pulling down with both hands; frame 8 he heaves himself up again, almost frame 3. His feet stay planted in the same place from frame 2 to frame 8: only the body above the knees moves.',
  animal: 'Frame 2: it is caught and stops short, the legs bracing and skidding to a halt, the head jerking up. ' +
    'Frames 3 to 8: ONE loop of it thrashing against something that wraps it (do NOT draw it): frame 3 it twists its head and neck to one side, snapping; ' +
    'frame 4 it bucks, the hindquarters kicking up; frame 5 it rears back, the forelegs pawing; frame 6 it twists its head to the other side; ' +
    'frame 7 it crouches low, pulling backward; frame 8 it lunges forward against the hold, almost frame 3. It stays in the same place on the ground from frame 2 to frame 8.',
};
for (const [kind, { who, animal }] of Object.entries(STRUGGLERS)) {
  for (const view of ['front', 'back']) {
    ART.push({
      id: `move_en_${kind}_struggle_${view}`, kind: 'split', rawOnly: true, cols: 4, rows: 2,
      edit: `art/raw/move_guide_${kind}_struggle_${view}.png`,
      prompt: MOVE_SHEET(`the same ${who} caught in mid-stride and struggling where it stands,`, 'Frame 1',
        `${animal ? STRUGGLE.animal : STRUGGLE.human} Every frame is drawn at the size of frame 1, its lowest point on the same baseline as in frame 1, facing the same way.`),
    });
  }
}
// The shamblers who walk in the Chief's file: their brace behind his shield (top row) and their turn when he turns
// (bottom row), painted over guides (`python tools/infected-moves.py guides`) holding the first cel of their walk.
for (const view of ['front', 'back']) {
  ART.push({
    id: `move_en_shambler_file_${view}`, kind: 'split', rawOnly: true, cols: 4, rows: 2,
    edit: `art/raw/move_guide_shambler_file_${view}.png`,
    prompt: MOVE_SHEET('TWO short movements of the same infected farmhand in a flat cap and a torn waistcoat, one per row, each starting from the walking frame at the start of the row,',
      'Frames 1 and 5',
      'Top row, bracing: frame 2 he drops his weight, knees bending, head lowering, both hands coming up in front of his chest; frame 3 he is braced low and forward, head down between his shoulders, ' +
      'both palms pressed forward against something just in front of him (do NOT draw it), his back foot pushing; frame 4 the same braced pose, straining harder, shoulders hunched further. His feet stay where they are in frame 1. ' +
      `Bottom row, turning round where he stands: frame 6 he has turned a quarter turn, seen exactly in profile; frame 7 he has turned further, seen ${view === 'front' ? 'from behind and to the side' : 'from the front and to the side'}; ` +
      `frame 8 he faces ${view === 'front' ? 'straight toward the viewer' : 'straight away from the viewer'}, mid-step. Every frame is drawn at the size of the first frame of its row, his feet on the same baseline.`),
  });
}
