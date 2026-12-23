class Controls {
    constructor(canvas, gameManager, playerOwner = 1) {
        this.canvas = canvas;
        this.gameManager = gameManager;
        this.playerOwner = playerOwner;
        this.enabled = true; // false in spectator mode
        this.halfSend = false;     // Q held
        this.supplyMode = false;   // W held
        this.hoverLine = null;
        this.hoverPlanet = null;
        this.confirm = null;       // { planet, at } after a double-click that sent ships

        this.dragStartPlanet = null;
        this.isDragging = false;
        this.currentMousePos = { x: 0, y: 0 };

        this.setupListeners();
    }

    reset() {
        this.hoverPlanet = null;
        this.confirm = null;
        this.dragStartPlanet = null;
        this.isDragging = false;
        this.hoverLine = null;
    }

    getCanvasPos(e) {
        const rect = this.canvas.getBoundingClientRect();
        return Viewport.toWorld(e.clientX - rect.left, e.clientY - rect.top);
    }

    getPlanetAtPos(pos) {
        if (!this.gameManager || !this.gameManager.planets) return null;
        for (let planet of this.gameManager.planets) {
            const dx = planet.x - pos.x;
            const dy = planet.y - pos.y;
            if (Math.sqrt(dx * dx + dy * dy) <= planet.radius + 16) return planet;
        }
        return null;
    }

    // Nearest of your supply lines under the mouse (null if none)
    getSupplyLineAt(pos) {
        const gm = this.gameManager;
        if (!gm || !gm.supplyLines) return null;
        const tol = Math.max(4, 8 / Viewport.scale);
        let best = null, bestD = tol;
        for (const line of gm.supplyLines) {
            if (line.owner !== this.playerOwner) continue;
            const e = gm.supplyLineEnds(line);
            const dx = e.x2 - e.x1, dy = e.y2 - e.y1;
            const lenSq = dx * dx + dy * dy || 1;
            const u = Math.max(0, Math.min(1, ((pos.x - e.x1) * dx + (pos.y - e.y1) * dy) / lenSq));
            const d = Math.hypot(pos.x - (e.x1 + u * dx), pos.y - (e.y1 + u * dy));
            if (d < bestD) { bestD = d; best = line; }
        }
        return best;
    }

    setupListeners() {
        this.canvas.addEventListener('mousedown', (e) => {
            if (!this.enabled || e.button !== 0) return;
            const pos = this.getCanvasPos(e);
            this.currentMousePos = pos;
            const planet = this.getPlanetAtPos(pos);
            if (planet) {
                if (planet.owner === this.playerOwner) {
                    this.dragStartPlanet = planet;
                    this.isDragging = true;
                }
            } else {
                // Clicking a supply line removes it
                const line = this.getSupplyLineAt(pos);
                if (line) {
                    this.gameManager.removeSupplyLine(line);
                    this.hoverLine = null;
                    this.canvas.style.cursor = '';
                }
            }
        });

        this.canvas.addEventListener('mousemove', (e) => {
            this.currentMousePos = this.getCanvasPos(e);
            const over = this.getPlanetAtPos(this.currentMousePos);
            this.hoverPlanet = (over && over.owner === this.playerOwner) ? over : null;
            if (this.enabled && !this.isDragging) {
                this.hoverLine = this.getPlanetAtPos(this.currentMousePos) ? null : this.getSupplyLineAt(this.currentMousePos);
                this.canvas.style.cursor = this.hoverLine ? 'pointer' : '';
            }
        });

        this.canvas.addEventListener('mouseleave', () => { this.hoverPlanet = null; });

        // Right-click a planet to clear its supply line
        this.canvas.addEventListener('contextmenu', (e) => {
            if (!this.enabled) return;
            e.preventDefault();
            const planet = this.getPlanetAtPos(this.getCanvasPos(e));
            if (planet) this.gameManager.clearSupplyLineFrom(planet);
        });

        // Releasing the drag on another planet:
        //   W held = supply line, Q held = half send, otherwise send everything once
        window.addEventListener('mouseup', (e) => {
            if (this.enabled && this.isDragging && this.dragStartPlanet) {
                const targetPlanet = this.getPlanetAtPos(this.currentMousePos);
                if (targetPlanet && targetPlanet !== this.dragStartPlanet) {
                    if (this.supplyMode) {
                        this.gameManager.setSupplyLine(this.dragStartPlanet, targetPlanet);
                    } else {
                        const cfg = window.GAME_CONFIG;
                        const ratio = this.halfSend ? cfg.SEND_RATIO_SHIFT : cfg.SEND_RATIO;   // SEND_RATIO_SHIFT is the Q half send
                        this.gameManager.dispatchFleet(this.dragStartPlanet, targetPlanet, ratio);
                    }
                }
            }
            this.reset();
        });

        // Keys can be pressed or released mid-drag, so the line look follows them too
        window.addEventListener('keydown', (e) => {
            if (e.code === 'KeyW') this.supplyMode = true;
            else if (e.code === 'KeyQ') this.halfSend = true;
        });
        window.addEventListener('keyup', (e) => {
            if (e.code === 'KeyW') this.supplyMode = false;
            else if (e.code === 'KeyQ') this.halfSend = false;
        });
        window.addEventListener('blur', () => { this.supplyMode = false; this.halfSend = false; });   // no stuck keys

        this.canvas.addEventListener('dblclick', (e) => {
            if (!this.enabled) return;
            const pos = this.getCanvasPos(e);
            const planet = this.getPlanetAtPos(pos);
            if (planet && planet.owner === this.playerOwner) {
                if (planet.startUpgrade(this.gameManager.ships) > 0) this.confirm = { planet, at: performance.now() };
            }
        });
    }

    // Enough ships in orbit to finish the next level right now
    isUpgradeReady(planet) {
        const cost = planet.getUpgradeCost();
        if (planet.level >= planet.getMaxTier() || cost <= 0 || planet.hp < planet.maxHp) return false;
        let orbit = 0, landing = 0;
        for (const s of this.gameManager.ships) {
            if (s.dead || s.owner !== this.playerOwner || s.targetPlanet !== planet) continue;
            if (s.state === 'orbit') orbit++;
            else if (s.state === 'landing' && s.upgrading) landing++;
        }
        const need = cost - Math.floor(planet.upgradeProgress) - landing;
        return need > 0 && orbit >= need;
    }

    // Upgrade ready blink, hover brackets, double-click confirmation. Uses real time so it works while paused.
    drawFeedback(ctx) {
        if (!this.enabled) return;
        const now = performance.now();
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';

        // Ready: a thin ring blinks twice, then rests
        const t = now % 3000;
        if (t < 180 || (t >= 320 && t < 500)) {
            ctx.lineWidth = 1.2;
            for (const p of this.gameManager.planets) {
                if (p.owner !== this.playerOwner || !this.isUpgradeReady(p)) continue;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius + 4, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // Hover: four corner brackets
        const h = this.hoverPlanet;
        if (h && h.owner === this.playerOwner && !this.isDragging) {
            const d = h.radius + 7, len = 8;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
                const x = h.x + sx * d, y = h.y + sy * d;
                ctx.moveTo(x - sx * len, y);
                ctx.lineTo(x, y);
                ctx.lineTo(x, y - sy * len);
            }
            ctx.stroke();
        }

        // Confirmed: a ring snaps inward, then the planet edge flashes
        if (this.confirm) {
            const age = (now - this.confirm.at) / 1000;
            const p = this.confirm.planet;
            if (age < 0.45) {
                const u = Math.min(1, age / 0.25);
                ctx.lineWidth = u < 1 ? 2 : 4;
                ctx.globalAlpha = u < 1 ? 1 : 1 - (age - 0.25) / 0.2;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius + 26 * (1 - u * u), 0, Math.PI * 2);
                ctx.stroke();
            } else {
                this.confirm = null;
            }
        }
        ctx.restore();
    }

    draw(ctx) {
        if (!this.enabled) return;
        if (this.isDragging && this.dragStartPlanet) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(this.dragStartPlanet.x, this.dragStartPlanet.y);
            ctx.lineTo(this.currentMousePos.x, this.currentMousePos.y);
            ctx.strokeStyle = FactionManager.getColor(this.playerOwner, this.gameManager);
            if (this.supplyMode) {            // supply line: dash-dot, thinner
                ctx.lineWidth = SUPPLY_LINE_WIDTH + 0.5;
                ctx.globalAlpha = 0.8;
                ctx.setLineDash(SUPPLY_DASH_FRIENDLY);
            } else {
                ctx.lineWidth = 2.5;
                ctx.setLineDash(this.halfSend ? [2, 6] : [8, 5]);   // dotted = half send
            }
            ctx.stroke();
            ctx.restore();
        }
    }
}