class Controls {
    constructor(canvas, gameManager, playerOwner = 1) {
        this.canvas = canvas;
        this.gameManager = gameManager;
        this.playerOwner = playerOwner;
        this.enabled = true; // false in spectator mode
        this.halfSend = false;     // Z held
        this.supplyMode = false;   // Shift held
        this.hoverLine = null;

        this.dragStartPlanet = null;
        this.isDragging = false;
        this.currentMousePos = { x: 0, y: 0 };

        this.setupListeners();
    }

    reset() {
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
            this.supplyMode = e.shiftKey;
            if (this.enabled && !this.isDragging) {
                this.hoverLine = this.getPlanetAtPos(this.currentMousePos) ? null : this.getSupplyLineAt(this.currentMousePos);
                this.canvas.style.cursor = this.hoverLine ? 'pointer' : '';
            }
        });

        // Right-click a planet to clear its supply line
        this.canvas.addEventListener('contextmenu', (e) => {
            if (!this.enabled) return;
            e.preventDefault();
            const planet = this.getPlanetAtPos(this.getCanvasPos(e));
            if (planet) this.gameManager.clearSupplyLineFrom(planet);
        });

        // Releasing the drag on another planet:
        //   Shift held = supply line, Z held = half send, otherwise send everything once
        window.addEventListener('mouseup', (e) => {
            if (this.enabled && this.isDragging && this.dragStartPlanet) {
                const targetPlanet = this.getPlanetAtPos(this.currentMousePos);
                if (targetPlanet && targetPlanet !== this.dragStartPlanet) {
                    if (e.shiftKey) {
                        this.gameManager.setSupplyLine(this.dragStartPlanet, targetPlanet);
                    } else {
                        const cfg = window.GAME_CONFIG;
                        const ratio = this.halfSend ? cfg.SEND_RATIO_SHIFT : cfg.SEND_RATIO;   // SEND_RATIO_SHIFT is now the Z half send
                        this.gameManager.dispatchFleet(this.dragStartPlanet, targetPlanet, ratio);
                    }
                }
            }
            this.reset();
        });

        // Keys can be pressed or released mid-drag, so the line look follows them too
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Shift') this.supplyMode = true;
            else if (e.key === 'z' || e.key === 'Z') this.halfSend = true;
        });
        window.addEventListener('keyup', (e) => {
            if (e.key === 'Shift') this.supplyMode = false;
            else if (e.key === 'z' || e.key === 'Z') this.halfSend = false;
        });
        window.addEventListener('blur', () => { this.supplyMode = false; this.halfSend = false; });   // no stuck keys

        this.canvas.addEventListener('dblclick', (e) => {
            if (!this.enabled) return;
            const pos = this.getCanvasPos(e);
            const planet = this.getPlanetAtPos(pos);
            if (planet && planet.owner === this.playerOwner) {
                planet.startUpgrade(this.gameManager.ships);
            }
        });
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