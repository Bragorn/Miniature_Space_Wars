// Ship Hull: local points (x forward, y sideways), rotated by heading
const HULL_POINTS = [[3.5, 0], [-2.5, -2.0], [-1.0, 0], [-2.5, 2.0]];

// ---------- Laser Beam ----------
const LASER_WIDTH = 2.0;
const LASER_MUZZLE_OFFSET = 3.5;   // px in front of the ship center

// ---------- Neutral claim fill (the leading team's color grows from the center as ships land) ----------
const CLAIM_SMOOTH_RATE = 5;       // how fast the shown fill catches up with the real progress

// ---------- Thruster Flame ----------
const THRUSTER_OFFSET = 3.0;       // px behind the ship center
const THRUSTER_MIN_RADIUS = 0.8;
const THRUSTER_RADIUS_GAIN = 1.0;  // added at full thrust
const THRUSTER_MIN_THRUST = 0.05;  // below this, no flame is drawn
const THRUSTER_COLOR = '#BFE0FF';  // blue-white test (old orange: '#FF8C1A')

// ---------- Atmosphere ----------
const ATMOSPHERE_HEIGHT = 12;       // px above the surface. Keep under 14 (lowest orbit) so orbiting ships stay outside it
const ATMOSPHERE_HAZE_ALPHA = 0.25; // haze brightness at the surface, fading to nothing at the top

const EXPLOSION_ATMO_DRAG = 16.0;  // higher = clouds stop sooner inside that band

// ---------- Explosion timeline (seconds). Total length is EXPLOSION_SECONDS in config.js ----------
const MIST_END = 0.12;             // pale mist is gone by now
const IGNITE_AT = 0.05;            // fire starts in the center
const FLASH_PEAK = 0.11;           // white-yellow flash is brightest
const FLASH_END = 0.24;
const FIRE_END = 0.5;              // after this it is smoke
const FLASH_RADIUS = 11.0;
const FIRE_RADIUS = 11.0;
const SMOKE_GROWTH = 3.0;          // extra px the smoke spreads
const FIREBALL_SOFT_CORE = 0.6;    // 0 = all soft, 1 = hard edge
const MIST_RGB = [190, 205, 225];
const FIRE_STOPS = [[255, 244, 190], [255, 140, 26], [150, 35, 10]];   // white-yellow, orange, deep red
const SMOKE_RGB = [62, 52, 50];
const SMOKE_ALPHA = 0.55;
const SPARK_COUNT = 3;
const SPARK_SECONDS = 0.3;
const SPARK_REACH = 18.0;          // px

// ---------- Ship debris ----------
const DEBRIS_KICK = 80.0;            // px/s burst with the blast, dies off fast (does not change the orbit)
const DEBRIS_KICK_DECAY = 8.0;      // higher = burst ends sooner (distance is about KICK / DECAY)
const DEBRIS_MIN = 4;                // chunks per explosion
const DEBRIS_MAX = 8;
const DEBRIS_SPEED = 2.0;            // px/s outward push on top of the ship's own velocity
const DEBRIS_SPEED_SPREAD = 0.4;     // random +/- share of that speed
const DEBRIS_LIFE = 2.0;             // seconds until the chunks have faded out
const DEBRIS_CELL = 1;               // world px per chunk cell
const DEBRIS_MAX_CELLS = 7;          // biggest chunk (inside a 3x3 grid, never all 9)
const DEBRIS_SHAPE_POOL = 24;        // random shapes made once at startup
const DEBRIS_GLINT_RATE_MIN = 0.1;    // flicker speed range
const DEBRIS_GLINT_RATE_MAX = 0.5;
const DEBRIS_GLINT_LEVEL = 0.99;     // higher = rarer glints (0.85 is roughly one moment in six)
const DEBRIS_GLINT_COLOR = '#FFFFFF';

