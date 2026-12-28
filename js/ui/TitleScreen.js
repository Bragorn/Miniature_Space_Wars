// Title screen: slowly drifting stars on the game canvas, plus one ship per faction.
const TITLE_STAR_SPEEDS = [Infinity, 4, 2, 1];

class TitleScreen {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.frame = 0;
        this.layers = [];
        this.key = '';
        this.buildShips();
    }

    // Same hull shape as in the match, pointing up
    buildShips() {
        const points = HULL_POINTS.map(([x, y]) => `${y},${-x}`).join(' ');
        document.getElementById('title-ships').innerHTML = Object.values(FACTION_DATA).map(f =>
            `<svg width="15" height="21" viewBox="-2.5 -4 5 7"><polygon points="${points}" fill="${f.color}"/></svg>`
        ).join('');
    }

    start() {
        this.stop();
        const tick = (time) => {
            this.draw(time / 1000);
            this.frame = requestAnimationFrame(tick);
        };
        this.frame = requestAnimationFrame(tick);
    }

    stop() {
        cancelAnimationFrame(this.frame);
    }

    // Stars are drawn once into three layers; each frame just slides the layers
    build() {
        const w = this.canvas.width, h = this.canvas.height;
        this.key = w + 'x' + h;
        const dpr = Viewport.dpr;
        const size = Math.max(1, Math.round(dpr));
        this.layers = TITLE_STAR_SPEEDS.map(() => Object.assign(document.createElement('canvas'), { width: w, height: h }));
        for (const s of makeStars(w, h, dpr, STAR_SEED)) {
            const depth = (s.alpha - STAR_MIN_ALPHA) / (STAR_MAX_ALPHA - STAR_MIN_ALPHA);
            const layer = depth < 0.1 ? 0 : 1 + Math.min(2, Math.floor(depth * 3));
            const g = this.layers[layer].getContext('2d');
            g.fillStyle = s.style;
            g.fillRect(s.x, s.y, size, size);
        }
    }

    draw(seconds) {
        this.tick = (this.tick || 0) + 1;
        const w = this.canvas.width, h = this.canvas.height;
        if (this.key !== w + 'x' + h) this.build();
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.fillStyle = '#000000';
        this.ctx.fillRect(0, 0, w, h);
        this.layers.forEach((layer, i) => {
            const off = Math.floor(this.tick / TITLE_STAR_SPEEDS[i]) % w;
            this.ctx.drawImage(layer, -off, 0);
            this.ctx.drawImage(layer, w - off, 0);
        });
    }
}
