class Planet {
    static DEFAULT_TIER_STATS = {
        1: { radius: 30, maxHP: 10, spawnInterval: 3.0,  upgradeCost: 10 },
        2: { radius: 30, maxHP: 20, spawnInterval: 1.2,  upgradeCost: 20 },
        3: { radius: 30, maxHP: 30, spawnInterval: 0.75, upgradeCost:  0 }
    };

    static NEUTRAL_START_HP = 5;
    static REGEN_INTERVAL = 3.0;    // seconds per +1 HP while damaged
    static TOUCHDOWN_POWER = 1.0;   // progress/damage per landed ship
    static MAX_TIER_CAP = 3;

    // gameManager is needed so owned planets can read their faction's planetHpMult
    constructor(x, y, level = 1, owner = 0, gameManager = null) {
        this.x = x;
        this.y = y;
        this.level = level;
        this.owner = owner;
        this.costMult = (owner !== 0 && gameManager) ? FactionManager.getFaction(owner, gameManager).upgradeCostMult : 1;
        this.tierStats = Planet.DEFAULT_TIER_STATS;

        this.maxTier = Math.min(Planet.MAX_TIER_CAP, Math.max(...Object.keys(this.tierStats).map(Number)));

        const stats = this.statsFor(level);
        this.radius = stats.radius;
        this.maxHp = this.tierHp(level, gameManager);
        this.hp = owner !== 0 ? this.maxHp : Planet.NEUTRAL_START_HP;
        this.claimCost = 0; // set when a faction begins claiming this neutral planet

        this.spawnTimer = 0;
        this.regenTimer = 0;
        this.upgradeProgress = 0;
        this.claimOwner = 0;                // team currently leading the claim on a neutral planet
        this.lastAttacker = 0;              // team that last damaged this planet (for the takeover visual)
        this.damageShown = 0;               // smoothed 0..1 damage, used by the renderer
        this.claimShown = 0;                // smoothed 0..1 claim progress on a neutral planet, used by the renderer
        this.claimDisplayOwner = 0;         // team whose color the claim fill shows (kept while it drains back out)
        this.upgradePulseAge = Infinity;    // seconds since the last upgrade (Infinity = none)
        this.captureWaveAge = Infinity;     // seconds since the last capture
        this.captureFromNeutral = false;   // true when the last capture was of an unclaimed planet
    }

    // ================= STATS =================

    statsFor(level) {
        return this.tierStats[level];
    }

    // Tier HP times the owner's planetHpMult (neutral planets use the plain tier value)
    tierHp(level, gameManager) {
        const base = this.statsFor(level).maxHP;
        if (this.owner === 0 || !gameManager) return base;
        const mult = FactionManager.getFaction(this.owner, gameManager).planetHpMult;
        return Math.max(1, Math.round(base * mult));
    }

    getMaxTier() {
        return this.maxTier;
    }

    getUpgradeCost() {
        return Math.round(this.statsFor(this.level).upgradeCost * this.costMult);
    }

    getOrbitingShipsCount(gameManager) {
        return gameManager.frameStats.orbiting.get(this) || 0;
    }

    // ================= UPGRADES & CAPTURE =================

    // Sends orbiting ships down to feed the upgrade (random ships, as many as are still needed).
    // maxCount (optional) caps how many are sent this call.
    startUpgrade(ships, maxCount = Infinity) {
        const upgCost = this.getUpgradeCost();
        const canUpgrade = this.level < this.maxTier && upgCost > 0;
        const canRepair = this.hp < this.maxHp;
        if (!canUpgrade && !canRepair) return 0;

        const mine = ships.filter(s => !s.dead && s.owner === this.owner && s.targetPlanet === this);
        const landingCount = mine.filter(s => s.state === 'landing' && s.upgrading).length;

        // Below max level: send what the upgrade needs. At max level: only what the repair needs.
        const wanted = canUpgrade
            ? upgCost - (Math.floor(this.upgradeProgress) + landingCount)
            : Math.ceil(this.maxHp - this.hp) - landingCount;
        const needed = Math.min(maxCount, wanted);
        if (needed <= 0) return 0;

        const eligible = mine.filter(s => s.state === 'orbit');
        if (eligible.length === 0) return 0;

        for (let i = eligible.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
        }

        for (const ship of eligible.slice(0, needed)) {
            ship.targetPlanet = this;
            ship.state = 'landing';
            ship.landingProgress = 0;
            ship.upgrading = true;
        }
        return Math.min(needed, eligible.length);
    }

