class GameManager {
    constructor() {
        this.planets = [];
        this.mapId = 0;
        this.ships = [];
        this.explosions = [];
        this.frameStats = { orbiting: new Map(), teamShips: {}, landing: new Map() };
        this.shipGrid = new Map();
        this.telemetry = new TelemetryCollector();
        this.gameMode = 'PLAYER_VS_CPU';
        this.headless = false;   // true = skip visual-only work (sim.html sets this)
        this.supplyLines = [];

        this.factionMap = {
            0: 'NEUTRAL',
            1: 'REMNANTS',
            2: 'PROTOCOL'
        };

        this.canvas = document.getElementById('game');
        this.renderer = new Renderer(this.canvas);
        this.controls = null;
        this.aiController1 = null;
        this.aiController2 = null;

        this.isRunning = false;
        this.gameTime = 0;
        this.simTime = 0;
        this.firstCapture = null;
        this.captureEvents = [];
        this.accumulator = 0;
        this.gameSpeed = window.GAME_CONFIG.DEFAULT_SPEED;
        this.speedBeforePause = 1;

        this.onGameOver = null; // the UI sets this to show the game-over popup
        this.onEvent = null;    // the UI can listen to match events (captures, upgrades, kills) to hand out badges
    }

    setFactionMap(team1FactionKey, team2FactionKey) {
        this.factionMap = {
            0: 'NEUTRAL',
            1: team1FactionKey,
            2: team2FactionKey
        };
    }

    setSpeed(speed) {
        this.gameSpeed = speed;
    }

    // Pause / play. Playing again returns to the speed you had before pausing.
    togglePause() {
        if (this.gameSpeed === 0) {
            this.setSpeed(this.speedBeforePause || 1);
        } else {
            this.speedBeforePause = this.gameSpeed;
            this.setSpeed(0);
        }
    }

    start(mapData, team1FactionKey, team2FactionKey, gameMode = 'PLAYER_VS_CPU') {
        this.reset();
        this.gameMode = gameMode;
        this.setFactionMap(team1FactionKey, team2FactionKey);

        if (this.gameMode === 'CPU_VS_CPU') {
            this.aiController1 = new AIController(this, 1);
            this.aiController2 = new AIController(this, 2);
        } else {
            this.aiController1 = null;
            this.aiController2 = new AIController(this, 2);
        }
        this.setupControls();

        this.loadMap(mapData);
        this.isRunning = true;
        this.setSpeed(window.GAME_CONFIG.DEFAULT_SPEED);
    }

    setupControls() {
        if (!this.controls) this.controls = new Controls(this.canvas, this, 1);
        this.controls.reset();
        this.controls.enabled = (this.gameMode !== 'CPU_VS_CPU');
    }

    stop() {
        this.isRunning = false;
    }

    reset() {
        this.planets = [];
        this.ships = [];
        this.explosions = [];
        this.frameStats = { orbiting: new Map(), teamShips: {}, landing: new Map() };
        this.shipGrid = new Map();
        this.gameTime = 0;
        this.simTime = 0;
        this.firstCapture = null;
        this.captureEvents = [];
        this.accumulator = 0;
        this.speedBeforePause = 1;
        this.telemetry.reset();
        this.supplyLines = [];
    }

    loadMap(mapData) {
        this.mapId = mapData.id || 0;
        this.ships = [];
        this.planets = mapData.planets.map(p => new Planet(p.x, p.y, p.level, p.owner, this));
    }

    playSound(id, opts) {
        AudioManager.play(id, opts);
    }

    log(type, teamId, details) {
        if (type === 'PLANET_CAPTURE') {
            const event = { team: teamId, t: Math.round(this.simTime * 10) / 10, neutral: !!details.neutral };
            this.captureEvents.push(event);
            if (!this.firstCapture) this.firstCapture = event;
        }
        this.telemetry.logEvent(type, teamId, details);
        if (this.onEvent) this.onEvent(type, teamId, details || {});
    }

    spawnShip(sourcePlanet, targetPlanet) {
        const ship = new Ship(sourcePlanet, targetPlanet, this);
        this.ships.push(ship);

        if (sourcePlanet.owner) this.log('SHIP_SPAWN', sourcePlanet.owner);

        return ship;
    }

