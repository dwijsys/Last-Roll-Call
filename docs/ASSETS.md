# Art sources and runtime assets

The supplied reference guided the charcoal/teal campus palette, amber lamps, four jacket/backpack variations, realistic small student proportions, and hooded Evaluator. The reference itself is not used as a map or background panel.

All images are stored in `client/public/assets/`. The four generated source images were made with the built-in image-generation tool, copied into this repository, then inspected. There are no runtime links to external image services.

| Asset | Purpose |
|---|---|
| `campus-title.png` | Menu-only atmospheric college entrance |
| `students-source.png` | Transparent 4 × 4 atlas: four students, four views |
| `evaluator-source.png` | Transparent four-view enemy source |
| `props-source.png` | Transparent 4 × 4 atlas of individual campus props |
| `student-0-hd.png` through `student-3-hd.png` | Runtime 64 × 96 character frames, 16 columns × four directions |
| `evaluator-hd.png` | Runtime enemy sheet using the same frame layout |
| `props-hd.png` | Sixteen separate 128 × 128 prop cells, rendered at half scale |
| `tiles.png` | Deterministic 32 × 32 textured floor and wall tiles |

`scripts/prepare-art.mjs` crops source cells by alpha bounds, fits consistent dimensions, and constructs idle, eight-phase walking/running, interaction, pickup/use, hiding, capture, rescue, and disconnected frames. Walking frames articulate the source sprite's separated legs and arms in opposition; they no longer fake steps by bobbing the complete sprite. In-game gait advances from rendered travel speed and distance, not a per-frame pixel threshold, so it remains active at high refresh rates and stops with the character. The source artwork is still procedurally articulated rather than individually painted. Use `node scripts/prepare-art.mjs` to repack; installed Chrome or `CHROME_PATH` is required. Source generation does not run during install, build, or gameplay.

`scripts/generate_assets.py` creates the original deterministic tiles and simpler pixel-art source sheets using the Python standard library. The game uses the richer `-hd` character/prop sheets. The original low-resolution files remain available as editable generation references. Normal deployment does not require Python or an image-generation API.

## Generation prompts

### Title illustration

Use case: stylized-concept. Asset type: title-screen illustration for LAST ROLL CALL, a cooperative campus horror game. Create a wide 1536x1024 cinematic detailed pixel-art image: at midnight, a rain-soaked abandoned Indian engineering college entrance, black iron gates between aged stone pillars, dim amber lamps, teal darkness, ivy, fallen leaves, puddle reflections, subtle mist. Four very small realistically proportioned college students with backpacks and jackets seen from behind in lower middle, one flashlight illuminating the locked gate. Weathered institutional buildings barely visible behind gate. Palette near-black blue-green, weathered charcoal, amber. Composition: gate on right two-thirds, very dark negative space on left for title UI. Detailed crunchy pixel texture, serious grounded survival horror, no cartoon, no oversized heads, no text or lettering anywhere. This is a menu-only illustration; gameplay will use separate functional tiles and sprites.

### Students

Use case: stylized-concept. Asset type: functional game character atlas, transparent background, NO text, NO labels, NO shadows outside silhouettes. Exact regular grid of 4 columns and 4 rows, sixteen completely separate full-body student sprites, one centered in each equally-sized cell. All cells equal size, generous transparent gaps. Each row is the same college student in four directions: column 1 facing the viewer (south), column 2 back facing viewer (north), column 3 right-facing profile (east), column 4 left-facing profile (west). Row 1 black-haired male student dark charcoal jacket with faded blue accents and worn backpack. Row 2 female student dark shoulder-length hair burgundy jacket and brown backpack. Row 3 male student olive jacket dark cap and tan backpack. Row 4 male student navy-gray jacket black hair and dark backpack. Every sprite has small flashlight held at waist, sturdy boots. Grounded realistic small human proportions, head approximately one sixth of height, not chibi, not cartoon, no oversized heads. Entire bodies and feet visible. Viewpoint elevated top-down 3/4 as in classic serious pixel-art survival horror RPG, faces visible slightly on south sprites. Richly textured crisp pixel art with muted teal shadows and subtle amber edge lighting. A cohesive abandoned-college horror style. Exactly 16 figures in a 4x4 grid on true transparent background, no props or scenery. High-detail sprite sheet, consistent scale across all cells.

### Furniture

Use case: stylized-concept. Functional game furniture atlas for a serious top-down campus survival horror. True transparent background. EXACTLY 16 separate props in a strict 4 by 4 grid, equal square cells, one prop centered within each cell with generous empty gaps. No text, no labels, no borders, no floor or room backgrounds. Order row 1: worn classroom double desk with two chairs and papers; old computer workstation desk with glowing cyan CRT and keyboard; wide wooden bookshelf filled with old books; hostel single bed with gray-green blanket. Row 2: pair of tall battered metal lockers; industrial green pipe junction with rust-red valve; low stone planter with dark foliage; dark server rack with small cyan and amber lights. Row 3: scattered loose papers and rubble; wide green classroom chalkboard; wooden corridor bench; Victorian campus iron lamp with warm amber lantern. Row 4: industrial boiler machine with pressure gauge; wooden classroom door in a narrow frame; institutional notice board with pinned faded papers; stacked wooden supply crates. Grounded realistic proportions. Rich, detailed crisp pixel-art style, worn textured materials, charcoal teal gray and brown palette with amber highlights. Elevated top-down 3/4 view matching RPG map objects; consistent view angle and lighting. Assets individually cut out, NO isometric diamond bases, NO checkerboard, no scene panels. Each object entirely inside its own grid cell.

### Evaluator

Use case: stylized-concept. Asset: functional pixel-art survival-horror enemy sprite atlas. Exactly four individual full-body figures in a single horizontal row, four equal-width cells with generous transparent margins. True transparent background, no words, no floor, no extra scene. Same enemy in all four cells: The Evaluator, a tall hooded human-shaped campus enforcer, charcoal raincoat with worn straps, dark trousers and heavy boots, obscured face behind a narrow metal mask with dim ember-orange eyes, rusty industrial baton hanging at side. Small realistic head, believable human proportions, menacing but grounded and non-gory. Column 1 front facing south, column 2 back facing north, column 3 right profile east, column 4 left profile west. Elevated top-down 3/4 RPG camera matching detailed abandoned-campus pixel art. Crisp pixel textures, muted teal shadows, subtle orange highlights, no cartoon shapes, no oversized head. Each figure fully visible with feet and hood, consistent scale. No shadows outside the figures.
