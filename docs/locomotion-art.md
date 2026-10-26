# Locomotion artwork

Generated with the built-in imagegen tool, using `client/public/assets/students-source.png` as the identity reference. Original action atlases remain available for interactions, hiding, capture and rescue. Only student locomotion uses the new artwork.

Saved source atlases: `client/public/assets/student-{0,1,2,3}-gait-source.png`.
Saved runtime atlases: `client/public/assets/student-{0,1,2,3}-gait.png`.

Run `node scripts/pack-locomotion.mjs` to reproduce the runtime packing (Playwright and Chrome required; `CHROME_PATH` overrides its executable). The generated source contained 18 columns rather than the requested 17. The packer measures head positions, removes the extra transition column, and preserves full painted poses. It does not rotate limb cutouts. Each runtime sheet contains 136 frames: eight directions, each with idle, eight walk poses and eight run poses.

Rows are south, southwest, west, northwest, north, northeast, east, southeast. Cells are 64 × 96 pixels; the game displays them at its existing 0.5 scale. Head/torso registration uses a common scale rather than stretching each pose to its bounds.

## Base prompt

Use case: identity-preserve. Asset: production game sprite atlas, transparent background. Reference is four existing LAST ROLL CALL students, four views each. Create ONLY the FIRST student (black jacket, gray hoodie, blue black pants, backpack, black hair) in a precise uniform sprite grid. 17 columns and 8 rows, canvas 2176x1536, cells 128x192, character feet baseline at cell y=176, centered x=64, identical scale and proportions throughout. Rows facing: south/front, southwest, west/left, northwest, north/back, northeast, east/right, southeast. Columns: 0 neutral standing; 1-8 eight consecutive WALK cycle poses (contact, down, passing, up, opposite contact, down, passing, up); 9-16 eight RUN cycle poses with bent knees, airborne recovery and bent counter-swing arms. Every pose fully drawn, anatomically correct articulated knees and ankles, alternating planted feet and lifted swing feet. Preserve the reference character identity, clothes, backpack, flashlight, muted detailed pixel-art game style and natural human proportions. No sliced rotated limbs, no missing pixels or holes at joints, no stretched bodies, no shadows outside character, no text, no grid lines. Exact uniform grid with transparent gutters, all 136 full-body sprites. Dedicated diagonal three-quarter views, not rotated images. Keep head and torso consistent in size; subtle hip weight shifts with genuine steps.

## Identity variant prompts

Each of the other three calls used the generated first atlas as image 1 and the existing students reference as image 2. The exact common prompt was:

Use case: identity-preserve. Production game sprite sheet on transparent background. Image 1 is the target animation atlas; image 2 is the character identity reference. Replace the black-jacket student in EVERY cell of image 1 with the SUBJECT from image 2. Preserve EXACT pixel dimensions, grid layout, all row and column positions, body proportions, relative scale, foot baselines, all eight view directions and every walk/run phase in image 1. ALL cells must depict the specified single character only. Preserve natural articulated knee bends, alternating foot contacts, arm swings and backpack. Same detailed muted pixel game style. No text or background. No grid changes, no missing cells, no extra figures.

SUBJECT values, in slot order:

- SECOND student: female with dark shoulder length hair, burgundy red jacket, gray hoodie, olive cargo trousers, brown backpack
- THIRD student: male with black baseball cap, olive green jacket and hood, dark trousers, tan backpack
- FOURTH student: male with black hair, navy blue jacket, gray hood, black trousers, dark backpack
