const GAME_CONFIG = {
    VERSION: '0.1.0',
    DEFAULT_SPEED: 1,
    
    SEND_RATIO: 1.0,                       // normal drag sends every ship in orbit
    SEND_RATIO_SHIFT: 0.5,                 // hold Shift while releasing to send half

    DEV_TOOLS: false,                      // true = DATA export button, backtick dev panel, match logging

    SIM_STEP: 1 / 60,
    MAX_STEPS_PER_FRAME: 8,
    SHIP_GRID_CELL: 30,                    // must be at least the laser range (25)

    EXPLOSION_SECONDS: 1.2,

    WORLD_WIDTH: 1280,
    WORLD_HEIGHT: 720,

    PHYSICS: {
        SOI_RADIUS: 110,
        GRAV_CONST: 80000
    },
};

window.GAME_CONFIG = GAME_CONFIG;