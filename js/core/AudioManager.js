// Usage: AudioManager.play('laser')
// Uses plain HTML audio so it works even when index.html is opened from disk (file://).
const AudioManager = {
    templates: new Map(),
    lastPlayed: new Map(),
    voices: new Map(),
    volumes: { master: 0.8, sfx: 1.0, ui: 1.0, music: 0.6 },
    ready: false,

    init() {
        if (this.ready) return;
        for (const id of Object.keys(SOUND_DATA)) {
            if (!SOUND_DATA[id].file) continue;
            const a = new Audio(SOUND_DATA[id].file);
            a.preload = 'auto';
            a.addEventListener('error', () => {
                console.warn(`AudioManager: could not load "${id}" (${SOUND_DATA[id].file})`);
            });
            this.templates.set(id, a);
        }
        this.ready = true;
    },

    play(id, opts = {}) {
        if (!this.ready) return;
        const def = SOUND_DATA[id];
        const tpl = this.templates.get(id);
        if (!def || !tpl || tpl.error) return;
        const now = performance.now() / 1000;
        if (now - (this.lastPlayed.get(id) || -Infinity) < def.cooldown) return;

        const pool = tpl.pool || (tpl.pool = []);
        let a = pool.find(v => v.paused || v.ended);
        if (!a) {
            if (pool.length >= def.maxVoices) return;
            a = tpl.cloneNode();
            pool.push(a);
        }
        this.lastPlayed.set(id, now);
        const bus = this.volumes[def.bus] !== undefined ? this.volumes[def.bus] : 1;
        const vol = def.volume * (opts.volume !== undefined ? opts.volume : 1) * bus * this.volumes.master;
        a.volume = Math.max(0, Math.min(1, vol));
        a.preservesPitch = false;
        a.playbackRate = 1 + (Math.random() * 2 - 1) * (def.pitchVar || 0);
        a.currentTime = 0;
        const p = a.play();
        if (p && p.catch) p.catch(() => {});
    },

    setVolume(bus, value) {
        this.volumes[bus] = Math.max(0, Math.min(1, value));
    }
};