    onShipTouchdown(ship, gameManager) {
        const power = Planet.TOUCHDOWN_POWER;

        if (this.owner === 0) {
            // Neutral: tug-of-war claim
            if (this.claimOwner === 0) {
                this.claimOwner = ship.owner;
                this.claimCost = FactionManager.getFaction(ship.owner, gameManager).neutralCaptureCost;
            }

            if (ship.owner === this.claimOwner) {
                this.upgradeProgress += power;
                if (this.upgradeProgress >= this.claimCost) {
                    this.captureBy(ship.owner, gameManager);
                }
            } else {
                this.upgradeProgress -= power;
                if (this.upgradeProgress <= 0) {
                    this.upgradeProgress = 0;
                    this.claimOwner = 0;
                }
            }
        } else if (this.owner === ship.owner) {
            if (this.hp < this.maxHp) {
                // Damaged: the landing ship repairs instead of upgrading
                this.hp = Math.min(this.maxHp, this.hp + power);
            } else if (this.level < this.maxTier) {
                // Full health: feed the upgrade
                this.upgradeProgress += power;
                if (this.upgradeProgress >= this.getUpgradeCost()) {
                    this.upgrade(gameManager);
                }
            }
        } else {
            // Enemy: damage it
            this.lastAttacker = ship.owner;
            this.hp -= power;
            if (this.hp <= 0) {
                this.captureBy(ship.owner, gameManager);
            }
        }
    }

    captureBy(newOwner, gameManager) {
        this.captureFromNeutral = (this.owner === 0);
        const previousOwner = this.owner;
        this.owner = newOwner;
        this.costMult = FactionManager.getFaction(newOwner, gameManager).upgradeCostMult;
        this.level = 1;
        this.maxHp = this.tierHp(1, gameManager);
        this.hp = this.maxHp;
        this.upgradeProgress = 0;
        this.claimOwner = 0;
        this.lastAttacker = newOwner;
        this.damageShown = 0;
        this.upgradePulseAge = Infinity;
        this.captureWaveAge = 0;

        gameManager.log('PLANET_CAPTURE', newOwner, { neutral: this.captureFromNeutral });
        const spectating = gameManager.gameMode === 'CPU_VS_CPU';
        if (spectating || newOwner === 1) gameManager.playSound('planet_capture');
        else if (previousOwner === 1) gameManager.playSound('planet_lost');
        
        if (previousOwner !== 0) gameManager.log('PLANET_LOST', previousOwner);
    }

    upgrade(gameManager) {
        if (this.level >= this.maxTier) return;

        this.level++;
        this.maxHp = this.tierHp(this.level, gameManager);
        this.hp = this.maxHp;
        this.upgradeProgress = 0;
        this.upgradePulseAge = 0;

        gameManager.log('PLANET_UPGRADE', this.owner, { level: this.level });
        gameManager.playSound('planet_upgrade');
    }

    // True if a friendly ship landing now would do something (repair or upgrade)
    canUseFriendlyLander() {
        return this.hp < this.maxHp || this.level < this.maxTier;
    }

    // ================= UPDATE =================

    update(dt, gameManager) {
        this.upgradePulseAge += dt;
        this.captureWaveAge += dt;
        const damage = this.owner !== 0 ? 1 - this.hp / this.maxHp : 0;
        this.damageShown += (damage - this.damageShown) * (1 - Math.exp(-TAKEOVER_SMOOTH_RATE * dt));

        // Neutral claim fill: grows with the leader's progress, drains when the other team wins ground
        if (this.owner === 0) {
            if (this.claimOwner !== 0) this.claimDisplayOwner = this.claimOwner;
            const target = (this.claimOwner !== 0 && this.claimCost > 0) ? Math.min(1, this.upgradeProgress / this.claimCost) : 0;
            this.claimShown += (target - this.claimShown) * (1 - Math.exp(-CLAIM_SMOOTH_RATE * dt));
        } else {
            this.claimShown = 0;
        }

        if (this.owner !== 0) {
            this.updateSpawning(dt, gameManager);
            this.updateRegen(dt, gameManager);
        }
    }

    updateSpawning(dt, gameManager) {
        this.spawnTimer += dt;

        const faction = FactionManager.getFaction(this.owner, gameManager);
        const interval = this.statsFor(this.level).spawnInterval * faction.spawnIntervalMult;

        if (this.spawnTimer >= interval) {
            this.spawnTimer = 0;
            gameManager.spawnShip(this, this);
        }
    }

    updateRegen(dt, gameManager) {
        if (this.hp >= this.maxHp) {
            this.regenTimer = 0;
            return;
        }
        this.regenTimer += dt;
        const interval = FactionManager.getFaction(this.owner, gameManager).planetRegenInterval;
        if (this.regenTimer >= interval) {
            this.regenTimer = 0;
            this.hp = Math.min(this.maxHp, this.hp + 1);
        }
    }
}