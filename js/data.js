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

  /* ---------------- 元素反应 ---------------- */
  const REACTIONS = {
    "fire+poison":   { name: "引爆", color: "#ff7a3d", aoe: 100, dmg: 80 },
    "electric+ice":  { name: "超导", color: "#bfefff", dmg: 100, chain: true },
    "fire+electric": { name: "过载", color: "#ffd24a", aoe: 65, dmg: 60 },
    "ice+poison":    { name: "结晶", color: "#d8ffe8", dmg: 75, freeze: true },
  };

  /* ---------------- 枪械手感档案 ---------------- */
  /* 每把枪的弹道、枪口、抛壳、后坐力与音色，全部数据驱动 */
  const GUN_FEEL = {
    pistol: {
      tracer: { color: "#ffe08a", core: "#fffdf0", width: 2.2, glow: 6, trail: 0.5 },
      muzzle: { size: 10, color: "#ffd76a" },
      shell: { eject: true, rate: 1 },
      recoil: { kick: 2.4, cam: 1.0, bloom: 0.13, shake: 2.5 },
      audio: "pistol",
    },
    smg: {
      tracer: { color: "#ffca5f", core: "#fff6d8", width: 1.6, glow: 4, trail: 0.4 },
      muzzle: { size: 8, color: "#ffb347" },
      shell: { eject: true, rate: 0.85 },
      recoil: { kick: 1.1, cam: 0.5, bloom: 0.22, shake: 1.5 },
      audio: "smg",
    },
    shotgun: {
      tracer: { color: "#ffb35f", core: "#fff1cf", width: 2.6, glow: 8, trail: 0.3 },
      muzzle: { size: 15, color: "#ff9a3d" },
      shell: { eject: true, rate: 0.45 },
      recoil: { kick: 7, cam: 3.2, bloom: 0.34, shake: 5.5 },
      audio: "shotgun",
    },
    rifle: {
      tracer: { color: "#8fdcff", core: "#eafcff", width: 3, glow: 10, trail: 0.65 },
      muzzle: { size: 12, color: "#bfefff" },
      shell: { eject: true, rate: 1 },
      recoil: { kick: 4.4, cam: 2.0, bloom: 0.17, shake: 3.8 },
      audio: "rifle",
    },
    rocket: {
      tracer: { color: "#ff8a4a", core: "#ffe0b0", width: 4.5, glow: 13, trail: 1.0 },
      muzzle: { size: 17, color: "#ffb15f" },
      shell: { eject: false, rate: 0 },
      recoil: { kick: 8, cam: 4.0, bloom: 0.2, shake: 7 },
      audio: "rocket",
    },
    gatling: {
      tracer: { color: "#ffe08a", core: "#fffdf0", width: 1.8, glow: 5, trail: 0.4 },
      muzzle: { size: 9, color: "#ffd76a" },
      shell: { eject: true, rate: 0.7 },
      recoil: { kick: 1.4, cam: 0.8, bloom: 0.3, shake: 2 },
      audio: "gatling",
    },
    uzi: {
      tracer: { color: "#ffca5f", core: "#fff6d8", width: 1.5, glow: 4, trail: 0.35 },
      muzzle: { size: 8, color: "#ffb347" },
      shell: { eject: true, rate: 0.7 },
      recoil: { kick: 1.0, cam: 0.5, bloom: 0.3, shake: 1.4 },
      audio: "gatling",
    },
    dragon: {
      tracer: { color: "#ff7a1a", core: "#ffe9b0", width: 3, glow: 10, trail: 0.5 },
      muzzle: { size: 16, color: "#ff5f1a" },
      shell: { eject: true, rate: 0.4 },
      recoil: { kick: 7.5, cam: 3.4, bloom: 0.32, shake: 5.5 },
      audio: "shotgun",
    },
    sniper: {
      tracer: { color: "#bffcff", core: "#ffffff", width: 3.4, glow: 12, trail: 0.8 },
      muzzle: { size: 14, color: "#dffaff" },
      shell: { eject: true, rate: 1 },
      recoil: { kick: 9, cam: 4.2, bloom: 0.1, shake: 6 },
      audio: "rifle",
    },
    nuke: {
      tracer: { color: "#ffb15f", core: "#fff2c0", width: 6, glow: 18, trail: 1.2 },
      muzzle: { size: 22, color: "#ffd24a" },
      shell: { eject: false, rate: 0 },
      recoil: { kick: 12, cam: 6, bloom: 0.22, shake: 10 },
      audio: "rocket",
    },
  };

  /* ---------------- 手动武器专属机制 ---------------- */
  const WEAPON_MECHANICS = {
    pistol:  { name: "处决", desc: "对生命低于 60% 的敌人暴击率 +35%" },
    smg:     { name: "热枪", desc: "持续开火射速最高 +60%" },
    shotgun: { name: "贴脸", desc: "近距离伤害最高 +75%" },
    rifle:   { name: "贯穿", desc: "每穿透一个敌人伤害 +12%" },
    rocket:  { name: "焦土", desc: "爆炸后留下燃烧区域" },
    gatling: { name: "风暴", desc: "持续开火射速不断提升" },
    uzi:     { name: "弹幕", desc: "双持弹道倾泻火力" },
    dragon:  { name: "龙息", desc: "烈焰弹丸点燃并击退" },
    sniper:  { name: "必杀", desc: "高暴击 + 深度贯穿" },
    nuke:    { name: "焦土", desc: "爆炸留下巨大燃烧区域" },
  };

  /* ---------------- 副开火 ---------------- */
  const ALT_FIRES = {
    pistol:  { name: "速射三连", cost: 3, cd: 1.2, desc: "快速倾泻三发子弹" },
    smg:     { name: "弹幕倾泻", cost: 7, cd: 2.4, desc: "一次射出七发弹幕" },
    shotgun: { name: "震爆冲击", cost: 2, cd: 3.5, desc: "近身锥形冲击波，强力击退" },
    rifle:   { name: "贯穿重击", cost: 3, cd: 3.2, desc: "发射一枚高伤贯穿弹" },
    rocket:  { name: "追踪飞弹", cost: 2, cd: 4.5, desc: "发射自动追踪目标的飞弹" },
    gatling: { name: "弹幕压制", cost: 10, cd: 2.8, desc: "倾泻十发高速弹幕" },
    uzi:     { name: "火力全开", cost: 12, cd: 3.2, desc: "双持齐射十四发弹幕" },
    dragon:  { name: "龙息爆破", cost: 3, cd: 3.2, desc: "锥形火焰冲击并点燃敌人" },
    sniper:  { name: "致命贯穿", cost: 4, cd: 4.5, desc: "发射超高伤必杀贯穿弹" },
    nuke:    { name: "微型核弹", cost: 3, cd: 6.5, desc: "发射自动追踪的核弹头" },
  };

  /* ---------------- 角色爆发技能 ---------------- */
  const ULTIMATES = {
    survivor:  { name: "生存震荡", desc: "全屏冲击波，重创并击退所有敌人", type: "shockwave" },
    commando:  { name: "弹幕时间", desc: "6 秒内射速 +60%", type: "overdrive" },
    demo:      { name: "集束轰炸", desc: "召唤连环爆炸覆盖周围区域", type: "airstrike" },
    arcanist:  { name: "元素风暴", desc: "对所有敌人施加随机元素并触发反应", type: "elementstorm" },
    juggernaut:{ name: "钢铁壁垒", desc: "6 秒内受到伤害 -70%，近战反伤", type: "bastion" },
  };

  /* ---------------- 武器 ---------------- */
  /* type: aim(手动瞄准, 消耗弹匣) / auto(自动环绕/自动开火) */
  /* level 成长用 levelMul 线性 + (level-1)*levelStep */
  const WEAPONS = [
    /* ---- 手动瞄准 ---- */
    { id: "pistol", name: "手枪", type: "aim", element: null, maxLevel: 5, key: 1,
      desc: "单发精准，可靠起手",
      base: { dmg: 38, fireRate: 0.22, mag: 14, reload: 1.0, spread: 0.045, pellets: 1, speed: 950, pierce: 1 },
      levelStep: { dmg: 0.22, fireRate: -0.06 },
      evolve: { passive: "mag", into: "gatling" } },

    { id: "smg", name: "冲锋枪", type: "aim", element: null, maxLevel: 5, key: 2,
      desc: "高射速泼水，弹幕压制",
      base: { dmg: 24, fireRate: 0.062, mag: 36, reload: 1.4, spread: 0.10, pellets: 1, speed: 900, pierce: 1 },
      levelStep: { dmg: 0.22, fireRate: -0.05 },
      evolve: { passive: "firerate", into: "uzi" } },

    { id: "shotgun", name: "霰弹枪", type: "aim", element: null, maxLevel: 5, key: 3,
      desc: "扇形散射，近身爆发",
      base: { dmg: 17, fireRate: 0.48, mag: 6, reload: 1.8, spread: 0.28, pellets: 6, speed: 880, pierce: 1 },
      levelStep: { dmg: 0.24, fireRate: -0.05 },
      evolve: { passive: "element", into: "dragon" } },

    { id: "rifle", name: "步枪", type: "aim", element: null, maxLevel: 5, key: 4,
      desc: "穿透射击，贯穿群敌",
      base: { dmg: 58, fireRate: 0.36, mag: 10, reload: 1.5, spread: 0.02, pellets: 1, speed: 1100, pierce: 4 },
      levelStep: { dmg: 0.26, fireRate: -0.04 },
      evolve: { passive: "crit", into: "sniper" } },

    { id: "rocket", name: "火箭筒", type: "aim", element: null, maxLevel: 5, key: 5,
      desc: "范围爆炸，清场利器",
      base: { dmg: 110, fireRate: 0.95, mag: 5, reload: 2.2, spread: 0.0, pellets: 1, speed: 620, pierce: 1, aoe: 120 },
      levelStep: { dmg: 0.28, fireRate: -0.05 },
      evolve: { passive: "damage", into: "nuke" } },

    /* ---- 自动环绕 ---- */
    { id: "knife", name: "飞刀环绕", type: "auto", element: null, maxLevel: 5,
      desc: "环绕刀刃，近身切割",
      base: { dmg: 30, interval: 0.7, count: 3, radius: 84, behavior: "orbit" },
      levelStep: { dmg: 0.24, interval: -0.08 },
      evolve: { passive: "speed", into: "chainsaw" } },

    { id: "orb", name: "奥术法球", type: "auto", element: "electric", maxLevel: 5, unlock: 600,
      desc: "环绕能量球，附带触电",
      base: { dmg: 22, interval: 0.6, count: 3, radius: 96, behavior: "orbit", status: 0.3 },
      levelStep: { dmg: 0.24, interval: -0.07 },
      evolve: { passive: "cooldown", into: "tesla" } },

    { id: "aura", name: "圣光光环", type: "auto", element: null, maxLevel: 5, unlock: 700,
      desc: "持续灼伤周围敌人",
      base: { dmg: 14, interval: 0.35, radius: 78, behavior: "aura" },
      levelStep: { dmg: 0.26, interval: -0.06 },
      evolve: { passive: "health", into: "deathaura" } },

    { id: "bolt", name: "天雷", type: "auto", element: "electric", maxLevel: 5, unlock: 900,
      desc: "随机落雷轰击敌人",
      base: { dmg: 55, interval: 1.2, count: 1, radius: 45, behavior: "bolt", status: 0.5 },
      levelStep: { dmg: 0.26, interval: -0.07 },
      evolve: { passive: "element", into: "thor" } },

    { id: "flame", name: "喷火器", type: "auto", element: "fire", maxLevel: 5, unlock: 800,
      desc: "朝最近敌人喷射火焰",
      base: { dmg: 14, interval: 0.1, range: 180, behavior: "flame", status: 0.4 },
      levelStep: { dmg: 0.24, interval: -0.05 },
      evolve: { passive: "damage", into: "hellfire" } },

    { id: "frost", name: "寒冰新星", type: "auto", element: "ice", maxLevel: 5, unlock: 700,
      desc: "周期冰环，减速冻结",
      base: { dmg: 20, interval: 1.8, radius: 135, behavior: "nova", status: 0.65 },
      levelStep: { dmg: 0.24, interval: -0.08 },
      evolve: { passive: "cooldown", into: "absolutezero" } },

    { id: "toxic", name: "剧毒云雾", type: "auto", element: "poison", maxLevel: 5, unlock: 900,
      desc: "毒云环绕，持续叠毒",
      base: { dmg: 12, interval: 0.45, radius: 92, behavior: "aura", status: 0.45 },
      levelStep: { dmg: 0.24, interval: -0.06 },
      evolve: { passive: "element", into: "plague" } },

    { id: "drone", name: "无人机", type: "auto", element: null, maxLevel: 5, unlock: 700,
      desc: "环绕无人机自动开火",
      base: { dmg: 16, interval: 0.6, count: 1, radius: 110, behavior: "drone" },
      levelStep: { dmg: 0.24, interval: -0.06 },
      evolve: { passive: "cooldown", into: "droneswarm" } },

    { id: "mine", name: "地雷", type: "auto", element: null, maxLevel: 5, unlock: 800,
      desc: "沿途布设爆炸地雷",
      base: { dmg: 70, interval: 2.0, aoe: 90, behavior: "mine" },
      levelStep: { dmg: 0.26, interval: -0.06 },
      evolve: { passive: "damage", into: "clustermine" } },

    { id: "laser", name: "激光", type: "auto", element: null, maxLevel: 5, unlock: 900,
      desc: "旋转激光切割群敌",
      base: { dmg: 26, interval: 0.5, count: 2, range: 170, behavior: "laser" },
      levelStep: { dmg: 0.26, interval: -0.06 },
      evolve: { passive: "crit", into: "deathray" } },
  ];

  /* ---------------- 进化超武 ---------------- */
  const EVOLVED = {
    gatling:      { name: "加特林", desc: "超高速连射，弹幕风暴", from: "pistol",
      base: { dmg: 34, fireRate: 0.04, mag: 240, reload: 1.6, spread: 0.10, pellets: 1, speed: 1000, pierce: 1 } },
    uzi:          { name: "双持乌兹", desc: "双倍弹道，倾泻火力", from: "smg",
      base: { dmg: 24, fireRate: 0.035, mag: 140, reload: 1.6, spread: 0.14, pellets: 2, speed: 950, pierce: 1 } },
    dragon:       { name: "龙息喷", desc: "烈焰霰弹，点燃一切", from: "shotgun", element: "fire",
      base: { dmg: 24, fireRate: 0.45, mag: 10, reload: 1.7, spread: 0.34, pellets: 9, speed: 900, pierce: 2, status: 0.55 } },
    sniper:       { name: "狙击枪", desc: "贯穿暴击，一击必杀", from: "rifle",
      base: { dmg: 230, fireRate: 0.62, mag: 8, reload: 1.6, spread: 0.0, pellets: 1, speed: 1600, pierce: 99, crit: 0.6 } },
    nuke:         { name: "核弹", desc: "毁灭性大范围爆炸", from: "rocket",
      base: { dmg: 340, fireRate: 1.1, mag: 4, reload: 2.4, spread: 0.0, pellets: 1, speed: 560, pierce: 1, aoe: 240 } },
    chainsaw:     { name: "电锯环绕", desc: "更快的旋转利刃", from: "knife",
      base: { dmg: 62, interval: 0.45, count: 5, radius: 104, behavior: "orbit" } },
    tesla:        { name: "特斯拉球", desc: "链式闪电，跳电清场", from: "orb", element: "electric",
      base: { dmg: 48, interval: 0.5, count: 4, radius: 108, behavior: "orbit", status: 0.55, chain: 4 } },
    deathaura:    { name: "死亡光环", desc: "巨大光环并吸取生命", from: "aura",
      base: { dmg: 38, interval: 0.26, radius: 126, behavior: "aura", leech: 0.02 } },
    thor:         { name: "雷神之怒", desc: "天雷如雨，链式轰击", from: "bolt", element: "electric",
      base: { dmg: 120, interval: 0.6, count: 3, radius: 65, behavior: "bolt", status: 0.75, chain: 5 } },
    hellfire:     { name: "地狱火", desc: "更远的灼烧火柱", from: "flame", element: "fire",
      base: { dmg: 32, interval: 0.08, range: 240, behavior: "flame", status: 0.65 } },
    absolutezero: { name: "绝对零度", desc: "冰环冻结大范围敌人", from: "frost", element: "ice",
      base: { dmg: 50, interval: 1.1, radius: 200, behavior: "nova", status: 1.0 } },
    plague:       { name: "瘟疫", desc: "剧毒云雾，疯狂叠毒", from: "toxic", element: "poison",
      base: { dmg: 24, interval: 0.3, radius: 128, behavior: "aura", status: 0.75 } },
    droneswarm:   { name: "无人机群", desc: "三架无人机倾泻火力", from: "drone",
      base: { dmg: 24, interval: 0.4, count: 3, radius: 116, behavior: "drone" } },
    clustermine:  { name: "集束雷", desc: "更大范围的连环爆炸", from: "mine",
      base: { dmg: 130, interval: 1.5, aoe: 135, behavior: "mine" } },
    deathray:     { name: "死亡射线", desc: "更多更强的旋转激光", from: "laser",
      base: { dmg: 55, interval: 0.4, count: 3, range: 230, behavior: "laser" } },
  };

  /* ---------------- 被动 ---------------- */
  const PASSIVES = [
    { id: "damage",   name: "力量增幅", desc: "所有伤害 +15%", max: 5 },
    { id: "firerate", name: "急速射击", desc: "射速 +12%", max: 5 },
    { id: "mag",      name: "扩容弹匣", desc: "弹匣 +20%，换弹 -8%", max: 5 },
    { id: "speed",    name: "疾跑",     desc: "移动速度 +8%", max: 5 },
    { id: "health",   name: "强健体魄", desc: "最大生命 +20 并回复 20", max: 5 },
    { id: "lifesteal",name: "嗜血",     desc: "击杀恢复 +3 HP", max: 3 },
    { id: "crit",     name: "弱点打击", desc: "暴击率 +10%", max: 5 },
    { id: "cooldown", name: "迅捷冷却", desc: "自动武器冷却 -10%", max: 5 },
    { id: "element",  name: "元素增幅", desc: "元素伤害/概率 +20%", max: 5 },
    { id: "magnet",   name: "磁力吸引", desc: "拾取范围 +25%", max: 3 },
    { id: "armor",    name: "护甲",     desc: "受到伤害 -10%", max: 5 },
    { id: "revive",   name: "复活之心", desc: "阵亡时以半血复活一次", max: 1 },
    { id: "multishot",name: "多重射击", desc: "手动武器弹丸 +1", max: 2 },
    { id: "pierce",   name: "穿透弹",   desc: "子弹穿透 +1", max: 2 },
    { id: "thorns",   name: "荆棘之甲", desc: "触碰你的敌人持续受到伤害", max: 3 },
    { id: "boom",     name: "尸体爆炸", desc: "击杀时引爆尸体，造成范围伤害", max: 3 },
    { id: "missile",  name: "追击飞弹", desc: "击杀时有概率发射追踪飞弹", max: 3 },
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
    ELEMENTS, REACTIONS, WEAPONS, EVOLVED, PASSIVES, CHARACTERS, ENEMIES, ELITES, BOSSES, MAPS, TALENTS, ACHIEVEMENTS, DIFFS,
    GUN_FEEL, WEAPON_MECHANICS, ALT_FIRES, ULTIMATES,
    byId: (list) => {
      const m = {};
      for (const x of list) m[x.id] = x;
      return m;
    },
  };
})();
