// Write your own line for each faction here (aim for under 30 characters). Empty = a blank space.
const FACTION_BLURBS = {
    REMNANTS: 'We are the true galactic authority.',
    MOUNTAINBORN: 'Puny vermin. All of you!',
    VESPID: '*Untranslated buzzing*',
    PROTOCOL: 'Your defeat is already calculated.',
    STATIC: 'Nice tech, we\'ll be taking that.',
    CROWN: 'Who let the peasants have spaceships?'
};

// The little planet on each side of match setup. It is the game's own planet, ships and drawing,
// run in a private GameManager that never touches the real match.
const DEMO_FULL = 10;    // ships in orbit before one lands for each new launch
const DEMO_SIZE = 140;   // same scale as in a match: 1 world px = 1 layout px

class PlanetDemo {
    constructor(canvas) {
        this.canvas = canvas;
        this.gm = new GameManager();
        this.gm.renderer = new Renderer(canvas);
        this.gm.headless = true;        // no explosions
        this.gm.playSound = () => {};   // silent
        this.faction = null;
        this.accumulator = 0;
    }

    // A different faction starts over with an empty sky
    setFaction(id) {
        if (id === this.faction) return;
        this.faction = id;
        const gm = this.gm;
        gm.reset();
        gm.factionMap = { 0: 'NEUTRAL', 1: id, 2: id };
        this.planet = new Planet(0, 0, 1, 1, gm);
        this.planet.onShipTouchdown = () => {};   // landing never upgrades this one
        gm.planets = [this.planet];
    }

    update(dt) {
        const step = window.GAME_CONFIG.SIM_STEP, gm = this.gm;
        for (this.accumulator += dt; this.accumulator >= step; this.accumulator -= step) {
            const before = gm.ships.length;
            this.planet.updateSpawning(step, gm);
            if (gm.ships.length > before) this.landOne();
            gm.ships.forEach(s => s.update(step, gm));
            gm.ships = gm.ships.filter(s => !s.dead);
            gm.refreshFrameStats();
        }
        this.draw();
    }

    landOne() {
        const orbiting = this.gm.ships.filter(s => s.state === 'orbit');
        if (orbiting.length < DEMO_FULL) return;
        const ship = orbiting[Math.floor(Math.random() * orbiting.length)];
        ship.state = 'landing';
        ship.landingProgress = 0;
        ship.upgrading = true;
    }

    draw() {
        const zoom = Viewport.dpr * Math.min(window.innerWidth / 1280, window.innerHeight / 660);   // matches the menu scale
        const px = Math.round(DEMO_SIZE * zoom);
        if (this.canvas.width !== px) this.canvas.width = this.canvas.height = px;
        const r = this.gm.renderer;
        r.ctx.setTransform(1, 0, 0, 1, 0, 0);
        r.ctx.clearRect(0, 0, px, px);
        r.ctx.setTransform(zoom, 0, 0, zoom, px / 2, px / 2);
        r.drawPlanets(this.gm);
        r.drawShips(this.gm.ships, this.gm);
    }
}
