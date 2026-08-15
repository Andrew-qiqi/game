"use strict";

/* ============================================================================
 * 僵尸围城 · 幸存者 —— 游戏引擎
 * 幸存者式 Roguelite：经验升级三选一 + 武器进化 + 被动协同 + 元素状态
 * + 局外金币天赋/角色/地图解锁 + 精英/Boss + 爽感反馈
 * ==========================================================================*/

(function () {
  const VIEW_W = 960;
  const VIEW_H = 600;
  const WORLD_W = 2000;
  const WORLD_H = 1500;
  const WALL = 34;
  const TAU = Math.PI * 2;
  const RUN_TIME = 1200;        // 20 分钟
  const MAX_WEAPONS = 6;
  const MAX_ENEMIES = 220;

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const audio = new GameAudio();
  const D = window.DATA;

  const byWeapon = D.byId(D.WEAPONS);
  const byPassive = D.byId(D.PASSIVES);
  const byCharacter = D.byId(D.CHARACTERS);
  const byEnemy = D.byId(D.ENEMIES);
  const byElite = D.byId(D.ELITES);
  const byMap = D.byId(D.MAPS);
  const byTalent = D.byId(D.TALENTS);

  function isWeaponUnlocked(id) {
    const w = byWeapon[id];
    const cost = w.unlock || 0;
    return cost === 0 || game.meta.weapons.includes(id);
  }

  const $ = (id) => document.getElementById(id);

  const SAVE_KEY = "zombie_survivor_meta_v1";

  /* ---------------- 工具函数 ---------------- */
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
  const rndInt = (a, b) => Math.floor(rand(a, b + 1));
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function angleDiff(a, b) {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  /* ---------------- 枪械手感默认值 ---------------- */
  const DEFAULT_GUN_FEEL = {
    tracer: { color: "#ffe9a0", core: "#ffffff", width: 2, glow: 5, trail: 0.4 },
    muzzle: { size: 8, color: "#fff2b0" },
    shell: { eject: false, rate: 0 },
    recoil: { kick: 1.5, cam: 0.6, bloom: 0.1, shake: 1.8 },
    audio: "pistol",
  };
  function feelForWeapon(w) {
    return D.GUN_FEEL[w.id] || D.GUN_FEEL[w.fromId] || DEFAULT_GUN_FEEL;
  }
  function mechanicForWeapon(w) {
    return D.WEAPON_MECHANICS[w.id] || D.WEAPON_MECHANICS[w.fromId] || null;
  }
  function altForWeapon(w) {
    return D.ALT_FIRES[w.id] || D.ALT_FIRES[w.fromId] || null;
  }

  /* ---------------- 贴图资源 ---------------- */
  const ASSET_DEFS = {
    player: { file: "assets/sprites/player.png", w: 48, h: 48, cols: 2 },
    player_body: { file: "assets/sprites/player_body.png", w: 48, h: 48, cols: 2 },
    zombie: { file: "assets/sprites/zombie.png", w: 48, h: 48, cols: 2, rows: 6 },
    ground: { file: "assets/sprites/ground.png" },
    crate: { file: "assets/sprites/crate.png" },
    barrel: { file: "assets/sprites/barrel.png" },
    medkit: { file: "assets/sprites/medkit.png" },
    weapon_crate: { file: "assets/sprites/weapon_crate.png" },
    decal_blood: { file: "assets/sprites/decal_blood.png" },
    decal_spatter: { file: "assets/sprites/decal_spatter.png" },
    decal_scorch: { file: "assets/sprites/decal_scorch.png" },
  };
  const images = {};
  const tintCache = {}; // key: variant + "|" + color

  function loadAssets() {
    return new Promise((resolve) => {
      const names = Object.keys(ASSET_DEFS);
      let done = 0;
      for (const name of names) {
        const img = new Image();
        img.onload = img.onerror = () => {
          images[name] = img;
          if (++done === names.length) resolve();
        };
        img.src = ASSET_DEFS[name].file;
      }
    });
  }

  function tintedZombie(variant, color) {
    const key = variant + "|" + (color || "");
    if (tintCache[key]) return tintCache[key];
    const src = images.zombie;
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 48;
    const g = c.getContext("2d");
    g.drawImage(src, 0, variant * 48, 96, 48, 0, 0, 96, 48);
    if (color) {
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = color;
      g.globalAlpha = 0.55;
      g.fillRect(0, 0, 96, 48);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }
    tintCache[key] = c;
    return c;
  }

  /* ---------------- 存档（局外） ---------------- */
  function defaultMeta() {
    return {
      coins: 0,
      talents: {},
      chars: ["survivor"],
      weapons: [],
      maps: ["city"],
      achievements: [],
      bestTime: 0,
      totalKills: 0,
      runs: 0,
      victories: 0,
      settings: { volume: 1, sens: 1, difficulty: "normal", mapId: "city", aimAssist: true },
      selectedChar: "survivor",
    };
  }
  function loadMeta() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const meta = Object.assign(defaultMeta(), JSON.parse(raw));
        meta.settings = Object.assign(defaultMeta().settings, meta.settings || {});
        // 旧版本“自动锁敌”设置迁移为新的“辅助瞄准”
        if (meta.settings.aimAssist === undefined && meta.settings.autoAim !== undefined) {
          meta.settings.aimAssist = meta.settings.autoAim !== false;
        }
        return meta;
      }
    } catch (_e) { /* ignore */ }
    return defaultMeta();
  }
  function saveMeta() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(game.meta)); } catch (_e) { /* ignore */ }
  }

  function talentBonuses() {
    const t = game.meta.talents || {};
    return {
      hp: 10 * (t.hp || 0),
      dmg: 0.05 * (t.dmg || 0),
      speed: 0.04 * (t.speed || 0),
      fire: 0.04 * (t.fire || 0),
      xp: 0.08 * (t.xp || 0),
      coin: 0.10 * (t.coin || 0),
      magnet: 0.12 * (t.magnet || 0),
      revive: (t.revive || 0) > 0,
    };
  }

  /* ---------------- 全局状态 ---------------- */
  const game = {
    phase: "loading",
    time: 0,
    shakeT: 0,
    shakeAmp: 0,
    hitStopT: 0,
    flashT: 0,
    flashColor: "#ffffff",
    slowT: 0,
    viewKickX: 0,
    viewKickY: 0,
    crosshairBloom: 0,
    hitMarkerT: 0,
    ultCharge: 0,
    ultReadyFlag: false,
    assistTarget: null,
    mouse: { x: VIEW_W / 2, y: VIEW_H / 2, down: false },
    keys: {},
    cam: { x: 0, y: 0 },
    player: null,
    enemies: [],
    bullets: [],
    projectiles: [],
    autoProjectiles: [],
    drones: [],
    mines: [],
    lasers: [],
    particles: [],
    floats: [],
    rings: [],
    bolts: [],
    flashes: [],
    fireZones: [],
    pickups: [],
    crates: [],
    barrels: [],
    decalCanvas: null,
    groundPattern: null,
    aimWeapons: [],
    aimIdx: 0,
    weaponLevels: {},
    evolved: {},
    passives: {},
    autoTimers: {},
    orbitPhase: {},
    ammoByWeapon: {},
    xp: 0,
    xpNeed: 8,
    level: 1,
    runCoins: 0,
    score: 0,
    kills: 0,
    combo: 0,
    comboT: 0,
    bossKills: 0,
    evolutions: 0,
    victory: false,
    spawnTimer: 0.6,
    spawnInterval: 1.1,
    bossSpawned: {},
    bossActive: null,
    endless: false,
    upgradeChoices: [],
    diff: D.DIFFS.normal,
    mapId: "city",
    character: null,
    messages: [],
    autoPaused: false,
    meta: loadMeta(),
  };

  function stats() { return game.player.stats; }

  /* ---------------- 反馈 / 爽感 ---------------- */
  function msg(text, t = 2.2, color) {
    game.messages.push({ text, t, maxT: t, color });
  }
  function shake(amp, dur) {
    game.shakeAmp = Math.max(game.shakeAmp, amp);
    game.shakeT = Math.max(game.shakeT, dur);
  }
  function hitStop(t) {
    game.hitStopT = Math.max(game.hitStopT, t);
  }
  function addFloat(x, y, txt, kind, color) {
    if (game.floats.length > 160) game.floats.shift();
    const isCrit = kind === "crit";
    game.floats.push({
      x: x + rand(-6, 6), y: y - 12, txt: String(txt),
      color: color || (isCrit ? "#ffd24a" : "#ffffff"),
      size: isCrit ? 20 : 13, life: isCrit ? 0.9 : 0.6, maxLife: isCrit ? 0.9 : 0.6,
      vy: -46, crit: isCrit,
    });
  }

  function addDecal(kind, x, y, scale = 1) {
    const key = kind === 0 ? "decal_blood" : kind === 1 ? "decal_spatter" : "decal_scorch";
    const img = images[key];
    if (!img || !game.decalCanvas) return;
    const g = game.decalCanvas.getContext("2d");
    g.save();
    g.translate(x, y);
    g.rotate(rand(0, TAU));
    const s = rand(0.7, 1.3) * scale;
    g.scale(s, s);
    g.globalAlpha = rand(0.6, 1);
    g.drawImage(img, -32, -32);
    g.restore();
  }

  function addParticle(p) {
    if (game.particles.length > 900) game.particles.shift();
    game.particles.push(p);
  }
  function burstBlood(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(30, 170);
      addParticle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.7), maxLife: 0.7, size: rand(2, 5), type: "blood", rot: rand(0, TAU), vr: rand(-6, 6) });
    }
  }
  function burstSparks(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(80, 320);
      addParticle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.1, 0.35), maxLife: 0.35, size: rand(1, 3), type: "spark", color, rot: rand(0, TAU), vr: rand(-12, 12) });
    }
  }
  function burstSmoke(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(12, 60);
      addParticle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 12, life: rand(0.5, 1.1), maxLife: 1.1, size: rand(5, 13), type: "smoke", rot: 0, vr: 0 });
    }
  }
  function burstStatus(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(10, 60);
      addParticle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.6), maxLife: 0.6, size: rand(2, 4), type: "status", color, rot: rand(0, TAU), vr: rand(-4, 4) });
    }
  }

  /* ---------------- 世界生成 ---------------- */
  function genWorld() {
    const map = byMap[game.mapId];
    const crates = [], barrels = [];
    const spots = [];
    const tryPlace = (w, h) => {
      for (let i = 0; i < 400; i++) {
        const x = rand(110, WORLD_W - 110 - w), y = rand(110, WORLD_H - 110 - h);
        const cx = x + w / 2, cy = y + h / 2;
        if (Math.hypot(cx - WORLD_W / 2, cy - WORLD_H / 2) < 240) continue;
        let ok = true;
        for (const s of spots) {
          if (Math.abs(cx - s.x) < (w + s.w) / 2 + 40 && Math.abs(cy - s.y) < (h + s.h) / 2 + 40) { ok = false; break; }
        }
        if (!ok) continue;
        spots.push({ x: cx, y: cy, w, h });
        return { x, y, cx, cy };
      }
      return null;
    };
    for (let i = 0; i < map.crate; i++) {
      const c = tryPlace(46, 46);
      if (c) crates.push({ x: c.x, y: c.y, w: 46, h: 46, hp: 3 });
    }
    for (let i = 0; i < map.barrel; i++) {
      const b = tryPlace(34, 34);
      if (b) barrels.push({ x: b.cx, y: b.cy, r: 17, exploded: false });
    }
    game.crates = crates;
    game.barrels = barrels;
    game.decalCanvas = document.createElement("canvas");
    game.decalCanvas.width = WORLD_W;
    game.decalCanvas.height = WORLD_H;

    // 地面底色（按地图调色 + 程序化场景装饰）
    const gc = document.createElement("canvas");
    gc.width = WORLD_W;
    gc.height = WORLD_H;
    const gg = gc.getContext("2d");
    gg.fillStyle = map.ground;
    gg.fillRect(0, 0, WORLD_W, WORLD_H);
    const tile = images.ground;
    if (tile && tile.width) {
      for (let x = 0; x < WORLD_W; x += 128) {
        for (let y = 0; y < WORLD_H; y += 128) {
          gg.globalAlpha = 0.5;
          gg.drawImage(tile, x, y);
        }
      }
      gg.globalAlpha = 1;
    }
    decorateGround(map, gg);
    game.groundPattern = gc;
  }

  /* ---- 程序化场景装饰（每张地图一套特色元素，每局随机分布） ---- */
  function scatterRubble(gg) {
    const bx = rand(60, WORLD_W - 60), by = rand(60, WORLD_H - 60);
    const col = pick(["#6b4a3c", "#7a5a48", "#5e4438", "#8a6a50", "#4e4238"]);
    gg.fillStyle = col;
    for (let i = 0; i < rndInt(3, 6); i++) {
      const s = rand(5, 13);
      gg.fillRect(bx + rand(-22, 22), by + rand(-14, 14), s, s * rand(0.5, 0.8));
    }
  }
  function scatterRocks(gg) {
    for (let i = 0; i < 36; i++) {
      const rx = rand(56, WORLD_W - 56), ry = rand(56, WORLD_H - 56);
      const rs = rand(5, 14);
      gg.fillStyle = "#5a5348";
      gg.beginPath(); gg.ellipse(rx, ry, rs, rs * rand(0.6, 0.85), rand(0, TAU), 0, TAU); gg.fill();
      gg.fillStyle = "rgba(255,255,255,0.10)";
      gg.beginPath(); gg.ellipse(rx - rs * 0.25, ry - rs * 0.3, rs * 0.5, rs * 0.3, rand(0, TAU), 0, TAU); gg.fill();
    }
  }
  function hazardStripe(gg, x, y, w, h) {
    gg.save();
    gg.beginPath(); gg.rect(x, y, w, h); gg.clip();
    gg.fillStyle = "rgba(214,170,40,0.26)";
    gg.fillRect(x, y, w, h);
    gg.fillStyle = "rgba(12,12,12,0.5)";
    const step = 26;
    for (let t = -h; t < w + h; t += step) {
      gg.beginPath();
      gg.moveTo(x + t, y + h);
      gg.lineTo(x + t + h, y);
      gg.lineTo(x + t + h + 13, y);
      gg.lineTo(x + t + 13, y + h);
      gg.closePath();
      gg.fill();
    }
    gg.restore();
  }
  function decorateGround(map, gg) {
    // 通用明暗斑块
    for (let i = 0; i < 46; i++) {
      gg.fillStyle = "rgba(0,0,0," + rand(0.03, 0.11) + ")";
      gg.beginPath();
      gg.ellipse(rand(0, WORLD_W), rand(0, WORLD_H), rand(40, 170), rand(30, 130), rand(0, TAU), 0, TAU);
      gg.fill();
    }
    if (map.id === "city") {
      // 十字柏油路 + 车道线
      gg.fillStyle = "rgba(0,0,0,0.16)";
      gg.fillRect(0, WORLD_H / 2 - 90, WORLD_W, 180);
      gg.fillRect(WORLD_W / 2 - 110, 0, 220, WORLD_H);
      gg.fillStyle = "rgba(255,255,255,0.05)";
      gg.fillRect(0, WORLD_H / 2 - 93, WORLD_W, 3);
      gg.fillRect(0, WORLD_H / 2 + 90, WORLD_W, 3);
      gg.fillRect(WORLD_W / 2 - 113, 0, 3, WORLD_H);
      gg.fillRect(WORLD_W / 2 + 110, 0, 3, WORLD_H);
      gg.fillStyle = "rgba(255,210,74,0.32)";
      for (let y = 0; y < WORLD_H; y += 96) gg.fillRect(WORLD_W / 2 - 2, y, 4, 48);
      for (let x = 0; x < WORLD_W; x += 96) gg.fillRect(x, WORLD_H / 2 - 2, 48, 4);
      // 井盖
      for (let i = 0; i < 9; i++) {
        const mx = rand(90, WORLD_W - 90), my = rand(90, WORLD_H - 90);
        gg.fillStyle = "#3a3d42";
        gg.beginPath(); gg.arc(mx, my, 16, 0, TAU); gg.fill();
        gg.strokeStyle = "#26282c"; gg.lineWidth = 3;
        for (let k = 0; k < 3; k++) { gg.beginPath(); gg.arc(mx, my, 12 - k * 4, 0, TAU); gg.stroke(); }
      }
      // 轮胎痕
      gg.strokeStyle = "rgba(0,0,0,0.18)";
      gg.lineWidth = 5;
      for (let i = 0; i < 8; i++) {
        const ty = rand(80, WORLD_H - 80);
        gg.beginPath();
        gg.moveTo(0, ty);
        gg.bezierCurveTo(WORLD_W * 0.3, ty + rand(-90, 90), WORLD_W * 0.7, ty + rand(-90, 90), WORLD_W, ty + rand(-40, 40));
        gg.stroke();
      }
      for (let i = 0; i < 26; i++) scatterRubble(gg);
    } else if (map.id === "wastes") {
      // 沙丘明暗
      for (let i = 0; i < 26; i++) {
        gg.fillStyle = "rgba(255,240,200," + rand(0.03, 0.08) + ")";
        gg.beginPath(); gg.ellipse(rand(0, WORLD_W), rand(0, WORLD_H), rand(60, 220), rand(30, 90), rand(0, TAU), 0, TAU); gg.fill();
      }
      // 龟裂地面
      gg.strokeStyle = "rgba(30,24,14,0.4)";
      gg.lineWidth = 1;
      for (let i = 0; i < 22; i++) {
        const cx = rand(0, WORLD_W), cy = rand(0, WORLD_H);
        gg.beginPath();
        gg.moveTo(cx, cy);
        for (let k = 0; k < 4; k++) {
          const a = rand(0, TAU);
          gg.lineTo(cx + Math.cos(a) * rand(20, 60), cy + Math.sin(a) * rand(20, 60));
        }
        gg.stroke();
      }
      scatterRocks(gg);
      // 仙人掌
      for (let i = 0; i < 16; i++) {
        const cx = rand(80, WORLD_W - 80), cy = rand(80, WORLD_H - 80);
        gg.fillStyle = "#3e6b3a";
        gg.fillRect(cx - 3, cy - 16, 6, 20);
        gg.fillRect(cx - 3, cy - 12, 16, 4);
        gg.fillRect(cx - 3, cy - 7, 14, 4);
        gg.fillRect(cx - 13, cy - 15, 4, 12);
        gg.fillRect(cx + 2, cy - 11, 4, 10);
        gg.fillStyle = "rgba(0,0,0,0.25)";
        gg.beginPath(); gg.ellipse(cx, cy + 6, 12, 4, 0, 0, TAU); gg.fill();
      }
      // 枯骨
      for (let i = 0; i < 12; i++) {
        const bx = rand(60, WORLD_W - 60), by = rand(60, WORLD_H - 60);
        gg.fillStyle = "rgba(230,225,205,0.32)";
        gg.beginPath(); gg.arc(bx, by, 5, 0, TAU); gg.fill();
        gg.fillRect(bx + 4, by + 4, 11, 2);
      }
    } else if (map.id === "factory") {
      // 金属地板块
      gg.strokeStyle = "rgba(255,255,255,0.05)";
      gg.lineWidth = 2;
      for (let x = 0; x < WORLD_W; x += 100) { gg.beginPath(); gg.moveTo(x, 0); gg.lineTo(x, WORLD_H); gg.stroke(); }
      for (let y = 0; y < WORLD_H; y += 100) { gg.beginPath(); gg.moveTo(0, y); gg.lineTo(WORLD_W, y); gg.stroke(); }
      // 油污
      for (let i = 0; i < 26; i++) {
        gg.fillStyle = "rgba(20,25,20," + rand(0.10, 0.22) + ")";
        gg.beginPath(); gg.ellipse(rand(0, WORLD_W), rand(0, WORLD_H), rand(30, 110), rand(20, 70), rand(0, TAU), 0, TAU); gg.fill();
      }
      // 管道
      for (let i = 0; i < 10; i++) {
        if (Math.random() < 0.5) {
          const px = rand(0, WORLD_W), py = rand(90, WORLD_H - 90);
          gg.fillStyle = "#33414a";
          gg.fillRect(px, py, rand(140, 340), 10);
          gg.fillStyle = "#4a5c68";
          gg.fillRect(px, py, rand(140, 340), 3);
        } else {
          const px = rand(90, WORLD_W - 90), py = rand(0, WORLD_H);
          gg.fillStyle = "#33414a";
          gg.fillRect(px, py, 10, rand(140, 340));
          gg.fillStyle = "#4a5c68";
          gg.fillRect(px, py, 3, rand(140, 340));
        }
      }
      // 铆钉
      gg.fillStyle = "rgba(200,205,215,0.25)";
      for (let i = 0; i < 80; i++) {
        gg.fillRect(rand(0, WORLD_W), rand(0, WORLD_H), 3, 3);
      }
      // 黄黑警示条（边界内侧）
      hazardStripe(gg, WALL, WALL, WORLD_W - WALL * 2, 14);
      hazardStripe(gg, WALL, WORLD_H - WALL - 14, WORLD_W - WALL * 2, 14);
      hazardStripe(gg, WALL, WALL, 14, WORLD_H - WALL * 2);
      hazardStripe(gg, WORLD_W - WALL - 14, WALL, 14, WORLD_H - WALL * 2);
    }
  }

  /* ---------------- 开始一局 ---------------- */
  function startRun(charId) {
    const c = byCharacter[charId] || byCharacter.survivor;
    game.character = c;
    game.meta.selectedChar = charId;
    game.mapId = game.meta.settings.mapId || "city";
    game.diff = D.DIFFS[game.meta.settings.difficulty] || D.DIFFS.normal;

    game.time = 0;
    game.shakeT = 0; game.shakeAmp = 0; game.hitStopT = 0; game.flashT = 0;
    game.slowT = 0; game.viewKickX = 0; game.viewKickY = 0; game.crosshairBloom = 0; game.hitMarkerT = 0;
    game.ultCharge = 0; game.ultReadyFlag = false; game.assistTarget = null;
    game.enemies = []; game.bullets = []; game.projectiles = []; game.autoProjectiles = [];
    game.drones = []; game.mines = []; game.lasers = [];
    game.particles = []; game.floats = []; game.rings = []; game.bolts = []; game.pickups = [];
    game.flashes = []; game.fireZones = [];
    game.messages = [];
    game.aimWeapons = []; game.aimIdx = 0;
    game.weaponLevels = {}; game.evolved = {}; game.passives = {};
    game.autoTimers = {}; game.orbitPhase = {}; game.ammoByWeapon = {};
    game.xp = 0; game.xpNeed = 8; game.level = 1;
    game.runCoins = 0; game.score = 0; game.kills = 0;
    game.combo = 0; game.comboT = 0; game.bossKills = 0; game.evolutions = 0; game.victory = false; game.endless = false;
    game.spawnTimer = 3.0; game.spawnInterval = 1.7; game.bossSpawned = {}; game.bossActive = null;
    game.upgradeChoices = []; game.autoPaused = false;

    genWorld();

    const t = talentBonuses();
    const baseHp = Math.round(c.hp * game.diff.playerHpMul) + t.hp;

    const player = {
      x: WORLD_W / 2, y: WORLD_H / 2, angle: -Math.PI / 2,
      hp: baseHp, maxHp: baseHp,
      alive: true, hitT: 0,
      speedMul: 1,
      animT: 0,
      dashT: 0, dashCd: 0, dashX: 0, dashY: 0, dashCdBase: 1.2,
      grenadeCd: 0,
      stats: null,
      reloadT: 0, reloadTotal: 1, fireT: 0,
      ammo: 0, maxAmmo: 0,
      heat: 0,
      altCd: 0,
      perfectT: 0, perfectCd: 0,
      feverT: 0, feverMul: 1.25,
      ultBuffT: 0, ultBuffFire: 1, ultBuffType: null,
      status: {},
    };
    game.player = player;
    recomputeStats();

    // 起始武器：角色武器 + (自动/手动补齐)
    const startId = c.startWeapon;
    acquireWeapon(startId);
    if (byWeapon[startId].type === "aim") acquireWeapon("knife");
    else acquireWeapon("pistol");
    if (c.startPassive) addPassiveLevel(c.startPassive);

    hideAllOverlays();
    game.phase = "playing";
    audio.resume();
    audio.startBgm();
    msg("撑过 20 分钟即可获胜！", 3);
  }

  function recomputeStats() {
    const c = game.character || byCharacter.survivor;
    const t = talentBonuses();
    const p = game.passives;
    const s = {
      dmgMul: c.dmg * (1 + t.dmg) * Math.pow(1.15, p.damage || 0),
      fireMul: c.fire * (1 + t.fire) * Math.pow(1.12, p.firerate || 0),
      speedMul: c.speed * (1 + t.speed) * Math.pow(1.08, p.speed || 0),
      magMul: Math.pow(1.20, p.mag || 0),
      reloadMul: Math.pow(0.92, p.mag || 0),
      cdMul: (c.cd || 1) * Math.pow(0.90, p.cooldown || 0),
      crit: 0.05 + 0.10 * (p.crit || 0),
      critMul: 2.5,
      statusMul: (c.element || 1) * Math.pow(1.20, p.element || 0),
      lifesteal: 3 * (p.lifesteal || 0),
      magnetMul: (1 + t.magnet) * Math.pow(1.25, p.magnet || 0),
      armor: 1 - (1 - (c.armor || 0)) * Math.pow(0.90, p.armor || 0),
      xpMul: 1 + t.xp,
      coinMul: 1 + t.coin,
      revive: (p.revive || 0) > 0 || t.revive,
    };
    game.player.stats = s;

    // 最大生命重算（保留当前比例）
    const oldMax = game.player.maxHp;
    const hpBonus = 20 * (p.health || 0);
    const newMax = Math.round(c.hp * game.diff.playerHpMul) + t.hp + hpBonus;
    if (newMax !== oldMax) {
      game.player.hp += newMax - oldMax;
      game.player.maxHp = newMax;
    }
    game.player.speedMul = s.speedMul;
  }

  function weaponLevel(wid) { return game.weaponLevels[wid] || 1; }

  function getWeaponStats(wid) {
    const wdef = byWeapon[wid];
    const lvl = game.weaponLevels[wid] || 1;
    const evo = game.evolved[wid] ? D.EVOLVED[byWeapon[wid].evolve.into] : null;
    const base = evo ? evo.base : wdef.base;
    const out = {
      id: wid, type: wdef.type, name: evo ? evo.name : wdef.name,
      desc: evo ? evo.desc : wdef.desc, evolved: !!evo, level: lvl, maxLevel: wdef.maxLevel,
      fromId: evo ? evo.from : wid,
    };
    out.feel = feelForWeapon(out);
    out.mechanic = mechanicForWeapon(out);
    out.alt = altForWeapon(out);
    for (const k of ["element", "behavior", "status", "chain", "leech", "crit", "aoe", "range"]) {
      if (evo && evo[k] !== undefined) out[k] = evo[k];
      else if (wdef[k] !== undefined) out[k] = wdef[k];
    }
    for (const k in base) out[k] = base[k];
    if (!evo && wdef.levelStep) {
      const st = wdef.levelStep;
      if (st.dmg) out.dmg = base.dmg * (1 + (lvl - 1) * st.dmg);
      if (st.fireRate) out.fireRate = base.fireRate * (1 + (lvl - 1) * st.fireRate);
      if (st.interval) out.interval = base.interval * (1 + (lvl - 1) * st.interval);
    }
    return out;
  }

  function curAimWeapon() {
    const wid = game.aimWeapons[game.aimIdx];
    return wid ? getWeaponStats(wid) : null;
  }

  /* ---------------- 辅助瞄准（准星由玩家控制，弹道自动修正） ---------------- */
  const ASSIST_RANGE = 540;
  const ASSIST_CONE = 0.20; // 约 11.5°，准星接近敌人才会修正
  function findAssistTarget(x, y, aimAngle) {
    if (!game.meta.settings.aimAssist) return null;
    let best = null, bestScore = Infinity;
    for (const z of game.enemies) {
      if (z.hp <= 0) continue;
      const d2 = dist2(z.x, z.y, x, y);
      if (d2 > ASSIST_RANGE * ASSIST_RANGE) continue;
      const ta = Math.atan2(z.y - y, z.x - x);
      const diff = Math.abs(angleDiff(ta, aimAngle));
      if (diff > ASSIST_CONE) continue;
      // 夹角优先，其次距离
      const score = diff * 520 + Math.sqrt(d2);
      if (score < bestScore) { bestScore = score; best = z; }
    }
    game.assistTarget = best;
    return best;
  }

  /* ---------------- 武器/被动获取 ---------------- */
  function acquireWeapon(id) {
    if (game.weaponLevels[id]) return;
    const wdef = byWeapon[id];
    game.weaponLevels[id] = 1;
    game.evolved[id] = false;
    if (wdef.type === "aim") {
      game.aimWeapons.push(id);
      game.aimIdx = game.aimWeapons.length - 1;
      const ws = getWeaponStats(id);
      game.ammoByWeapon[id] = ws.mag;
      game.player.ammo = game.ammoByWeapon[id];
      game.player.maxAmmo = ws.mag;
      game.player.reloadT = 0;
    } else {
      game.autoTimers[id] = 0.3;
      game.orbitPhase[id] = rand(0, TAU);
      if (wdef.base && wdef.base.behavior === "drone") {
        const ws = getWeaponStats(id);
        const count = ws.count || 1;
        for (let i = 0; i < count; i++) {
          game.drones.push({ wid: id, idx: i, radius: (ws.radius || 110) + i * 16, angle: (i / count) * TAU, fireT: rand(0.1, 0.5) });
        }
      }
    }
    burstSparks(game.player.x, game.player.y, 16, "#ffd24a");
    msg("获得 " + wdef.name + "！", 2.5);
    audio.pickup();
  }

  function addPassiveLevel(id) {
    const pdef = byPassive[id];
    game.passives[id] = (game.passives[id] || 0) + 1;
    if (id === "health") {
      game.player.hp = Math.min(game.player.maxHp, game.player.hp + 20);
    }
    recomputeStats();
    msg("强化：" + pdef.name, 2);
  }

  function applyUpgrade(i) {
    const c = game.upgradeChoices[i];
    if (!c || game.phase !== "levelup") return;
    const p = game.player;
    const q = c.quality || "common";
    const qBonus = q === "epic" ? 3 : q === "rare" ? 2 : 1;

    if (c.type === "weapon") {
      acquireWeapon(c.weapon);
      const bonus = c.bonus || 0;
      for (let k = 0; k < bonus; k++) {
        if (weaponLevel(c.weapon) < byWeapon[c.weapon].maxLevel) game.weaponLevels[c.weapon]++;
      }
      msg("获得 " + byWeapon[c.weapon].name + (bonus ? " +" + bonus + " 级！" : "！"), 2.5, qColor(q));
    } else if (c.type === "weaponLevel") {
      const amount = Math.min(c.amount || 1, byWeapon[c.weapon].maxLevel - weaponLevel(c.weapon));
      game.weaponLevels[c.weapon] = weaponLevel(c.weapon) + amount;
      const ws = getWeaponStats(c.weapon);
      msg(ws.name + " 升级到 Lv." + ws.level, 2, qColor(q));
    } else if (c.type === "passive") {
      addPassiveLevel(c.passive);
      const bonus = c.bonus || 0;
      for (let k = 0; k < bonus; k++) {
        if ((game.passives[c.passive] || 0) < byPassive[c.passive].max) addPassiveLevel(c.passive);
      }
    } else if (c.type === "passiveLevel") {
      const amount = Math.min(c.amount || 1, byPassive[c.passive].max - (game.passives[c.passive] || 0));
      for (let k = 0; k < amount; k++) addPassiveLevel(c.passive);
    } else if (c.type === "evolve") {
      evolveWeapon(c.weapon);
    }

    // 升级亢奋：升级后短暂爆发，让每次选择都立刻变强
    p.feverT = 4;
    p.feverMul = 1.25;
    burstSparks(p.x, p.y, q === "common" ? 22 : q === "rare" ? 34 : 46, qColor(q));
    game.rings.push({ x: p.x, y: p.y, r: 12, maxR: q === "common" ? 60 : q === "rare" ? 90 : 130, life: 0.5, color: qColor(q), fill: true });
    shake(q === "common" ? 5 : q === "rare" ? 8 : 12, 0.3);
    game.flashT = 0.16;
    game.flashColor = qColor(q);
    if (q !== "common") {
      msg(q === "epic" ? "史诗强化！！" : "稀有强化！", 2, qColor(q));
    }
    msg("升级亢奋：伤害/射速 +25%，持续 4 秒", 2.2, "#ffd24a");
    audio.upgradePick(q);

    game.upgradeChoices = [];
    $("levelup").classList.add("hidden");
    game.phase = "playing";
  }

  function qColor(q) {
    return q === "epic" ? "#ffb15f" : q === "rare" ? "#6fb8ff" : "#ffd24a";
  }

  function evolveWeapon(wid) {
    game.evolved[wid] = true;
    game.evolutions++;
    const ws = getWeaponStats(wid);
    if (ws.type === "aim") {
      game.ammoByWeapon[wid] = ws.mag;
      const cur = curAimWeapon();
      if (cur && cur.id === wid) {
        game.player.ammo = ws.mag;
        game.player.maxAmmo = ws.mag;
      }
    }
    if (ws.behavior === "drone") {
      const count = ws.count || 1;
      const existing = game.drones.filter((d) => d.wid === wid).length;
      for (let i = existing; i < count; i++) {
        game.drones.push({ wid, idx: i, radius: (ws.radius || 110) + i * 16, angle: (i / count) * TAU, fireT: rand(0.1, 0.5) });
      }
    }
    burstSparks(game.player.x, game.player.y, 40, "#ff5fd0");
    shake(14, 0.5);
    hitStop(0.12);
    game.flashT = 0.3;
    game.flashColor = "#ff5fd0";
    msg("进化！" + ws.name + " ！！", 3, "#ff5fd0");
    audio.evolve();
  }

  function hasPassive(id) { return (game.passives[id] || 0) > 0; }

  /* ---------------- 升级三选一（含稀有度与里程碑保底） ---------------- */
  function rollQuality() {
    const r = Math.random();
    if (r < 0.07) return "epic";
    if (r < 0.28) return "rare";
    return "common";
  }

  function empowerChoice(c) {
    if (c.type === "evolve") {
      c.quality = "epic";
      c.amount = 1;
      return;
    }
    if (!c.quality) c.quality = rollQuality();
    const q = c.quality;
    if (c.type === "weaponLevel") {
      const max = byWeapon[c.weapon].maxLevel - weaponLevel(c.weapon);
      c.amount = Math.min(q === "epic" ? 3 : q === "rare" ? 2 : 1, max);
    } else if (c.type === "passiveLevel") {
      const max = byPassive[c.passive].max - (game.passives[c.passive] || 0);
      c.amount = Math.min(q === "epic" ? 3 : q === "rare" ? 2 : 1, max);
    } else if (c.type === "weapon") {
      c.bonus = q === "epic" ? 2 : q === "rare" ? 1 : 0;
    } else if (c.type === "passive") {
      c.bonus = Math.min(q === "epic" ? 2 : q === "rare" ? 1 : 0, byPassive[c.passive].max - 1);
    }
  }

  function openLevelUp() {
    const p = game.player;
    game.phase = "levelup";
    const evolvePool = [];
    const elsePool = [];

    for (const wid of Object.keys(game.weaponLevels)) {
      const wdef = byWeapon[wid];
      if (wdef.evolve && !game.evolved[wid] && weaponLevel(wid) >= wdef.maxLevel && hasPassive(wdef.evolve.passive)) {
        evolvePool.push({ type: "evolve", weapon: wid });
      }
    }
    const owned = Object.keys(game.weaponLevels).length;
    if (owned < MAX_WEAPONS) {
      for (const wdef of D.WEAPONS) {
        if (!game.weaponLevels[wdef.id] && isWeaponUnlocked(wdef.id)) elsePool.push({ type: "weapon", weapon: wdef.id });
      }
    }
    for (const wid of Object.keys(game.weaponLevels)) {
      const wdef = byWeapon[wid];
      if (!game.evolved[wid] && weaponLevel(wid) < wdef.maxLevel) elsePool.push({ type: "weaponLevel", weapon: wid });
    }
    for (const pdef of D.PASSIVES) {
      const lvl = game.passives[pdef.id] || 0;
      if (lvl === 0) elsePool.push({ type: "passive", passive: pdef.id });
      else if (lvl < pdef.max) elsePool.push({ type: "passiveLevel", passive: pdef.id });
    }

    let picks = [];
    if (evolvePool.length) {
      picks.push(pick(evolvePool));
      picks = picks.concat(shuffle(elsePool).slice(0, 2));
    } else {
      picks = shuffle(elsePool).slice(0, 3);
    }
    picks.forEach(empowerChoice);

    // 每 5 级至少一个稀有，每 10 级至少一个史诗
    const normalIdx = picks.map((c, i) => c.type === "evolve" ? -1 : i).filter((i) => i >= 0);
    if (game.level % 5 === 0 && !picks.some((c) => c.quality === "rare" || c.quality === "epic") && normalIdx.length) {
      const idx = pick(normalIdx);
      picks[idx].quality = "rare";
      empowerChoice(picks[idx]);
    }
    if (game.level % 10 === 0 && !picks.some((c) => c.quality === "epic") && normalIdx.length) {
      const idx = pick(normalIdx);
      picks[idx].quality = "epic";
      empowerChoice(picks[idx]);
    }

    game.upgradeChoices = picks;

    // 升级演出：闪光、冲击波、震屏、短暂慢动作
    hitStop(0.08);
    game.slowT = Math.max(game.slowT, 0.12);
    shake(10, 0.4);
    game.flashT = 0.22;
    game.flashColor = "#ffd24a";
    game.rings.push({ x: p.x, y: p.y, r: 10, maxR: 160, life: 0.6, color: "#ffd24a", fill: true });
    burstSparks(p.x, p.y, 30, "#ffd24a");
    burstStatus(p.x, p.y, 18, "#ffd24a");
    msg("Lv." + game.level + " 升级！", 2, "#ffd24a");

    const box = $("levelup-options");
    box.innerHTML = "";
    picks.forEach((c, i) => {
      const btn = document.createElement("button");
      btn.className = "opt " + (c.quality || "common");
      btn.style.animationDelay = (i * 0.08) + "s";
      btn.innerHTML = choiceHTML(c);
      btn.addEventListener("click", () => applyUpgrade(i));
      box.appendChild(btn);
    });
    $("levelup").classList.remove("hidden");
    audio.levelup();
  }

  function choiceHTML(c) {
    const q = c.quality || "common";
    const qTag = q === "epic" ? '<span class="tag epic">史诗</span>'
      : q === "rare" ? '<span class="tag rare">稀有</span>' : "";
    const cat = c.type === "weapon" ? '<span class="tag weapon">新武器</span>'
      : c.type === "weaponLevel" ? '<span class="tag weapon">武器升级</span>'
      : c.type === "passive" ? '<span class="tag passive">新被动</span>'
      : c.type === "passiveLevel" ? '<span class="tag passive">被动升级</span>'
      : '<span class="tag evolve">★ 进化</span>';

    if (c.type === "weapon") {
      const w = byWeapon[c.weapon];
      const lv = c.bonus ? ' <span class="lv">Lv.1→' + (1 + c.bonus) + "</span>" : "";
      return qTag + cat + "<b>" + w.name + lv + "</b><span>" + w.desc + "</span>";
    }
    if (c.type === "weaponLevel") {
      const w = getWeaponStats(c.weapon);
      const to = Math.min(w.level + (c.amount || 1), w.maxLevel);
      return qTag + cat + "<b>" + w.name + ' <span class="lv">Lv.' + w.level + "→" + to + "</span></b><span>" + w.desc + "</span>";
    }
    if (c.type === "passive") {
      const p = byPassive[c.passive];
      const lv = c.bonus ? ' <span class="lv">Lv.1→' + (1 + c.bonus) + "</span>" : "";
      return qTag + cat + "<b>" + p.name + lv + "</b><span>" + p.desc + "</span>";
    }
    if (c.type === "passiveLevel") {
      const p = byPassive[c.passive];
      const lvl = game.passives[c.passive] || 0;
      const to = Math.min(lvl + (c.amount || 1), p.max);
      return qTag + cat + "<b>" + p.name + ' <span class="lv">Lv.' + lvl + "→" + to + "</span></b><span>" + p.desc + "</span>";
    }
    if (c.type === "evolve") {
      const evo = D.EVOLVED[byWeapon[c.weapon].evolve.into];
      return qTag + cat + "<b>" + evo.name + "</b><span>" + evo.desc + "</span>";
    }
    return "";
  }

  /* ---------------- 宝箱 ---------------- */
  function openChest(x, y) {
    game.phase = "chest";
    const options = [];
    // 宝箱：稀有武器/进化材料/强被动
    const owned = Object.keys(game.weaponLevels).length;
    const cand = [];
    if (owned < MAX_WEAPONS) for (const w of D.WEAPONS) if (!game.weaponLevels[w.id] && isWeaponUnlocked(w.id)) cand.push({ type: "weapon", weapon: w.id, label: "新武器" });
    for (const wid of Object.keys(game.weaponLevels)) {
      const wdef = byWeapon[wid];
      if (!game.evolved[wid] && weaponLevel(wid) < wdef.maxLevel) cand.push({ type: "weaponLevel", weapon: wid, label: "武器升级" });
    }
    for (const p of D.PASSIVES) {
      const lvl = game.passives[p.id] || 0;
      if (lvl < p.max) cand.push({ type: lvl === 0 ? "passive" : "passiveLevel", passive: p.id, label: "被动" });
    }
    // 进化优先
    for (const wid of Object.keys(game.weaponLevels)) {
      const wdef = byWeapon[wid];
      if (wdef.evolve && !game.evolved[wid] && weaponLevel(wid) >= wdef.maxLevel && hasPassive(wdef.evolve.passive)) {
        options.push({ type: "evolve", weapon: wid, label: "★ 进化" });
      }
    }
    options.push(...shuffle(cand).slice(0, 3 - options.length));
    while (options.length < 3) options.push({ type: "passiveLevel", passive: "damage", label: "被动" });

    game.upgradeChoices = options;
    const box = $("chest-options");
    box.innerHTML = "";
    options.forEach((c, i) => {
      const btn = document.createElement("button");
      btn.className = "opt";
      btn.innerHTML = choiceHTML(c);
      btn.addEventListener("click", () => {
        applyChest(i);
      });
      box.appendChild(btn);
    });
    $("chest").classList.remove("hidden");
    audio.chest();
  }

  function applyChest(i) {
    const c = game.upgradeChoices[i];
    if (!c || game.phase !== "chest") return;
    if (c.type === "weapon") acquireWeapon(c.weapon);
    else if (c.type === "weaponLevel") { game.weaponLevels[c.weapon] = (game.weaponLevels[c.weapon] || 1) + 1; audio.pickup(); }
    else if (c.type === "passive") addPassiveLevel(c.passive);
    else if (c.type === "passiveLevel") addPassiveLevel(c.passive);
    else if (c.type === "evolve") evolveWeapon(c.weapon);
    game.upgradeChoices = [];
    $("chest").classList.add("hidden");
    game.phase = "playing";
  }

  /* ---------------- 元素/伤害 ---------------- */
  function chainLightning(z, dmg, depth, maxDepth) {
    if (depth > (maxDepth || 2)) return;
    let best = null, bd = Infinity;
    for (const e of game.enemies) {
      if (e === z || e.hp <= 0) continue;
      const d = dist2(e.x, e.y, z.x, z.y);
      if (d < 130 * 130 && d < bd) { bd = d; best = e; }
    }
    if (best) {
      const seg = { pts: [{ x: z.x, y: z.y }, { x: best.x, y: best.y }], life: 0.16, color: "#6fe3ff" };
      game.bolts.push(seg);
      // 链式跳电只传递伤害，不再对下一目标重新挂电，避免递归引爆
      hurtEnemy(best, dmg, { silent: true, noStatus: true });
      chainLightning(best, dmg * 0.7, depth + 1, maxDepth);
    }
  }

  function launchMissile(x, y) {
    let best = null, bd = Infinity;
    for (const z of game.enemies) {
      const d = dist2(z.x, z.y, x, y);
      if (d < bd) { bd = d; best = z; }
    }
    if (!best) return;
    game.projectiles.push({
      type: "missile", x, y, vx: rand(-60, 60), vy: rand(-60, 60),
      dmg: 55, target: best, life: 3, r: 5,
    });
  }

  function applyStatus(z, element, chance, dmg) {
    const s = stats();
    const p = chance * (s ? s.statusMul : 1);
    if (Math.random() > p) return;
    const e = D.ELEMENTS[element];
    if (!e) return;
    z.status[element] = z.status[element] || { t: 0, dps: 0, stacks: 0 };
    const st = z.status[element];
    st.t = e.dur;
    st.dps = e.dot || 0;
    if (element === "fire") { /* 刷新即可 */ }
    if (element === "poison") st.stacks = Math.min((st.stacks || 0) + 1, 10);
    if (element === "ice") st.stacks = Math.min((st.stacks || 0) + 1, 3);
    if (element === "electric") {
      st.stacks = Math.min((st.stacks || 0) + 1, 3);
      chainLightning(z, dmg * (e.chainDmg || 0.5), 1, 3);
      audio.zap();
    }
    // 元素反应：目标已有其他元素 → 触发组合效果
    if ((z.reactT || 0) <= 0) {
      for (const k in z.status) {
        if (k === element) continue;
        const key = [element, k].sort().join("+");
        const rx = D.REACTIONS[key];
        if (rx) {
          z.reactT = 1.5;
          triggerReaction(z, rx);
          break;
        }
      }
    }
    burstStatus(z.x, z.y, 5, e.color);
  }

  function triggerReaction(z, rx) {
    const s = stats();
    const d = rx.dmg * (s.statusMul || 1);
    addFloat(z.x, z.y - 30, rx.name + "！", "crit", rx.color);
    if (rx.aoe) {
      explode(z.x, z.y, rx.aoe, d, 0);
    } else {
      hurtEnemy(z, d, { silent: true });
    }
    if (rx.chain) chainLightning(z, d, 1, 4);
    if (rx.freeze) z.freezeT = Math.max(z.freezeT || 0, 1.0);
    burstStatus(z.x, z.y, 14, rx.color);
    shake(6, 0.18);
  }

  function hurtEnemy(z, dmg, opts = {}) {
    if (!z || z.hp <= 0) return;
    const p = game.player;
    const s = stats();
    let d = dmg * (opts.noScale ? 1 : s.dmgMul) * (opts.mechMul || 1);
    if (p && p.perfectT > 0) d *= 1.5;
    if (p && p.feverT > 0) d *= (p.feverMul || 1);
    let crit = false;
    // 暴击判定
    if (!opts.dot) {
      const cr = s.crit + (opts.critBonus || 0);
      if (Math.random() < cr) { crit = true; d *= s.critMul; }
    }
    // 盾兵正面减伤
    if (z.kind === "shield" && opts.fromX !== undefined) {
      const facing = Math.atan2(game.player.y - z.y, game.player.x - z.x);
      const toHit = Math.atan2(z.y - opts.fromY, z.x - opts.fromX);
      let diff = Math.abs(((toHit - facing + TAU) % TAU) - Math.PI);
      if (diff < Math.PI * 0.35) d *= 0.25; // 正面格挡
    }
    z.hp -= d;
    z.hitT = 0.12;
    if (opts.kx !== undefined) { z.kx += opts.kx; z.ky += opts.ky; }
    if (!opts.dot) {
      addFloat(z.x + rand(-8, 8), z.y - 10, Math.round(d), crit ? "crit" : "normal", opts.element ? D.ELEMENTS[opts.element].color : null);
      burstBlood(z.x, z.y, crit ? 6 : 3);
      if (crit) {
        audio.crit();
        game.hitMarkerT = 0.14;
      } else if (!opts.silent) {
        audio.hitZombie();
      }
    }
    if (opts.element) applyStatus(z, opts.element, opts.status || 1, d);
    if (z.hp <= 0) killEnemy(z);
  }

  /* ---------------- 击杀 ---------------- */
  function killEnemy(z) {
    const idx = game.enemies.indexOf(z);
    if (idx < 0) return;
    game.enemies.splice(idx, 1);

    if (game.comboT > 0) game.combo++;
    else game.combo = 1;
    game.comboT = 3;
    const mult = 1 + Math.min(game.combo, 60) * 0.02;
    const s = stats();
    const scoreGain = Math.round(z.score * mult);
    game.score += scoreGain;
    game.kills++;
    game.meta.totalKills++;

    // 爆发技能充能
    let charge = z.kind === "boss" || z.kind === "reaper" ? 30 : (z.elite ? 8 : clamp(2 + z.score * 0.04, 2, 5));
    game.ultCharge = Math.min(100, game.ultCharge + charge);
    if (game.ultCharge >= 100 && !game.ultReadyFlag) {
      game.ultReadyFlag = true;
      msg("爆发技能就绪！按 Q 释放", 2, "#ffd24a");
      audio.ultReady();
    }

    // 连杀播报
    if (game.combo === 5) msg("连杀 x5！", 1.1, "#ffd24a");
    else if (game.combo === 10) msg("连杀 x10！", 1.2, "#ffb15f");
    else if (game.combo === 20) msg("暴走！！", 1.4, "#ff5f5f");
    else if (game.combo === 40) msg("无双！！", 1.6, "#ff5fd0");
    else if (game.combo === 80) msg("神挡杀神！！", 2, "#ff5fd0");

    // 吸血
    if (s.lifesteal > 0) {
      game.player.hp = Math.min(game.player.maxHp, game.player.hp + s.lifesteal);
    }

    // 掉落
    const xpVal = z.xpVal || 2;
    spawnPickup("xp", z.x, z.y, xpVal);
    const luck = s.luck || 0;
    if (Math.random() < 0.08 + luck) spawnPickup("coin", z.x, z.y, rndInt(1, 3));
    if (Math.random() < 0.012 + luck * 0.5) spawnPickup("heart", z.x, z.y, 1);
    if (z.elite) {
      spawnPickup("coin", z.x, z.y, rndInt(5, 12));
      if (Math.random() < 0.25) spawnPickup("chest", z.x, z.y, 1);
    }

    addDecal(Math.random() < 0.5 ? 0 : 1, z.x, z.y, z.elite ? 1.4 : 1);

    // 特殊死亡
    if (z.kind === "boom" && z.fuseT <= 0) {
      explode(z.x, z.y, z.blastR, z.blastDmg, z.playerDmg || 25);
    }
    if (z.elite && z.elite.split) {
      for (let i = 0; i < z.elite.split; i++) {
        const small = spawnEnemyAt(z.x + rand(-20, 20), z.y + rand(-20, 20), pick(["walker", "runner"]), false);
        if (small) { small.hp = Math.max(1, small.hp * 0.5); small.maxHp = small.hp; }
      }
    }
    if (z.kind === "boss" || z.kind === "reaper") {
      game.bossKills++;
      game.bossActive = null;
      spawnPickup("chest", z.x, z.y, 1);
      spawnPickup("coin", z.x, z.y, rndInt(20, 40));
      shake(18, 0.6);
      hitStop(0.15);
      audio.bossDie();
      msg(z.name + " 已被击败！", 3, "#ffd24a");
    }
    // 尸体爆炸
    const boomLv = game.passives.boom || 0;
    if (boomLv > 0) {
      explode(z.x, z.y, 70 + boomLv * 22, Math.max(40, z.maxHp * 0.22 * boomLv), 0);
    }
    // 追击飞弹
    const missileLv = game.passives.missile || 0;
    if (missileLv > 0 && Math.random() < Math.min(0.95, missileLv * 0.35)) {
      launchMissile(z.x, z.y);
    }
    audio.zombieDie();
  }

  /* ---------------- 掉落拾取 ---------------- */
  function spawnPickup(type, x, y, val) {
    game.pickups.push({ type, x, y, val, vx: rand(-30, 30), vy: rand(-30, 30), life: 60, magnet: 0 });
  }

  function collectPickup(pk) {
    if (pk.type === "xp") {
      game.xp += pk.val * (stats().xpMul || 1);
    } else if (pk.type === "coin") {
      game.runCoins += pk.val;
      audio.coin();
    } else if (pk.type === "heart") {
      game.player.hp = Math.min(game.player.maxHp, game.player.hp + 25);
      audio.heal();
    } else if (pk.type === "chest") {
      openChest(pk.x, pk.y);
    }
  }

  /* ---------------- 爆炸 ---------------- */
  function explode(x, y, R, zombieDmg, playerDmg) {
    // 连锁油桶
    for (const b of game.barrels) {
      if (b.exploded) continue;
      if (dist2(b.x, b.y, x, y) < (R + 60) * (R + 60)) {
        b.exploded = true;
        explode(b.x, b.y, 150, 180, 30);
      }
    }
    for (const z of game.enemies.slice()) {
      const d = Math.hypot(z.x - x, z.y - y);
      if (d < R + z.r) {
        hurtEnemy(z, zombieDmg * (1 - d / (R + z.r)), { fromX: x, fromY: y, silent: true });
      }
    }
    const p = game.player;
    if (p && p.alive) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < R + 14) damagePlayer(playerDmg * (1 - d / (R + 14)));
    }
    game.rings.push({ x, y, r: 8, maxR: R, life: 0.4, color: "#ffb15f" });
    game.flashes.push({ x, y, r: R * 0.45, life: 0.22, maxLife: 0.22 });
    burstSparks(x, y, 30, "#ffb15f");
    burstSmoke(x, y, 16);
    for (let i = 0; i < 8; i++) {
      const a = rand(0, TAU), sp = rand(60, 260);
      addParticle({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
        life: rand(0.25, 0.5), maxLife: 0.5, size: rand(2, 4),
        type: "debris", color: pick(["#3a3028", "#544332", "#6b5a3c"]), rot: rand(0, TAU), vr: rand(-10, 10),
      });
    }
    addDecal(2, x, y, 1.6);
    shake(12, 0.35);
    game.flashT = 0.12;
    game.flashColor = "#ffb15f";
    audio.explode();
  }

  function spawnFireZone(x, y, radius, dps, life = 4) {
    if (game.fireZones.length > 18) game.fireZones.shift();
    game.fireZones.push({ x, y, radius, dps, life, maxLife: life, tick: 0 });
    addDecal(2, x, y, 1.2);
  }

  /* ---------------- 玩家 ---------------- */
  function damagePlayer(amount) {
    const p = game.player;
    if (!p || !p.alive || p.hitT > 0) return;
    if (p.dashT > 0) {
      triggerPerfectDodge();
      return;
    }
    const s = stats();
    let armor = s.armor;
    if (p.ultBuffT > 0 && p.ultBuffType === "bastion") armor = 1 - (1 - armor) * 0.3;
    const dmg = Math.max(1, Math.round(amount * (1 - armor)));
    p.hp -= dmg;
    p.hitT = 0.5;
    burstBlood(p.x, p.y, 8);
    shake(8, 0.3);
    game.flashT = 0.2;
    game.flashColor = "#ff4040";
    audio.playerHurt();
    if (p.hp <= 0) {
      if (s.revive) {
        // 复活一次
        s.revive = false;
        // 把复活标记持久化掉本次（局内标记）
        p.revived = true;
        p.hp = Math.round(p.maxHp * 0.5);
        p.hitT = 1.5;
        game.flashT = 0.5;
        game.flashColor = "#ffd24a";
        msg("复活之心生效！", 3, "#ffd24a");
        audio.heal();
        return;
      }
      gameOver();
    }
  }

  function gameOver() {
    game.player.alive = false;
    game.phase = "gameover";
    game.meta.runs++;
    game.meta.bestTime = Math.max(game.meta.bestTime, Math.floor(game.time));
    const coinsEarned = Math.round(game.runCoins * game.diff.coinMul);
    game.meta.coins += coinsEarned;
    awardAchievements();
    saveMeta();

    $("stats").innerHTML =
      "击杀：<b>" + game.kills + "</b>　等级：<b>" + game.level + "</b><br>" +
      "存活：<b>" + fmtTime(game.time) + "</b>　得分：<b>" + game.score + "</b><br>" +
      '<span class="big">+🪙 ' + coinsEarned + "</span>";
    $("gameover").classList.remove("hidden");
    audio.stopBgm();
    audio.gameOver();
  }

  function victoryScreen() {
    game.phase = "victory";
    game.meta.runs++;
    game.meta.victories++;
    game.meta.bestTime = Math.max(game.meta.bestTime, Math.floor(game.time));
    const coinsEarned = Math.round((game.runCoins + 300) * game.diff.coinMul);
    game.meta.coins += coinsEarned;
    awardAchievements();
    saveMeta();
    $("victory-stats").innerHTML =
      "击杀：<b>" + game.kills + "</b>　等级：<b>" + game.level + "</b><br>" +
      "得分：<b>" + game.score + "</b><br>" +
      '<span class="big">通关奖励 +🪙 ' + coinsEarned + "</span>";
    $("victory").classList.remove("hidden");
    audio.stopBgm();
    audio.victory();
  }

  function awardAchievements() {
    for (const a of D.ACHIEVEMENTS) {
      if (game.meta.achievements.includes(a.id)) continue;
      const snapshot = { kills: game.kills, time: game.time, victory: game.victory, evolutions: game.evolutions, bossKills: game.bossKills };
      if (a.check(snapshot)) {
        game.meta.achievements.push(a.id);
        game.meta.coins += a.coin;
        msg("成就解锁：" + a.name + " +🪙" + a.coin, 3, "#ffd24a");
      }
    }
  }

  function fmtTime(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  /* ---------------- 射击 ---------------- */
  function spawnPlayerBullet(x, y, a, w, dmg, over = {}) {
    const s = stats();
    const speed = over.speed || w.speed;
    const pierce = (w.pierce || 1) + (game.passives.pierce || 0) + (over.pierce || 0);
    const tracer = (w.feel && w.feel.tracer) || DEFAULT_GUN_FEEL.tracer;
    // 辅助瞄准：准星仍由玩家控制，只在射击瞬间把弹道向最近目标修正
    let dir = a, home = null;
    if (game.meta.settings.aimAssist && over.assist !== false) {
      const target = findAssistTarget(x, y, a);
      if (target) {
        const ta = Math.atan2(target.y - y, target.x - x);
        const diff = angleDiff(ta, a);
        dir = a + diff * 0.88;
        home = target;
      }
    }
    const b = {
      x, y, px: x, py: y,
      vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed,
      home, homeT: home ? 0.28 : 0,
      life: over.life || 0.8,
      dmg: over.dmg !== undefined ? over.dmg : dmg * (over.dmgMul || 1),
      pierce, hit: new Set(),
      aoe: over.aoe !== undefined ? over.aoe : (w.aoe || 0),
      element: over.element !== undefined ? over.element : (w.element || null),
      status: over.status !== undefined ? over.status : (w.status || 0),
      critBonus: (w.crit || 0) + (over.critBonus || 0),
      wid: w.id, fromId: w.fromId,
      tracer: {
        color: over.color || tracer.color,
        core: tracer.core || "#ffffff",
        width: tracer.width || 2,
        glow: tracer.glow || 5,
        trail: over.trail !== undefined ? over.trail : (tracer.trail || 0.4),
      },
      rocket: over.rocket || false,
    };
    game.bullets.push(b);
    return b;
  }

  function muzzleFX(x, y, a, w, scale = 1) {
    const feel = w.feel || DEFAULT_GUN_FEEL;
    const f = feel.muzzle;
    const r = feel.recoil;
    // 主闪光：随机星形，比圆点更有“爆”感
    for (let i = 0; i < 3; i++) {
      addParticle({
        x: x + rand(-2, 2), y: y + rand(-2, 2),
        vx: Math.cos(a + rand(-0.5, 0.5)) * rand(40, 110),
        vy: Math.sin(a + rand(-0.5, 0.5)) * rand(40, 110),
        life: rand(0.05, 0.1), maxLife: 0.1,
        size: f.size * rand(0.6, 1.25) * scale, type: "muzzle",
        color: f.color, rot: a + rand(-0.4, 0.4), vr: rand(-14, 14),
      });
    }
    for (let i = 0; i < 3; i++) {
      addParticle({
        x, y,
        vx: Math.cos(a + rand(-0.3, 0.3)) * rand(70, 200),
        vy: Math.sin(a + rand(-0.3, 0.3)) * rand(70, 200),
        life: rand(0.08, 0.16), maxLife: 0.16, size: rand(1, 2),
        type: "spark", color: f.color, rot: 0, vr: 0,
      });
    }
    if (Math.random() < 0.6) {
      addParticle({
        x: x + Math.cos(a) * 8, y: y + Math.sin(a) * 8,
        vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 6,
        life: rand(0.4, 0.7), maxLife: 0.7, size: rand(3, 6),
        type: "smoke", rot: 0, vr: 0,
      });
    }
    // 抛壳
    if (feel.shell && feel.shell.eject && Math.random() < feel.shell.rate) {
      const side = Math.random() < 0.5 ? 1 : -1;
      const sa = a + side * Math.PI * 0.5;
      addParticle({
        x, y,
        vx: Math.cos(sa) * rand(50, 90) + Math.cos(a) * -20,
        vy: Math.sin(sa) * rand(50, 90) + Math.sin(a) * -20 - 40,
        life: rand(0.4, 0.7), maxLife: 0.7, size: rand(2, 3),
        type: "shell", color: "#d8a13e", rot: rand(0, TAU), vr: rand(-16, 16),
      });
    }
    // 后坐力 + 镜头回踢 + 准星扩散
    game.viewKickX -= Math.cos(a) * r.cam * scale;
    game.viewKickY -= Math.sin(a) * r.cam * scale;
    game.crosshairBloom = clamp(game.crosshairBloom + r.bloom * scale, 0, 1);
    shake(r.shake * scale, 0.08);
  }

  function shoot() {
    const p = game.player;
    const w = curAimWeapon();
    if (!w || !p.alive || p.fireT > 0 || p.reloadT > 0 || p.ammo <= 0) return;
    const s = stats();
    const feel = w.feel || DEFAULT_GUN_FEEL;
    const baseA = p.angle;
    const sx = p.x + Math.cos(baseA) * 26;
    const sy = p.y + Math.sin(baseA) * 26;

    // 热枪机制：冲锋枪/加特林持续开火会越来越快
    let heatMul = 1;
    if (w.fromId === "smg" || w.fromId === "gatling" || w.id === "gatling" || w.id === "uzi") {
      p.heat = clamp((p.heat || 0) + 1, 0, 20);
      heatMul = 1 + p.heat * 0.03;
    } else {
      p.heat = Math.max(0, (p.heat || 0) - 0.8);
    }

    const overMul = (p.ultBuffT > 0 && p.ultBuffType === "overdrive") ? p.ultBuffFire : 1;
    const bloomSpread = game.crosshairBloom * (0.05 + w.spread * 0.65);
    const extraPellets = game.passives.multishot || 0;
    const pellets = (w.pellets || 1) + extraPellets;
    for (let i = 0; i < pellets; i++) {
      const a = baseA + rand(-(w.spread + bloomSpread), w.spread + bloomSpread);
      spawnPlayerBullet(sx, sy, a, w, w.dmg, { trail: feel.tracer.trail });
    }
    const feverFire = p.feverT > 0 ? (p.feverMul || 1) : 1;
    p.fireT = w.fireRate / (s.fireMul * overMul * heatMul * feverFire);
    p.ammo--;
    game.ammoByWeapon[w.id] = p.ammo;
    muzzleFX(sx, sy, baseA, w, 1);
    audio.gun(feel.audio);
    if (p.ammo <= 0) startReload();
  }

  /* ---------------- 副开火（右键） ---------------- */
  function useAltFire() {
    if (game.phase !== "playing") return;
    const p = game.player;
    const w = curAimWeapon();
    if (!w || !p.alive || p.reloadT > 0 || p.altCd > 0) return;
    const alt = w.alt || altForWeapon(w);
    if (!alt || p.ammo < alt.cost) return;
    const fireId = w.id;
    const baseId = w.fromId || w.id;
    const baseA = p.angle;
    const sx = p.x + Math.cos(baseA) * 26;
    const sy = p.y + Math.sin(baseA) * 26;

    if (fireId === "pistol") {
      const angles = [-0.09, 0, 0.09];
      for (const off of angles) {
        spawnPlayerBullet(sx, sy, baseA + off + rand(-0.02, 0.02), w, w.dmg * 0.95, { trail: 0.55 });
      }
    } else if (fireId === "smg") {
      for (let i = 0; i < 7; i++) {
        const a = baseA + rand(-0.22, 0.22);
        spawnPlayerBullet(sx, sy, a, w, w.dmg * 0.8, { trail: 0.45 });
      }
      p.heat = clamp((p.heat || 0) + 4, 0, 20);
    } else if (fireId === "shotgun") {
      // 震爆冲击：近身锥形伤害 + 强力击退
      const range = 240;
      game.rings.push({ x: p.x, y: p.y, r: 12, maxR: range, life: 0.3, color: "#ffb15f", cone: baseA });
      game.flashes.push({ x: p.x + Math.cos(baseA) * 70, y: p.y + Math.sin(baseA) * 70, r: 46, life: 0.18, maxLife: 0.18 });
      for (const z of game.enemies) {
        const d = Math.hypot(z.x - p.x, z.y - p.y);
        if (d > range + z.r) continue;
        const za = Math.atan2(z.y - p.y, z.x - p.x);
        const diff = Math.abs(((za - baseA + TAU) % TAU) - Math.PI);
        if (diff < Math.PI * 0.42) {
          hurtEnemy(z, w.dmg * 1.35, {
            fromX: p.x, fromY: p.y, mechMul: 1,
            kx: Math.cos(baseA) * 680, ky: Math.sin(baseA) * 680,
          });
        }
      }
      shake(7, 0.25);
      hitStop(0.05);
    } else if (fireId === "rifle") {
      spawnPlayerBullet(sx, sy, baseA, w, w.dmg, {
        dmgMul: 2.2, pierce: 99, speed: 1600, life: 1.2, trail: 0.9,
      });
    } else if (fireId === "rocket") {
      let best = null, bd = 720 * 720;
      for (const z of game.enemies) {
        const d = dist2(z.x, z.y, p.x, p.y);
        if (d < bd) { bd = d; best = z; }
      }
      if (!best) return;
      game.projectiles.push({
        type: "missile", x: sx, y: sy,
        vx: Math.cos(baseA) * 320, vy: Math.sin(baseA) * 320,
        dmg: w.dmg * 1.6, target: best, life: 3.5, r: 6, aoe: 120,
        fromPlayer: true,
      });
    } else if (fireId === "gatling") {
      for (let i = 0; i < 10; i++) {
        const a = baseA + rand(-0.14, 0.14);
        spawnPlayerBullet(sx, sy, a, w, w.dmg * 0.75, { trail: 0.5 });
      }
      p.heat = clamp((p.heat || 0) + 7, 0, 20);
    } else if (fireId === "uzi") {
      for (let i = 0; i < 14; i++) {
        const a = baseA + rand(-0.2, 0.2);
        spawnPlayerBullet(sx, sy, a, w, w.dmg * 0.65, { trail: 0.5 });
      }
      p.heat = clamp((p.heat || 0) + 8, 0, 20);
    } else if (fireId === "dragon") {
      const range = 270;
      game.rings.push({ x: p.x, y: p.y, r: 14, maxR: range, life: 0.35, color: "#ff7a1a", cone: baseA });
      game.flashes.push({ x: p.x + Math.cos(baseA) * 90, y: p.y + Math.sin(baseA) * 90, r: 60, life: 0.22, maxLife: 0.22 });
      for (const z of game.enemies) {
        const d = Math.hypot(z.x - p.x, z.y - p.y);
        if (d > range + z.r) continue;
        const za = Math.atan2(z.y - p.y, z.x - p.x);
        const diff = Math.abs(((za - baseA + TAU) % TAU) - Math.PI);
        if (diff < Math.PI * 0.46) {
          hurtEnemy(z, w.dmg * 1.4, {
            fromX: p.x, fromY: p.y, element: "fire", status: 0.7,
            kx: Math.cos(baseA) * 520, ky: Math.sin(baseA) * 520,
          });
        }
      }
      shake(8, 0.3);
      hitStop(0.06);
    } else if (fireId === "sniper") {
      spawnPlayerBullet(sx, sy, baseA, w, w.dmg, {
        dmgMul: 3.5, pierce: 99, speed: 2100, life: 1.4, trail: 1,
        critBonus: 0.35, color: "#ffffff",
      });
    } else if (fireId === "nuke") {
      let best = null, bd = 820 * 820;
      for (const z of game.enemies) {
        const d = dist2(z.x, z.y, p.x, p.y);
        if (d < bd) { bd = d; best = z; }
      }
      if (!best) return;
      game.projectiles.push({
        type: "missile", x: sx, y: sy,
        vx: Math.cos(baseA) * 300, vy: Math.sin(baseA) * 300,
        dmg: w.dmg * 2.5, target: best, life: 4, r: 8, aoe: 220,
        fromPlayer: true, nuke: true,
      });
    }

    p.ammo -= alt.cost;
    game.ammoByWeapon[w.id] = p.ammo;
    p.altCd = alt.cd;
    p.fireT = Math.max(p.fireT, 0.14);
    muzzleFX(sx, sy, baseA, w, 1.5);
    audio.altFire(baseId);
    if (p.ammo <= 0) startReload();
  }

  function startReload() {
    const p = game.player;
    const w = curAimWeapon();
    if (!w || p.reloadT > 0 || p.ammo >= p.maxAmmo) return;
    p.reloadTotal = w.reload * stats().reloadMul;
    p.reloadT = p.reloadTotal;
    audio.reload();
  }

  function switchAim(dir) {
    const p = game.player;
    if (!p.alive || game.aimWeapons.length < 2) return;
    const oldId = game.aimWeapons[game.aimIdx];
    game.ammoByWeapon[oldId] = p.ammo;
    game.aimIdx = (game.aimIdx + dir + game.aimWeapons.length) % game.aimWeapons.length;
    const wid = game.aimWeapons[game.aimIdx];
    const ws = getWeaponStats(wid);
    p.ammo = game.ammoByWeapon[wid] !== undefined ? game.ammoByWeapon[wid] : ws.mag;
    p.maxAmmo = ws.mag;
    p.reloadT = 0;
    audio.weaponSwitch();
    msg(ws.name, 1);
  }

  function startDash() {
    const p = game.player;
    if (!p.alive || p.dashCd > 0 || p.dashT > 0) return;
    let mx = 0, my = 0;
    if (game.keys.KeyW || game.keys.ArrowUp) my -= 1;
    if (game.keys.KeyS || game.keys.ArrowDown) my += 1;
    if (game.keys.KeyA || game.keys.ArrowLeft) mx -= 1;
    if (game.keys.KeyD || game.keys.ArrowRight) mx += 1;
    if (mx === 0 && my === 0) { mx = Math.cos(p.angle); my = Math.sin(p.angle); }
    else { const l = Math.hypot(mx, my); mx /= l; my /= l; }
    p.dashT = 0.2;
    p.dashCd = p.dashCdBase;
    p.dashX = mx; p.dashY = my;
    burstSparks(p.x - mx * 10, p.y - my * 10, 5, "#9fd0ff");
    audio.dash();
  }

  function triggerPerfectDodge() {
    const p = game.player;
    if (!p || p.perfectCd > 0) return;
    p.perfectCd = 1.2;
    p.perfectT = 2.0;
    game.slowT = Math.max(game.slowT, 0.16);
    game.flashT = 0.18;
    game.flashColor = "#9fe3ff";
    game.rings.push({ x: p.x, y: p.y, r: 14, maxR: 60, life: 0.35, color: "#9fe3ff", fill: true });
    shake(5, 0.18);
    msg("完美闪避！伤害 +50%", 1.6, "#9fe3ff");
    audio.perfectDodge();
  }

  function throwGrenade() {
    const p = game.player;
    if (!p.alive || p.grenadeCd > 0) return;
    p.grenadeCd = 6;
    const a = p.angle;
    game.projectiles.push({
      type: "grenade", x: p.x + Math.cos(a) * 22, y: p.y + Math.sin(a) * 22,
      vx: Math.cos(a) * 480, vy: Math.sin(a) * 480, fuse: 1.0, r: 6,
    });
    audio.grenadeThrow();
  }

  /* ---------------- 角色爆发技能（Q） ---------------- */
  function useUltimate() {
    const p = game.player;
    const c = game.character;
    if (!p || !p.alive || game.phase !== "playing") return;
    const ult = D.ULTIMATES[c ? c.id : "survivor"];
    if (!ult || game.ultCharge < 100) return;
    game.ultCharge = 0;
    game.ultReadyFlag = false;
    p.ultBuffT = 0;
    p.ultBuffType = ult.type;
    const kind = ult.type;

    if (kind === "shockwave") {
      const R = 340;
      game.flashes.push({ x: p.x, y: p.y, r: 60, life: 0.35, maxLife: 0.35 });
      game.rings.push({ x: p.x, y: p.y, r: 16, maxR: R, life: 0.55, color: "#ffd24a", fill: true });
      for (const z of game.enemies.slice()) {
        const d = Math.hypot(z.x - p.x, z.y - p.y);
        if (d < R + z.r) {
          const fall = 1 - d / (R + z.r);
          hurtEnemy(z, 150 * (0.4 + fall * 0.6), {
            fromX: p.x, fromY: p.y,
            kx: (z.x - p.x) / (d || 1) * 780, ky: (z.y - p.y) / (d || 1) * 780,
          });
        }
      }
      game.projectiles = game.projectiles.filter((pr) => pr.type === "missile");
      shake(18, 0.5);
      hitStop(0.12);
    } else if (kind === "overdrive") {
      p.ultBuffT = 6;
      p.ultBuffFire = 1.6;
      p.fireT = 0;
      game.flashT = 0.25;
      game.flashColor = "#ffb15f";
    } else if (kind === "airstrike") {
      game.flashes.push({ x: p.x, y: p.y, r: 70, life: 0.3, maxLife: 0.3 });
      const waves = 8;
      for (let i = 0; i < waves; i++) {
        setTimeout(() => {
          if (game.phase !== "playing") return;
          const a = rand(0, TAU), d = rand(40, 230);
          const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
          game.rings.push({ x, y, r: 6, maxR: 110, life: 0.35, color: "#ffb15f" });
          explode(x, y, 110, 110, 0);
        }, i * 150);
      }
    } else if (kind === "elementstorm") {
      const elems = ["fire", "electric", "ice", "poison"];
      for (const z of game.enemies.slice()) {
        const el = pick(elems);
        hurtEnemy(z, 45, { element: el, status: 0.9, silent: true });
        burstStatus(z.x, z.y, 8, D.ELEMENTS[el].color);
      }
      for (let i = 0; i < 12; i++) {
        const a = rand(0, TAU), d = rand(20, 260);
        game.bolts.push({ pts: [{ x: p.x, y: p.y }, { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d }], life: 0.35, color: pick(["#6fe3ff", "#ff7a1a", "#9fe8ff", "#8dff5a"]) });
      }
      shake(10, 0.4);
    } else if (kind === "bastion") {
      p.ultBuffT = 6;
      game.flashT = 0.25;
      game.flashColor = "#ffd24a";
      game.rings.push({ x: p.x, y: p.y, r: 20, maxR: 90, life: 0.5, color: "#ffd24a", fill: true });
    }

    msg(c.name + " 爆发：" + ult.name + "！", 2.5, "#ffd24a");
    audio.ultimate(kind);
  }

  /* ---------------- 自动武器 ---------------- */
  function triggerAuto(wid) {
    const w = getWeaponStats(wid);
    const p = game.player;
    const s = stats();
    const dmg = w.dmg;
    const b = w.behavior;
    if (b === "drone") return; // 无人机由 updateDrones 自行循环开火
    if (b === "orbit") {
      game.orbitPhase[wid] = (game.orbitPhase[wid] || 0);
      const count = w.count || 3;
      const radius = w.radius || 84;
      const phase = game.orbitPhase[wid];
      for (let i = 0; i < count; i++) {
        const a = phase + (i * TAU) / count;
        const bx = p.x + Math.cos(a) * radius;
        const by = p.y + Math.sin(a) * radius;
        game.autoProjectiles.push({ type: "orbit", wid, x: bx, y: by, angle: a, radius, dmg, r: 14, life: 0.18, element: w.element, status: w.status, chain: w.chain });
        for (const z of game.enemies) {
          if (dist2(z.x, z.y, bx, by) < (z.r + 16) * (z.r + 16)) {
            hurtEnemy(z, dmg, { fromX: bx, fromY: by, element: w.element, status: w.status, chain: w.chain });
          }
        }
      }
      game.orbitPhase[wid] = phase + 0.35;
    } else if (b === "aura") {
      const radius = w.radius || 74;
      game.rings.push({ x: p.x, y: p.y, r: radius * 0.4, maxR: radius, life: 0.3, color: w.element ? D.ELEMENTS[w.element].color : "#ffd24a", fill: true });
      for (const z of game.enemies) {
        if (dist2(z.x, z.y, p.x, p.y) < (radius + z.r) * (radius + z.r)) {
          hurtEnemy(z, dmg, { fromX: p.x, fromY: p.y, element: w.element, status: w.status, silent: true });
          if (w.leech) game.player.hp = Math.min(game.player.maxHp, game.player.hp + dmg * w.leech);
        }
      }
    } else if (b === "bolt") {
      const count = w.count || 1;
      const targets = shuffle(game.enemies).slice(0, count);
      for (const z of targets) {
        const top = { x: z.x + rand(-60, 60), y: z.y - 500 };
        game.bolts.push({ pts: [top, { x: z.x, y: z.y }], life: 0.18, color: "#6fe3ff" });
        hurtEnemy(z, dmg, { fromX: top.x, fromY: top.y, element: w.element, status: w.status, chain: w.chain });
        game.rings.push({ x: z.x, y: z.y, r: 4, maxR: w.radius || 40, life: 0.2, color: "#6fe3ff" });
      }
      if (targets.length) audio.zap();
    } else if (b === "nova") {
      const radius = w.radius || 130;
      game.rings.push({ x: p.x, y: p.y, r: 10, maxR: radius, life: 0.45, color: w.element ? D.ELEMENTS[w.element].color : "#9fe8ff", fill: true });
      for (const z of game.enemies) {
        if (dist2(z.x, z.y, p.x, p.y) < (radius + z.r) * (radius + z.r)) {
          hurtEnemy(z, dmg, { fromX: p.x, fromY: p.y, element: w.element, status: w.status });
        }
      }
    } else if (b === "flame") {
      const range = w.range || 170;
      let best = null, bd = range * range;
      for (const z of game.enemies) {
        const d = dist2(z.x, z.y, p.x, p.y);
        if (d < bd) { bd = d; best = z; }
      }
      const a = best ? Math.atan2(best.y - p.y, best.x - p.x) : p.angle;
      game.rings.push({ x: p.x, y: p.y, r: 6, maxR: range, life: 0.16, color: "#ff7a1a", cone: a });
      for (const z of game.enemies) {
        const d = Math.hypot(z.x - p.x, z.y - p.y);
        if (d < range) {
          const za = Math.atan2(z.y - p.y, z.x - p.x);
          let diff = Math.abs(((za - a + TAU) % TAU) - Math.PI);
          if (diff < Math.PI * 0.42) {
            hurtEnemy(z, dmg, { fromX: p.x, fromY: p.y, element: w.element, status: w.status, silent: true });
          }
        }
      }
    } else if (b === "mine") {
      // 沿途布设地雷
      game.mines.push({ x: p.x + rand(-34, 34), y: p.y + rand(-34, 34), dmg, aoe: w.aoe || 90, arm: 0.6, life: 30 });
    } else if (b === "laser") {
      // 旋转激光
      const count = w.count || 2;
      const range = w.range || 170;
      const phase = game.orbitPhase[wid] || 0;
      game.lasers.push({ wid, angle: phase, count, range, life: 0.55, dmg, color: "#ff6a5f" });
      for (let i = 0; i < count; i++) {
        const a = phase + i * Math.PI;
        const mx = Math.cos(a), my = Math.sin(a);
        for (const z of game.enemies) {
          const dx = z.x - p.x, dy = z.y - p.y;
          const t = clamp(dx * mx + dy * my, 0, range);
          const hx = p.x + mx * t, hy = p.y + my * t;
          if (dist2(z.x, z.y, hx, hy) < (z.r + 8) * (z.r + 8)) {
            hurtEnemy(z, dmg, { fromX: p.x, fromY: p.y, silent: true });
          }
        }
      }
      game.orbitPhase[wid] = phase + 0.8;
    }
  }

  /* ---------------- 敌人生成 ---------------- */
  function pickEnemyType() {
    const t = game.time;
    const w = [];
    const add = (id, weight) => w.push([id, weight]);
    add("walker", 1.0);
    if (t > 60) add("runner", 0.5);
    if (t > 130) add("spitter", 0.45);
    if (t > 200) add("brute", 0.5);
    if (t > 260) add("boomer", 0.4);
    if (t > 320) add("shield", 0.35);
    if (t > 380) add("leaper", 0.3);
    if (t > 440) add("ghost", 0.3);
    if (t > 500) add("spawner", 0.25);
    // 权重归一化抽取
    let total = 0;
    for (const [, wt] of w) total += wt;
    let r = Math.random() * total;
    for (const [id, wt] of w) { r -= wt; if (r <= 0) return id; }
    return "walker";
  }

  function spawnEnemyAt(x, y, typeId, allowElite = true) {
    if (game.enemies.length >= MAX_ENEMIES) return null;
    const tdef = byEnemy[typeId] || byEnemy.walker;
    const diff = game.diff;
    const timeScale = 1 + game.time * 0.0012; // 随时间增强
    let hp = tdef.hp * timeScale * diff.hpMul;

    // 精英词缀
    let elite = null;
    if (allowElite) {
      const ec = Math.min(0.02 + game.time / 60 * 0.012, 0.20);
      if (Math.random() < ec) elite = pick(D.ELITES);
    }
    if (elite) {
      hp *= elite.hpMul;
    }

    const z = {
      x, y, typeId, kind: tdef.kind, name: tdef.name,
      hp: Math.round(hp), maxHp: Math.round(hp),
      speed: tdef.speed * diff.speedMul * (elite ? elite.speedMul : 1),
      dmg: tdef.dmg * diff.dmgMul * (elite ? elite.dmgMul : 1),
      scale: tdef.scale * (elite ? elite.scaleMul : 1),
      score: tdef.score * (elite ? 3 : 1),
      xpVal: Math.max(2, Math.round(tdef.score / 5)) * (elite ? 2 : 1),
      variant: tdef.variant,
      tint: tdef.tint || null,
      r: 14 * tdef.scale * (elite ? elite.scaleMul : 1),
      angle: 0, animT: rand(0, 10), hitT: 0, kx: 0, ky: 0, wobble: rand(0, TAU),
      status: {},
      elite: elite ? { id: elite.id, name: elite.name, color: elite.color, split: elite.split, shield: elite.shield, regen: elite.regen } : null,
      // 类型特有
      spitDmg: tdef.spitDmg || 0, range: tdef.range || 0, spitCd: tdef.spitCd || 0, spitT: rand(1, 2.4),
      projectile: tdef.projectile || "acid", volley: tdef.volley || 1,
      fuse: tdef.fuse || 0, fuseT: 0, blastR: tdef.blastR || 0, blastDmg: tdef.blastDmg || 0, playerDmg: tdef.playerDmg || 0,
      leapCd: tdef.leapCd || 0, leapT: rand(1, 3), leapRange: tdef.leapRange || 0,
      spawnCd: tdef.spawnCd || 0, spawnT: rand(2, 4), spawnType: tdef.spawnType || "runner", spawnCount: tdef.spawnCount || 2,
      splitOnDeath: tdef.splitOnDeath || 0,
      stunT: 0, freezeT: 0, slowMul: 1, reactT: 0, thornsT: 0,
    };
    game.enemies.push(z);
    if (elite) {
      msg(elite.name + " " + tdef.name + " 出现了！", 2, elite.color);
      audio.bossIntro();
    }
    burstSmoke(x, y, elite ? 14 : 6);
    return z;
  }

  function spawnBoss(bossId) {
    const bdef = D.BOSSES.find((b) => b.id === bossId);
    if (!bdef) return;
    const p = game.player;
    const a = rand(0, TAU);
    const d = 620;
    const x = clamp(p.x + Math.cos(a) * d, WALL + 80, WORLD_W - WALL - 80);
    const y = clamp(p.y + Math.sin(a) * d, WALL + 80, WORLD_H - WALL - 80);
    const z = spawnEnemyAt(x, y, "walker", false);
    if (!z) return;
    // 覆盖为 Boss 属性
    Object.assign(z, {
      typeId: bdef.id, kind: bdef.kind, name: bdef.name,
      hp: Math.round(bdef.hp * (1 + game.time * 0.0004) * game.diff.hpMul),
      speed: bdef.speed * game.diff.speedMul,
      dmg: bdef.dmg * game.diff.dmgMul,
      scale: bdef.scale, score: bdef.score, xpVal: 50,
      variant: bdef.variant, tint: bdef.tint || null,
      r: 14 * bdef.scale,
      spitDmg: bdef.spitDmg || 0, range: bdef.range || 0, spitCd: bdef.spitCd || 0, spitT: 1.5,
      projectile: bdef.projectile || "acid", volley: bdef.volley || 1,
      fuse: bdef.fuse || 0, fuseT: 0, blastR: bdef.blastR || 0, blastDmg: bdef.blastDmg || 0, playerDmg: bdef.playerDmg || 0,
      spawnCd: bdef.spawnCd || 0, spawnT: 2, spawnType: "runner", spawnCount: 2,
      splitOnDeath: bdef.splitOnDeath || 0,
    });
    z.maxHp = z.hp;
    game.bossActive = z;
    game.bossSpawned[bossId] = true;
    msg("⚠ " + bdef.name + " 来袭！", 3.5, "#ff4040");
    shake(16, 0.6);
    audio.bossIntro();
  }

  function updateBosses() {
    for (const bdef of D.BOSSES) {
      if (!game.bossSpawned[bdef.id] && game.time >= bdef.at) {
        spawnBoss(bdef.id);
      }
    }
  }

  /* ---------------- 敌人 AI ---------------- */
  function updateEnemies(dt) {
    const p = game.player;
    for (const z of game.enemies) {
      z.hitT -= dt;
      z.animT += dt;
      z.stunT -= dt;
      z.freezeT -= dt;
      z.reactT = (z.reactT || 0) - dt;
      z.thornsT = (z.thornsT || 0) - dt;

      // 元素状态
      let slow = 1;
      for (const k in z.status) {
        const st = z.status[k];
        st.t -= dt;
        if (st.t <= 0) { delete z.status[k]; continue; }
        if (k === "fire" || k === "poison") {
          const dot = k === "poison" ? st.dps * (st.stacks || 1) : st.dps;
          if (Math.random() < 0.3) burstStatus(z.x, z.y, 1, D.ELEMENTS[k].color);
          z.hp -= dot * dt;
          if (z.hp <= 0) { killEnemy(z); break; }
        } else if (k === "electric") {
          z.stunT = Math.max(z.stunT, 0.08);
        } else if (k === "ice") {
          slow *= D.ELEMENTS.ice.slow;
          if ((st.stacks || 0) >= (D.ELEMENTS.ice.freezeAt || 2)) {
            z.freezeT = Math.max(z.freezeT, 0.6);
          }
        }
      }
      if (z.hp <= 0) continue;

      // 再生精英
      if (z.elite && z.elite.regen) z.hp = Math.min(z.maxHp, z.hp + z.elite.regen * dt);

      // 击退衰减
      z.x += z.kx * dt; z.y += z.ky * dt;
      z.kx *= 0.86; z.ky *= 0.86;

      const dx = p.x - z.x, dy = p.y - z.y;
      const d = Math.hypot(dx, dy) || 1;
      z.angle = Math.atan2(dy, dx);

      const frozen = z.freezeT > 0;
      const stunned = z.stunT > 0;
      const spd = z.speed * (frozen ? 0 : (stunned ? 0.15 : 1)) * slow;

      if (z.kind === "spitter") {
        if (d > z.range * 0.7) moveToward(z, dx, dy, d, spd, dt);
        else if (d < z.range * 0.45) moveToward(z, -dx, -dy, d, spd, dt);
        z.spitT -= dt;
        if (z.spitT <= 0 && d < z.range && !frozen) {
          z.spitT = z.spitCd;
          for (let i = 0; i < (z.volley || 1); i++) {
            setTimeout(() => {
              if (game.phase === "playing" && z.hp > 0) {
                const sa = z.angle + (z.volley > 1 ? rand(-0.25, 0.25) : 0);
                game.projectiles.push({ type: "acid", x: z.x, y: z.y, vx: Math.cos(sa) * 220, vy: Math.sin(sa) * 220, life: 3, dmg: z.spitDmg, r: 6 });
                audio.spit();
              }
            }, i * 90);
          }
        }
      } else if (z.kind === "boom") {
        if (d < 70) {
          z.fuseT += dt;
          if (z.fuseT >= z.fuse) {
            explode(z.x, z.y, z.blastR, z.blastDmg, z.playerDmg);
            z.hp = 0;
            killEnemy(z);
            continue;
          }
        } else {
          z.fuseT = 0;
          moveToward(z, dx, dy, d, spd, dt);
        }
      } else if (z.kind === "leaper") {
        z.leapT -= dt;
        if (z.leapT <= 0 && d < z.leapRange && !frozen) {
          z.leapT = z.leapCd;
          const l = Math.hypot(dx, dy) || 1;
          z.kx += (dx / l) * 620;
          z.ky += (dy / l) * 620;
        }
        moveToward(z, dx, dy, d, spd, dt);
      } else if (z.kind === "spawner") {
        if (d > 160) moveToward(z, dx, dy, d, spd, dt);
        z.spawnT -= dt;
        if (z.spawnT <= 0 && game.enemies.length < MAX_ENEMIES) {
          z.spawnT = z.spawnCd;
          for (let i = 0; i < z.spawnCount; i++) spawnEnemyAt(z.x + rand(-30, 30), z.y + rand(-30, 30), z.spawnType, false);
        }
      } else if (z.kind === "boss" || z.kind === "reaper") {
        moveToward(z, dx, dy, d, spd, dt);
        if (z.kind === "reaper") {
          z.spitT -= dt;
          if (z.spitT <= 0 && !frozen) {
            z.spitT = z.spitCd;
            for (let i = 0; i < (z.volley || 3); i++) {
              const sa = z.angle + (i - (z.volley - 1) / 2) * 0.22;
              game.projectiles.push({ type: "acid", x: z.x, y: z.y, vx: Math.cos(sa) * 240, vy: Math.sin(sa) * 240, life: 3.2, dmg: z.spitDmg, r: 7 });
            }
            audio.spit();
          }
          z.spawnT -= dt;
          if (z.spawnT <= 0 && game.enemies.length < MAX_ENEMIES) {
            z.spawnT = z.spawnCd;
            for (let i = 0; i < 2; i++) spawnEnemyAt(z.x + rand(-40, 40), z.y + rand(-40, 40), pick(["walker", "runner"]), false);
          }
        }
      } else {
        moveToward(z, dx, dy, d, spd, dt);
      }

      // 碰撞伤害 + 荆棘反伤
      if (d < z.r + 14) {
        damagePlayer(z.dmg);
        const th = game.passives.thorns || 0;
        if (th > 0 && (z.thornsT || 0) <= 0) {
          z.thornsT = 0.6;
          hurtEnemy(z, 14 * th, { silent: true, fromX: p.x, fromY: p.y });
        }
      }
    }
  }

  function moveToward(z, dx, dy, d, spd, dt) {
    if (d < 0.001) return;
    z.x += (dx / d) * spd * dt;
    z.y += (dy / d) * spd * dt;
    z.x = clamp(z.x, WALL + 16, WORLD_W - WALL - 16);
    z.y = clamp(z.y, WALL + 16, WORLD_H - WALL - 16);
  }

  /* ---------------- 子弹/投射物 ---------------- */
  function updateBullets(dt) {
    const p = game.player;
    for (const b of game.bullets) {
      // 辅助瞄准的轻微弹道追踪
      if (b.homeT > 0 && b.home && b.home.hp > 0) {
        b.homeT -= dt;
        const ta = Math.atan2(b.home.y - b.y, b.home.x - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        const diff = angleDiff(ta, cur);
        const turn = clamp(diff, -7 * dt, 7 * dt);
        const spd = Math.hypot(b.vx, b.vy);
        const na = cur + turn;
        b.vx = Math.cos(na) * spd;
        b.vy = Math.sin(na) * spd;
      }
      b.px = b.x; b.py = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;

      // 弹道尾迹粒子
      if ((b.rocket || (b.tracer && b.tracer.trail > 0.3)) && Math.random() < (b.rocket ? 0.9 : 0.35)) {
        addParticle({
          x: b.x, y: b.y,
          vx: rand(-14, 14), vy: rand(-14, 14),
          life: b.rocket ? rand(0.2, 0.4) : rand(0.06, 0.14),
          maxLife: 0.4,
          size: b.rocket ? rand(3, 6) : rand(1, 2),
          type: b.rocket ? "smoke" : "spark",
          color: (b.tracer && b.tracer.color) || "#ffd24a",
          rot: 0, vr: 0,
        });
      }

      if (b.life <= 0 || b.x < 0 || b.x > WORLD_W || b.y < 0 || b.y > WORLD_H) { b.dead = true; continue; }
      // 命中敌人
      for (const z of game.enemies) {
        if (b.hit.has(z)) continue;
        if (dist2(z.x, z.y, b.x, b.y) < (z.r + 5) * (z.r + 5)) {
          const pierceHits = (b.pierceHits || 0);
          let critBonus = b.critBonus || 0;
          let mechMul = 1;
          let kx = b.vx * 0.4, ky = b.vy * 0.4;

          if (b.fromId === "pistol" && z.maxHp && z.hp / z.maxHp < 0.6) {
            // 处决：低血量额外暴击
            critBonus += 0.35;
          }
          if (b.fromId === "shotgun") {
            // 贴脸：近距离伤害最高 +75%
            const d = Math.hypot(z.x - p.x, z.y - p.y);
            if (d < 175) mechMul = 1 + (1 - d / 175) * 0.75;
            kx = b.vx * 1.6; ky = b.vy * 1.6;
          }
          if (b.fromId === "rifle") {
            // 贯穿：每穿透一个敌人 +12%，上限 100%
            mechMul = 1 + Math.min(pierceHits, 8) * 0.12;
          }

          hurtEnemy(z, b.dmg, {
            fromX: b.px, fromY: b.py, kx, ky,
            element: b.element, status: b.status,
            critBonus, mechMul,
          });
          b.pierceHits = pierceHits + 1;
          b.hit.add(z);
          if (b.aoe) {
            explode(b.x, b.y, b.aoe, b.dmg * 0.8, 20);
            if (b.fromId === "rocket" || b.fromId === "nuke") {
              spawnFireZone(b.x, b.y, b.fromId === "nuke" ? 170 : 110, b.fromId === "nuke" ? 18 : 11, b.fromId === "nuke" ? 5.5 : 4);
            }
          }
          if (b.pierce <= 1 || b.hit.size >= b.pierce) { b.dead = true; break; }
        }
      }
      // 命中油桶/木箱
      if (!b.dead) {
        for (const bar of game.barrels) {
          if (bar.exploded) continue;
          if (dist2(bar.x, bar.y, b.x, b.y) < (bar.r + 4) * (bar.r + 4)) {
            bar.exploded = true;
            explode(bar.x, bar.y, 150, 180, 30);
            b.dead = true;
            break;
          }
        }
        if (!b.dead) {
          for (const c of game.crates) {
            if (c.hp <= 0) continue;
            if (b.x > c.x - 4 && b.x < c.x + c.w + 4 && b.y > c.y - 4 && b.y < c.y + c.h + 4) {
              c.hp--;
              burstSparks(b.x, b.y, 4, "#c9a06a");
              if (c.hp <= 0) {
                burstSparks(c.x + c.w / 2, c.y + c.h / 2, 12, "#c9a06a");
                if (Math.random() < 0.2) spawnPickup("heart", c.x + c.w / 2, c.y + c.h / 2, 1);
                if (Math.random() < 0.15) spawnPickup("coin", c.x + c.w / 2, c.y + c.h / 2, rndInt(2, 5));
              }
              b.dead = true;
              break;
            }
          }
        }
      }
    }
    game.bullets = game.bullets.filter((b) => !b.dead);
  }

  function updateProjectiles(dt) {
    const p = game.player;
    for (const pr of game.projectiles) {
      if (pr.type === "grenade") {
        pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.fuse -= dt;
        if (pr.fuse <= 0) { explode(pr.x, pr.y, 130, 140, 28); pr.dead = true; }
      } else if (pr.type === "missile") {
        pr.life -= dt;
        if (pr.life <= 0) { pr.dead = true; continue; }
        if (pr.target && pr.target.hp > 0) {
          const dx = pr.target.x - pr.x, dy = pr.target.y - pr.y;
          const d = Math.hypot(dx, dy) || 1;
          const sp = 540;
          pr.vx += (dx / d) * 1500 * dt;
          pr.vy += (dy / d) * 1500 * dt;
          const spd = Math.hypot(pr.vx, pr.vy);
          if (spd > sp) { pr.vx = pr.vx / spd * sp; pr.vy = pr.vy / spd * sp; }
        }
        pr.x += pr.vx * dt; pr.y += pr.vy * dt;
        if (Math.random() < 0.7) addParticle({ x: pr.x, y: pr.y, vx: rand(-20, 20), vy: rand(-20, 20), life: 0.22, maxLife: 0.22, size: 3, type: "spark", color: "#ffd24a", rot: 0, vr: 0 });
        if (pr.target && pr.target.hp > 0 && dist2(pr.target.x, pr.target.y, pr.x, pr.y) < (pr.target.r + 6) * (pr.target.r + 6)) {
          const aoe = pr.aoe || 55;
          explode(pr.x, pr.y, aoe, pr.dmg, 0);
          if (pr.fromPlayer) spawnFireZone(pr.x, pr.y, aoe * 0.9, pr.nuke ? 18 : 12, pr.nuke ? 6 : 4);
          pr.dead = true;
        }
      } else if (pr.type === "acid") {
        pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
        if (pr.life <= 0) { pr.dead = true; continue; }
        if (dist2(pr.x, pr.y, p.x, p.y) < (14 + pr.r) * (14 + pr.r)) {
          damagePlayer(pr.dmg);
          pr.dead = true;
        }
      }
    }
    game.projectiles = game.projectiles.filter((pr) => !pr.dead);
  }

  function updateAutoProjectiles(dt) {
    const p = game.player;
    for (const a of game.autoProjectiles) {
      a.life -= dt;
      if (a.life <= 0) { a.dead = true; continue; }
      // 轨道环绕
      a.angle += dt * 5;
      a.x = p.x + Math.cos(a.angle) * a.radius;
      a.y = p.y + Math.sin(a.angle) * a.radius;
    }
    game.autoProjectiles = game.autoProjectiles.filter((a) => !a.dead);
  }

  function updateDrones(dt) {
    const p = game.player;
    for (const d of game.drones) {
      const w = getWeaponStats(d.wid);
      d.angle += dt * 1.7;
      d.x = p.x + Math.cos(d.angle) * d.radius;
      d.y = p.y + Math.sin(d.angle) * d.radius;
      d.fireT -= dt;
      if (d.fireT <= 0) {
        d.fireT = w.interval * (stats().cdMul || 1);
        let best = null, bd = Infinity;
        for (const z of game.enemies) {
          const dd = dist2(z.x, z.y, d.x, d.y);
          if (dd < bd) { bd = dd; best = z; }
        }
        if (best) {
          const a = Math.atan2(best.y - d.y, best.x - d.x);
          game.bullets.push({
            x: d.x, y: d.y, px: d.x, py: d.y,
            vx: Math.cos(a) * 720, vy: Math.sin(a) * 720,
            life: 1.1, dmg: w.dmg, pierce: 1, hit: new Set(),
            aoe: 0, element: w.element || null, status: w.status || 0, critBonus: 0,
            wid: d.wid, fromId: d.wid,
            tracer: { color: "#9fd0ff", core: "#ffffff", width: 1.5, glow: 4, trail: 0.35 },
          });
          addParticle({ x: d.x, y: d.y, vx: Math.cos(a) * 50, vy: Math.sin(a) * 50, life: 0.08, maxLife: 0.08, size: 5, type: "muzzle", color: "#9fd0ff", rot: a, vr: 0 });
          if (Math.random() < 0.35) audio.gun("laser");
        }
      }
    }
  }

  function updateMines(dt) {
    for (const m of game.mines) {
      m.arm -= dt;
      m.life -= dt;
      if (m.life <= 0) { m.dead = true; continue; }
      if (m.arm > 0) continue;
      for (const z of game.enemies) {
        if (dist2(z.x, z.y, m.x, m.y) < (z.r + 16) * (z.r + 16)) {
          explode(m.x, m.y, m.aoe, m.dmg, 0);
          m.dead = true;
          break;
        }
      }
    }
    game.mines = game.mines.filter((m) => !m.dead);
  }

  /* ---------------- 拾取磁吸 ---------------- */
  function updatePickups(dt) {
    const p = game.player;
    const magnetR = 130 * (stats().magnetMul || 1);
    for (const pk of game.pickups) {
      pk.life -= dt;
      const d = Math.hypot(pk.x - p.x, pk.y - p.y);
      if (d < magnetR || pk.magnet) {
        pk.magnet = 1;
        const sp = 420 * (1 + (magnetR - Math.min(d, magnetR)) / magnetR * 2);
        pk.x += (p.x - pk.x) / Math.max(d, 1) * sp * dt;
        pk.y += (p.y - pk.y) / Math.max(d, 1) * sp * dt;
      } else {
        pk.x += pk.vx * dt; pk.y += pk.vy * dt;
        pk.vx *= 0.9; pk.vy *= 0.9;
      }
      if (d < 18) { collectPickup(pk); pk.dead = true; }
      else if (pk.life <= 0) pk.dead = true;
    }
    game.pickups = game.pickups.filter((pk) => !pk.dead);
  }

  /* ---------------- 主更新 ---------------- */
  function update(dt) {
    const p = game.player;
    game.time += dt;

    // 移动
    let mx = 0, my = 0;
    if (game.keys.KeyW || game.keys.ArrowUp) my -= 1;
    if (game.keys.KeyS || game.keys.ArrowDown) my += 1;
    if (game.keys.KeyA || game.keys.ArrowLeft) mx -= 1;
    if (game.keys.KeyD || game.keys.ArrowRight) mx += 1;
    if (mx || my) {
      const l = Math.hypot(mx, my);
      const spd = 210 * p.speedMul;
      if (p.dashT > 0) {
        p.x += p.dashX * 620 * dt;
        p.y += p.dashY * 620 * dt;
      } else {
        p.x += (mx / l) * spd * dt;
        p.y += (my / l) * spd * dt;
      }
      p.animT += dt;
    }
    p.x = clamp(p.x, WALL + 16, WORLD_W - WALL - 16);
    p.y = clamp(p.y, WALL + 16, WORLD_H - WALL - 16);

    // 与木箱/油桶碰撞
    for (const c of game.crates) {
      if (c.hp <= 0) continue;
      resolveCircleRect(p, c);
    }
    for (const bar of game.barrels) {
      if (bar.exploded) continue;
      const dx = p.x - bar.x, dy = p.y - bar.y;
      const d = Math.hypot(dx, dy);
      if (d < bar.r + 14 && d > 0) { p.x = bar.x + dx / d * (bar.r + 14); p.y = bar.y + dy / d * (bar.r + 14); }
    }

    // 瞄准角：始终跟随玩家准星；辅助瞄准只在射击时修正弹道
    p.angle = Math.atan2((game.cam.y + game.mouse.y) - p.y, (game.cam.x + game.mouse.x) - p.x);

    // 计时器
    p.fireT -= dt; p.dashT -= dt; p.dashCd -= dt; p.grenadeCd -= dt; p.hitT -= dt;
    p.altCd -= dt; p.perfectT -= dt; p.perfectCd -= dt; p.feverT -= dt;
    if (p.ultBuffT > 0) {
      p.ultBuffT -= dt;
      if (p.ultBuffT <= 0) { p.ultBuffT = 0; p.ultBuffType = null; p.ultBuffFire = 1; }
    }
    p.heat = Math.max(0, (p.heat || 0) - dt * 2.2);
    game.crosshairBloom = Math.max(0, game.crosshairBloom - dt * 1.6);
    game.hitMarkerT = Math.max(0, game.hitMarkerT - dt);
    const kickDecay = Math.exp(-12 * dt);
    game.viewKickX *= kickDecay;
    game.viewKickY *= kickDecay;
    if (p.reloadT > 0) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) {
        const w = curAimWeapon();
        if (w) { p.ammo = p.maxAmmo; game.ammoByWeapon[w.id] = p.ammo; }
      }
    }

    // 射击
    if (game.mouse.down) shoot();

    // 自动武器
    for (const wid of Object.keys(game.autoTimers)) {
      const w = getWeaponStats(wid);
      if (w.behavior === "drone") continue;
      game.autoTimers[wid] -= dt;
      if (game.autoTimers[wid] <= 0) {
        game.autoTimers[wid] = w.interval * (stats().cdMul || 1);
        triggerAuto(wid);
      }
    }

    // 生成敌人
    updateBosses();
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      game.spawnInterval = clamp(1.7 - game.time * 0.004, 0.28, 1.7);
      game.spawnTimer = game.spawnInterval;
      const n = game.time > 420 ? rndInt(1, 3) : 1;
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU);
        const d = rand(560, 720);
        const x = clamp(p.x + Math.cos(a) * d, WALL + 40, WORLD_W - WALL - 40);
        const y = clamp(p.y + Math.sin(a) * d, WALL + 40, WORLD_H - WALL - 40);
        spawnEnemyAt(x, y, pickEnemyType());
      }
    }

    updateEnemies(dt);
    updateBullets(dt);
    updateProjectiles(dt);
    updateAutoProjectiles(dt);
    updateDrones(dt);
    updateMines(dt);
    updatePickups(dt);

    // 升级判定
    if (game.phase === "playing" && game.xp >= game.xpNeed) {
      game.xp -= game.xpNeed;
      game.level++;
      game.xpNeed = Math.floor(8 + (game.level - 1) * 6 + Math.max(0, game.level - 10) * 2);
      openLevelUp();
    }

    // 粒子/数字/环/闪电
    for (const pt of game.particles) {
      if (pt.type === "shell" || pt.type === "debris") pt.vy += 760 * dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vx *= 0.94; pt.vy *= 0.98;
      pt.life -= dt; pt.rot += pt.vr * dt;
    }
    game.particles = game.particles.filter((pt) => pt.life > 0);
    for (const f of game.floats) { f.y += f.vy * dt; f.life -= dt; }
    game.floats = game.floats.filter((f) => f.life > 0);
    for (const r of game.rings) { r.r += (r.maxR - r.r) * 8 * dt; r.life -= dt; }
    game.rings = game.rings.filter((r) => r.life > 0);
    for (const b of game.bolts) { b.life -= dt; }
    game.bolts = game.bolts.filter((b) => b.life > 0);
    for (const l of game.lasers) { l.life -= dt; }
    game.lasers = game.lasers.filter((l) => l.life > 0);
    for (const f of game.flashes) { f.life -= dt; }
    game.flashes = game.flashes.filter((f) => f.life > 0);
    // 燃烧区域：周期性伤害 + 火焰粒子
    for (const fz of game.fireZones) {
      fz.life -= dt;
      fz.tick -= dt;
      if (fz.tick <= 0) {
        fz.tick = 0.25;
        for (const z of game.enemies) {
          if (dist2(z.x, z.y, fz.x, fz.y) < (fz.radius + z.r) * (fz.radius + z.r)) {
            hurtEnemy(z, fz.dps * 0.25, { element: "fire", status: 0.3, dot: true, silent: true });
          }
        }
      }
      if (Math.random() < 0.35) {
        const a = rand(0, TAU), d = rand(0, fz.radius * 0.7);
        addParticle({
          x: fz.x + Math.cos(a) * d, y: fz.y + Math.sin(a) * d,
          vx: rand(-8, 8), vy: rand(-36, -8),
          life: rand(0.2, 0.45), maxLife: 0.45, size: rand(2, 4),
          type: "flame", color: pick(["#ff7a1a", "#ffb15f", "#ffd24a"]), rot: 0, vr: 0,
        });
      }
    }
    game.fireZones = game.fireZones.filter((fz) => fz.life > 0);
    for (const f of game.floats) { f.y += f.vy * dt; f.life -= dt; }
    game.floats = game.floats.filter((f) => f.life > 0);
    for (const r of game.rings) { r.r += (r.maxR - r.r) * 8 * dt; r.life -= dt; }
    game.rings = game.rings.filter((r) => r.life > 0);
    for (const b of game.bolts) { b.life -= dt; }
    game.bolts = game.bolts.filter((b) => b.life > 0);
    for (const l of game.lasers) { l.life -= dt; }
    game.lasers = game.lasers.filter((l) => l.life > 0);
    for (const m of game.messages) { m.t -= dt; }
    game.messages = game.messages.filter((m) => m.t > 0);

    // 连击计时
    if (game.comboT > 0) { game.comboT -= dt; if (game.comboT <= 0) game.combo = 0; }

    // 震动/闪光
    game.shakeT -= dt; game.flashT -= dt;

    // 胜利判定
    if (!game.endless && game.time >= RUN_TIME) {
      game.victory = true;
      victoryScreen();
    }
  }

  function resolveCircleRect(c, r) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const nx = clamp(c.x, r.x, r.x + r.w), ny = clamp(c.y, r.y, r.y + r.h);
    const dx = c.x - nx, dy = c.y - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 < 14 * 14) {
      const d = Math.sqrt(d2) || 1;
      c.x = nx + dx / d * 14;
      c.y = ny + dy / d * 14;
    }
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    if (game.shakeT > 0 && game.shakeAmp > 0) {
      ctx.translate(rand(-game.shakeAmp, game.shakeAmp), rand(-game.shakeAmp, game.shakeAmp));
    }
    const cam = game.cam;
    ctx.translate(-cam.x - game.viewKickX, -cam.y - game.viewKickY);

    drawGround();
    drawPlayerLight();
    drawDecals();
    drawPickups();
    drawFireZones();
    drawMines();
    drawEnemies();
    drawDrones();
    drawAutoProjectiles();
    drawPlayer();
    drawBullets();
    drawProjectiles();
    drawParticles();
    drawRings();
    drawFlashes();
    drawBolts();
    drawLasers();
    drawFloats();

    ctx.restore();

    // 闪光
    if (game.flashT > 0) {
      ctx.fillStyle = game.flashColor;
      ctx.globalAlpha = clamp(game.flashT * 2, 0, 0.5);
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.globalAlpha = 1;
    }

    drawVignette();

    if (game.phase === "playing" || game.phase === "levelup" || game.phase === "chest") {
      drawHUD();
      drawMessages();
      drawCrosshair();
    }
  }

  function drawCrosshair() {
    if (game.phase !== "playing") return;
    const x = game.mouse.x, y = game.mouse.y;
    const bloom = 4 + game.crosshairBloom * 26;
    const w = curAimWeapon();
    const color = w && w.feel && w.feel.tracer ? w.feel.tracer.color : "#ffe9a0";
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - bloom - 8, y); ctx.lineTo(x - bloom, y);
    ctx.moveTo(x + bloom, y); ctx.lineTo(x + bloom + 8, y);
    ctx.moveTo(x, y - bloom - 8); ctx.lineTo(x, y - bloom);
    ctx.moveTo(x, y + bloom); ctx.lineTo(x, y + bloom + 8);
    ctx.stroke();
    // 暴击命中标记：四角斜线
    if (game.hitMarkerT > 0) {
      const g = 4 + game.hitMarkerT * 20;
      ctx.globalAlpha = clamp(game.hitMarkerT / 0.14, 0, 1);
      ctx.strokeStyle = "#ffd24a";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + bloom + 4, y + bloom + 4); ctx.lineTo(x + bloom + 4 + g, y + bloom + 4 + g);
      ctx.moveTo(x - bloom - 4, y + bloom + 4); ctx.lineTo(x - bloom - 4 - g, y + bloom + 4 + g);
      ctx.moveTo(x + bloom + 4, y - bloom - 4); ctx.lineTo(x + bloom + 4 + g, y - bloom - 4 - g);
      ctx.moveTo(x - bloom - 4, y - bloom - 4); ctx.lineTo(x - bloom - 4 - g, y - bloom - 4 - g);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function drawGround() {
    if (game.groundPattern) ctx.drawImage(game.groundPattern, 0, 0);
    // 边界墙
    const map = byMap[game.mapId];
    ctx.fillStyle = map.wall;
    ctx.fillRect(0, 0, WORLD_W, WALL);
    ctx.fillRect(0, WORLD_H - WALL, WORLD_W, WALL);
    ctx.fillRect(0, 0, WALL, WORLD_H);
    ctx.fillRect(WORLD_W - WALL, 0, WALL, WORLD_H);
    ctx.strokeStyle = map.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(WALL / 2, WALL / 2, WORLD_W - WALL, WORLD_H - WALL);

    // 木箱/油桶
    for (const c of game.crates) {
      if (c.hp <= 0) continue;
      const img = images.crate;
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 10;
      if (img && img.width) ctx.drawImage(img, c.x, c.y, 46, 46);
      ctx.shadowBlur = 0;
    }
    for (const b of game.barrels) {
      if (b.exploded) continue;
      const img = images.barrel;
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 8;
      if (img && img.width) ctx.drawImage(img, b.x - 22, b.y - 22, 44, 44);
      ctx.shadowBlur = 0;
    }
  }

  function drawPlayerLight() {
    const p = game.player;
    if (!p || !p.alive) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.16;
    const r = 240;
    const g = ctx.createRadialGradient(p.x, p.y, 20, p.x, p.y, r);
    g.addColorStop(0, "#ffe9b0");
    g.addColorStop(0.5, "rgba(255,190,90,0.28)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawFireZones() {
    for (const fz of game.fireZones) {
      const a = clamp(fz.life / fz.maxLife, 0, 1) * 0.35;
      const g = ctx.createRadialGradient(fz.x, fz.y, 2, fz.x, fz.y, fz.radius);
      g.addColorStop(0, "rgba(255,210,74," + (0.55 * a + 0.1) + ")");
      g.addColorStop(0.55, "rgba(255,122,26," + (0.4 * a + 0.08) + ")");
      g.addColorStop(1, "rgba(255,80,10,0)");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fz.x, fz.y, fz.radius, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFlashes() {
    if (!game.flashes.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const f of game.flashes) {
      const t = clamp(f.life / f.maxLife, 0, 1);
      const r = f.r * (1.4 - t * 0.4);
      const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, r);
      g.addColorStop(0, "rgba(255,255,255," + (0.9 * t) + ")");
      g.addColorStop(0.35, "rgba(255,200,90," + (0.55 * t) + ")");
      g.addColorStop(1, "rgba(255,80,10,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawVignette() {
    const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.92);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(4,5,8,0.42)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  function drawDecals() {
    if (game.decalCanvas) ctx.drawImage(game.decalCanvas, 0, 0);
  }

  function drawPickups() {
    for (const pk of game.pickups) {
      const bob = Math.sin(game.time * 6 + pk.x) * 2;
      if (pk.type === "xp") {
        ctx.fillStyle = "#4fb8ff";
        ctx.beginPath();
        ctx.arc(pk.x, pk.y + bob, 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#bfe9ff";
        ctx.fillRect(pk.x - 1, pk.y + bob - 2, 2, 4);
      } else if (pk.type === "coin") {
        ctx.fillStyle = "#ffd24a";
        ctx.beginPath();
        ctx.arc(pk.x, pk.y + bob, 4.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#8a6a10";
        ctx.fillRect(pk.x - 1, pk.y + bob - 2, 2, 4);
      } else if (pk.type === "heart") {
        const img = images.medkit;
        if (img && img.width) ctx.drawImage(img, pk.x - 13, pk.y + bob - 13, 26, 26);
      } else if (pk.type === "chest") {
        const img = images.weapon_crate;
        ctx.fillStyle = "#ffd24a";
        ctx.beginPath();
        ctx.arc(pk.x, pk.y + bob, 14, 0, TAU);
        ctx.fill();
        if (img && img.width) ctx.drawImage(img, pk.x - 22, pk.y + bob - 22, 44, 44);
      }
    }
  }

  function drawEnemies() {
    for (const z of game.enemies) {
      const frame = Math.floor(z.animT * 6) % 2;
      const tinted = !!z.tint;
      const img = tinted ? tintedZombie(z.variant, z.tint) : images.zombie;
      const size = 48 * z.scale;
      // 脚下阴影
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(z.x + 4, z.y + size * 0.28, z.r * 1.05, z.r * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(z.x, z.y);
      ctx.rotate(z.angle + Math.PI / 2);
      if (z.freezeT > 0) ctx.globalAlpha = 0.85;
      if (img && img.width) {
        ctx.drawImage(img, frame * 48, tinted ? 0 : z.variant * 48, 48, 48, -size / 2, -size / 2, size, size);
      } else {
        ctx.fillStyle = "#5a7a4a";
        ctx.beginPath();
        ctx.arc(0, 0, size / 2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // 受击白闪
      if (z.hitT > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, z.hitT * 6);
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // 元素着色
      for (const k in z.status) {
        const col = D.ELEMENTS[k].color;
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r * 1.15, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // 精英光圈
      if (z.elite) {
        ctx.save();
        ctx.strokeStyle = z.elite.color;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.7 + Math.sin(game.time * 6) * 0.3;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r + 6, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      // 自爆者引爆提示
      if (z.kind === "boom" && z.fuseT > 0) {
        ctx.save();
        ctx.fillStyle = "#ff4040";
        ctx.globalAlpha = 0.5 + Math.sin(game.time * 20) * 0.4;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }


  function drawPlayerWeapon(p, w) {
    const a = p.angle;
    const baseId = w ? (w.fromId || w.id) : "pistol";
    const cfg = {
      pistol:  { len: 23, thick: 3.4, body: "#3a4047", barrel: "#20242a", stock: "#5a4a38", tip: "#ffd76a", mag: false },
      smg:     { len: 21, thick: 4.2, body: "#454b52", barrel: "#24282e", stock: "#3a3028", tip: "#ffb347", mag: true },
      shotgun: { len: 27, thick: 5.6, body: "#6b4f33", barrel: "#2b3138", stock: "#8a6138", tip: "#ff9a3d", mag: false },
      rifle:   { len: 31, thick: 4.0, body: "#39474f", barrel: "#2b3138", stock: "#3f3328", tip: "#bfefff", mag: true },
      rocket:  { len: 33, thick: 8.5, body: "#4c5a3a", barrel: "#2c3328", stock: "#3a3028", tip: "#ffb15f", mag: false },
      gatling: { len: 29, thick: 6.8, body: "#434a52", barrel: "#1d2228", stock: "#3a3028", tip: "#ffd76a", mag: true },
      uzi:     { len: 22, thick: 4.6, body: "#454b52", barrel: "#20242a", stock: "#3a3028", tip: "#ffb347", mag: true },
      dragon:  { len: 29, thick: 6.2, body: "#8a4a22", barrel: "#3a2020", stock: "#5a3418", tip: "#ff5f1a", mag: false },
      sniper:  { len: 35, thick: 4.2, body: "#3b4d5a", barrel: "#1d242a", stock: "#3a3028", tip: "#dffaff", mag: true },
      nuke:    { len: 37, thick: 10, body: "#59663f", barrel: "#26301f", stock: "#3a3028", tip: "#ffd24a", mag: false },
    }[baseId] || { len: 24, thick: 4, body: "#3a4047", barrel: "#20242a", stock: "#5a4a38", tip: "#ffd76a", mag: false };

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a);
    ctx.globalAlpha = (p.hitT > 0 && Math.floor(game.time * 20) % 2 === 0) ? 0.45 : 1;

    // 枪托
    ctx.fillStyle = cfg.stock;
    ctx.fillRect(-cfg.len * 0.28, -cfg.thick * 0.42, cfg.len * 0.26, cfg.thick * 0.84);
    // 枪身
    ctx.fillStyle = cfg.body;
    ctx.fillRect(-2, -cfg.thick * 0.5, cfg.len * 0.62, cfg.thick);
    // 枪管
    ctx.fillStyle = cfg.barrel;
    ctx.fillRect(cfg.len * 0.42, -cfg.thick * 0.34, cfg.len * 0.58, cfg.thick * 0.68);
    // 枪口
    ctx.fillStyle = cfg.tip;
    ctx.fillRect(cfg.len - 3, -cfg.thick * 0.42, 3, cfg.thick * 0.84);

    if (baseId === "gatling" || baseId === "uzi") {
      ctx.fillStyle = "#14181d";
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(cfg.len * 0.5, i * cfg.thick * 0.24 - 0.8, cfg.len * 0.5, 1.6);
      }
    }
    if (baseId === "rocket" || baseId === "nuke") {
      ctx.fillStyle = "#7a2c1c";
      ctx.fillRect(cfg.len * 0.6, -cfg.thick * 0.3, cfg.len * 0.4, cfg.thick * 0.6);
    }
    if (cfg.mag) {
      ctx.fillStyle = "#1d2126";
      ctx.fillRect(cfg.len * 0.22, cfg.thick * 0.3, 5, 5.5);
    }
    if (baseId === "rifle" || baseId === "sniper") {
      ctx.fillStyle = "#9fe3ff";
      ctx.beginPath();
      ctx.arc(cfg.len * 0.3, 0, 2.2, 0, TAU);
      ctx.fill();
    }
    // 握持的双手
    ctx.fillStyle = "#d4b28a";
    ctx.beginPath();
    ctx.arc(cfg.len * 0.16, cfg.thick * 0.3, 2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cfg.len * 0.4, -cfg.thick * 0.34, 2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    const p = game.player;
    if (!p || !p.alive) return;
    const frame = Math.floor(p.animT * 8) % 2;
    // 脚下阴影
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.beginPath();
    ctx.ellipse(p.x + 4, p.y + 15, 15, 6, 0, 0, TAU);
    ctx.fill();
    // 身体始终直立，不再随准星 360° 翻转
    const bob = Math.sin(p.animT * 12) * 0.8;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    if (p.hitT > 0 && Math.floor(game.time * 20) % 2 === 0) ctx.globalAlpha = 0.4;
    const img = images.player_body || images.player;
    if (img && img.width) {
      ctx.drawImage(img, frame * 48, 0, 48, 48, -24, -24, 48, 48);
    } else {
      ctx.fillStyle = "#3d6bb3";
      ctx.fillRect(-12, -12, 24, 24);
    }
    ctx.restore();
    // 独立武器层，只旋转武器
    drawPlayerWeapon(p, curAimWeapon());
    // 完美闪避光环
    if (p.perfectT > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(p.perfectT / 2, 0, 1) * 0.5;
      ctx.strokeStyle = "#9fe3ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    // 钢铁壁垒光环
    if (p.ultBuffT > 0 && p.ultBuffType === "bastion") {
      ctx.save();
      ctx.globalAlpha = 0.45 + Math.sin(game.time * 8) * 0.15;
      ctx.strokeStyle = "#ffd24a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 24, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    // 翻滚残影
    if (p.dashT > 0) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = "#9fd0ff";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 16, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBullets() {
    if (!game.bullets.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const b of game.bullets) {
      const tr = b.tracer || DEFAULT_GUN_FEEL.tracer;
      // 外发光
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = (tr.width || 2) + (tr.glow || 5) * 2;
      ctx.beginPath();
      ctx.moveTo(b.px, b.py);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // 主体弹道
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = tr.width || 2;
      ctx.beginPath();
      ctx.moveTo(b.px, b.py);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // 核心亮线
      ctx.globalAlpha = 1;
      ctx.strokeStyle = tr.core || "#ffffff";
      ctx.lineWidth = Math.max(0.8, (tr.width || 2) * 0.5);
      ctx.beginPath();
      ctx.moveTo(b.px + (b.x - b.px) * 0.1, b.py + (b.y - b.py) * 0.1);
      ctx.lineTo(b.px + (b.x - b.px) * 0.45, b.py + (b.y - b.py) * 0.45);
      ctx.stroke();
      // 弹头光点
      ctx.fillStyle = tr.core || "#ffffff";
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(1.5, (tr.width || 2) * 0.9), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawProjectiles() {
    for (const pr of game.projectiles) {
      if (pr.type === "grenade") {
        const blink = pr.fuse < 0.25 ? (Math.sin(game.time * 40) > 0 ? 0.5 : 1) : 1;
        ctx.save();
        ctx.globalAlpha = blink;
        ctx.fillStyle = "#20252b";
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.r + 1, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#4a4f58";
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.r - 1, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffb15f";
        ctx.fillRect(pr.x - 1.2, pr.y - 4, 2.4, 4);
        ctx.restore();
      } else if (pr.type === "missile") {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const a = Math.atan2(pr.vy, pr.vx);
        ctx.translate(pr.x, pr.y);
        ctx.rotate(a);
        ctx.fillStyle = "#ffd24a";
        ctx.beginPath();
        ctx.ellipse(0, 0, 8, 3.5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#fff2b0";
        ctx.beginPath();
        ctx.arc(3, 0, 2, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (pr.type === "acid") {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "rgba(154,255,95,0.25)";
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.r + 5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#9aff5f";
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#eaffd0";
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.r * 0.4, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawAutoProjectiles() {
    for (const a of game.autoProjectiles) {
      const col = a.element ? D.ELEMENTS[a.element].color : "#cfd4dc";
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 7, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 4.5, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(3, 0, 4, 2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawMines() {
    for (const m of game.mines) {
      const blink = m.arm > 0 ? 0.4 : 0.6 + Math.sin(game.time * 8) * 0.35;
      ctx.save();
      ctx.globalAlpha = clamp(blink, 0.2, 1);
      ctx.fillStyle = m.arm > 0 ? "#9aa0a8" : "#ff4040";
      ctx.beginPath();
      ctx.arc(m.x, m.y, 7, 0, TAU);
      ctx.fill();
      if (m.arm <= 0) {
        ctx.strokeStyle = "#ff9a7a";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 10, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawDrones() {
    for (const d of game.drones) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.fillStyle = "#2a3a52";
      ctx.fillRect(-9, -9, 18, 18);
      ctx.fillStyle = "#9fd0ff";
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = "#3d6bb3";
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawLasers() {
    if (!game.lasers.length) return;
    const p = game.player;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const l of game.lasers) {
      const a = clamp(l.life / 0.55, 0, 1);
      for (let i = 0; i < l.count; i++) {
        const ang = l.angle + i * Math.PI;
        const ex = p.x + Math.cos(ang) * l.range;
        const ey = p.y + Math.sin(ang) * l.range;
        // 外发光
        ctx.globalAlpha = a * 0.22;
        ctx.strokeStyle = l.color || "#ff6a5f";
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        // 主体
        ctx.globalAlpha = a * 0.8;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        // 核心
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawParticles() {
    for (const pt of game.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      if (pt.type === "blood") {
        ctx.fillStyle = "#b31e18";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, TAU);
        ctx.fill();
      } else if (pt.type === "spark") {
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = pt.color || "#ffd24a";
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      } else if (pt.type === "smoke") {
        ctx.fillStyle = "#666a70";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (1.6 - pt.life / pt.maxLife * 0.6), 0, TAU);
        ctx.fill();
      } else if (pt.type === "flash") {
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "#fff2b0";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, TAU);
        ctx.fill();
      } else if (pt.type === "muzzle") {
        ctx.globalCompositeOperation = "lighter";
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        const s = pt.size;
        ctx.fillStyle = pt.color || "#fff2b0";
        ctx.beginPath();
        ctx.moveTo(-s, -s * 0.5);
        ctx.lineTo(s * 0.7, -s * 0.2);
        ctx.lineTo(s * 1.5, 0);
        ctx.lineTo(s * 0.7, s * 0.2);
        ctx.lineTo(-s, s * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(s * 0.5, 0, s * 0.22, 0, TAU);
        ctx.fill();
      } else if (pt.type === "shell") {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color || "#d8a13e";
        ctx.fillRect(-2.5, -1.1, 5, 2.2);
        ctx.fillStyle = "#fff2b0";
        ctx.fillRect(-2.5, -1.1, 1.6, 2.2);
      } else if (pt.type === "debris") {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color || "#3a3028";
        ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size * 0.7);
      } else if (pt.type === "flame") {
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = pt.color || "#ff7a1a";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.5 + pt.life / pt.maxLife * 0.5), 0, TAU);
        ctx.fill();
      } else if (pt.type === "status") {
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = pt.color || "#fff";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawRings() {
    for (const r of game.rings) {
      ctx.save();
      ctx.globalAlpha = clamp(r.life / 0.4, 0, 1);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      if (r.cone !== undefined) {
        ctx.translate(r.x, r.y);
        ctx.rotate(r.cone);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r.r, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.closePath();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, TAU);
        ctx.stroke();
        if (r.fill) {
          ctx.globalAlpha = clamp(r.life / 0.4, 0, 1) * 0.25;
          ctx.fillStyle = r.color;
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  function drawBolts() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    const jag = (x1, y1, x2, y2, depth) => {
      if (depth <= 0) { ctx.lineTo(x2, y2); return; }
      const mx = (x1 + x2) / 2 + rand(-22, 22) * (depth / 3);
      const my = (y1 + y2) / 2 + rand(-22, 22) * (depth / 3);
      jag(x1, y1, mx, my, depth - 1);
      jag(mx, my, x2, y2, depth - 1);
    };
    for (const b of game.bolts) {
      const a = clamp(b.life / (b.maxLife || 0.18), 0, 1);
      ctx.globalAlpha = a;
      for (let layer = 0; layer < 2; layer++) {
        ctx.strokeStyle = layer === 0 ? b.color : "#ffffff";
        ctx.lineWidth = layer === 0 ? 7 : 2;
        ctx.globalAlpha = a * (layer === 0 ? 0.28 : 0.95);
        ctx.beginPath();
        ctx.moveTo(b.pts[0].x, b.pts[0].y);
        for (let i = 1; i < b.pts.length; i++) {
          jag(b.pts[0].x, b.pts[0].y, b.pts[i].x, b.pts[i].y, 3);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawFloats() {
    for (const f of game.floats) {
      ctx.save();
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.font = "bold " + f.size + "px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(f.txt, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.txt, f.x, f.y);
      ctx.restore();
    }
  }

  function drawMessages() {
    let y = 130;
    ctx.save();
    ctx.textAlign = "center";
    for (const m of game.messages) {
      ctx.globalAlpha = clamp(m.t / m.maxT, 0, 1);
      ctx.font = "bold 18px 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = "#000";
      ctx.fillText(m.text, VIEW_W / 2 + 1, y + 1);
      ctx.fillStyle = m.color || "#ffd24a";
      ctx.fillText(m.text, VIEW_W / 2, y);
      y += 26;
    }
    ctx.restore();
  }

  function drawHUD() {
    const p = game.player;
    const s = stats();

    // 顶部条
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, 0, VIEW_W, 34);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(0, 33, VIEW_W, 1);

    // 生命条（左上）
    const hpW = 220;
    ctx.fillStyle = "#1c1f24";
    ctx.fillRect(12, 8, hpW, 18);
    ctx.fillStyle = "#e53333";
    ctx.fillRect(12, 8, hpW * clamp(p.hp / p.maxHp, 0, 1), 18);
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.strokeRect(12, 8, hpW, 18);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillText(Math.ceil(p.hp) + "/" + p.maxHp, 16, 21);
    ctx.fillStyle = "#ffd24a";
    ctx.fillText("Lv." + game.level, 238, 21);

    // 爆发技能槽（左上，生命条下方）
    const ult = D.ULTIMATES[game.character ? game.character.id : "survivor"];
    const ultW = 220, ultY = 36, ultH = 10;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(12, ultY - 2, ultW + 4, ultH + 14);
    ctx.fillStyle = "#1c1f24";
    ctx.fillRect(14, ultY, ultW, ultH);
    const ultGrad = ctx.createLinearGradient(14, 0, 14 + ultW, 0);
    ultGrad.addColorStop(0, "#ffb15f");
    ultGrad.addColorStop(1, "#ff5fd0");
    ctx.fillStyle = ultGrad;
    ctx.fillRect(14, ultY, ultW * clamp(game.ultCharge / 100, 0, 1), ultH);
    if (game.ultCharge >= 100) {
      ctx.strokeStyle = "#fff";
      ctx.globalAlpha = 0.6 + Math.sin(game.time * 10) * 0.4;
      ctx.strokeRect(14, ultY, ultW, ultH);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = "#fff";
    ctx.font = "bold 10px 'Microsoft YaHei', sans-serif";
    ctx.fillText("Q " + (ult ? ult.name : "爆发"), 14, ultY - 4);

    // 计时（顶部中央）
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 16px Consolas, monospace";
    const remain = Math.max(0, RUN_TIME - game.time);
    ctx.fillText(fmtTime(remain), VIEW_W / 2, 23);

    // 右上：金币/得分/击杀
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffd24a";
    ctx.font = "bold 14px Consolas, monospace";
    ctx.fillText("🪙 " + game.runCoins, VIEW_W - 140, 23);
    ctx.fillStyle = "#fff";
    ctx.fillText("得分 " + game.score, VIEW_W - 60, 23);
    ctx.fillStyle = "#8f97a3";
    ctx.fillText("击杀 " + game.kills, VIEW_W - 12, 23);

    // 连击
    if (game.combo >= 3) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 20px Consolas, monospace";
      ctx.fillText("连击 x" + (1 + Math.min(game.combo, 60) * 0.02).toFixed(2), VIEW_W / 2, 66);
    }

    // Boss 血条
    if (game.bossActive && game.bossActive.hp > 0) {
      const b = game.bossActive;
      const bw = 500, bx = (VIEW_W - bw) / 2, by = 44;
      ctx.fillStyle = "#1c1f24";
      ctx.fillRect(bx, by, bw, 12);
      ctx.fillStyle = "#ff4040";
      ctx.fillRect(bx, by, bw * clamp(b.hp / b.maxHp, 0, 1), 12);
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.strokeRect(bx, by, bw, 12);
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff";
      ctx.font = "bold 12px 'Microsoft YaHei', sans-serif";
      ctx.fillText(b.name, VIEW_W / 2, by - 4);
    }

    // 经验条（底部）
    const xpW = VIEW_W - 24;
    ctx.fillStyle = "#1c1f24";
    ctx.fillRect(12, VIEW_H - 22, xpW, 12);
    ctx.fillStyle = "#4fb8ff";
    ctx.fillRect(12, VIEW_H - 22, xpW * clamp(game.xp / game.xpNeed, 0, 1), 12);
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.strokeRect(12, VIEW_H - 22, xpW, 12);

    // 当前武器 + 弹药 + 机制（左下）
    const w = curAimWeapon();
    if (w) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#fff";
      ctx.font = "bold 14px 'Microsoft YaHei', sans-serif";
      let label = w.name;
      if (w.evolved) label += " ★";
      ctx.fillText(label, 12, VIEW_H - 30);
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 12px Consolas, monospace";
      const ammoTxt = p.reloadT > 0 ? "换弹中…" : (p.ammo + "/" + p.maxAmmo);
      ctx.fillText(ammoTxt, 12, VIEW_H - 46);
      // 副开火
      if (w.alt) {
        const altReady = p.altCd <= 0;
        ctx.fillStyle = altReady ? "#9fe3ff" : "rgba(159,227,255,0.45)";
        ctx.font = "bold 11px 'Microsoft YaHei', sans-serif";
        ctx.fillText("右键 " + w.alt.name + (altReady ? "" : " " + Math.ceil(p.altCd) + "s"), 12, VIEW_H - 60);
      }
      // 专属机制
      if (w.mechanic) {
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.font = "11px 'Microsoft YaHei', sans-serif";
        ctx.fillText("机制·" + w.mechanic.name + "：" + w.mechanic.desc, 12, VIEW_H - 74);
      }
      // SMG 热量条
      if (p.heat > 1) {
        ctx.fillStyle = "#1c1f24";
        ctx.fillRect(12, VIEW_H - 82, 80, 5);
        ctx.fillStyle = p.heat > 15 ? "#ff5f5f" : "#ffb15f";
        ctx.fillRect(12, VIEW_H - 82, 80 * clamp(p.heat / 20, 0, 1), 5);
      }
    }
    // 完美闪避状态
    if (p.perfectT > 0) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#9fe3ff";
      ctx.font = "bold 13px 'Microsoft YaHei', sans-serif";
      ctx.fillText("完美闪避 · 伤害+50% · " + p.perfectT.toFixed(1) + "s", VIEW_W / 2, 90);
    }
    // 升级亢奋状态
    if (p.feverT > 0) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffd24a";
      ctx.font = "bold 13px 'Microsoft YaHei', sans-serif";
      ctx.fillText("升级亢奋 · 伤害/射速 +25% · " + p.feverT.toFixed(1) + "s", VIEW_W / 2, 108);
    }

    // 小地图（右上）
    drawMinimap();
  }

  function drawMinimap() {
    const mw = 140, mh = 100, mx = VIEW_W - mw - 10, my = 46;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
    ctx.fillStyle = "rgba(30,33,38,0.9)";
    ctx.fillRect(mx, my, mw, mh);
    const sx = mw / WORLD_W, sy = mh / WORLD_H;
    const p = game.player;
    // 敌人红点
    ctx.fillStyle = "#ff4040";
    for (const z of game.enemies) {
      ctx.fillRect(mx + z.x * sx - 1, my + z.y * sy - 1, 2, 2);
    }
    // 掉落
    ctx.fillStyle = "#ffd24a";
    for (const pk of game.pickups) {
      if (pk.type === "coin" || pk.type === "chest") ctx.fillRect(mx + pk.x * sx, my + pk.y * sy, 2, 2);
    }
    // 玩家
    ctx.fillStyle = "#4fb8ff";
    ctx.fillRect(mx + p.x * sx - 2, my + p.y * sy - 2, 4, 4);
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.strokeRect(mx, my, mw, mh);
  }

  /* ---------------- 相机 ---------------- */
  function updateCamera() {
    const p = game.player;
    game.cam.x = clamp(p.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
    game.cam.y = clamp(p.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
  }

  /* ---------------- 主循环 ---------------- */
  let lastT = performance.now();
  function loop(now) {
    let dt = (now - lastT) / 1000;
    lastT = now;
    dt = clamp(dt, 0, 0.05);

    if (game.hitStopT > 0) {
      game.hitStopT -= dt;
      dt *= 0.05;
    }
    if (game.slowT > 0) {
      game.slowT -= dt;
      dt *= 0.3;
    }

    if (game.phase === "playing") {
      update(dt);
      updateCamera();
    }
    render();
    requestAnimationFrame(loop);
  }

  /* ---------------- 输入 ---------------- */
  function setupInput() {
    window.addEventListener("keydown", (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
      game.keys[e.code] = true;

      if (e.code === "KeyP" || e.code === "Escape") {
        if (game.phase === "playing") pauseGame(false);
        else if (game.phase === "paused") resumeGame();
        else if (game.phase === "menu" || game.phase === "chars" || game.phase === "weapons" || game.phase === "talents" || game.phase === "achievements") showMenu();
      }
      if (e.code === "KeyM") toggleMute();
      if (game.phase === "levelup") {
        if (e.code === "Digit1") applyUpgrade(0);
        if (e.code === "Digit2") applyUpgrade(1);
        if (e.code === "Digit3") applyUpgrade(2);
        return;
      }
      if (game.phase === "chest") {
        if (e.code === "Digit1") applyChest(0);
        if (e.code === "Digit2") applyChest(1);
        if (e.code === "Digit3") applyChest(2);
        return;
      }
      if (game.phase !== "playing") return;
      if (e.code === "Space") { e.preventDefault(); startDash(); }
      if (e.code === "KeyR") startReload();
      if (e.code === "KeyG") throwGrenade();
      if (e.code === "KeyQ") { e.preventDefault(); useUltimate(); }
      if (e.code === "Digit1") switchTo(0);
      if (e.code === "Digit2") switchTo(1);
      if (e.code === "Digit3") switchTo(2);
      if (e.code === "Digit4") switchTo(3);
      if (e.code === "Digit5") switchTo(4);
    });
    window.addEventListener("keyup", (e) => {
      game.keys[e.code] = false;
    });

    canvas.addEventListener("mousemove", (e) => {
      const r = canvas.getBoundingClientRect();
      game.mouse.x = (e.clientX - r.left) / r.width * VIEW_W;
      game.mouse.y = (e.clientY - r.top) / r.height * VIEW_H;
    });
    canvas.addEventListener("mousedown", (e) => {
      if (e.button === 0) {
        game.mouse.down = true;
        audio.resume();
      } else if (e.button === 2) {
        e.preventDefault();
        useAltFire();
      }
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) game.mouse.down = false;
    });
    canvas.addEventListener("wheel", (e) => {
      if (game.phase !== "playing") return;
      if (e.deltaY > 0) switchAim(1);
      else switchAim(-1);
    });
    window.addEventListener("blur", () => {
      if (game.phase === "playing") pauseGame(true);
    });
  }

  function switchTo(i) {
    if (i >= 0 && i < game.aimWeapons.length) {
      const oldId = game.aimWeapons[game.aimIdx];
      game.ammoByWeapon[oldId] = game.player.ammo;
      game.aimIdx = i;
      const wid = game.aimWeapons[game.aimIdx];
      const ws = getWeaponStats(wid);
      game.player.ammo = game.ammoByWeapon[wid] !== undefined ? game.ammoByWeapon[wid] : ws.mag;
      game.player.maxAmmo = ws.mag;
      game.player.reloadT = 0;
      audio.weaponSwitch();
    }
  }

  /* ---------------- 暂停/静音 ---------------- */
  function pauseGame(auto) {
    if (game.phase !== "playing") return;
    game.phase = "paused";
    game.autoPaused = !!auto;
    $("pause").classList.remove("hidden");
    $("auto-pause-note").classList.toggle("hidden", !auto);
    audio.click();
  }
  function resumeGame() {
    if (game.phase !== "paused") return;
    game.phase = "playing";
    game.autoPaused = false;
    $("pause").classList.add("hidden");
    $("auto-pause-note").classList.add("hidden");
    audio.click();
  }
  function toggleMute() {
    audio.setMuted(!audio.muted);
    localStorage.setItem("zombie_muted", audio.muted ? "1" : "0");
    audio.click();
  }

  /* ---------------- UI 构建 ---------------- */
  function buildMenu() {
    // 音量/灵敏度
    const vol = $("vol-slider");
    const sens = $("sens-slider");
    vol.value = Math.round((game.meta.settings.volume || 1) * 100);
    sens.value = Math.round((game.meta.settings.sens || 1) * 100);
    audio.setVolume(vol.value / 100);
    audio.setMuted(localStorage.getItem("zombie_muted") === "1");

    vol.addEventListener("input", () => {
      game.meta.settings.volume = vol.value / 100;
      audio.setVolume(vol.value / 100);
      saveMeta();
    });
    sens.addEventListener("input", () => {
      game.meta.settings.sens = sens.value / 100;
      saveMeta();
    });

    // 辅助瞄准：准星保持手动，弹道在射击时自动修正
    const aimassist = $("aimassist-check");
    aimassist.checked = game.meta.settings.aimAssist !== false;
    aimassist.addEventListener("change", () => {
      game.meta.settings.aimAssist = aimassist.checked;
      if (!aimassist.checked) game.assistTarget = null;
      saveMeta();
    });

    // 难度
    ["easy", "normal", "hard"].forEach((d, i) => {
      const btn = $("diff-" + d);
      btn.classList.toggle("active", game.meta.settings.difficulty === d);
      btn.addEventListener("click", () => {
        game.meta.settings.difficulty = d;
        ["easy", "normal", "hard"].forEach((x) => $("diff-" + x).classList.toggle("active", x === d));
        saveMeta();
      });
    });

    // 地图
    buildMapRow();
    buildControls();

    updateMenuCoins();
    $("btn-play").addEventListener("click", () => showChars());
    $("btn-chars").addEventListener("click", () => showChars());
    $("btn-weapons").addEventListener("click", () => showWeapons());
    $("btn-talents").addEventListener("click", () => showTalents());
    $("btn-achievements").addEventListener("click", () => showAchievements());

    $("btn-char-back").addEventListener("click", () => showMenu());
    $("btn-weapon-back").addEventListener("click", () => showMenu());
    $("btn-talent-back").addEventListener("click", () => showMenu());
    $("btn-ach-back").addEventListener("click", () => showMenu());

    $("btn-resume").addEventListener("click", resumeGame);
    $("btn-restart").addEventListener("click", () => { $("pause").classList.add("hidden"); showMenu(); });
    $("btn-restart2").addEventListener("click", () => startRun(game.meta.selectedChar));
    $("btn-to-menu").addEventListener("click", () => showMenu());
    $("btn-endless").addEventListener("click", () => { $("victory").classList.add("hidden"); game.phase = "playing"; game.endless = true; audio.startBgm(); msg("无尽模式！", 3, "#ffd24a"); });
    $("btn-victory-menu").addEventListener("click", () => showMenu());
  }

  function updateMenuCoins() {
    $("menu-coins").textContent = "🪙 " + game.meta.coins;
    $("talent-coins").textContent = "🪙 " + game.meta.coins;
  }

  function buildMapRow() {
    const row = $("map-row");
    row.innerHTML = "<span>地图</span>";
    for (const m of D.MAPS) {
      const unlocked = game.meta.maps.includes(m.id);
      const btn = document.createElement("button");
      btn.className = "diff-btn" + (game.meta.settings.mapId === m.id ? " active" : "");
      btn.textContent = unlocked ? m.name : (m.name + " 🪙" + m.unlock);
      btn.addEventListener("click", () => {
        if (!unlocked) {
          if (game.meta.coins >= m.unlock) {
            game.meta.coins -= m.unlock;
            game.meta.maps.push(m.id);
            saveMeta();
            updateMenuCoins();
            buildMapRow();
            audio.unlock();
          } else {
            audio.click();
            return;
          }
        }
        game.meta.settings.mapId = m.id;
        saveMeta();
        buildMapRow();
      });
      row.appendChild(btn);
    }
  }

  function buildControls() {
    const el = $("menu-controls");
    const rows = [
      ["移动", "W A S D / 方向键"],
      ["瞄准", "鼠标"],
      ["射击", "按住左键"],
      ["副开火", "鼠标右键"],
      ["爆发技能", "Q（击杀充能）"],
      ["切换武器", "1-5 或滚轮"],
      ["翻滚", "空格（完美闪避）"],
      ["手雷", "G"],
      ["换弹", "R"],
      ["暂停/静音", "P / M"],
    ];
    el.innerHTML = rows.map(([a, b]) => "<span>" + a + "</span><span>" + b + "</span>").join("");
  }

  function showMenu() {
    game.phase = "menu";
    hideAllOverlays();
    $("menu").classList.remove("hidden");
    updateMenuCoins();
  }
  function hideAllOverlays() {
    ["menu", "char-select", "weapons", "talents", "achievements", "levelup", "chest", "pause", "gameover", "victory"]
      .forEach((id) => $(id).classList.add("hidden"));
  }

  function showChars() {
    game.phase = "chars";
    hideAllOverlays();
    $("char-select").classList.remove("hidden");
    const grid = $("char-grid");
    grid.innerHTML = "";
    for (const c of D.CHARACTERS) {
      const unlocked = game.meta.chars.includes(c.id);
      const card = document.createElement("button");
      card.className = "char-card" + (unlocked ? "" : " locked");
      card.innerHTML =
        '<span class="icon">' + c.icon + "</span><b>" + c.name + "</b>" +
        (unlocked ? "" : '<span class="cost">🪙 ' + c.cost + "</span>") +
        "<p>" + c.desc + "</p>" +
        '<span class="statline">HP ' + c.hp + " · 伤害 " + Math.round(c.dmg * 100) + "% · 射速 " + Math.round(c.fire * 100) + "%</span>";
      card.addEventListener("click", () => {
        if (!unlocked) {
          if (game.meta.coins >= c.cost) {
            game.meta.coins -= c.cost;
            game.meta.chars.push(c.id);
            saveMeta();
            updateMenuCoins();
            audio.unlock();
          } else {
            audio.click();
            return;
          }
        }
        game.meta.selectedChar = c.id;
        saveMeta();
        startRun(c.id);
      });
      grid.appendChild(card);
    }
  }

  function showWeapons() {
    game.phase = "weapons";
    hideAllOverlays();
    $("weapons").classList.remove("hidden");
    $("weapon-coins").textContent = "🪙 " + game.meta.coins;
    const grid = $("weapon-grid");
    grid.innerHTML = "";
    for (const w of D.WEAPONS) {
      const unlocked = isWeaponUnlocked(w.id);
      const cost = w.unlock || 0;
      const card = document.createElement("div");
      card.className = "weapon-card" + (unlocked ? " owned" : "");
      const mech = D.WEAPON_MECHANICS[w.id] || (w.evolve ? D.WEAPON_MECHANICS[w.evolve.into] : null);
      const alt = w.type === "aim" ? D.ALT_FIRES[w.id] : null;
      card.innerHTML =
        '<span class="tag">' + (w.type === "aim" ? "手动瞄准" : "自动") + (unlocked ? " · 已解锁" : "") + "</span>" +
        '<b class="' + (w.type === "auto" ? "auto" : "") + '">' + w.name + "</b>" +
        "<p>" + w.desc + "</p>" +
        (mech ? '<span class="tag mech">机制·' + mech.name + "：" + mech.desc + "</span>" : "") +
        (alt ? '<span class="tag mech alt">右键·' + alt.name + "：" + alt.desc + "</span>" : "") +
        '<div class="row"><span class="tag">' + (w.element ? D.ELEMENTS[w.element].name : "物理") + "</span>" +
        (unlocked ? "" : '<button>🪙 ' + cost + "</button>") + "</div>";
      if (!unlocked) {
        const btn = card.querySelector("button");
        btn.addEventListener("click", () => {
          if (game.meta.coins >= cost) {
            game.meta.coins -= cost;
            game.meta.weapons.push(w.id);
            saveMeta();
            audio.unlock();
            showWeapons();
          } else {
            audio.click();
          }
        });
      }
      grid.appendChild(card);
    }
  }

  function showTalents() {
    game.phase = "talents";
    hideAllOverlays();
    $("talents").classList.remove("hidden");
    updateMenuCoins();
    const grid = $("talent-grid");
    grid.innerHTML = "";
    for (const t of D.TALENTS) {
      const lvl = game.meta.talents[t.id] || 0;
      const maxed = lvl >= t.max;
      const cost = maxed ? 0 : t.cost(lvl);
      const card = document.createElement("div");
      card.className = "talent-card" + (maxed ? " maxed" : "");
      card.innerHTML =
        "<b>" + t.name + "</b><p>" + t.desc + "</p>" +
        '<div class="row"><span class="lv">Lv.' + lvl + "/" + t.max + "</span>" +
        '<button ' + (maxed ? "disabled" : "") + ">" + (maxed ? "已满级" : "🪙 " + cost) + "</button></div>";
      const btn = card.querySelector("button");
      btn.addEventListener("click", () => {
        if (game.meta.coins >= cost) {
          game.meta.coins -= cost;
          game.meta.talents[t.id] = lvl + 1;
          saveMeta();
          updateMenuCoins();
          showTalents();
          audio.buy();
        } else {
          audio.click();
        }
      });
      grid.appendChild(card);
    }
  }

  function showAchievements() {
    game.phase = "achievements";
    hideAllOverlays();
    $("achievements").classList.remove("hidden");
    const grid = $("achievement-grid");
    grid.innerHTML = "";
    for (const a of D.ACHIEVEMENTS) {
      const unlocked = game.meta.achievements.includes(a.id);
      const card = document.createElement("div");
      card.className = "ach-card " + (unlocked ? "unlocked" : "locked");
      card.innerHTML = "<b>" + (unlocked ? "✔ " : "") + a.name + "</b><p>" + a.desc + "</p>" +
        '<span class="reward">奖励 🪙 ' + a.coin + "</span>";
      grid.appendChild(card);
    }
  }

  /* ---------------- 启动 ---------------- */
  async function boot() {
    setupInput();
    buildMenu();
    await loadAssets();
    game.phase = "menu";
    $("loading").classList.add("hidden");
    showMenu();
    requestAnimationFrame(loop);
  }

  window.__game = game;
  window.__boot = boot;
  // 测试钩子（生产环境无害）
  window.__test = {
    game, spawnEnemyAt, spawnBoss, openLevelUp, openChest, applyUpgrade, applyChest,
    hurtEnemy, explode, startRun, showMenu, showChars, showTalents, showAchievements,
    stats, getWeaponStats, evolveWeapon, acquireWeapon, addPassiveLevel,
    showWeapons, isWeaponUnlocked, useAltFire, useUltimate, triggerPerfectDodge,
  };
  boot();
})();
