"use strict";
/* ============================================================================
 * 僵尸围城 · 幸存者 —— 内容数据表
 * 武器 / 进化 / 被动 / 角色 / 敌人 / 精英 / Boss / 地图 / 天赋 / 成就
 * ==========================================================================*/

window.DATA = (function () {
  /* ---------------- 元素状态 ---------------- */
  const ELEMENTS = {
    fire:     { name: "燃烧", color: "#ff7a1a", dot: 12, dur: 2.0 },
    electric: { name: "触电", color: "#6fe3ff", chain: 2, chainDmg: 0.6, dur: 0.15 },
    ice:      { name: "冰冻", color: "#9fe8ff", slow: 0.5, dur: 2.5, freezeAt: 2 },
    poison:   { name: "中毒", color: "#8dff5a", dot: 6, dur: 3.0, stack: true },
  };

  /* ---------------- 武器 ---------------- */
  /* type: aim(手动瞄准, 消耗弹匣) / auto(自动环绕/自动开火) */
  /* level 成长用 levelMul 线性 + (level-1)*levelStep */
  const WEAPONS = [
    /* ---- 手动瞄准 ---- */
    { id: "pistol", name: "手枪", type: "aim", element: null, maxLevel: 5, key: 1,
      desc: "单发精准，可靠起手",
      base: { dmg: 30, fireRate: 0.26, mag: 12, reload: 1.0, spread: 0.045, pellets: 1, speed: 950, pierce: 1 },
      levelStep: { dmg: 0.18, fireRate: -0.06 },
      evolve: { passive: "mag", into: "gatling" } },

    { id: "smg", name: "冲锋枪", type: "aim", element: null, maxLevel: 5, key: 2,
      desc: "高射速泼水，弹幕压制",
      base: { dmg: 18, fireRate: 0.075, mag: 32, reload: 1.4, spread: 0.10, pellets: 1, speed: 900, pierce: 1 },
      levelStep: { dmg: 0.18, fireRate: -0.05 },
      evolve: { passive: "firerate", into: "uzi" } },

    { id: "shotgun", name: "霰弹枪", type: "aim", element: null, maxLevel: 5, key: 3,
      desc: "扇形散射，近身爆发",
      base: { dmg: 12, fireRate: 0.55, mag: 6, reload: 1.8, spread: 0.28, pellets: 5, speed: 880, pierce: 1 },
      levelStep: { dmg: 0.20, fireRate: -0.05 },
      evolve: { passive: "element", into: "dragon" } },

    { id: "rifle", name: "步枪", type: "aim", element: null, maxLevel: 5, key: 4,
      desc: "穿透射击，贯穿群敌",
      base: { dmg: 44, fireRate: 0.42, mag: 8, reload: 1.5, spread: 0.02, pellets: 1, speed: 1100, pierce: 3 },
      levelStep: { dmg: 0.22, fireRate: -0.04 },
      evolve: { passive: "crit", into: "sniper" } },

    { id: "rocket", name: "火箭筒", type: "aim", element: null, maxLevel: 5, key: 5,
      desc: "范围爆炸，清场利器",
      base: { dmg: 80, fireRate: 1.1, mag: 4, reload: 2.2, spread: 0.0, pellets: 1, speed: 620, pierce: 1, aoe: 110 },
      levelStep: { dmg: 0.24, fireRate: -0.05 },
      evolve: { passive: "damage", into: "nuke" } },

    /* ---- 自动环绕 ---- */
    { id: "knife", name: "飞刀环绕", type: "auto", element: null, maxLevel: 5,
      desc: "环绕刀刃，近身切割",
      base: { dmg: 24, interval: 0.8, count: 3, radius: 84, behavior: "orbit" },
      levelStep: { dmg: 0.20, interval: -0.08 },
      evolve: { passive: "speed", into: "chainsaw" } },

    { id: "orb", name: "奥术法球", type: "auto", element: "electric", maxLevel: 5, unlock: 600,
      desc: "环绕能量球，附带触电",
      base: { dmg: 16, interval: 0.7, count: 3, radius: 96, behavior: "orbit", status: 0.25 },
      levelStep: { dmg: 0.20, interval: -0.07 },
      evolve: { passive: "cooldown", into: "tesla" } },

    { id: "aura", name: "圣光光环", type: "auto", element: null, maxLevel: 5, unlock: 700,
      desc: "持续灼伤周围敌人",
      base: { dmg: 10, interval: 0.4, radius: 74, behavior: "aura" },
      levelStep: { dmg: 0.22, interval: -0.06 },
      evolve: { passive: "health", into: "deathaura" } },

    { id: "bolt", name: "天雷", type: "auto", element: "electric", maxLevel: 5, unlock: 900,
      desc: "随机落雷轰击敌人",
      base: { dmg: 38, interval: 1.4, count: 1, radius: 40, behavior: "bolt", status: 0.5 },
      levelStep: { dmg: 0.22, interval: -0.07 },
      evolve: { passive: "element", into: "thor" } },

    { id: "flame", name: "喷火器", type: "auto", element: "fire", maxLevel: 5, unlock: 800,
      desc: "朝最近敌人喷射火焰",
      base: { dmg: 9, interval: 0.12, range: 170, behavior: "flame", status: 0.35 },
      levelStep: { dmg: 0.20, interval: -0.05 },
      evolve: { passive: "damage", into: "hellfire" } },

    { id: "frost", name: "寒冰新星", type: "auto", element: "ice", maxLevel: 5, unlock: 700,
      desc: "周期冰环，减速冻结",
      base: { dmg: 14, interval: 2.0, radius: 130, behavior: "nova", status: 0.6 },
      levelStep: { dmg: 0.20, interval: -0.08 },
      evolve: { passive: "cooldown", into: "absolutezero" } },

    { id: "toxic", name: "剧毒云雾", type: "auto", element: "poison", maxLevel: 5, unlock: 900,
      desc: "毒云环绕，持续叠毒",
      base: { dmg: 7, interval: 0.5, radius: 88, behavior: "aura", status: 0.4 },
      levelStep: { dmg: 0.20, interval: -0.06 },
      evolve: { passive: "element", into: "plague" } },
  ];

  /* ---------------- 进化超武 ---------------- */
  const EVOLVED = {
    gatling:      { name: "加特林", desc: "超高速连射，弹幕风暴", from: "pistol",
      base: { dmg: 24, fireRate: 0.045, mag: 200, reload: 1.6, spread: 0.10, pellets: 1, speed: 1000, pierce: 1 } },
    uzi:          { name: "双持乌兹", desc: "双倍弹道，倾泻火力", from: "smg",
      base: { dmg: 16, fireRate: 0.04, mag: 120, reload: 1.6, spread: 0.14, pellets: 2, speed: 950, pierce: 1 } },
    dragon:       { name: "龙息喷", desc: "烈焰霰弹，点燃一切", from: "shotgun", element: "fire",
      base: { dmg: 16, fireRate: 0.5, mag: 8, reload: 1.7, spread: 0.34, pellets: 8, speed: 900, pierce: 2, status: 0.5 } },
    sniper:       { name: "狙击枪", desc: "贯穿暴击，一击必杀", from: "rifle",
      base: { dmg: 160, fireRate: 0.7, mag: 6, reload: 1.6, spread: 0.0, pellets: 1, speed: 1600, pierce: 99, crit: 0.5 } },
    nuke:         { name: "核弹", desc: "毁灭性大范围爆炸", from: "rocket",
      base: { dmg: 260, fireRate: 1.2, mag: 3, reload: 2.4, spread: 0.0, pellets: 1, speed: 560, pierce: 1, aoe: 210 } },
    chainsaw:     { name: "电锯环绕", desc: "更快的旋转利刃", from: "knife",
      base: { dmg: 46, interval: 0.55, count: 5, radius: 100, behavior: "orbit" } },
    tesla:        { name: "特斯拉球", desc: "链式闪电，跳电清场", from: "orb", element: "electric",
      base: { dmg: 34, interval: 0.55, count: 4, radius: 104, behavior: "orbit", status: 0.5, chain: 4 } },
    deathaura:    { name: "死亡光环", desc: "巨大光环并吸取生命", from: "aura",
      base: { dmg: 26, interval: 0.3, radius: 120, behavior: "aura", leech: 0.02 } },
    thor:         { name: "雷神之怒", desc: "天雷如雨，链式轰击", from: "bolt", element: "electric",
      base: { dmg: 80, interval: 0.7, count: 3, radius: 60, behavior: "bolt", status: 0.7, chain: 5 } },
    hellfire:     { name: "地狱火", desc: "更远的灼烧火柱", from: "flame", element: "fire",
      base: { dmg: 22, interval: 0.09, range: 230, behavior: "flame", status: 0.6 } },
    absolutezero: { name: "绝对零度", desc: "冰环冻结大范围敌人", from: "frost", element: "ice",
      base: { dmg: 34, interval: 1.3, radius: 190, behavior: "nova", status: 1.0 } },
    plague:       { name: "瘟疫", desc: "剧毒云雾，疯狂叠毒", from: "toxic", element: "poison",
      base: { dmg: 16, interval: 0.35, radius: 120, behavior: "aura", status: 0.7 } },
  };

  /* ---------------- 被动 ---------------- */
  const PASSIVES = [
    { id: "damage",   name: "力量增幅", desc: "所有伤害 +12%", max: 5 },
    { id: "firerate", name: "急速射击", desc: "射速 +10%", max: 5 },
    { id: "mag",      name: "扩容弹匣", desc: "弹匣 +20%，换弹 -8%", max: 5 },
    { id: "speed",    name: "疾跑",     desc: "移动速度 +8%", max: 5 },
    { id: "health",   name: "强健体魄", desc: "最大生命 +20 并回复 20", max: 5 },
    { id: "lifesteal",name: "嗜血",     desc: "击杀恢复 +2 HP", max: 3 },
    { id: "crit",     name: "弱点打击", desc: "暴击率 +8%", max: 5 },
    { id: "cooldown", name: "迅捷冷却", desc: "自动武器冷却 -10%", max: 5 },
    { id: "element",  name: "元素增幅", desc: "元素伤害/概率 +15%", max: 5 },
    { id: "magnet",   name: "磁力吸引", desc: "拾取范围 +25%", max: 3 },
    { id: "armor",    name: "护甲",     desc: "受到伤害 -10%", max: 5 },
    { id: "revive",   name: "复活之心", desc: "阵亡时以半血复活一次", max: 1 },
  ];

  /* ---------------- 角色 ---------------- */
  const CHARACTERS = [
    { id: "survivor", name: "幸存者", icon: "🔫", cost: 0,
      desc: "均衡的求生者，一切从零开始",
      hp: 100, speed: 1.0, dmg: 1.0, fire: 1.0, cd: 1.0,
      startWeapon: "pistol", startPassive: null },

    { id: "commando", name: "突击手", icon: "💥", cost: 500,
      desc: "火力压制专家，射速更快但更脆",
      hp: 90, speed: 1.0, dmg: 1.0, fire: 1.2, cd: 1.0,
      startWeapon: "smg", startPassive: "firerate" },

    { id: "demo", name: "爆破手", icon: "💣", cost: 800,
      desc: "爆炸即艺术，范围伤害更强",
      hp: 100, speed: 1.0, dmg: 1.15, fire: 1.0, cd: 1.0,
      startWeapon: "shotgun", startPassive: "damage" },

    { id: "arcanist", name: "奥术师", icon: "⚡", cost: 1200,
      desc: "元素亲和，触电与燃烧更凶猛",
      hp: 85, speed: 1.0, dmg: 0.9, fire: 1.0, cd: 0.85, element: 1.6,
      startWeapon: "orb", startPassive: "element" },

    { id: "juggernaut", name: "重装兵", icon: "🛡️", cost: 1600,
      desc: "铜墙铁壁，血厚防高但较慢",
      hp: 140, speed: 0.9, dmg: 1.0, fire: 0.9, cd: 1.0, armor: 0.2,
      startWeapon: "rifle", startPassive: "health" },
  ];

  /* ---------------- 敌人 ---------------- */
  /* sprite: 使用 zombie.png 的行号(0-5)；额外用 tint 区分新类型 */
  const ENEMIES = [
    { id: "walker",  name: "丧尸",  variant: 0, hp: 70,  speed: 48,  dmg: 10, scale: 1.0,  score: 10,  kind: "melee" },
    { id: "brute",   name: "巨尸",  variant: 1, hp: 150, speed: 36,  dmg: 20, scale: 1.25, score: 22,  kind: "melee" },
    { id: "runner",  name: "迅尸",  variant: 2, hp: 45,  speed: 92,  dmg: 8,  scale: 0.82, score: 16,  kind: "melee" },
    { id: "spitter", name: "喷吐者", variant: 3, hp: 55,  speed: 60,  dmg: 0,  scale: 1.0,  score: 26,  kind: "spitter",
      spitDmg: 9, range: 300, spitCd: 2.4, projectile: "acid" },
    { id: "boomer",  name: "自爆者", variant: 4, hp: 80,  speed: 70,  dmg: 0,  scale: 1.1,  score: 30,  kind: "boom",
      fuse: 0.85, blastR: 92, blastDmg: 120, playerDmg: 26 },
    { id: "shield",  name: "盾兵",  variant: 0, tint: "#9aa7ff", hp: 160, speed: 40, dmg: 14, scale: 1.1, score: 30, kind: "shield",
      blockFromFront: true },
    { id: "leaper",  name: "跳尸",  variant: 2, tint: "#ffd24a", hp: 60, speed: 70, dmg: 16, scale: 0.9, score: 24, kind: "leaper",
      leapCd: 3.2, leapRange: 220 },
    { id: "ghost",   name: "幽灵",  variant: 1, tint: "#bfffc0", hp: 50, speed: 66, dmg: 10, scale: 0.9, score: 28, kind: "ghost",
      phase: true },
    { id: "spawner", name: "母体",  variant: 3, tint: "#ff9ad5", hp: 260, speed: 30, dmg: 10, scale: 1.4, score: 60, kind: "spawner",
      spawnCd: 5, spawnType: "runner", spawnCount: 3 },
  ];

  /* ---------------- 精英词缀 ---------------- */
  const ELITES = [
    { id: "giant",  name: "巨大",  color: "#ff5f5f", hpMul: 2.4, speedMul: 0.9, dmgMul: 1.6, scaleMul: 1.5 },
    { id: "swift",  name: "迅捷",  color: "#5fe3ff", hpMul: 1.2, speedMul: 1.6, dmgMul: 1.0, scaleMul: 1.0 },
    { id: "regen",  name: "再生",  color: "#7dff8a", hpMul: 1.6, speedMul: 1.0, dmgMul: 1.1, scaleMul: 1.1, regen: 8 },
    { id: "shielded",name: "护盾",  color: "#c9a9ff", hpMul: 2.0, speedMul: 1.0, dmgMul: 1.2, scaleMul: 1.2, shield: 0.5 },
    { id: "split",  name: "分裂",  color: "#ffb15f", hpMul: 1.4, speedMul: 1.0, dmgMul: 1.0, scaleMul: 1.0, split: 2 },
  ];

  /* ---------------- Boss ---------------- */
  const BOSSES = [
    { id: "boss_giant", name: "巨型丧尸王", at: 300, variant: 5, hp: 2600, speed: 32, dmg: 30, scale: 2.6, score: 800, kind: "boss" },
    { id: "boss_spitter", name: "喷吐母皇", at: 600, variant: 3, tint: "#9aff5f", hp: 3600, speed: 36, dmg: 18, scale: 2.2, score: 1400, kind: "spitter",
      spitDmg: 16, range: 380, spitCd: 1.6, projectile: "acid", volley: 5 },
    { id: "boss_boom", name: "自爆巨魔", at: 900, variant: 4, tint: "#ff7a3d", hp: 4800, speed: 44, dmg: 26, scale: 2.4, score: 2000, kind: "boom",
      fuse: 1.4, blastR: 130, blastDmg: 200, playerDmg: 40, splitOnDeath: 3 },
    { id: "boss_reaper", name: "死神", at: 1140, variant: 5, tint: "#c44dff", hp: 7000, speed: 40, dmg: 36, scale: 3.0, score: 4000, kind: "reaper",
      spitDmg: 18, range: 420, spitCd: 2.0, projectile: "acid", volley: 3, spawnCd: 6 },
  ];

  /* ---------------- 地图 ---------------- */
  const MAPS = [
    { id: "city", name: "城市废墟", ground: "#2c2f33", wall: "#4a3f35", accent: "#6b6254",
      crate: 16, barrel: 7, walls: true, unlock: 0 },
    { id: "wastes", name: "荒漠废土", ground: "#3a342a", wall: "#6b5a3c", accent: "#8a704a",
      crate: 8, barrel: 12, walls: false, unlock: 200 },
    { id: "factory", name: "废弃工厂", ground: "#2b3137", wall: "#3f5a63", accent: "#5a7a82",
      crate: 20, barrel: 16, walls: true, unlock: 500 },
  ];

  /* ---------------- 天赋树（局外金币） ---------------- */
  const TALENTS = [
    { id: "hp",    name: "生命强化",   desc: "最大生命 +10",  max: 5, cost: (l) => 120 + l * 80 },
    { id: "dmg",   name: "伤害强化",   desc: "伤害 +5%",      max: 5, cost: (l) => 120 + l * 80 },
    { id: "speed", name: "移速强化",   desc: "移速 +4%",      max: 5, cost: (l) => 100 + l * 70 },
    { id: "fire",  name: "射速强化",   desc: "射速 +4%",      max: 5, cost: (l) => 140 + l * 90 },
    { id: "xp",    name: "经验增幅",   desc: "经验获取 +8%",  max: 5, cost: (l) => 140 + l * 90 },
    { id: "coin",  name: "金币增幅",   desc: "金币获取 +10%", max: 5, cost: (l) => 140 + l * 90 },
    { id: "magnet",name: "磁力强化",   desc: "拾取范围 +12%", max: 5, cost: (l) => 100 + l * 70 },
    { id: "revive",name: "复活",       desc: "每局可复活一次", max: 1, cost: () => 2000 },
  ];

  /* ---------------- 成就 ---------------- */
  const ACHIEVEMENTS = [
    { id: "first_kill", name: "初次击杀", desc: "击杀 1 只丧尸", check: (s) => s.kills >= 1, coin: 50 },
    { id: "kill_100",   name: "百人斩",   desc: "单局击杀 100", check: (s) => s.kills >= 100, coin: 150 },
    { id: "kill_500",   name: "屠夫",     desc: "单局击杀 500", check: (s) => s.kills >= 500, coin: 400 },
    { id: "survive_5",  name: "撑过 5 分钟", desc: "存活 5 分钟", check: (s) => s.time >= 300, coin: 100 },
    { id: "survive_10", name: "撑过 10 分钟", desc: "存活 10 分钟", check: (s) => s.time >= 600, coin: 250 },
    { id: "victory",    name: "胜利",     desc: "通关一次(20 分钟)", check: (s) => s.victory, coin: 800 },
    { id: "evolve",     name: "进化者",   desc: "进化一把超武", check: (s) => s.evolutions >= 1, coin: 200 },
    { id: "boss_kill",  name: "弑王",     desc: "击败一名 Boss", check: (s) => s.bossKills >= 1, coin: 200 },
  ];

  const DIFFS = {
    easy:   { name: "休闲", hpMul: 0.8,  speedMul: 0.9,  countMul: 0.75, dmgMul: 0.8,  playerHpMul: 1.25, coinMul: 0.8 },
    normal: { name: "标准", hpMul: 1.0,  speedMul: 1.0,  countMul: 1.0,  dmgMul: 1.0,  playerHpMul: 1.0,  coinMul: 1.0 },
    hard:   { name: "噩梦", hpMul: 1.3,  speedMul: 1.12, countMul: 1.25, dmgMul: 1.15, playerHpMul: 0.8,  coinMul: 1.3 },
  };

  return {
    ELEMENTS, WEAPONS, EVOLVED, PASSIVES, CHARACTERS, ENEMIES, ELITES, BOSSES, MAPS, TALENTS, ACHIEVEMENTS, DIFFS,
    byId: (list) => {
      const m = {};
      for (const x of list) m[x.id] = x;
      return m;
    },
  };
})();