    spawnExplosion(ship) {
        if (this.headless) return;
        const count = DEBRIS_MIN + Math.floor(Math.random() * (DEBRIS_MAX - DEBRIS_MIN + 1));
        const debris = [];
        for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const push = DEBRIS_SPEED * (1 - DEBRIS_SPEED_SPREAD + Math.random() * 2 * DEBRIS_SPEED_SPREAD);
            const off = Math.random() * 2.5;   // start inside the hull
            debris.push({
                x: ship.x + Math.cos(ang) * off,
                y: ship.y + Math.sin(ang) * off,
                vx: ship.vx + Math.cos(ang) * push,
                vy: ship.vy + Math.sin(ang) * push,
                kx: Math.cos(ang) * DEBRIS_KICK * (0.5 + Math.random()),
                ky: Math.sin(ang) * DEBRIS_KICK * (0.5 + Math.random()),
                shape: DEBRIS_SHAPES[Math.floor(Math.random() * DEBRIS_SHAPES.length)],
                glintPhase: Math.random() * Math.PI * 2,
                glintRate: DEBRIS_GLINT_RATE_MIN + Math.random() * (DEBRIS_GLINT_RATE_MAX - DEBRIS_GLINT_RATE_MIN)
            });
        }
        // two smaller off-center puffs and a few sparks, so no two blasts look the same
        const lobes = [{ x: 0, y: 0, size: 1 }];
        for (let i = 0; i < 2; i++) {
            const a = Math.random() * Math.PI * 2;
            lobes.push({ x: Math.cos(a) * 4, y: Math.sin(a) * 4, size: 0.45 + Math.random() * 0.25 });
        }
        const sparks = [];
        for (let i = 0; i < SPARK_COUNT; i++) {
            sparks.push({ a: Math.random() * Math.PI * 2, reach: SPARK_REACH * (0.6 + Math.random() * 0.4) });
        }
        this.explosions.push({ lobes, sparks, x: ship.x, y: ship.y, vx: ship.vx, vy: ship.vy, age: 0, color: ship.color, debris });
    }

    // Moves any loose object (cloud, shard): planet gravity inside SOIs, drag in the thin
    // atmosphere band, stops dead on the surface
    driftInSpace(o, dt) {
        const cfg = window.GAME_CONFIG;
        for (const p of this.planets) {
            const dx = p.x - o.x, dy = p.y - o.y;
            const d2 = Math.max(dx * dx + dy * dy, 1);
            const d = Math.sqrt(d2);
            if (d >= cfg.PHYSICS.SOI_RADIUS) continue;
            if (d <= p.radius) { o.vx = 0; o.vy = 0; break; }
            const a = cfg.PHYSICS.GRAV_CONST / d2;
            o.vx += (dx / d) * a * dt;
            o.vy += (dy / d) * a * dt;
            if (d < p.radius + ATMOSPHERE_HEIGHT) {
                const drag = Math.exp(-EXPLOSION_ATMO_DRAG * dt);
                o.vx *= drag;
                o.vy *= drag;
            }
        }
        o.x += o.vx * dt;
        o.y += o.vy * dt;
    }

    dispatchFleet(sourcePlanet, targetPlanet, ratio) {
        if (!sourcePlanet || !targetPlanet || sourcePlanet === targetPlanet) return;

        const availableShips = this.ships.filter(s =>
            !s.dead &&
            s.owner === sourcePlanet.owner &&
            s.state === 'orbit' &&
            s.targetPlanet === sourcePlanet
        );

        if (availableShips.length === 0) return;

        const count = Math.max(1, Math.floor(availableShips.length * ratio));
        const fleet = availableShips.slice(0, count);

        fleet.forEach(ship => {
            ship.orbitPlanet = sourcePlanet;
            ship.targetPlanet = targetPlanet;
            ship.state = 'launching';
            ship.launchProgress = 0;
            ship.netFrom = sourcePlanet;
        });
    }

    // ---------- supply lines ----------
    // One outgoing line per planet. Every ship that sits in orbit at the source is sent to the target.
    setSupplyLine(source, target) {
        if (!source || !target || source === target || source.owner === 0) return;
        this.supplyLines = this.supplyLines.filter(l => l.source !== source);
        this.supplyLines.push({ source, target, owner: source.owner });
        this.dispatchFleet(source, target, 1);   // ships already in orbit leave right away
    }

    removeSupplyLine(line) {
        this.supplyLines = this.supplyLines.filter(l => l !== line);
    }

    clearSupplyLineFrom(source) {
        this.supplyLines = this.supplyLines.filter(l => l.source !== source);
    }

    // Line endpoints, pushed sideways so opposite lines don't overlap (shared by drawing and clicking)
    supplyLineEnds(line) {
        const dx = line.target.x - line.source.x, dy = line.target.y - line.source.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const ox = (-dy / len) * SUPPLY_LINE_OFFSET, oy = (dx / len) * SUPPLY_LINE_OFFSET;
        return { x1: line.source.x + ox, y1: line.source.y + oy, x2: line.target.x + ox, y2: line.target.y + oy };
    }

    updateSupplyLines() {
        if (this.supplyLines.length === 0) return;
        this.supplyLines = this.supplyLines.filter(l => l.source.owner === l.owner);   // lost the source: line is gone
        for (const l of this.supplyLines) {
            if ((this.frameStats.orbiting.get(l.source) || 0) > 0) this.dispatchFleet(l.source, l.target, 1);
        }
    }

    gridKey(cx, cy) {
        return (cx + 100) * 1024 + (cy + 100);
    }

    refreshFrameStats() {
        const orbiting = new Map();
        const landing = new Map();   // planet -> { owner: ships landing to claim/attack it }
        const teamShips = {};
        const grid = new Map();
        const cell = window.GAME_CONFIG.SHIP_GRID_CELL;
        for (let i = 0; i < this.ships.length; i++) {
            const s = this.ships[i];
            if (s.dead) continue;
            teamShips[s.owner] = (teamShips[s.owner] || 0) + 1;
            if (s.state === 'orbit' && s.targetPlanet) {
                orbiting.set(s.targetPlanet, (orbiting.get(s.targetPlanet) || 0) + 1);
            }
            if (s.state === 'landing' && !s.upgrading && s.targetPlanet) {
                let m = landing.get(s.targetPlanet);
                if (!m) { m = {}; landing.set(s.targetPlanet, m); }
                m[s.owner] = (m[s.owner] || 0) + 1;
            }
            const key = this.gridKey(Math.floor(s.x / cell), Math.floor(s.y / cell));
            let bucket = grid.get(key);
            if (!bucket) { bucket = []; grid.set(key, bucket); }
            bucket.push(s);
        }
        this.frameStats = { orbiting, teamShips, landing };
        this.shipGrid = grid;
    }

    // Ships of one owner currently landing on a planet (upgrade landers not counted)
    landersFor(planet, owner) {
        const m = this.frameStats.landing.get(planet);
        return m ? (m[owner] || 0) : 0;
    }

    // Called the moment a ship commits to landing, so ships deciding later this step see it
    addLander(planet, owner) {
        let m = this.frameStats.landing.get(planet);
        if (!m) { m = {}; this.frameStats.landing.set(planet, m); }
        m[owner] = (m[owner] || 0) + 1;
    }

    update(deltaTime) {
        if (!this.isRunning) return;

        if (this.gameSpeed > 0) {
            this.gameTime += deltaTime; // real-time clock, unchanged

            const cfg = window.GAME_CONFIG;
            this.accumulator += Math.min(deltaTime, 0.25) * this.gameSpeed;

            let steps = 0;
            const started = performance.now();
            while (this.accumulator >= cfg.SIM_STEP && this.isRunning && steps < cfg.MAX_STEPS_PER_FRAME) {
                this.step(cfg.SIM_STEP);
                this.accumulator -= cfg.SIM_STEP;
                steps++;
                if (performance.now() - started > 12) break;   // out of time: draw the frame now
            }
            if (this.accumulator >= cfg.SIM_STEP) this.accumulator = 0;
        }

        this.renderer.render(this, this.controls);

    }

    step(dt) {
        this.simTime += dt;
        this.planets.forEach(p => p.update(dt, this));
        this.ships.forEach(s => s.update(dt, this));
        this.updateSupplyLines();

        if (this.aiController1) this.aiController1.update(dt);
        if (this.aiController2) this.aiController2.update(dt);

        for (const e of this.explosions) {
            e.age += dt;
            this.driftInSpace(e, dt);
            if (e.age < DEBRIS_LIFE) {
                for (const d of e.debris) {
                    this.driftInSpace(d, dt);
                    if (d.vx === 0 && d.vy === 0) continue;   // resting on a planet
                    d.x += d.kx * dt;
                    d.y += d.ky * dt;
                    const keep = Math.exp(-DEBRIS_KICK_DECAY * dt);
                    d.kx *= keep;
                    d.ky *= keep;
                }
            }
        }
        this.explosions = this.explosions.filter(e =>
            e.age < Math.max(window.GAME_CONFIG.EXPLOSION_SECONDS, DEBRIS_LIFE));

        this.ships = this.ships.filter(s => !s.dead);
        this.refreshFrameStats();
        this.checkWinCondition();
    }

    checkWinCondition() {
        if (!this.isRunning) return;

        const team1Planets = this.planets.filter(p => p.owner === 1).length;
        const team1Ships = this.frameStats.teamShips[1] || 0;

        const team2Planets = this.planets.filter(p => p.owner === 2).length;
        const team2Ships = this.frameStats.teamShips[2] || 0;

        const team1Alive = team1Planets > 0 || team1Ships > 0;
        const team2Alive = team2Planets > 0 || team2Ships > 0;

        if (!team2Alive && team1Alive) {
            this.endGame(1);
        } else if (!team1Alive && team2Alive) {
            this.endGame(2);
        }
    }

    // The sim only records the result. Showing it on screen is the UI's job (onGameOver).
    endGame(winningTeam) {
        this.isRunning = false;
        if (this.onGameOver) this.onGameOver(winningTeam);
    }
}