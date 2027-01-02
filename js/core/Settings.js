// Player settings, saved in the browser (localStorage). Volumes run from 0 to 1.
// To add a setting: add its default here and a row with data-setting="name" in the settings popup in index.html.
const Settings = {
    KEY: 'microfleet_settings_v1',
    DEFAULTS: { master: 1.0, sfx: 1.0, ui: 1.0 },
    values: { master: 1.0, sfx: 1.0, ui: 1.0 },
    PREVIEW: { master: 'ui_click', sfx: 'laser', ui: 'ui_click' },   // sound played when a slider is released

    load() {
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(this.KEY)) || {}; } catch (e) { saved = {}; }
        for (const k of Object.keys(this.DEFAULTS)) {
            const v = saved[k];
            this.values[k] = (typeof v === 'number' && Number.isFinite(v))
                ? Math.max(0, Math.min(1, v))
                : this.DEFAULTS[k];
        }
        this.apply();
    },

    set(key, value) {
        if (!(key in this.DEFAULTS)) return;
        this.values[key] = Math.max(0, Math.min(1, value));
        this.apply();
        this.save();
    },

    apply() {
        for (const k of Object.keys(this.DEFAULTS)) AudioManager.setVolume(k, this.values[k]);
    },

    // One-time things the player has already been shown (the how-to-play popup, later any tips)
    SEEN_KEY: 'microfleet_seen_v1',
    seen: {},

    hasSeen(name) {
        if (this.seen[name]) return true;
        try { return !!(JSON.parse(localStorage.getItem(this.SEEN_KEY)) || {})[name]; } catch (e) { return false; }
    },

    markSeen(name) {
        this.seen[name] = true;   // also kept in memory, in case the browser blocks storage
        try {
            const all = JSON.parse(localStorage.getItem(this.SEEN_KEY)) || {};
            all[name] = true;
            localStorage.setItem(this.SEEN_KEY, JSON.stringify(all));
        } catch (e) { /* full or blocked */ }
    },

    save() {
        try { localStorage.setItem(this.KEY, JSON.stringify(this.values)); } catch (e) { /* full or blocked */ }
    }
};
