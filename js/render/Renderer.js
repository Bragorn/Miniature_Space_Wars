class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.starCanvas = null;
        this.starKey = '';
    }

    render(gameManager, controls) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.drawStars(gameManager);
        
        Viewport.apply(this.ctx);
        this.drawSupplyLines(gameManager, controls);
        controls.draw(this.ctx);

        this.drawPlanets(gameManager);
        this.drawShips(gameManager.ships, gameManager);
        this.drawExplosions(gameManager);
        controls.drawFeedback(this.ctx);
        this.drawAllPlanetInfo(gameManager);
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    drawSupplyLines(gameManager, controls) {
        const lines = gameManager.supplyLines;
        if (!lines || lines.length === 0) return;
        const ctx = this.ctx;
        ctx.save();
        ctx.lineWidth = SUPPLY_LINE_WIDTH;
        for (const line of lines) {
            const e = gameManager.supplyLineEnds(line);
            const hover = controls && controls.hoverLine === line;
            const friendly = line.target.owner === line.owner;
            ctx.strokeStyle = FactionManager.getColor(line.owner, gameManager);
            ctx.globalAlpha = hover ? 0.95 : SUPPLY_LINE_ALPHA;
            ctx.setLineDash(friendly ? SUPPLY_DASH_FRIENDLY : SUPPLY_DASH_HOSTILE);
            ctx.lineDashOffset = -gameManager.simTime * SUPPLY_FLOW_SPEED;   // dashes flow toward the target, and stop when paused
            ctx.beginPath();
            ctx.moveTo(e.x1, e.y1);
            ctx.lineTo(e.x2, e.y2);
            ctx.stroke();
        }
        ctx.restore();
    }

    // ================= PLANETS =================

    drawPlanets(gameManager) {
        const ctx = this.ctx;

        for (const planet of gameManager.planets) {
            const color = FactionManager.getColor(planet.owner, gameManager);

            // Atmosphere haze (white, so it never clashes with a takeover in progress)
            const haze = ctx.createRadialGradient(planet.x, planet.y, planet.radius, planet.x, planet.y, planet.radius + ATMOSPHERE_HEIGHT);
            haze.addColorStop(0, `rgba(200,200,200,${ATMOSPHERE_HAZE_ALPHA})`);
            haze.addColorStop(1, 'rgba(200,200,200,0)');
            ctx.fillStyle = haze;
            ctx.beginPath();
            ctx.arc(planet.x, planet.y, planet.radius + ATMOSPHERE_HEIGHT, 0, Math.PI * 2);
            ctx.fill();

            // Planet body
            ctx.beginPath();
            ctx.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();

            // Claiming a neutral: the leading team's color grows out from the center as ships land
            if (planet.owner === 0 && planet.claimShown > 0.005 && planet.claimDisplayOwner !== 0) {
                this.drawColorWipe(planet, FactionManager.getColor(planet.claimDisplayOwner, gameManager), planet.claimShown / 2);
            }

            // Takeover: the attacker's color creeps in from the rim as HP drops
            if (planet.owner !== 0 && planet.lastAttacker !== 0 && planet.lastAttacker !== planet.owner && planet.damageShown > 0.01) {
                this.drawTakeover(planet, FactionManager.getColor(planet.lastAttacker, gameManager));
            }

            // Capture wave: glow grows from the center, then the center clears out to the rim
            if (planet.owner !== 0 && planet.captureWaveAge < CAPTURE_WAVE_SECONDS) {
                this.drawCaptureWave(planet, FactionManager.getPalette(planet.owner, gameManager).light, planet.captureWaveAge / CAPTURE_WAVE_SECONDS);
            }

            // Upgrade pulse: rings travelling outward in the owner's color
            if (planet.owner !== 0 && planet.upgradePulseAge < UPGRADE_PULSE_TOTAL) {
                this.drawUpgradePulse(planet, color);
            }
        }
    }

    // A color spreading from the center to the rim (u = 0.5 means fully covered), with a soft edge
    drawColorWipe(planet, color, u) {
        const ctx = this.ctx;
        const rgb = this.hexToRgb(color);
        const s = Math.max(0.001, CAPTURE_WAVE_SOFT || 0);
        const front = Math.min(1 + s, u * 2 * (1 + s));   // runs past the rim, so the rim ends fully covered

        const g = ctx.createRadialGradient(planet.x, planet.y, 0, planet.x, planet.y, planet.radius);
        const stops = [0, front - s, front, 1].map(x => Math.max(0, Math.min(1, x))).sort((a, b) => a - b);
        for (const x of stops) {
            const a = Math.max(0, Math.min(1, (front - x) / s));
            g.addColorStop(x, `rgba(${rgb},${a})`);
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
        ctx.fill();
    }

    drawCaptureWave(planet, lightColor, u) {
        const ctx = this.ctx;
        const rgb = this.hexToRgb(lightColor);
        const outer = Math.min(1, u * 2);
        const inner = Math.max(0, u * 2 - 1);
        const s = Math.max(0.001, CAPTURE_WAVE_SOFT || 0);   // 0 means crisp, never divide by zero

        const alphaAt = (x) => {
            const fromOuter = Math.max(0, Math.min(1, (outer - x) / s));
            const fromInner = inner <= 0 ? 1 : Math.max(0, Math.min(1, (x - inner) / s));
            const a = CAPTURE_WAVE_ALPHA * fromOuter * fromInner;
            return Number.isFinite(a) ? a : 0;
        };

        // Stops sit exactly on the edges of the wave, so a crisp edge stays crisp
        const points = [0, 1, outer - s, outer, inner, inner + s]
            .map(x => Math.max(0, Math.min(1, x)))
            .sort((a, b) => a - b);

        const g = ctx.createRadialGradient(planet.x, planet.y, 0, planet.x, planet.y, planet.radius);
        for (const x of points) g.addColorStop(x, `rgba(${rgb},${alphaAt(x)})`);

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
        ctx.fill();
    }

    drawUpgradePulse(planet, color) {
        const ctx = this.ctx;
        ctx.strokeStyle = color;
        ctx.lineWidth = UPGRADE_RING_WIDTH;
        for (let i = 0; i < UPGRADE_RING_COUNT; i++) {
            const t = (planet.upgradePulseAge - i * UPGRADE_RING_GAP) / UPGRADE_RING_SECONDS;
            if (t <= 0 || t >= 1) continue;
            ctx.globalAlpha = UPGRADE_RING_ALPHA * (1 - t);
            ctx.beginPath();
            ctx.arc(planet.x, planet.y, planet.radius + 1 + t * UPGRADE_RING_REACH, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    // Soft-edged circle of the attacker's color, shrinking toward the center as damage grows
    drawTakeover(planet, attackerColor) {
        const ctx = this.ctx;
        const rgb = this.hexToRgb(attackerColor);
        const soft = Math.max(0.01, TAKEOVER_EDGE_SOFT);
        const cover = Math.min(1, planet.damageShown);
        const center = 1 + soft - cover * (1 + 2 * soft);   // where the soft edge sits, as a fraction of the radius
        const lo = center - soft, hi = center + soft;
        const alphaAt = (x) => Math.max(0, Math.min(1, (x - lo) / (hi - lo)));

        const g = ctx.createRadialGradient(planet.x, planet.y, 0, planet.x, planet.y, planet.radius);
        g.addColorStop(0, `rgba(${rgb},${alphaAt(0)})`);
        if (lo > 0 && lo < 1) g.addColorStop(lo, `rgba(${rgb},0)`);
        if (hi > 0 && hi < 1) g.addColorStop(hi, `rgba(${rgb},1)`);
        g.addColorStop(1, `rgba(${rgb},${alphaAt(1)})`);

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
        ctx.fill();
    }

    hexToRgb(hex) {
        const n = parseInt(hex.slice(1), 16);
        return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
    }

    // Planet info is drawn in screen space at a fixed size so the text stays crisp at any zoom
    drawAllPlanetInfo(gameManager) {
        const dpr = Viewport.dpr;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        for (const planet of gameManager.planets) {
            const p = Viewport.toScreen(planet.x, planet.y);
            this.drawPlanetInfo(planet, gameManager, Math.round(p.x * dpr) / dpr, Math.round(p.y * dpr) / dpr);
        }
    }

    // One planet: the claim number if neutral, the text lines if owned
    drawPlanetInfo(planet, gameManager, sx, sy) {
        if (planet.owner === 0) {
            this.drawClaimCount(planet, sx, sy, gameManager);
            return;
        }

        const ctx = this.ctx;
        const maxTier = planet.getMaxTier();

        const lines = [
            `Ships: ${planet.getOrbitingShipsCount(gameManager)}`,
            `Lvl: ${planet.level}/${maxTier}`,
            `HP: ${Math.ceil(planet.hp)}/${planet.maxHp}`
        ];
        const upgCost = planet.getUpgradeCost();
        if (planet.level < maxTier && upgCost > 0) {
            lines.push(`Upg: ${Math.floor(planet.upgradeProgress)}/${upgCost}`);
        }

        const fontSize = 9; // Temp Planet info overlay data
        const lineHeight = 11;
        const startY = sy - (lines.length * lineHeight) / 2 + fontSize / 2;

        ctx.save();
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#000000';
        for (let i = 0; i < lines.length; i++) {
            ctx.fillText(lines[i], Math.round(sx), Math.round(startY + i * lineHeight));
        }
        ctx.restore();
    }

    // Neutral planets: one number, the ships the leading team still has to land to claim it.
    // Once it is claimed, the planet shows its normal info lines instead.
    drawClaimCount(planet, sx, sy, gameManager) {
        let left, alpha = 1;
        if (planet.claimOwner === 0) {
            if (gameManager.gameMode === 'CPU_VS_CPU') return;
            left = FactionManager.getFaction(1, gameManager).neutralCaptureCost;   // your cost, shown dimmer
            alpha = 0.5;
        } else {
            left = Math.max(0, planet.claimCost - Math.floor(planet.upgradeProgress));
        }
        const ctx = this.ctx;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#000000';
        ctx.fillText(String(left), Math.round(sx), Math.round(sy));
        ctx.restore();
    }

    // ================= SHIPS =================

    // Adds one ship hull to the current path, rotated by its heading
    addHullPath(s) {
        const ctx = this.ctx;
        const c = Math.cos(s.heading);
        const n = Math.sin(s.heading);
        for (let i = 0; i < HULL_POINTS.length; i++) {
            const lx = HULL_POINTS[i][0];
            const ly = HULL_POINTS[i][1];
            const x = s.x + lx * c - ly * n;
            const y = s.y + lx * n + ly * c;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
    }

    // Radio links inside each travelling group (same start and destination)
    drawFleetNetwork(ships, gameManager) {
        const showAll = gameManager.gameMode === 'CPU_VS_CPU';
        const active = s => !s.dead && (s.state === 'launching' || s.state === 'moving' || s.state === 'insertion');
        const now = performance.now();
        if (!this.links || now - this.linkTime > 200) {
            this.linkTime = now;
            this.links = this.buildFleetLinks(ships.filter(s => active(s) && s.netFrom && (showAll || s.owner === 1)), gameManager.planets);
        }
        const ctx = this.ctx;
        ctx.save();
        ctx.lineWidth = 0.7;
        ctx.globalAlpha = 0.4;
        for (const [color, pairs] of this.links) {
            ctx.strokeStyle = color;
            ctx.beginPath();
            for (const [a, b] of pairs) {
                if (!active(a) || !active(b)) continue;
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
            }
            ctx.stroke();
        }
        ctx.restore();
    }

    buildFleetLinks(ships, planets) {
        const fleets = new Map(), links = new Map();
        for (const s of ships) {
            const key = s.owner + ':' + planets.indexOf(s.netFrom) + ':' + planets.indexOf(s.targetPlanet);
            if (!fleets.has(key)) fleets.set(key, []);
            fleets.get(key).push(s);
        }
        for (const list of fleets.values()) {
            if (!links.has(list[0].color)) links.set(list[0].color, []);
            const pairs = links.get(list[0].color);
            const rest = list.map(s => ({ s, d: Infinity, from: null }));
            let last = rest.pop().s;
            while (rest.length) {
                let best = 0;
                for (let i = 0; i < rest.length; i++) {
                    const n = rest[i];
                    const d = (n.s.x - last.x) ** 2 + (n.s.y - last.y) ** 2;
                    if (d < n.d && hasLineOfSight(last, n.s, planets)) { n.d = d; n.from = last; }
                    if (n.d < rest[best].d) best = i;
                }
                const next = rest[best];
                rest[best] = rest[rest.length - 1];
                rest.pop();
                if (next.from) pairs.push([next.from, next.s]);
                last = next.s;
            }
        }
        return links;
    }

    drawShips(ships, gameManager) {
        if (ships.length === 0) return;
        const ctx = this.ctx;

        // Group live ships by faction color
        const byColor = new Map();
        for (let i = 0; i < ships.length; i++) {
            const s = ships[i];
            if (s.dead) continue;
            let list = byColor.get(s.color);
            if (!list) { list = []; byColor.set(s.color, list); }
            list.push(s);
        }

        // Lasers: one stroke per faction
        ctx.lineWidth = LASER_WIDTH;
        for (const [color, list] of byColor) {
            let any = false;
            ctx.beginPath();
            for (let i = 0; i < list.length; i++) {
                const s = list[i];
                if (s.laserTimer > 0 && s.laserTarget) {
                    ctx.moveTo(s.x + Math.cos(s.heading) * LASER_MUZZLE_OFFSET, s.y + Math.sin(s.heading) * LASER_MUZZLE_OFFSET);
                    ctx.lineTo(s.laserTarget.x, s.laserTarget.y);
                    any = true;
                }
            }
            if (any) {
                ctx.strokeStyle = color;
                ctx.stroke();
            }
        }

        this.drawFleetNetwork(ships, gameManager);

        // Hulls: one fill per faction
        for (const [color, list] of byColor) {
            ctx.fillStyle = color;
            ctx.beginPath();
            for (let i = 0; i < list.length; i++) {
                this.addHullPath(list[i]);
            }
            ctx.fill();
        }

        // Thruster plumes: one fill, same bright orange for every faction
        let anyPlume = false;
        ctx.beginPath();
        for (const list of byColor.values()) {
            for (let i = 0; i < list.length; i++) {
                const s = list[i];
                if (s.thrustRatio <= THRUSTER_MIN_THRUST) continue;
                const px = s.x - Math.cos(s.heading) * THRUSTER_OFFSET;
                const py = s.y - Math.sin(s.heading) * THRUSTER_OFFSET;
                const r = THRUSTER_MIN_RADIUS + s.thrustRatio * THRUSTER_RADIUS_GAIN;
                ctx.moveTo(px + r, py);
                ctx.arc(px, py, r, 0, Math.PI * 2);
                anyPlume = true;
            }
        }
        if (anyPlume) {
            ctx.fillStyle = THRUSTER_COLOR;
            ctx.fill();
        }
    }

    // ================= SHIP EXPLOSIONS =================

    drawExplosions(gameManager) {
        const list = gameManager.explosions;
        if (list.length === 0) return;
        const ctx = this.ctx;
        const dur = window.GAME_CONFIG.EXPLOSION_SECONDS;

        // Debris: jagged pixel chunks that drift, fade, and sometimes catch a glint of light
        const cell = DEBRIS_CELL;
        for (const e of list) {
            if (e.age >= DEBRIS_LIFE) continue;
            ctx.globalAlpha = 1 - e.age / DEBRIS_LIFE;

            ctx.beginPath();   // normal chunks
            for (const d of e.debris) {
                if (Math.sin(e.age * d.glintRate + d.glintPhase) > DEBRIS_GLINT_LEVEL) continue;
                for (const c of d.shape) ctx.rect(d.x + c[0] * cell - cell / 2, d.y + c[1] * cell - cell / 2, cell, cell);
            }
            ctx.fillStyle = e.color;
            ctx.fill();

            ctx.beginPath();   // chunks catching the light
            for (const d of e.debris) {
                if (Math.sin(e.age * d.glintRate + d.glintPhase) <= DEBRIS_GLINT_LEVEL) continue;
                for (const c of d.shape) ctx.rect(d.x + c[0] * cell - cell / 2, d.y + c[1] * cell - cell / 2, cell, cell);
            }
            ctx.fillStyle = DEBRIS_GLINT_COLOR;
            ctx.fill();
        }

        // Blast: mist, then fire from the center, flash, orange to deep red, thin smoke
        for (const e of list) {
            const t = e.age;
            if (t >= dur) continue;

            if (t < MIST_END) {
                const u = t / MIST_END;
                this.drawPuff(e, MIST_RGB, 2 + 6 * Math.sqrt(u), 0.6 * (1 - u));
            }
            if (t < IGNITE_AT) continue;

            if (t < FIRE_END) {
                const u = (t - IGNITE_AT) / (FIRE_END - IGNITE_AT);
                const grow = 1 - Math.pow(1 - u, 3);                       // fast, then slowing
                const i = u < 0.4 ? 0 : 1;
                const k = i === 0 ? u / 0.4 : (u - 0.4) / 0.6;
                const rgb = FIRE_STOPS[i].map((v, n) => Math.round(v + (FIRE_STOPS[i + 1][n] - v) * k));
                this.drawPuff(e, rgb, 1.5 + (FIRE_RADIUS - 1.5) * grow, 1);
            } else {
                const u = (t - FIRE_END) / (dur - FIRE_END);
                const k = Math.min(1, u * 3);                              // red cools into smoke
                const rgb = FIRE_STOPS[2].map((v, n) => Math.round(v + (SMOKE_RGB[n] - v) * k));
                this.drawPuff(e, rgb, FIRE_RADIUS + SMOKE_GROWTH * u, (1 - u) * (1 - (1 - SMOKE_ALPHA) * k));
            }
        }

        // Flash: swells to a peak just after ignition, then drops away
        for (const e of list) {
            if (e.age < IGNITE_AT || e.age >= FLASH_END) continue;
            const f = e.age < FLASH_PEAK
                ? (e.age - IGNITE_AT) / (FLASH_PEAK - IGNITE_AT)
                : 1 - (e.age - FLASH_PEAK) / (FLASH_END - FLASH_PEAK);
            const r = FLASH_RADIUS * (0.4 + 0.6 * f);
            const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
            g.addColorStop(0, 'rgba(255,255,255,1)');
            g.addColorStop(0.35, 'rgba(255,250,215,0.85)');
            g.addColorStop(1, 'rgba(255,230,150,0)');
            ctx.globalAlpha = f;
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
            ctx.fill();
        }

        // Sparks: tiny streaks that shoot past the fire
        ctx.lineWidth = 0.7;
        ctx.strokeStyle = '#FFE9A8';
        for (const e of list) {
            if (e.age < IGNITE_AT || e.age >= IGNITE_AT + SPARK_SECONDS) continue;
            const u = (e.age - IGNITE_AT) / SPARK_SECONDS;
            const head = 1 - (1 - u) * (1 - u);
            const tail = Math.max(0, head - 0.25);
            ctx.globalAlpha = 1 - u;
            ctx.beginPath();
            for (const s of e.sparks) {
                const c = Math.cos(s.a), n = Math.sin(s.a);
                ctx.moveTo(e.x + c * s.reach * tail, e.y + n * s.reach * tail);
                ctx.lineTo(e.x + c * s.reach * head, e.y + n * s.reach * head);
            }
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    // One soft cloud made of the explosion's off-center puffs
    drawPuff(e, rgb, radius, alpha) {
        const ctx = this.ctx;
        const spread = Math.min(1, radius / FIRE_RADIUS);
        ctx.globalAlpha = alpha;
        for (const l of e.lobes) {
            const x = e.x + l.x * spread, y = e.y + l.y * spread, r = radius * l.size;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},1)`);
            g.addColorStop(FIREBALL_SOFT_CORE, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.75)`);
            g.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Builds the star image once per map and window size
    buildStars(mapId) {
        const w = this.canvas.width, h = this.canvas.height;
        const key = w + 'x' + h + ':' + mapId;
        if (this.starKey === key) return;
        this.starKey = key;

        this.starCanvas = document.createElement('canvas');
        this.starCanvas.width = w;
        this.starCanvas.height = h;
        const g = this.starCanvas.getContext('2d');

        const dpr = Viewport.dpr;
        const size = Math.max(1, Math.round(dpr));
        const count = Math.round((w / dpr) * (h / dpr) / 1e6 * STAR_DENSITY);

        let a = STAR_SEED + mapId * 7919;   // each map gets its own sky
        const rand = () => {
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const totalW = STAR_COLORS.reduce((sum, c) => sum + c.w, 0);

        for (let i = 0; i < count; i++) {
            let pick = rand() * totalW;
            let col = STAR_COLORS[0];
            for (const c of STAR_COLORS) {
                if ((pick -= c.w) < 0) { col = c; break; }
            }
            const alpha = STAR_MIN_ALPHA + rand() * rand() * (STAR_MAX_ALPHA - STAR_MIN_ALPHA);
            g.fillStyle = `rgba(${col.rgb[0]},${col.rgb[1]},${col.rgb[2]},${alpha})`;
            g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), size, size);
        }
    }

    drawStars(gameManager) {
        this.buildStars(gameManager.mapId);
        this.ctx.drawImage(this.starCanvas, 0, 0);
    }
}