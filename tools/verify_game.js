"use strict";

/*
 * 本地冒烟测试：用 Playwright 启动真实浏览器验证《僵尸围城 · 幸存者》核心玩法。
 * 用法：node tools/verify_game.js
 */

process.env.PLAYWRIGHT_BROWSERS_PATH =
  process.env.PLAYWRIGHT_BROWSERS_PATH ||
  "D:/Z_cqmeng_file/local_repository/game-develop/.pwt-browsers";

const fs = require("fs");
const path = require("path");

const MODULES = [
  process.env.PLAYWRIGHT_CORE_PATH,
  "playwright",
  "playwright-core",
  "C:/Users/18508/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright",
].filter(Boolean);

let pw = null;
for (const m of MODULES) {
  try { pw = require(m); break; } catch (_e) { /* next */ }
}
if (!pw) { console.error("未找到 playwright"); process.exit(1); }

const BASE = "http://127.0.0.1:8000/";
const OUT = path.join(__dirname, "..", "output", "playwright");

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const launchOptions = { headless: true };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) launchOptions.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  const browser = await pw.chromium.launch(launchOptions);
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto(BASE + "?v=" + Date.now(), { waitUntil: "load" });
  await page.waitForFunction(() => window.__game && window.__game.phase === "menu", null, { timeout: 15000 });

  const summary = await page.evaluate(async () => {
    const g = window.__game;
    const T = window.__test;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const r = {};

    // 菜单状态
    r.menu = { phase: g.phase, coins: g.meta.coins };

    // 进入角色选择并开始
    document.querySelector("#btn-play").click();
    await wait(100);
    r.charSelect = { phase: g.phase };
    document.querySelector(".char-card").click(); // 幸存者（已解锁）
    await wait(200);
    g.meta.settings.aimAssist = false; g.assistTarget = null; // 测试内关闭辅助瞄准，保证角度可预期
    r.started = {
      phase: g.phase,
      character: g.character.id,
      weapons: Object.keys(g.weaponLevels),
      aimWeapons: g.aimWeapons.slice(),
      hp: g.player.maxHp,
      stats: { dmgMul: g.player.stats.dmgMul, crit: g.player.stats.crit },
      charHidden: document.getElementById("char-select").classList.contains("hidden"),
      menuHidden: document.getElementById("menu").classList.contains("hidden"),
    };

    // 敌人自然生成（开局有 3 秒热身期）
    await wait(4600);
    r.enemiesSpawned = g.enemies.length;

    // 升级三选一
    g.xp = g.xpNeed;
    await wait(120);
    r.levelup = { phase: g.phase, level: g.level, choices: g.upgradeChoices.length };
    if (g.phase === "levelup") {
      T.applyUpgrade(0);
      await wait(50);
    }
    r.levelupApplied = { phase: g.phase, level: g.level };

    // 进化检测：手枪满级 + 扩容被动 → 出现进化
    g.weaponLevels.pistol = 5;
    g.passives.mag = 1;
    T.openLevelUp();
    await wait(50);
    r.evolve = {
      phase: g.phase,
      hasEvolve: g.upgradeChoices.some((c) => c.type === "evolve"),
      choiceTypes: g.upgradeChoices.map((c) => c.type),
    };
    // 应用进化
    const evIdx = g.upgradeChoices.findIndex((c) => c.type === "evolve");
    if (evIdx >= 0) T.applyUpgrade(evIdx);
    await wait(50);
    r.evolved = { pistolEvolved: g.evolved.pistol === true, phase: g.phase };

    // 击杀 + 掉落
    const before = g.enemies.length;
    const z = T.spawnEnemyAt(g.player.x + 60, g.player.y, "walker", false);
    if (z) { z.hp = 1; T.hurtEnemy(z, 9999, {}); }
    await wait(50);
    r.kill = { kills: g.kills, enemiesAfter: g.enemies.length, pickups: g.pickups.length };

    // 爆炸
    const eCount = g.enemies.length;
    T.explode(g.player.x + 100, g.player.y, 150, 180, 0);
    await wait(50);
    r.explode = { rings: g.rings.length, particles: g.particles.length };

    // Boss 生成
    T.spawnBoss("boss_giant");
    await wait(50);
    r.boss = { active: g.bossActive ? g.bossActive.name : null, hp: g.bossActive ? g.bossActive.hp : 0 };

    // 新武器系统：地雷 / 无人机 / 激光
    T.acquireWeapon("mine");
    T.acquireWeapon("drone");
    T.acquireWeapon("laser");
    await wait(100);
    g.autoTimers.mine = 0.01;
    g.autoTimers.laser = 0.01;
    await wait(250);
    r.newWeapons = { mines: g.mines.length, drones: g.drones.length, lasers: g.lasers.length };

    // 枪械手感/副开火：切到冲锋枪并右键
    T.acquireWeapon("smg");
    g.aimIdx = g.aimWeapons.indexOf("smg");
    g.player.reloadT = 0; g.player.altCd = 0; g.player.fireT = 0;
    g.player.ammo = 50; g.player.maxAmmo = 50;
    g.player.angle = 0;
    T.spawnEnemyAt(g.player.x + 80, g.player.y, "walker", false);
    T.useAltFire();
    await wait(80);
    r.altFire = {
      altCd: g.player.altCd,
      ammo: g.player.ammo,
      heat: g.player.heat,
      bullets: g.bullets.length,
    };

    // 完美闪避
    g.player.perfectCd = 0; g.player.perfectT = 0;
    T.triggerPerfectDodge();
    r.perfectDodge = { perfectT: g.player.perfectT, slowT: g.slowT };

    // 角色爆发技能
    g.ultCharge = 100; g.ultReadyFlag = false;
    T.useUltimate();
    await wait(80);
    r.ultimate = { charge: g.ultCharge, flashes: g.flashes.length, rings: g.rings.length };

    // 火箭筒焦土机制
    T.acquireWeapon("rocket");
    g.aimIdx = g.aimWeapons.indexOf("rocket");
    g.player.reloadT = 0; g.player.fireT = 0;
    g.player.ammo = 10; g.player.maxAmmo = 10;
    g.cam.x = g.player.x - 480; g.cam.y = g.player.y - 300;
    g.mouse.x = 480; g.mouse.y = 300; g.player.angle = 0;
    const rz = T.spawnEnemyAt(g.player.x + 80, g.player.y, "walker", false);
    if (rz) rz.hp = rz.maxHp;
    g.mouse.down = true;
    await wait(500);
    g.mouse.down = false;
    r.fireZone = { fires: g.fireZones.length };

    // 辅助瞄准：准星仍指向前方，弹道应自动修正并追踪目标
    g.meta.settings.aimAssist = true; g.assistTarget = null;
    g.aimIdx = g.aimWeapons.indexOf("pistol");
    g.player.reloadT = 0; g.player.fireT = 0;
    g.player.ammo = 20; g.player.maxAmmo = 20;
    g.cam.x = g.player.x - 480; g.cam.y = g.player.y - 300;
    g.mouse.x = 480; g.mouse.y = 300; g.player.angle = 0;
    const az = T.spawnEnemyAt(g.player.x + 300, g.player.y + 20, "walker", false);
    if (az) { az.speed = 0; az.hp = 9999; az.maxHp = 9999; }
    g.mouse.down = true;
    await wait(120);
    g.mouse.down = false;
    const ab = g.bullets.find((b) => b.wid === "pistol");
    r.aimAssist = {
      targetAngle: Math.atan2(20, 300),
      bulletAngle: ab ? Math.atan2(ab.vy, ab.vx) : 0,
      hasHome: !!(ab && ab.home === az),
    };
    g.meta.settings.aimAssist = false; g.assistTarget = null;

    return r;
  });

  await page.screenshot({ path: path.join(OUT, "gameplay-v5.png") });

  // UI 界面检查
  const ui = await page.evaluate(async () => {
    const T = window.__test;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    T.showWeapons(); await wait(120);
    out.weaponCards = document.querySelectorAll("#weapon-grid .weapon-card").length;
    out.lockedWeapons = document.querySelectorAll("#weapon-grid .weapon-card:not(.owned)").length;
    T.showTalents(); await wait(120);
    out.talentCards = document.querySelectorAll("#talent-grid .talent-card").length;
    T.showAchievements(); await wait(120);
    out.achCards = document.querySelectorAll("#achievement-grid .ach-card").length;
    T.showChars(); await wait(120);
    out.charCards = document.querySelectorAll("#char-grid .char-card").length;
    out.lockedChars = document.querySelectorAll("#char-grid .char-card.locked").length;
    T.showMenu(); await wait(120);
    out.mapButtons = document.querySelectorAll("#map-row .diff-btn").length;
    out.coinsText = document.querySelector("#menu-coins").textContent;
    return out;
  });
  summary.ui = ui;

  // 升级界面截图
  await page.evaluate(() => { window.__test.openLevelUp(); return new Promise((r) => setTimeout(r, 200)); });
  await page.screenshot({ path: path.join(OUT, "upgrade-v5.png") });

  // 菜单截图
  await page.evaluate(() => { window.__test.showMenu(); return new Promise((r) => setTimeout(r, 200)); });
  await page.screenshot({ path: path.join(OUT, "menu-v5.png") });

  // 角色选择截图
  await page.evaluate(() => { window.__test.showChars(); return new Promise((r) => setTimeout(r, 200)); });
  await page.screenshot({ path: path.join(OUT, "chars-v5.png") });

  await browser.close();

  console.log(JSON.stringify(summary, null, 2));
  console.log("console errors:", errors.length ? errors : "none");

  const failed = [];
  if (summary.menu.phase !== "menu") failed.push("menu");
  if (summary.charSelect.phase !== "chars") failed.push("char select");
  if (summary.started.phase !== "playing") failed.push("start");
  if (!summary.started.weapons.includes("pistol") || !summary.started.weapons.includes("knife")) failed.push("starting weapons");
  if (summary.started.aimWeapons.length < 1) failed.push("aim weapon");
  if (!summary.started.charHidden || !summary.started.menuHidden) failed.push("overlay not hidden after start");
  if (summary.enemiesSpawned < 1) failed.push("enemy spawn");
  if (summary.levelup.phase !== "levelup" || summary.levelup.choices !== 3) failed.push("levelup");
  if (summary.levelupApplied.phase !== "playing") failed.push("levelup apply");
  if (!summary.evolve.hasEvolve) failed.push("evolution offer");
  if (summary.evolved.pistolEvolved !== true) failed.push("evolution apply");
  if (summary.kill.kills < 1) failed.push("kill");
  if (summary.boss.active !== "巨型丧尸王") failed.push("boss");
  if (summary.ui.weaponCards !== 15) failed.push("weapon cards");
  if (summary.ui.lockedWeapons !== 9) failed.push("locked weapons");
  if (summary.newWeapons.mines < 1) failed.push("mines");
  if (summary.newWeapons.drones < 1) failed.push("drones");
  if (summary.newWeapons.lasers < 1) failed.push("lasers");
  if (!summary.altFire || summary.altFire.altCd <= 0) failed.push("alt fire");
  if (summary.altFire.ammo >= 50) failed.push("alt fire ammo cost");
  if (!summary.perfectDodge || summary.perfectDodge.perfectT <= 0) failed.push("perfect dodge");
  if (!summary.ultimate || summary.ultimate.charge !== 0) failed.push("ultimate");
  if (!summary.fireZone || summary.fireZone.fires < 1) failed.push("rocket fire zone");
  if (!summary.aimAssist || summary.aimAssist.hasHome !== true) failed.push("aim assist home");
  if (summary.aimAssist.bulletAngle <= 0.01) failed.push("aim assist correction");
  if (summary.ui.talentCards !== 8) failed.push("talent cards");
  if (summary.ui.achCards !== 8) failed.push("achievement cards");
  if (summary.ui.charCards !== 5) failed.push("char cards");
  if (summary.ui.lockedChars !== 4) failed.push("locked chars");
  if (summary.ui.mapButtons !== 3) failed.push("map buttons");
  if (errors.length) failed.push("console errors: " + errors.join(" | "));

  if (failed.length) { console.error("FAIL:", failed.join(", ")); process.exit(1); }
  console.log("ALL CHECKS PASSED");
}

main().catch((e) => { console.error(e); process.exit(1); });