// Random jagged chunk shapes, made once. Each is a list of [x, y] cell offsets around the chunk center.
const DEBRIS_SHAPES = (() => {
    const shapes = [];
    for (let n = 0; n < DEBRIS_SHAPE_POOL; n++) {
        const size = 1 + Math.floor(Math.random() * DEBRIS_MAX_CELLS);
        const cells = [[Math.floor(Math.random() * 3), Math.floor(Math.random() * 3)]];
        while (cells.length < size) {
            const base = cells[Math.floor(Math.random() * cells.length)];
            const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(Math.random() * 4)];
            const nx = base[0] + dir[0], ny = base[1] + dir[1];
            if (nx < 0 || nx > 2 || ny < 0 || ny > 2) continue;
            if (cells.some(c => c[0] === nx && c[1] === ny)) continue;
            cells.push([nx, ny]);
        }
        shapes.push(cells.map(c => [c[0] - 1, c[1] - 1]));
    }
    return shapes;
})();

// ---------- Star background ----------
const STAR_SEED = 1337;             // same sky every time
const STAR_DENSITY = 5000;          // stars per million screen px
const STAR_MIN_ALPHA = 0.12;        // keep these low so lasers, debris and explosions stay brighter
const STAR_MAX_ALPHA = 0.38;
const STAR_COLORS = [               // rgb and how common it is
    { rgb: [255, 170, 90],  w: 30 },   // orange
    { rgb: [255, 225, 130], w: 28 },   // yellow
    { rgb: [255, 120, 100], w: 16 },   // red
    { rgb: [255, 255, 255], w: 8 },    // white
    { rgb: [160, 195, 255], w: 14 },   // blue
    { rgb: [205, 165, 255], w: 4 }     // purple, rare
];

// ---------- Planet takeover (the attacker's color creeps in from the rim as HP drops) ----------
const TAKEOVER_EDGE_SOFT = 0.1;    // softness of the edge, as a fraction of the radius (0.02 = crisp)
const TAKEOVER_SMOOTH_RATE = 1;     // how fast the shown damage catches up with the real HP

// ---------- Planet capture wave (glow grows from the center, then the center clears out to the rim) ----------
const CAPTURE_WAVE_SECONDS = 1.0;
const CAPTURE_WAVE_SOFT = 0.1;      // edge softness, as a fraction of the radius
const CAPTURE_WAVE_ALPHA = 1.0;

// ---------- Planet upgrade pulse (rings travel outward, one after another) ----------
const UPGRADE_RING_COUNT = 3;
const UPGRADE_RING_GAP = 0.30;      // seconds between rings starting
const UPGRADE_RING_SECONDS = 0.8;   // life of each ring
const UPGRADE_RING_REACH = 24;      // px past the rim where a ring has faded out
const UPGRADE_RING_ALPHA = 0.6;
const UPGRADE_RING_WIDTH = 3.0;
const UPGRADE_PULSE_TOTAL = (UPGRADE_RING_COUNT - 1) * UPGRADE_RING_GAP + UPGRADE_RING_SECONDS;

// ---------- Supply lines ----------
const SUPPLY_LINE_WIDTH = 1.5;
const SUPPLY_LINE_ALPHA = 0.45;
const SUPPLY_LINE_OFFSET = 3;              // px sideways, so A to B and B to A sit side by side
const SUPPLY_DASH_FRIENDLY = [10, 4, 2, 4]; // dash-dot: target is yours
const SUPPLY_DASH_HOSTILE = [4, 4];         // plain dashes: target is neutral or enemy
const SUPPLY_FLOW_SPEED = 14;              // px/s the dashes slide toward the target



// The same sky every time for a given seed. Sizes are in canvas pixels.
function makeStars(w, h, dpr, seed) {
    let a = seed;
    const rand = () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const totalW = STAR_COLORS.reduce((sum, c) => sum + c.w, 0);
    const count = Math.round((w / dpr) * (h / dpr) / 1e6 * STAR_DENSITY);
    const stars = [];
    for (let i = 0; i < count; i++) {
        let pick = rand() * totalW;
        let col = STAR_COLORS[0];
        for (const c of STAR_COLORS) {
            if ((pick -= c.w) < 0) { col = c; break; }
        }
        const alpha = STAR_MIN_ALPHA + rand() * rand() * (STAR_MAX_ALPHA - STAR_MIN_ALPHA);
        const x = Math.floor(rand() * w), y = Math.floor(rand() * h);
        stars.push({ x, y, alpha, style: `rgba(${col.rgb[0]},${col.rgb[1]},${col.rgb[2]},${alpha})` });
    }
    return stars;
}
