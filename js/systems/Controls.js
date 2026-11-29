class Controls {
    constructor(canvas, gameManager, playerOwner = 1) {

        this.canvas = canvas;
        this.gameManager = gameManager;
        this.playerOwner = playerOwner;
        this.enabled = true; // false in spectator mode
        this.halfSend = false;   // true while Shift is held (changes the drag line look)

        this.dragStartPlanet = null;
        this.isDragging = false;
        this.currentMousePos = { x: 0, y: 0 };

        this.setupListeners();

    }

    reset() {
        this.dragStartPlanet = null;
        this.isDragging = false;
    }

    getCanvasPos(e) {
        const rect = this.canvas.getBoundingClientRect();
        const clientX = e.clientX;
        const clientY = e.clientY;

        return Viewport.toWorld(clientX - rect.left, clientY - rect.top);
    }

    getPlanetAtPos(pos) {
        if (!this.gameManager || !this.gameManager.planets) return null;
        for (let planet of this.gameManager.planets) {
            const dx = planet.x - pos.x;
            const dy = planet.y - pos.y;
            if (Math.sqrt(dx * dx + dy * dy) <= planet.radius + 16) {
                return planet;
            }
        }
        return null;
    }

    setupListeners() {
        this.canvas.addEventListener('mousedown', (e) => {
            if (!this.enabled) return;
            const pos = this.getCanvasPos(e);
            this.currentMousePos = pos;
            const planet = this.getPlanetAtPos(pos);
            if (planet && planet.owner === this.playerOwner) {
                this.dragStartPlanet = planet;
                this.isDragging = true;
            }
        });

        this.canvas.addEventListener('mousemove', (e) => {
            this.currentMousePos = this.getCanvasPos(e);
            this.halfSend = e.shiftKey;
        });

        // Releasing the drag on another planet sends every orbiting ship, or half if Shift is held
        window.addEventListener('mouseup', (e) => {
            if (this.enabled && this.isDragging && this.dragStartPlanet) {
                const targetPlanet = this.getPlanetAtPos(this.currentMousePos);
                if (targetPlanet && targetPlanet !== this.dragStartPlanet) {
                    const cfg = window.GAME_CONFIG;
                    const ratio = e.shiftKey ? cfg.SEND_RATIO_SHIFT : cfg.SEND_RATIO;
                    this.gameManager.dispatchFleet(this.dragStartPlanet, targetPlanet, ratio);
                }
            }
            this.reset();
        });

        // Shift can be pressed or released mid-drag, so the line look follows the key too
        window.addEventListener('keydown', (e) => { if (e.key === 'Shift') this.halfSend = true; });
        window.addEventListener('keyup', (e) => { if (e.key === 'Shift') this.halfSend = false; });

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
            ctx.beginPath();
            ctx.moveTo(this.dragStartPlanet.x, this.dragStartPlanet.y);
            ctx.lineTo(this.currentMousePos.x, this.currentMousePos.y);
            ctx.strokeStyle = FactionManager.getColor(this.playerOwner, this.gameManager);
            ctx.lineWidth = 2.5;
            ctx.setLineDash(this.halfSend ? [2, 6] : [8, 5]);   // dotted = half send
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }
}