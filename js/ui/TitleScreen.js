class TitleScreen {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.buildShips();
    }

    // Same hull shape as in the match, pointing up
    buildShips() {
        const points = HULL_POINTS.map(([x, y]) => `${y},${-x}`).join(' ');
        document.getElementById('title-ships').innerHTML = Object.values(FACTION_DATA).map(f =>
            `<svg width="15" height="21" viewBox="-2.5 -4 5 7"><polygon points="${points}" fill="${f.color}"/></svg>`
        ).join('');
    }

    // Still star field: drawn once, and again only if the window changes size
    // background = a color, or null to leave the page color showing
    start(background = '#000000') {
        this.background = background;
        this.stop();
        this.onResize = () => this.draw();
        window.addEventListener('resize', this.onResize);
        this.draw();
    }

    stop() {
        window.removeEventListener('resize', this.onResize);
    }

    draw() {
        const w = this.canvas.width, h = this.canvas.height, dpr = Viewport.dpr;
        const size = Math.max(1, Math.round(dpr));
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, w, h);
        if (this.background) {
            this.ctx.fillStyle = this.background;
            this.ctx.fillRect(0, 0, w, h);
        }
        for (const s of makeStars(w, h, dpr, STAR_SEED)) {
            this.ctx.fillStyle = s.style;
            this.ctx.fillRect(s.x, s.y, size, size);
        }
    }
}
