// =============================================================================
// main.js — boots Solis Bay and runs the game loop.
//
// Module map
//   World.js            city, sky, water, weather, sunset-to-night cycle, colliders
//   Characters.js       procedural people (rigs, outfits, poses, guns)
//   PlayerController.js Mateo: on-foot movement, health/armour, enter/exit cars
//   WeaponSystem.js     guns, aiming, recoil, hitscan, pipe bombs
//   NPCManager.js       pedestrians, gang gunmen, cops on foot, story contacts
//   VehiclePhysics.js   arcade car physics, car models, car-vs-car impulses
//   CameraRig.js        orbit / aim / chase camera with speed-based FOV
//   TrafficSpawner.js   civilians, parked cars, police AI, heli + boat
//   WantedManager.js    crimes → heat → stars, line of sight, cooldown, busted
//   Items.js            pickups, shops, businesses ("fronts"), named places
//   StoryMode.js        the 9-mission campaign (pays out at every step)
//   Activities.js       side jobs: taxi fares, street time trial, vigilante
//   Interiors.js        enterable rooms: safehouse, bodega, gun shop, club
//   Voice.js            Web Speech dialogue + subtitles
//   RadioSystem.js      synthesized radio stations + sound effects
//   PhotoMode.js        golden-hour Ocean Drive key-art framing
//   Hud.js / Effects.js / Input.js  presentation and plumbing
//
// Mission scripts can also listen to `game.on(type, fn)`: crime,
// enterVehicle, exitVehicle, stars, busted, wasted, evaded.
// =============================================================================
import { TouchControls, IS_TOUCH, enterFullscreen, mobileStartTip } from './Touch.js';
import { PerfLOD } from './Perf.js';
import { CityLife } from './CityLife.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { World, CITY } from './World.js';
import { Input } from './Input.js';
import { CameraRig } from './CameraRig.js';
import { PlayerController } from './PlayerController.js';
import { resolveVehicleCollisions, beamMat, headGlowMat } from './VehiclePhysics.js';
import { TrafficSpawner } from './TrafficSpawner.js';
import { WantedManager } from './WantedManager.js';
import { AudioEngine, RadioSystem, SoundFX } from './RadioSystem.js';
import { Effects } from './Effects.js';
import { Hud, rankOf } from './Hud.js';
import { PhotoMode } from './PhotoMode.js';
import { Voice, LINES } from './Voice.js';
import { WeaponSystem, WEAPONS } from './WeaponSystem.js';
import { NPCManager } from './NPCManager.js';
import { ItemManager, LOC, FRONTS, SHOPS } from './Items.js';
import { StoryMode, MISSIONS } from './StoryMode.js';
import { Activities, JOBS } from './Activities.js';
import { Interiors } from './Interiors.js';
import { OUTFITS_SHOP, CAR_LIST } from './Items.js';
import { lerpAngle } from './CameraRig.js';

const $ = (id) => document.getElementById(id);

// Final grade: filmic warmth + vignette always; VHS (scanlines, chroma bleed,
// tracking wobble, grain) for cutscenes or by choice; red edges when hurt;
// desaturation when wasted; a cool tint during adrenaline slow motion.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmount: { value: 0 }, uHurt: { value: 0 }, uGray: { value: 0 }, uSlow: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uAmount, uHurt, uGray, uSlow; uniform vec2 uRes; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      float band = smoothstep(0.0, 0.02, abs(fract(uv.y*0.6 - uTime*0.07) - 0.5) - 0.47);
      uv.x += band * 0.006 * uAmount * sin(uTime*40.0 + uv.y*200.0);
      vec2 dc = vUv - 0.5;
      float ca = 0.0014 * uAmount + 0.0025 * uSlow * dot(dc,dc) * 4.0;
      vec3 col = vec3(texture2D(tDiffuse, uv + vec2(ca,0)).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - vec2(ca,0)).b);
      // gentle filmic grade: lift shadows toward indigo, warm highlights
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(col, col * vec3(1.04,1.0,0.95), smoothstep(0.4,1.0,l));
      col += vec3(0.012,0.004,0.03) * (1.0 - l);
      col = mix(vec3(l), col, 1.08);
      // VHS
      col *= 1.0 - uAmount * 0.09 * (0.5 + 0.5*sin(uv.y * uRes.y * 1.5));
      col += (h(uv*uRes + uTime) - 0.5) * (0.025 + 0.06 * uAmount);
      col = mix(col, col * vec3(1.05, 0.98, 1.04), uAmount);
      // slow motion / wasted / hurt
      col = mix(col, vec3(l) * vec3(0.85,0.95,1.15), uSlow * 0.45);
      col = mix(col, vec3(l) * vec3(1.0,0.9,0.9), uGray);
      float v = dot(dc,dc);
      col *= 1.0 - v * (0.55 + 0.6 * uAmount);
      col = mix(col, vec3(0.75,0.02,0.05), uHurt * smoothstep(0.08, 0.32, v) * 0.85);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

const MAPCX = -235, MAPCZ = 155, MAPK = 900 / 1100;
const DISTRICT_LABELS = [['Palmetto Heights', -20, 450], ['Solis Bay Intl', -520, 250], ['Fort Calloway', -540, -232], ['West Solis', -480, 20], ['Ocean Drive', 243, 120], ['Starlight Strip', 165, -40], ['Downtown Solis', 20, 40], ['Pequeña Havana', -170, 0], ['Port Solano', -200, -230], ['Coral Heights', -200, 230], ['Palmwave', 40, 200], ['Harbor Row', 40, -200]];
const CAR_NAMES = { sports: 'Zenith GT', muscle: 'Barracuda 440', sedan: 'Cruiser Deluxe', police: 'SBPD Interceptor', vice: 'Vice Unit', taxi: 'Coral Cab', van: 'Surfline van', pickup: 'Gator pickup', cabrio: 'Riviera convertible', tank: 'M-86 Bulldog tank', plane: 'Skylark 172', heli: 'Kestrel H-2', boat: 'Riptide 38', moto: 'Vortex 750' };
const NULL_INPUT = { down: () => false, hit: () => false, axis: () => 0, rmb: false, fire: false, firePressed: false, wheel: 0, mouseDX: 0, mouseDY: 0 };
const DEFAULTS = { audioV: 2, sens: 1, invertY: false, aimAssist: true, volume: 0.55, music: 0.6, fx: 0.55, voice: true, subtitles: true, quality: 'high', weather: 'auto', vhs: false };

// localStorage can be blocked in sandboxed frames: fall back to memory.
const store = {
  mem: {},
  get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : this.mem[k] ?? null; } catch (e) { return this.mem[k] ?? null; } },
  set(k, v) { this.mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* memory only */ } },
  del(k) { delete this.mem[k]; try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
const SAVE_KEY = 'solisbay.save.v2', SET_KEY = 'solisbay.settings', HINT_KEY = 'solisbay.hints';

// WBAY 1340 talk radio: Vincent Lark reacts to what you've been doing.
const TALK = [
  'You are listening to WBAY, the voice of Solis Bay. I am Vincent Lark, and the city is still a mess.',
  'Caller says the neon on Ocean Drive keeps him up at night. Sir, that is the point of neon.',
  'Reminder, folks. Respray your car, not your conscience.',
  'Tonight\'s forecast. Warm, wet, and morally gray.',
  'The mayor says crime is down. The mayor also says his hair is real.',
  'A word from our sponsor. Starlight Arcade. Insert coin, lose your worries.',
  'Port Solano reports another container went missing. Nobody saw anything. Nobody ever does.',
];

class Game {
  constructor() {
    const canvas = $('game');
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
    const savedSet = store.get(SET_KEY) || {}; if (savedSet.v !== 3) { delete savedSet.quality; savedSet.v = 3; } // v3: everyone starts on High
    this.settings = { ...DEFAULTS, ...savedSet, v: 3 };
    if (this.settings.audioV !== 2) { Object.assign(this.settings, { audioV: 2, volume: 0.55, music: 0.6, fx: 0.55 }); store.set(SET_KEY, this.settings); } // softer mix
    this.hints = store.get(HINT_KEY) || {};
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 4000);
    this.world = new World(this.scene, renderer);
    this.fx = new Effects(this.scene);
    this.input = new Input(canvas);
    if (IS_TOUCH) this.touch = new TouchControls(this.input, this);
    this.resScale = 1; this._perf = { t: 0, n: 0, cool: 4 };
    this.rig = new CameraRig(this.camera, this.world);
    this.hud = new Hud();
    this.audio = new AudioEngine();
    this.voice = new Voice($('subs'));
    this.radio = new RadioSystem(this.audio, { root: $('radio'), name: document.querySelector('#radio .name'), freq: document.querySelector('#radio .freq'), track: document.querySelector('#radio .track') });
    this.radio.voice = this.voice; this.radio.talkLine = () => this._talkLine();
    this.sfx = new SoundFX(this.audio);
    this.spawner = new TrafficSpawner(this.scene, this.world); this.spawner.game = this;
    this.listeners = [];
    this.wanted = new WantedManager(this.world, this.spawner, {
      onStars: (n, label) => {
        this.hud.crime(label); this.sfx.blip(660 + n * 80, 0.12); this.emit('stars', n);
        this.voice.bark('dispatch', LINES.dispatch, 'dispatch', 9);
        this.hint('stars', 'COPS ON YOU. Break line of sight and stay hidden until the bar fills. A respray at Benny\'s drops up to 3 stars.');
      },
      onEvaded: () => { this.hud.toast('You lost them'); this.emit('evaded'); },
      onBusted: () => this.busted(),
      onWitness: (ped) => { if (ped) { this.hud.toast('A witness is calling the cops! Stop them or get out of sight', 2.6); this.voice.bark(Math.random() < 0.5 ? 'ped' : 'pedF', LINES.pedCalling, 'calling', 6); } else this.hud.toast('A driver saw that. They\'re calling it in', 2.2); },
      onReported: (label) => this.hud.crime(`${label} (reported by a witness)`),
    });
    this.player = new PlayerController(this.scene, this.world, this.fx, {
      toast: (m) => this.hud.toast(m, 1.2),
      sfx: (n) => { if (n === 'jump') this.sfx.jump(); else if (n === 'chute') this.sfx.whoosh(); else this.sfx.step(this.player.pos.x > CITY.promenadeEnd ? 'sand' : 'hard'); },
      fallDamage: (d) => { this.damagePlayer(d, null); this.sfx.thud(); this.rig.addShake(0.6); },
      hitByCar: (v) => { this.damagePlayer(Math.min(60, v.speed * 2), v.pos); this.sfx.thud(); },
      onBeginEnter: (v) => { if (v.role === 'civilian' || v.role === 'police') { v.control.throttle = 0; v.control.brake = 1; v.ai = null; } },
      onEnterVehicle: (v) => this.enterVehicle(v),
      onExitVehicle: (v) => { v.role = 'parked'; v.keep = true; this.radio.setInCar(false); this.headlight.intensity = 0; this.sfx.door(); this.sfx.horn(false); this.emit('exitVehicle', v); },
    });
    this.weapons = new WeaponSystem(this);
    this.npcs = new NPCManager(this);
    this.items = new ItemManager(this);
    this.story = new StoryMode(this);
    this.jobs = new Activities(this);
    this.inv = this._freshInv();
    this.interiors = new Interiors(this);
    this.life = new CityLife(this);
    this.perf = new PerfLOD(this);
    this.waypoint = null; this.route = null; this.routeT = 0; this.phoneScreen = 'home';
    this.world.onThunder = () => this.sfx.thunder();
    // police helicopter door gunner + getting shot down
    this.spawner.onHeliFire = (hp) => {
      const P = this.player, tgt = P.vehicle ? P.vehicle.pos : P.pos, py = P.vehicle ? P.vehicle.y + 1 : P.pos.y + 1.2;
      if (this.world.colliders.raycast(hp.x, hp.z, tgt.x, tgt.z) < 0.7 && !P.vehicle?.isAir) return; // you're under cover
      const fast = P.vehicle ? Math.min(0.3, P.vehicle.speed / 120) : P.sprinting ? 0.1 : 0;
      for (let k = 0; k < 3; k++) setTimeout(() => {
        if (P.dead) return; const hit = Math.random() < 0.25 - fast;
        const end = new THREE.Vector3(tgt.x + (hit ? 0 : (Math.random() - 0.5) * 6), hit ? py : 0.1, tgt.z + (hit ? 0 : (Math.random() - 0.5) * 6));
        this.fx.tracer(hp.clone().setY(hp.y - 1), end); this.sfx.gun('smg', 0.45);
        if (hit) { if (P.vehicle) P.vehicle.damage(6); else this.damagePlayer(7, hp); } else this.fx.dust(end.x, 0.1, end.z);
      }, k * 110);
    };
    this.spawner.onHeliSmoke = (hp) => this.fx.damageSmoke(hp.x, hp.y, hp.z, true);
    this.spawner.onHeliDown = (hp) => { this.explode({ x: hp.x, y: 0.5, z: hp.z }, 10, 200, 'heli'); this.hud.toast('Police chopper down!', 2.5); this.addRep(3); this.wanted.reportCrime('shootPolice', this.player.pos); };
    // Player headlights: a single spotlight that follows whichever car you drive.
    this.headlight = new THREE.SpotLight(0xfff1d6, 0, 70, 0.5, 0.6, 1.2); this.scene.add(this.headlight, this.headlight.target);
    this._setupPost();
    this._spawnStart();
    this.photo = new PhotoMode(this);
    this.progress = this._freshProgress(); this.mode = 'free';
    this.started = false; this.menu = null; this.clock = new THREE.Clock(); this.acc = 0; this.introT = 0;
    this.slowT = 0; this.hurtT = 0; this.grayT = 0; this.wastedT = 0; this.bustedT = 0; this.pagerQ = []; this.pagerT = 0; this.lastHour = Math.floor(this.world.hour);
    this.input.onLockChange = (locked) => { if (!locked && this.started && !this.menu && !this._ignoreUnlock && !this.photo.active && !$('choice').classList.contains('show')) this.openPause(); this._ignoreUnlock = false; };
    addEventListener('resize', () => this.resize());
    // phones: rotation, the iOS toolbar sliding in/out, and the app going to the background
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 300));
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.started) { this.save(); if (!this.menu && !this.photo?.active && !$('choice').classList.contains('show')) this.openPause(); } this.audio.ctx?.suspend?.(); }
      else this.audio.ctx?.resume?.();
    });
    if (IS_TOUCH) {
      mobileStartTip();
      // press play → go fullscreen where the browser allows it (Android, iPad, desktop)
      $('start').addEventListener('click', (e) => { if (e.target.closest('button') && !e.target.closest('#mobileTip')) enterFullscreen(); }, true);
    }
    this._bindUI();
    this.applySettings();
    this.resize();
  }

  on(type, fn) { this.listeners.push({ type, fn }); }
  emit(type, data) { for (const l of this.listeners) if (l.type === type) l.fn(data); }

  // ---- rendering setup ------------------------------------------------------
  _setupPost() {
    const c = this.composer = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    try { this.gtao = new GTAOPass(this.scene, this.camera, innerWidth, innerHeight); this.gtao.blendIntensity = 0.8; c.addPass(this.gtao); } catch (e) { this.gtao = null; }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.8, 0.55, 0.88); c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); c.addPass(this.grade);
    this.smaa = new SMAAPass(innerWidth, innerHeight); c.addPass(this.smaa);
    // StoryMode and PhotoMode switch the VHS look through this small proxy.
    this.post = { vhs: { enabled: false, uniforms: { uAmount: { value: 0.6 }, uRes: this.grade.uniforms.uRes } } };
  }

  applySettings() {
    const s = this.settings, q = s.quality;
    this.rig.sens = s.sens; this.rig.invertY = s.invertY;
    this.voice.enabled = s.voice; this.voice.subtitles = s.subtitles; if (!s.subtitles) $('subs').classList.remove('show');
    this.audio.setVolumes(s.volume, s.music, s.fx);
    this.voice.volume = Math.min(1, s.volume * 1.25);
    // phones: cap pixel density hard (a 3x screen at full res is 9x the work); auto-res fine-tunes from there
    this.basePR = IS_TOUCH ? (q === 'low' ? 0.85 : q === 'medium' ? Math.min(devicePixelRatio, 1.1) : q === 'high' ? Math.min(devicePixelRatio, 1.3) : Math.min(devicePixelRatio, 1.75))
      : q === 'low' ? Math.min(devicePixelRatio, 1) * 0.8 : q === 'medium' ? Math.min(devicePixelRatio, 1.5) : q === 'high' ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio * 1.25, 2.5);
    this.ladder = 0;
    this.renderer.setPixelRatio(this.basePR * (this.resScale || 1));
    if (this.gtao) this.gtao.enabled = IS_TOUCH ? q === 'ultra' : (q === 'high' || q === 'ultra'); // GTAO is the single most expensive pass
    const sm = q === 'ultra' ? 4096 : q === 'low' || (IS_TOUCH && q === 'medium') ? 1024 : 2048, sh = this.world.sun.shadow;
    if (sh.mapSize.x !== sm) { sh.mapSize.set(sm, sm); sh.map?.dispose(); sh.map = null; }
    this.smaa.enabled = q !== 'low';
    this.world.setWeather(s.weather === 'auto' ? null : s.weather);
    if (!document.body.classList.contains('cinema') && !this.photo?.active) this.post.vhs.enabled = s.vhs;
    this.resize();
  }
  saveSettings() { store.set(SET_KEY, this.settings); this.resScale = 1; this.applySettings(); }

  // ---- progress + saving ----------------------------------------------------
  _freshProgress() { return { cash: 200, rep: 0, done: new Set(), unlocked: new Set(), fronts: new Set(), tapes: new Set(), flags: {}, cars: [] }; }
  _freshInv() { return { medkit: 1, vest: 0, kevlar: 0, plate: 0, outfits: ['suit'], outfit: 'suit' }; }
  save() {
    if (this.mode !== 'story') return;
    const p = this.progress, P = this.player;
    store.set(SAVE_KEY, {
      cash: p.cash, rep: p.rep, done: [...p.done], unlocked: [...p.unlocked], fronts: [...p.fronts], tapes: [...p.tapes], flags: p.flags,
      inv: this.inv, cars: p.cars, weapons: this.weapons.serialize(), armor: P.armor, armorName: P.armorName, armorMul: P.armorMul, maxHealth: P.maxHealth, adrenaline: P.adrenaline, hour: this.world.hour,
    });
  }
  load() {
    const d = store.get(SAVE_KEY); if (!d) return false;
    this.progress = { cash: d.cash, rep: d.rep, done: new Set(d.done), unlocked: new Set(d.unlocked), fronts: new Set(d.fronts), tapes: new Set(d.tapes), flags: d.flags || {}, cars: d.cars || [] };
    if (d.inv) { this.inv = { ...this._freshInv(), ...d.inv }; if (this.inv.outfit !== 'suit') this.setOutfit(this.inv.outfit); }
    this.progress.cars.forEach((c, i) => this._spawnOwned(c, i));
    this.weapons.load(d.weapons); const P = this.player;
    P.maxHealth = d.maxHealth || 100; P.health = P.maxHealth; P.armor = d.armor || 0; P.armorName = d.armorName || ''; P.armorMul = d.armorMul || 1; P.adrenaline = d.adrenaline || 0;
    if (d.hour !== undefined) this.world.setHour(d.hour);
    return true;
  }
  get hasSave() { return !!store.get(SAVE_KEY); }

  addCash(n, quiet) { this.progress.cash = Math.max(0, this.progress.cash + n); if (!quiet && n > 0) this.sfx.cash(); }
  addRep(n) {
    const before = rankOf(this.progress.rep); this.progress.rep += n; const after = rankOf(this.progress.rep);
    if (after !== before) { this.hud.toast(`Rank up: ${after}`, 3); this.sfx.passed(); }
  }

  // ---- start / modes --------------------------------------------------------
  _spawnStart() {
    const S = this.spawner, X = CITY.oceanDriveX;
    this.heroCar = S.spawnParked(X + 6.2, 26, Math.PI, 'sports', '#f7f5ef', '#ff4f9a'); this.heroCar.keep = true; this.heroCar.name = 'Zenith GT'; this.heroCar.baseColor = '#f7f5ef';
    const m = S.spawnParked(X + 6.2, 52, Math.PI, 'muscle', '#c0262d', '#111'); m.keep = true; m.name = 'Barracuda 440'; m.baseColor = '#c0262d';
    const w = S.spawnParked(X - 6.2, -30, 0, 'sports', '#ff7eb6', '#2ff3ff'); w.keep = true; w.name = 'Zenith GT'; w.baseColor = '#ff7eb6';
    const t = S.spawnParked(X - 6.2, -60, 0, 'sedan', '#2f9fa6'); t.keep = true; t.name = 'Cruiser Deluxe'; t.baseColor = '#2f9fa6';
    // airport + army base
    for (const [x, c, st] of [[-500, '#f4f1ea', '#ff2f8f'], [-460, '#2fb6c9', '#ffffff'], [-540, '#ffd36b', '#c0262d']]) { const p = S.spawnPlane(x, 200, Math.PI / 2, c, st); p.name = 'Skylark 172'; }
    for (const x of [-560, -520, -480]) { const tk = S.spawnParked(x, -232, Math.PI, 'tank', '#556b3a'); tk.keep = true; tk.name = 'M-86 Bulldog tank'; }
    // helicopters: army pad, airport, beach tours pad; speedboats at the marina + beach
    S.spawnHeli(-420, -250, Math.PI / 2, '#4b5a35', '#2b2b26').name = 'Army Kestrel';
    S.spawnHeli(-395, 214, Math.PI / 2, '#f4f1ea', '#2fb6c9').name = 'Kestrel H-2';
    S.spawnHeli(265, -190, -Math.PI / 2, '#ff7eb6', '#ffffff').name = 'Solis Air Tours';
    for (const [z, c, st] of [[214, '#f7f5ef', '#ff2f8f'], [246, '#1c1c22', '#2ff3ff'], [-62, '#ffd36b', '#2fb6c9']]) S.spawnBoat(283, z, Math.PI / 2, c, st).name = 'Riptide 38';
    for (const [z, c] of [[100, '#ff2f8f'], [104, '#2ff3ff'], [-90, '#ffd36b']]) { const m2 = S.spawnParked(X + 6.6, z, Math.PI, 'moto', c, '#ffffff'); m2.keep = true; m2.name = 'Vortex 750'; m2.baseColor = c; }
    const cb = S.spawnParked(X + 6.2, 80, Math.PI, 'cabrio', '#9fe3d6'); cb.keep = true; cb.name = 'Riviera convertible'; cb.baseColor = '#9fe3d6';
    this.player.teleport(X + 9.8, 23.5, -Math.PI / 2 - 0.4);
    this.rig.yaw = -Math.PI / 2 - 0.35; this.rig.snap = true;
  }

  start(mode = 'story', fresh = true) {
    if (this.started) return; this.started = true; this.mode = mode;
    this.audio.init(); this.radio.start(); this.sfx.start(); this.applySettings();
    if (mode === 'story') {
      if (fresh) { store.del(SAVE_KEY); this.progress = this._freshProgress(); }
      else if (this.load()) {
        const m = this.story.next; const p = m ? (m.giver === 'benny' ? LOC.bennyPed : m.start) : null;
        if (p) { this.player.teleport(p.x + 3, p.z - 3, 0); this.rig.snap = true; }
        this.hud.toast(m ? `Welcome back. Next: ${m.title}` : 'Welcome back, Kingpin.', 3);
      }
    } else {
      this.progress = this._freshProgress(); this.progress.cash = 5000;
      for (const m of MISSIONS) this.progress.unlocked.add(m.id);
      this.weapons.give('smg', 120); this.weapons.select('pistol'); this.weapons.grenades = 3; this.player.addArmor(50, 'Light vest');
      this.hud.toast('Free roam: everything unlocked. Ocean Drive is yours.', 3.5);
    }
    this.items.placeTapes(this.progress.tapes);
    this._placeShops(); this._refreshFronts();
    if (mode === 'story') this.story.refresh();
    this.post.vhs.enabled = this.settings.vhs; this.rig.snap = true;
    document.body.classList.add('playing');
    if (!IS_TOUCH) this.input.requestLock();
    this._dailyBonus();
    if (IS_TOUCH) this.hint('touch', 'PAGER: Left thumb moves (push to the edge to sprint), right thumb looks. Tap the yellow prompt or USE to interact. Tap the minimap for GPS.');
    this.hint('start', mode === 'story'
      ? (IS_TOUCH ? 'PAGER: Pink markers start missions. MAP sets GPS, PHONE has jobs, contacts and cabs. Controls change when you get in a car.' : 'PAGER: Pink markers start missions (E). M opens the map (click for GPS). C is your phone: jobs, contacts, cabs.')
      : 'PAGER: Shops: Armería Ocho (guns), Bodega Reyes (health, armour), Benny\'s (drive in). Green $ markers are businesses for sale.');
  }

  // Shops: walk (or drive, for the garage) into the ring and press E.
  _placeShops() {
    const I = this.items;
    I.marker('shop_threads', LOC.threads.x, LOC.threads.z, '#c77dff', 'Threads on Ocean', { icon: 'T' });
    I.marker('shop_dealer', LOC.dealer.x, LOC.dealer.z, '#57c7ff', 'Coastline Motors', { icon: 'C' });
    this.interiors.placeDoors();
    I.marker('shop_garage', LOC.garage.x, LOC.garage.z, '#4da3ff', "Benny's Garage", { icon: 'W', drive: true, r: 4 });
  }
  // ---- inventory, outfits, owned vehicles --------------------------------------
  setOutfit(id) { const o = OUTFITS_SHOP[id]; if (!o) return; this.inv.outfit = id; this.player.setOutfit(o.o); this.hud.toast(`Wearing: ${o.name}`, 1.5); this.sfx.door(); }
  buyCar(id) {
    const c = CAR_LIST()[id]; this.progress.cars.push({ id, kind: c.kind, color: c.color, stripe: c.stripe || null });
    const v = this._spawnOwned(this.progress.cars[this.progress.cars.length - 1], this.progress.cars.length - 1, true);
    this.waypoint = { x: v.pos.x, z: v.pos.z }; this.routeT = 0;
    this.hud.toast(c.kind === 'plane' ? 'Your plane is waiting at Solis Bay International (GPS set)' : c.kind === 'heli' ? 'Your helicopter is on the beach helipad (GPS set)' : c.kind === 'boat' ? 'Your speedboat is moored at Sunset Marina (GPS set)' : 'Your new ride is parked outside (GPS set)', 3);
  }
  _spawnOwned(c, i, fresh) {
    const S = this.spawner, name = CAR_LIST()[c.id]?.name;
    let v;
    if (c.kind === 'plane') v = S.spawnPlane(-420 - (i % 3) * 30, 222, Math.PI / 2, c.color, c.stripe);
    else if (c.kind === 'heli') v = S.spawnHeli(265, -215 - (i % 2) * 16, -Math.PI / 2, c.color, c.stripe);
    else if (c.kind === 'boat') v = S.spawnBoat(283, 222 - (i % 3) * 8, Math.PI / 2, c.color, c.stripe);
    else if (fresh) v = S.spawnParked(LOC.dealer.x - 3.4, LOC.dealer.z + 8 + (i % 4) * 7, 0, c.kind, c.color, c.stripe);
    else v = S.spawnParked(233.8, 70 + (i % 6) * 7.5, 0, c.kind, c.color, c.stripe);
    v.keep = true; v.playerOwned = true; v.name = name; v.baseColor = c.color; return v;
  }
  useItem(k) {
    const P = this.player, inv = this.inv;
    if (k === 'medkit') { if (!inv.medkit) return this.hud.toast('No medkits. Bodega Reyes sells them', 1.6); if (P.health >= P.maxHealth) return this.hud.toast('Already at full health', 1.2); inv.medkit--; P.health = P.maxHealth; this.sfx.pickup('health'); this.hud.toast('Medkit used', 1.2); }
    else { const A = { vest: [50, 'Light vest', 1], kevlar: [100, 'Kevlar', 1], plate: [150, 'Tactical plate', 0.75] }[k]; if (!inv[k]) return; if (P.armor >= 150) return this.hud.toast('Armour is already full', 1.2); inv[k]--; P.addArmor(A[0], A[1], A[2]); this.sfx.pickup('armor'); this.hud.toast(`Wearing ${A[1]}`, 1.2); }
    if (this.menu === 'inv') this._renderInv();
  }
  openInventory(tab = 'all') {
    this.menu = 'inv'; this.invTab = tab; $('inv').classList.add('show'); this._renderInv(); this.sfx.click(800, 0.04);
    this._ignoreUnlock = true; document.exitPointerLock?.(); if (!this.input.locked) this._ignoreUnlock = false;
  }
  _renderInv() {
    const L = $('invList'), P = this.player, W = this.weapons, inv = this.inv; L.innerHTML = '';
    const head = (t) => { const h = document.createElement('h3'); h.textContent = t; L.appendChild(h); };
    const row = (label, info, btn, fn, dis) => { const r = document.createElement('div'); r.className = 'row'; const l = document.createElement('div'); l.className = 'l'; l.textContent = label; const p = document.createElement('div'); p.className = 'p'; p.textContent = info; r.append(l, p); if (btn) { const b = document.createElement('button'); b.textContent = btn; b.disabled = !!dis; b.addEventListener('click', () => { fn(); this._renderInv(); }); r.appendChild(b); } L.appendChild(r); };
    $('invSub').textContent = `Health ${Math.round(P.health)}/${P.maxHealth} · Armour ${Math.round(P.armor)}${P.armorName ? ' (' + P.armorName + ')' : ''} · $${this.progress.cash.toLocaleString()}`;
    if (this.invTab !== 'outfits') {
      head('Weapons');
      for (const id of Object.keys(W.inv)) { const a = W.inv[id]; row(WEAPONS[id].name, `${a.mag} / ${a.reserve}`, id === W.current ? 'Equipped' : 'Equip', () => W.select(id), id === W.current); }
      row('Pipe bombs (G to throw)', `×${W.grenades}`);
      head('Health and armour');
      row('Medkit (H)', `×${inv.medkit}`, 'Use', () => this.useItem('medkit'), !inv.medkit);
      row('Light vest (+50)', `×${inv.vest}`, 'Wear', () => this.useItem('vest'), !inv.vest);
      row('Kevlar (+100)', `×${inv.kevlar}`, 'Wear', () => this.useItem('kevlar'), !inv.kevlar);
      row('Tactical plate (+150, -25% damage)', `×${inv.plate}`, 'Wear', () => this.useItem('plate'), !inv.plate);
      row('Adrenaline (X)', `×${P.adrenaline}`);
    }
    head('Outfits');
    for (const id of inv.outfits) row(OUTFITS_SHOP[id].name, '', id === inv.outfit ? 'Wearing' : 'Wear', () => this.setOutfit(id), id === inv.outfit);
    if (this.invTab !== 'outfits' && this.progress.cars.length) { head('Vehicles'); for (const c of this.progress.cars) row(CAR_LIST()[c.id]?.name || c.kind, CAR_LIST()[c.id]?.type || ''); }
  }
  onProgress() { this._refreshFronts(); this.interiors.placeDoors(); }
  frontAvailable(id) { const f = FRONTS[id]; return !this.progress.fronts.has(id) && (this.mode === 'free' || this.progress.unlocked.has(f.unlock)); }
  _refreshFronts() {
    for (const id in FRONTS) {
      const f = FRONTS[id], l = this._frontLoc(id);
      if (this.frontAvailable(id)) { if (!this.items.markers.find(m => m.id === 'front_' + id)) { this.items.marker('front_' + id, l.x, l.z, '#57e08a', f.name, { icon: '$', any: true }); if (this.mode === 'story') this.hint('front', 'PAGER: A business is for sale. Green $ markers. Owned businesses pay you every game hour.'); } }
      else this.items.removeMarker('front_' + id);
    }
  }
  _frontLoc(id) { const lm = this.world.landmarks || {}; return id === 'arcade' && lm.STARLIGHT ? lm.STARLIGHT : id === 'club' && lm.PRISMA ? lm.PRISMA : LOC[FRONTS[id].loc]; }
  buyFront(id) {
    const f = FRONTS[id]; if (!this.frontAvailable(id)) return;
    if (this.progress.cash < f.price) { this.hud.toast(`You need $${f.price.toLocaleString()}`, 1.6); this.sfx.click(300, 0.05); return; }
    this.addCash(-f.price); this.progress.fronts.add(id); this.sfx.passed();
    this.hud.toast(`You own ${f.name}. +$${f.income}/hour`, 3); this.addRep(3); this.onProgress(); this.save();
  }
  _payFronts() {
    let total = 0; for (const id of this.progress.fronts) total += FRONTS[id].income;
    if (!total) return; this.addCash(total, true); this.queuePager(`BUSINESS: +$${total.toLocaleString()} from ${this.progress.fronts.size} front${this.progress.fronts.size > 1 ? 's' : ''}`);
  }

  // Pager: queued messages (tutorial hints, income).
  queuePager(text) { this.pagerQ.push(text); }
  hint(key, text) { if (this.hints[key]) return; this.hints[key] = 1; store.set(HINT_KEY, this.hints); this.queuePager(text); }

  // ---- UI: pause, settings, shop ----------------------------------------------
  _bindUI() {
    const s = this.settings;
    const bind = (id, key, kind) => {
      const el = $(id); if (kind === 'check') el.checked = !!s[key]; else el.value = s[key];
      el.addEventListener(kind === 'select' || kind === 'check' ? 'change' : 'input', () => { s[key] = kind === 'check' ? el.checked : kind === 'range' ? +el.value : el.value; this.saveSettings(); if (key === 'volume') this.sfx.click(1000, 0.04); });
    };
    bind('setSens', 'sens', 'range'); bind('setInvert', 'invertY', 'check'); bind('setAssist', 'aimAssist', 'check');
    bind('setVol', 'volume', 'range'); bind('setMusic', 'music', 'range'); bind('setFx', 'fx', 'range'); bind('setVoice', 'voice', 'check'); bind('setSubs', 'subtitles', 'check');
    bind('setQuality', 'quality', 'select'); bind('setWeather', 'weather', 'select'); bind('setVhs', 'vhs', 'check');
    if (this.touch) { const set = document.querySelector('#pause .set'); set.insertAdjacentHTML('beforeend', this.touch.settingsHTML()); this.touch.bindSettings(); const ls = document.querySelector('label[for=setSens]'); if (ls) ls.textContent = 'Camera sensitivity'; }
    $('resume').addEventListener('click', () => this.closePanels());
    $('toTitle').addEventListener('click', () => { this.save(); location.reload(); });
    $('shopClose').addEventListener('click', () => this.closePanels());
    $('invClose').addEventListener('click', () => this.closePanels());
    const mc = $('mapcanvas');
    mc.addEventListener('mousedown', (e) => {
      const r = mc.getBoundingClientRect(), cx = (e.clientX - r.left) / r.width * 900, cy = (e.clientY - r.top) / r.height * 900;
      if (e.button === 2) { this.waypoint = null; this.route = null; this.sfx.click(500, 0.05); }
      else { this.waypoint = { x: MAPCX + (450 - cx) / MAPK, z: MAPCZ + (450 - cy) / MAPK }; this.routeT = 0; this.sfx.chime(660, 0, 0.04, 0.3); }
      this._drawFullMap();
    });
    mc.addEventListener('contextmenu', (e) => e.preventDefault());
    // one-tap GPS destinations
    document.querySelectorAll('#mapchips button').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.go;
      if (k === 'close') return this.closePanels();
      if (k === 'clear') { this.waypoint = null; this.route = null; this._drawFullMap(); return; }
      const m = k === 'mission' ? this.items.markers.find(x => x.id === 'mission' || x.id === 'obj') : null;
      const t = m ? { x: m.x, z: m.z } : LOC[k];
      if (!t) return this.hud.toast(k === 'mission' ? 'No mission waiting right now' : 'Not on the map yet', 1.6);
      this.waypoint = { x: t.x, z: t.z }; this.routeT = 0; this.sfx.chime(660, 0, 0.04, 0.3); this.closePanels(); this.hud.toast(`GPS set: ${t.name || b.textContent}`, 1.6);
    }));
  }
  openPause() {
    if (this.menu) return; this.menu = 'pause'; this.voice.stop(); this.sfx.horn(false);
    const p = this.progress, done = p.done.size;
    $('pauseSub').textContent = this.mode === 'story'
      ? `Story ${done}/${MISSIONS.length} missions · ${rankOf(p.rep)} · Businesses ${p.fronts.size}/5 · Cassettes ${p.tapes.size}/12`
      : `Free roam · ${rankOf(p.rep)} · Businesses ${p.fronts.size}/5 · Cassettes ${p.tapes.size}/12`;
    $('pause').classList.add('show'); this._ignoreUnlock = true; document.exitPointerLock?.(); if (!this.input.locked) this._ignoreUnlock = false;
    $('resume').focus();
  }
  openShop(id) {
    const shop = SHOPS[id], v = this.player.vehicle; if (!shop) return;
    if (shop.vehicle && !v) { this.hud.toast('Drive a car in for service', 1.5); return; }
    this.menu = 'shop'; this.shopId = id; this.sfx.door();
    $('shopTitle').textContent = shop.title;
    $('shopSub').textContent = shop.vehicle ? `Working on your ${v.name || CAR_NAMES[v.kind] || 'car'}. Stars: ${this.wanted.stars}` : 'Click an item to buy it.';
    this._renderShop();
    $('shop').classList.add('show'); this._ignoreUnlock = true; document.exitPointerLock?.(); if (!this.input.locked) this._ignoreUnlock = false;
  }
  _renderShop() {
    const shop = SHOPS[this.shopId], v = this.player.vehicle, list = $('shopList'); list.innerHTML = '';
    const cash = document.createElement('div'); cash.className = 'sub'; cash.textContent = `Cash: $${this.progress.cash.toLocaleString()}`; list.appendChild(cash);
    for (const it of shop.items) {
      const row = document.createElement('div'); row.className = 'row';
      const locked = it.need && !this.progress.unlocked.has(it.need), owned = it.owned?.(this, v), reqOk = it.req ? it.req(this, v) : true;
      const l = document.createElement('div'); l.className = 'l';
      l.textContent = locked ? `${it.label} (unlocks after "${MISSIONS.find(m => m.id === it.need)?.title}")` : it.label;
      const p = document.createElement('div'); p.className = 'p'; p.textContent = `$${it.price.toLocaleString()}`;
      const b = document.createElement('button'); b.textContent = owned ? 'Owned' : 'Buy';
      b.disabled = locked || owned || !reqOk || this.progress.cash < it.price;
      if (locked) row.classList.add('locked');
      b.addEventListener('click', () => {
        if (this.progress.cash < it.price) return;
        this.addCash(-it.price); it.buy(this, v); this.sfx.cash(); this.hud.toast(`Bought: ${it.label}`, 1.4); this.save(); this._renderShop();
        if (this.shopId === 'garage') $('shopSub').textContent = `Working on your ${v.name || CAR_NAMES[v.kind] || 'car'}. Stars: ${this.wanted.stars}`;
      });
      row.append(l, p, b); list.appendChild(row);
    }
  }
  closePanels() {
    $('pause').classList.remove('show'); $('shop').classList.remove('show'); $('mapview').classList.remove('show'); $('phone').classList.remove('show'); $('inv').classList.remove('show'); this.menu = null; this.clock.getDelta();
    this.input.requestLock(); $('game').focus();
  }

  // ---- full map + GPS -------------------------------------------------------------
  openMap() {
    this.menu = 'map'; $('mapview').classList.add('show'); this._drawFullMap(); this.sfx.click(700, 0.05);
    this._ignoreUnlock = true; document.exitPointerLock?.(); if (!this.input.locked) this._ignoreUnlock = false;
  }
  _drawFullMap() {
    const c = $('mapcanvas'), g = c.getContext('2d'), P = this.player, focus = P.vehicle ? P.vehicle.pos : P.pos;
    const k = MAPK, M = (x, z) => [450 - (x - MAPCX) * k, 450 - (z - MAPCZ) * k]; // same orientation as the minimap's default (+z up)
    g.save(); g.fillStyle = '#1b6f8a'; g.fillRect(0, 0, 900, 900); g.translate(450, 450); g.rotate(Math.PI);
    g.imageSmoothingEnabled = true; g.drawImage(this.hud.base, 500 + MAPCX / 2 - 275, 500 + MAPCZ / 2 - 275, 550, 550, -450, -450, 900, 900); g.restore();
    g.font = "26px 'Yellowtail', cursive"; g.textAlign = 'center'; g.fillStyle = 'rgba(40,20,60,0.55)';
    for (const [name, x, z] of DISTRICT_LABELS) { const [X, Y] = M(x, z); g.fillText(name, X, Y); }
    if (this.route) { g.strokeStyle = this.routeColor; g.lineWidth = 6; g.lineJoin = 'round'; g.beginPath(); this.route.forEach((q, i) => { const [X, Y] = M(q.x, q.z); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); }
    const icon = (x, z, col, ch, label) => {
      const [X, Y] = M(x, z); g.fillStyle = col; g.beginPath(); g.arc(X, Y, 12, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.textBaseline = 'middle'; g.fillText(ch, X, Y + 1);
      if (label) { g.font = "bold 13px 'Chakra Petch', sans-serif"; g.fillStyle = '#1a0f2e'; g.fillText(label, X, Y + 24); }
    };
    for (const m of this.items.markers) {
      if (m.id === 'obj' || m.id === 'act2') continue;
      if (m.id === 'mission') icon(m.x, m.z, '#ff2f8f', '★', this.story.next?.title);
      else if (m.id === 'act') icon(m.x, m.z, '#ffd36b', '!', 'Job');
      else icon(m.x, m.z, m.color, m.o.icon || '•', m.label);
    }
    const t = this._objectivePoint(); if (t) icon(t.x, t.z, '#ffd36b', '!');
    if (this.waypoint) icon(this.waypoint.x, this.waypoint.z, '#c77dff', '⚑', 'Waypoint');
    const [X, Y] = M(focus.x, focus.z), f = P.vehicle ? P.vehicle.heading : P.facing;
    g.save(); g.translate(X, Y); g.rotate(-f); g.fillStyle = '#fff'; g.strokeStyle = '#ff2f8f'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -16); g.lineTo(11, 12); g.lineTo(0, 6); g.lineTo(-11, 12); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  _objectivePoint() { return this.jobs.target || (this.story.mission ? this.story.target : null); }
  _updateGps(dt) {
    const P = this.player, focus = P.vehicle ? P.vehicle.pos : P.pos;
    if (this.waypoint && Math.hypot(focus.x - this.waypoint.x, focus.z - this.waypoint.z) < 15) { this.waypoint = null; this.hud.toast('You have arrived', 1.4); this.sfx.chime(784, 0, 0.04, 0.4); }
    const t = this.waypoint || this._objectivePoint();
    this.routeColor = this.waypoint ? '#c77dff' : '#ffd36b';
    if (!t) { this.route = null; this.gpsDist = 0; return; }
    if ((this.routeT -= dt) > 0) return; this.routeT = 0.4;
    const G = this.world.graph, a = G.nearest(focus.x, focus.z), b = G.nearest(t.x, t.z);
    let path = G.path(a, b).map(n => ({ x: n.x, z: n.z }));
    const d2 = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
    if (path.length > 1 && d2(focus, path[1]) < d2(path[0], path[1])) path.shift();
    if (path.length > 1 && d2(t, path[path.length - 2]) < d2(path[path.length - 1], path[path.length - 2])) path.pop();
    // straight line when it's short or off the road grid
    this.route = d2(focus, t) < 40 ? [{ x: focus.x, z: focus.z }, t] : [{ x: focus.x, z: focus.z }, ...path, { x: t.x, z: t.z }];
    let L = 0; for (let i = 1; i < this.route.length; i++) L += d2(this.route[i - 1], this.route[i]); this.gpsDist = L;
  }

  // ---- phone ---------------------------------------------------------------------
  openPhone(screen = 'home') {
    this.menu = 'phone'; this.phoneScreen = screen; $('phone').classList.add('show'); this._renderPhone(); this.sfx.chime(988, 0, 0.03, 0.2);
    this._ignoreUnlock = true; document.exitPointerLock?.(); if (!this.input.locked) this._ignoreUnlock = false;
  }
  _renderPhone() {
    const lcd = $('lcd'), P = this.player, p = this.progress; lcd.innerHTML = '';
    const h = document.createElement('h3'); const hl = document.createElement('span'), hr = document.createElement('span'); hr.textContent = this.world.clockText; h.append(hl, hr); lcd.appendChild(h);
    const opts = []; const add = (label, fn, off) => opts.push({ label, fn, off });
    const note = (t) => { const e = document.createElement('p'); e.textContent = t; lcd.appendChild(e); };
    switch (this.phoneScreen) {
      case 'home':
        hl.textContent = 'SOLIS CELL';
        add('Jobs', () => this.openPhone('jobs')); add('Contacts', () => this.openPhone('contacts')); add('Map + GPS', () => { this.closePanels(); this.openMap(); });
        add('Inventory', () => { this.closePanels(); this.openInventory(); }); add('Story + stats', () => this.openPhone('stats')); add('Settings', () => { this.closePanels(); this.openPause(); });
        break;
      case 'jobs':
        hl.textContent = 'JOBS';
        if (this.jobs.running) add(`End: ${JOBS[this.jobs.active.id].name}`, () => { this.jobs.stop(false); this.closePanels(); });
        for (const id in JOBS) add(JOBS[id].name, () => { this.closePanels(); this.jobs.start(id); }, (JOBS[id].car && !P.vehicle) || !!this.story.mission);
        note(P.vehicle ? 'Pick a job.' : 'Jobs need a car.');
        break;
      case 'contacts':
        hl.textContent = 'CONTACTS';
        add('Lu Reyes', () => this._callLu());
        add("Benny: deliver a car ($250)", () => this._callBenny(), p.cash < 250 || !!P.vehicle);
        add('Coral Cabs: ride anywhere', () => this.openPhone('cab'), !!P.vehicle || this.wanted.stars > 0);
        add(this.wanted.stars ? `Sgt. Rourke: lose stars ($${(this.wanted.stars * 800).toLocaleString()})` : 'Sgt. Rourke: lose stars (when wanted)', () => this._callRourke(), !this.wanted.stars || p.cash < this.wanted.stars * 800);
        break;
      case 'cab': {
        hl.textContent = 'CORAL CABS';
        const dests = [['Ocean Drive', 243, 10], ["Lu's bodega", LOC.bodega.x + 3, LOC.bodega.z + 3], ['Armería Ocho', LOC.gunshop.x + 3, LOC.gunshop.z], ["Benny's Garage", LOC.bennyPed.x, LOC.bennyPed.z + 3], ['Solis General', LOC.hospital.x, LOC.hospital.z], ['Sunset Marina', LOC.marina.x - 6, LOC.marina.z]];
        if (this.waypoint) dests.unshift(['GPS waypoint', this.waypoint.x, this.waypoint.z]);
        const m = this.story.next; if (m && this.mode === 'story') dests.unshift([`Mission: ${m.title}`, (m.giver === 'benny' ? LOC.bennyPed : m.start).x + 2.5, (m.giver === 'benny' ? LOC.bennyPed : m.start).z + 2.5]);
        for (const [name, x, z] of dests.slice(0, 6)) {
          const fare = Math.round(20 + Math.hypot(x - P.pos.x, z - P.pos.z) * 0.12);
          add(`${name}  $${fare}`, () => this._cabTo(x, z, fare, name), p.cash < fare);
        }
        break;
      }
      case 'stats':
        hl.textContent = 'STATS';
        note(`${rankOf(p.rep)} · ${p.rep} rep`); note(`Missions ${p.done.size}/${MISSIONS.length}`); note(`Businesses ${p.fronts.size}/5`);
        note(`Cassettes ${p.tapes.size}/12`); note(`Job earnings $${(p.flags.jobCash || 0).toLocaleString()}`); note(`Best race ${p.flags.bestRace ? p.flags.bestRace + ' s' : '-'}`);
        for (const j of (p.flags.journal || []).slice(-4)) note('» ' + j);
        break;
    }
    this.phoneOpts = opts;
    opts.forEach((o, i) => { const b = document.createElement('button'); b.textContent = `${i + 1} ${o.label}`; if (o.off) b.className = 'off'; b.addEventListener('click', () => this._phonePick(i)); lcd.appendChild(b); });
  }
  _phonePick(i) { const o = this.phoneOpts?.[i]; if (!o) return; if (o.off) { this.sfx.click(300, 0.05); return; } this.sfx.click(900, 0.03); o.fn(); }
  _callLu() {
    const m = this.story.next, txt = this.mode !== 'story' ? 'Free roam, huh? Go make some money, Mateo.'
      : !m ? 'You did it, Mateo. Now try not to lose it all.'
      : this.story.mission ? 'You are in the middle of something. Call me after.'
      : `Next up is ${m.title}. ${m.giver ? `Meet ${m.giver === 'lu' ? 'me at the bodega' : m.giver === 'benny' ? 'Benny at his garage' : m.giver === 'dex' ? 'Dex at Club Prisma' : 'Okafor at the Harbor Union'}` : 'Head to the docks'}. I put it on your GPS.`;
    if (m && !this.story.mission && this.mode === 'story') { const q = m.giver === 'benny' ? LOC.bennyPed : m.start; this.waypoint = { x: q.x, z: q.z }; this.routeT = 0; }
    this.closePanels(); this.voice.say('lu', txt);
  }
  _callBenny() {
    const P = this.player; if (this.progress.cash < 250 || P.vehicle) return;
    const c = this.jobs._curbPoint(P.pos.x, P.pos.z, 12, 25), cols = ['#f7f5ef', '#ff7eb6', '#2fb6c9', '#ffd36b'];
    const col = cols[Math.floor(Math.random() * cols.length)], v = this.spawner.spawnParked(c.x, c.z, Math.random() * 6.28, 'sports', col, '#ff4f9a');
    v.keep = true; v.playerOwned = true; v.name = 'Zenith GT'; v.baseColor = col; this.addCash(-250);
    this.waypoint = { x: c.x, z: c.z }; this.routeT = 0; this.closePanels();
    this.voice.say('benny', 'One Zenith, fresh off the lot. Well, off somebody\'s lot. It\'s on your GPS.');
  }
  _callRourke() {
    const cost = this.wanted.stars * 800; if (!this.wanted.stars || this.progress.cash < cost) return;
    this.addCash(-cost); this.wanted.clear(false); this.spawner.clearPolice(); for (const n of this.npcs.list.slice()) if (n.kind === 'cop') this.npcs.remove(n);
    this.closePanels(); this.voice.say('cop', 'Consider it handled. This call never happened.');
  }
  _cabTo(x, z, fare, name) {
    const P = this.player; if (P.vehicle || this.progress.cash < fare) return;
    this.addCash(-fare); this.closePanels(); document.body.classList.add('fade');
    this.voice.say('ped', 'Where to? ' + name + '? Sit back, I know a shortcut.', 'bark');
    setTimeout(() => {
      P.teleport(x, z, 0); this.world.colliders.resolveCircle(P.pos, 0.5); this.rig.snap = true; this.world.setHour(this.world.hour + 0.5);
      if (this.waypoint && Math.hypot(this.waypoint.x - x, this.waypoint.z - z) < 20) this.waypoint = null;
      setTimeout(() => document.body.classList.remove('fade'), 300);
    }, 900);
  }
  _district(x, z) {
    if (x < -300) { const b = CITY.west.base; return z > 170 ? 'Solis Bay International' : (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) ? 'Fort Calloway' : 'West Solis'; }
    if (x > CITY.promenadeEnd) return 'Solis Beach';
    if (x > 200) return 'Ocean Drive';
    if (z > 285) return 'Palmetto Heights';
    if (x > 120) return 'Starlight Strip';
    if (x < -100 && z < -140) return 'Port Solano';
    if (x < -100 && z > 140) return 'Coral Heights';
    if (x < -100) return 'Pequeña Havana';
    if (z > 120) return 'Palmwave';
    if (z < -120) return 'Harbor Row';
    return 'Downtown Solis';
  }

  // ---- West Solis: base security, tanks -----------------------------------------
  _westside(dt, cinema) {
    const P = this.player, B = CITY.west.base, p = P.vehicle ? P.vehicle.pos : P.pos;
    const inBase = p.x > B.x0 && p.x < B.x1 && p.z > B.z0 && p.z < B.z1 && (!P.vehicle || (P.vehicle.alt || 0) < 30);
    if (inBase && !this._inBase && !cinema && !P.dead) { this.wanted.reportCrime('trespass', P.pos); this.hud.toast('RESTRICTED AREA. Fort Calloway is opening fire!', 3); this.voice.say('cop', 'Intruder on base! Weapons free!', 'bark'); }
    this._inBase = inBase;
    // base guards appear when you get close
    const dBase = Math.hypot(p.x - CITY.west.roadX, p.z - (B.z0 + B.z1) / 2);
    if (dBase < 220 && !this.npcs.list.some(n => n.guard)) for (const [gx, gz] of [[-640 - 14, B.z1 + 4], [-640 + 14, B.z1 + 4], [-560, -230], [-480, -260], [-700, -250]]) { const n = this.npcs.spawnCop(gx, gz, true, true); n.guard = true; }
    // the player's tank: turret follows the camera, LMB fires the main gun
    const v = P.vehicle; this.tankCd = Math.max(0, (this.tankCd || 0) - dt);
    if (v && v.kind === 'tank' && v.model.turret) {
      v.model.turret.rotation.y = lerpAngle(v.model.turret.rotation.y, this.rig.yaw - v.heading, Math.min(1, dt * 4));
      if (this.input.fire && this.tankCd <= 0 && !cinema) {
        this.tankCd = 1.6; const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
        const a = v.heading + v.model.turret.rotation.y, muzzle = new THREE.Vector3(v.pos.x + Math.sin(a) * 5.4, v.y + 2, v.pos.z + Math.cos(a) * 5.4);
        dir.y = Math.max(dir.y, -0.04); dir.normalize(); // shells fly flat-ish, never into your own tracks
        const res = this.weapons.trace(muzzle, dir, 170, v); this.fx.tracer(muzzle, res.point); this.fx.muzzle(muzzle.x, muzzle.y, muzzle.z);
        this.explode(res.point, 9, 300, 'player', v); this.rig.addShake(0.5); this.npcs.alert(muzzle, 80, 'boom');
      }
    }
    // army tanks shell you when they have a clear line
    for (const t of this.spawner.vehicles) {
      if (!t.army || t.disabled || t.role !== 'police') continue;
      const dx = P.pos.x - t.pos.x, dz = P.pos.z - t.pos.z, d = Math.hypot(dx, dz);
      if (t.model.turret) t.model.turret.rotation.y = lerpAngle(t.model.turret.rotation.y, Math.atan2(dx, dz) - t.heading, Math.min(1, dt * 2));
      t._cd = (t._cd ?? 3) - dt;
      if (t._cd <= 0 && d < 90 && d > 8 && !P.dead && this.world.colliders.raycast(t.pos.x, t.pos.z, P.pos.x, P.pos.z) >= 1) {
        t._cd = 3.5 + Math.random() * 2; const miss = 2 + Math.random() * (P.vehicle ? 6 : 4), ang = Math.random() * 6.28;
        const hit = { x: P.pos.x + Math.cos(ang) * miss, y: 0, z: P.pos.z + Math.sin(ang) * miss }, a = t.heading + t.model.turret.rotation.y;
        this.fx.tracer(new THREE.Vector3(t.pos.x + Math.sin(a) * 5.4, 2, t.pos.z + Math.cos(a) * 5.4), new THREE.Vector3(hit.x, 0.5, hit.z));
        this.explode(hit, 8, 140, 'army');
      }
    }
  }
  _sleep() {
    const P = this.player; this.interiors._fade(() => { this.world.setHour(8); P.health = P.maxHealth; this.save(); this.hud.toast(this.mode === 'story' ? 'You slept until 8:00. Game saved.' : 'You slept until 8:00.', 3); });
  }

  // ---- gameplay events ----------------------------------------------------------
  enterVehicle(v) {
    const crime = (v.isPlane || v.isHeli) && !v.playerOwned ? 'stealPlane' : v.role === 'civilian' ? 'carjack' : v.role === 'police' ? 'stealPolice' : v.role === 'parked' && !v.playerOwned ? 'stealParked' : null;
    if (v.isPlane) this.hint('plane', 'PAGER: Plane: W/S throttle up/down, A/D bank to turn, Space pull up, Shift dive. Line up on the runway and climb past 60 mph. Land slow and level.');
    if (v.isHeli) this.hint('heli', 'PAGER: Helicopter: wait for the rotor to spin up. Space climb, Shift descend, W/S fly forward/back, A/D turn. Above 25 m, F bails out with a parachute.');
    if (v.isBoat) this.hint('boat', 'PAGER: Speedboat: W/S throttle, A/D steer, Shift boost. Slow down near the beach and press F to get out.');
    if (v.isMoto) this.hint('moto', 'PAGER: Bike: fast and nimble, but hit anything hard and you go flying. Shift for a boost.');
    if (v.kind === 'tank') this.hint('tank', 'PAGER: Tank: LMB fires the main gun where you aim. Mind the blast radius.');
    if (crime) this.wanted.reportCrime(crime, this.player.pos);
    if (v.role === 'civilian') { this.hud.toast('Carjacked!', 1.4); this.voice.bark(Math.random() < 0.5 ? 'ped' : 'pedF', ['Hey! That\'s my car!', 'Somebody stop him!', 'Not the car, man!'], 'carjack', 4); }
    v.role = 'player'; v.ai = null; v.playerOwned = true; v.sirenOn = false; v.control.handbrake = false; v.target = false;
    this.radio.setInCar(true); this.rig.idle = 2; this.sfx.door(); this.emit('enterVehicle', v);
    this.hint('car', 'PAGER: Shift = nitrous, Space = handbrake drift, R = radio, Q = horn. Hold RMB to lean out for drive-bys.');
  }

  onShot(pos) {
    this.rig.addShake(0.05);
    this.wanted.reportCrime('gunfire', pos);
    this.npcs.alert(pos, 45, 'gun');
    for (const v of this.spawner.vehicles) if (v.ai && v.ai.panic !== undefined && Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z) < 60) v.ai.panic = 6;
    this.emit('crime', 'gunfire');
  }
  onVehicleShot(v) {
    if (v.role === 'police') this.wanted.reportCrime('shootPolice', this.player.pos);
    if (v.ai && v.ai.panic !== undefined) v.ai.panic = 8;
  }

  damagePlayer(dmg, from) {
    const P = this.player; if (P.dead || this.bustedT || document.body.classList.contains('cinema') || this.menu) return;
    if (this.slowT > 0) dmg *= 0.6; // adrenaline makes you tougher
    const died = P.takeDamage(dmg);
    if (from) {
      const dx = from.x - P.pos.x, dz = from.z - P.pos.z, y = this.rig.yaw;
      this.hud.hurt(Math.atan2(dx * -Math.cos(y) + dz * Math.sin(y), dx * Math.sin(y) + dz * Math.cos(y)));
    }
    this.hurtT = Math.min(1, this.hurtT + 0.35 + dmg / 60); this.sfx.hurt(); this.rig.addShake(0.12);
    if (died) this.wasted();
  }

  explode(pos, r, dmg, by, ignore) {
    const d0 = Math.hypot(pos.x - this.camera.position.x, pos.z - this.camera.position.z);
    this.fx.explosion(pos.x, pos.y || 0, pos.z); this.sfx.explode(Math.max(0.2, 1 - d0 / 150)); this.rig.addShake(Math.max(0, 0.9 - d0 / 60));
    const dir = new THREE.Vector3();
    for (const n of this.npcs.list) {
      if (n.dead || n.kind === 'contact') continue; const d = Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z); if (d > r) continue;
      dir.set(n.pos.x - pos.x, 0, n.pos.z - pos.z).normalize(); n.damage(dmg * (1 - d / r), dir, by);
    }
    for (const v of this.spawner.vehicles) {
      const d = Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z); if (d > r || v.disabled || v === ignore) continue;
      v.damage(dmg * 0.8 * (1 - d / r)); if (by === 'player') v.lastHitByPlayer = true;
      const k = (1 - d / r) * 8 / Math.max(0.5, d); v.vx += (v.pos.x - pos.x) * k; v.vz += (v.pos.z - pos.z) * k;
    }
    const P = this.player, dp = Math.hypot(P.pos.x - pos.x, P.pos.z - pos.z); if (dp < r && !(ignore && P.vehicle === ignore)) this.damagePlayer(dmg * 0.6 * (1 - dp / r), pos);
    this.npcs.alert(pos, 70, 'boom');
    if (by === 'player') this.wanted.reportCrime('gunfire', pos, { scale: 2 });
  }

  wasted() {
    if (this.wastedT) return;
    this.hud.big('WASTED', 'wasted', 3.4); this.wastedT = 4; this.sfx.fail(); this.voice.stop(); this.emit('wasted');
    if (this.player.vehicle) { const v = this.player.vehicle; Object.assign(v.control, { throttle: 0, brake: 1, steer: 0, nitro: false }); }
  }
  busted() {
    if (this.bustedT || this.player.dead) return;
    this.hud.big('BUSTED', 'busted'); this.sfx.blip(220, 0.5, 0.15); this.bustedT = 2.6; this.emit('busted');
    this.voice.say('cop', 'You have the right to remain silent. Use it.', 'bark');
    if (this.story.mission) this.story.fail('You were busted.');
  }
  _respawn(place, msg) {
    const P = this.player, v = P.vehicle;
    if (v) { v.role = 'parked'; Object.assign(v.control, { throttle: 0, brake: 0, nitro: false, handbrake: true }); }
    this.spawner.clearPolice(); this.wanted.clear(false); this.radio.setInCar(false); this.headlight.intensity = 0; this.sfx.horn(false);
    for (const n of this.npcs.list.slice()) if (n.kind === 'cop') this.npcs.remove(n);
    const fee = Math.floor(this.progress.cash * 0.1); this.addCash(-fee, true);
    P.teleport(place.x, place.z, Math.PI / 2); P.health = P.maxHealth; this.rig.snap = true; this.rig.yaw = Math.PI / 2;
    this.hud.toast(`${msg} -$${fee.toLocaleString()}`, 3.5); this.save();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    // portrait screens: widen the view so the street isn't a keyhole
    if (this.rig) this.rig.baseFov = w < h ? Math.min(84, 60 + (h / w - 1) * 30) : 60;
    this.renderer.setSize(w, h); this.composer.setPixelRatio?.(this.renderer.getPixelRatio()); this.composer.setSize(w, h);
    // phones: bloom at quarter resolution (it is a soft glow anyway)
    if (IS_TOUCH && this.settings.quality !== 'ultra') { const pr = this.renderer.getPixelRatio(); this.bloom.setSize(Math.round(w * pr / 2), Math.round(h * pr / 2)); }
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.grade.uniforms.uRes.value.set(w, h);
  }

  _talkLine() {
    const p = this.progress, r = Math.random();
    if (this.wanted.stars >= 3 && r < 0.5) return 'Breaking news. A high speed chase is tearing through Solis Bay. Folks, stay off the streets.';
    if (p.done.has('velvet') && r < 0.25) return 'Club Prisma has a new owner, and nobody will say his name on the air. Including me.';
    if (p.done.has('prologue') && r < 0.2) return 'Rumor says a dead man walked out of the harbor. Sounds like a song. Somebody write it.';
    return TALK[Math.floor(Math.random() * TALK.length)];
  }

  // ---------------------------------------------------------------------------
  loop() {
    requestAnimationFrame(() => this.loop());
    const raw = Math.min(0.05, this.clock.getDelta()), I = this.input;
    I.poll(raw); this.touch?.frame(); this._autoRes(raw);
    if (!this.started) { this._intro(raw); I.endFrame(); return; }
    if (I.hit('KeyP') && !this.menu) { this.photo.toggle(); if (!this.photo.active) this.post.vhs.enabled = this.settings.vhs; }
    if (this.photo.active) {
      if (I.hit('Escape')) { this.photo.exit(); this.post.vhs.enabled = this.settings.vhs; }
      this.photo.update(raw, I); this.world.update(raw, new THREE.Vector3(242, 0, 38), this.camera); this.fx.update(raw);
      this.radio.update(raw); this._render(raw); I.endFrame(); return;
    }
    // Menus freeze the world but keep rendering.
    if (this.menu) {
      if (I.hit('Escape') && this.menu === 'pause') this.closePanels();
      else if ((I.hit('KeyE') || I.hit('Escape')) && this.menu === 'shop') this.closePanels();
      else if ((I.hit('KeyM') || I.hit('Escape')) && this.menu === 'map') this.closePanels();
      else if ((I.hit('Tab') || I.hit('KeyI') || I.hit('Escape')) && this.menu === 'inv') this.closePanels();
      else if (this.menu === 'phone') {
        if (I.hit('KeyC') || I.hit('Escape')) this.closePanels();
        else if (I.hit('Backspace')) { if (this.phoneScreen === 'home') this.closePanels(); else this.openPhone(this.phoneScreen === 'cab' ? 'contacts' : 'home'); }
        else for (let k = 1; k <= 6; k++) if (I.hit('Digit' + k) || I.hit('Numpad' + k)) { this._phonePick(k - 1); break; }
      }
      this._render(raw); I.endFrame(); return;
    }
    if ($('choice').classList.contains('show')) { this._render(raw); I.endFrame(); return; }
    if (I.hit('Escape')) { this.openPause(); I.endFrame(); return; }

    const P = this.player, S = this.spawner, vehicles = S.vehicles, cinema = document.body.classList.contains('cinema');
    // adrenaline: everything else slows to 40%, you move at 75%
    if (I.hit('KeyX') && P.adrenaline > 0 && this.slowT <= 0 && !P.dead && !cinema) { P.adrenaline--; this.slowT = 8; this.sfx.whoosh(); this.hud.toast('Adrenaline!', 1); }
    this.slowT = Math.max(0, this.slowT - raw);
    const dt = raw * (this.slowT > 0 ? 0.4 : 1), pdt = raw * (this.slowT > 0 ? 0.75 : 1);

    if (cinema && (I.hit('Space') || I.hit('Enter') || I.hit('KeyE'))) this.story.skipLine();
    if (!cinema) {
      if (I.hit('KeyT')) { this.world.setHour(this.world.hour + 1); this.hud.toast(`Time skipped to ${this.world.clockText}`, 1.2); }
      if (I.hit('KeyR') && P.vehicle) this.radio.next();
      if (I.firePressed && !I.locked) I.requestLock();
      if (I.hit('KeyE') && !P.dead) this._interact();
      if (I.hit('KeyM') && !P.dead) { this.openMap(); I.endFrame(); return; }
      if ((I.hit('Tab') || I.hit('KeyI')) && !P.dead) { this.openInventory(); I.endFrame(); return; }
      if (I.hit('KeyH') && !P.dead) this.useItem('medkit');
      if (I.hit('KeyC') && !P.dead && !this.wastedT && !this.bustedT) { this.openPhone(); I.endFrame(); return; }
    }
    if (P.vehicle && !P.dead) { this.sfx.horn(I.down('KeyQ') && !cinema); if (I.hit('KeyQ')) this.npcs.alert(P.pos, 14, 'horn'); }

    // player
    if (this.bustedT) { this.bustedT -= raw; if (this.bustedT <= 0) { this.bustedT = 0; this._respawn({ x: LOC.police.x - 2, z: LOC.police.z }, 'Released on bail.'); } }
    else {
      const inp = cinema ? NULL_INPUT : I;
      if (cinema && P.vehicle) Object.assign(P.vehicle.control, { throttle: 0, brake: 1, nitro: false });
      if (!(cinema && P.vehicle)) P.update(pdt, inp, this.rig, vehicles, this.weapons.current);
      if (!P.dead) this.weapons.update(pdt, inp, P, this.rig);
    }
    if (this.wastedT) { this.wastedT -= raw; this.grayT = Math.min(1, this.grayT + raw); if (this.wastedT <= 0) { this.wastedT = 0; this._respawn(LOC.hospital, 'Solis General patched you up. Hospital bill:'); } }
    else this.grayT = Math.max(0, this.grayT - raw * 2);

    // world simulation
    const ctx = { playerPos: P.pos, playerVehicle: P.vehicle, wanted: this.wanted, world: this.world, night: this.world.night, playerDead: P.dead || !!this.interiors.current };
    S.update(dt, ctx);
    this.npcs.update(dt, { playerPos: P.pos, playerVehicle: P.vehicle, wanted: this.wanted, playerDead: P.dead });
    this.acc += dt; const h = 1 / 120; const events = [];
    while (this.acc >= h) { this.acc -= h; for (const v of vehicles) v.step(h, this.world, events); resolveVehicleCollisions(vehicles, events); }
    this._handleEvents(events);
    for (const v of vehicles) { v.sync(dt); this._vehicleFx(v, dt); }
    this.wanted.update(dt, P);
    const focus = P.vehicle ? P.vehicle.pos : P.pos;
    this.items.update(dt, focus, !!P.vehicle);
    if (this.mode === 'story') this.story.update(raw);
    this.jobs.update(raw);
    this.interiors.update(raw);
    this.life.update(dt); this.perf.update(dt); this._drift(dt);
    this._westside(dt, cinema);
    this._updateGps(raw);
    if (!cinema && !this.interiors.current) this.hud.district(this._district(focus.x, focus.z));
    this.world.update(dt, new THREE.Vector3(Math.round(focus.x), 0, Math.round(focus.z)), this.camera);
    if (this.interiors.current) { this.world.sun.intensity = 0; this.world.hemi.intensity = 0.6; } // indoors: lit by the room light
    const hr = Math.floor(this.world.hour); if (hr !== this.lastHour) { if (hr < this.lastHour) this.progress.flags._day = (this.progress.flags._day || 0) + 1; this.lastHour = hr; this._payFronts(); }
    this.rig.update(raw, cinema ? NULL_INPUT : I, P);
    this.fx.update(dt);
    this._headlights();
    this._pager(raw);

    // audio
    let sd = 1e9; for (const v of vehicles) if (v.role === 'police' && v.sirenOn) sd = Math.min(sd, Math.hypot(v.pos.x - focus.x, v.pos.z - focus.z));
    const H = S.heli; this.sfx.update(dt, { vehicle: P.vehicle, sirenDist: sd, heliDist: Math.min(H.active ? H.pos.distanceTo(new THREE.Vector3(focus.x, 0, focus.z)) : 1e9, ...S.vehicles.filter(v => v.isHeli && v.spool > 0.05).map(v => Math.hypot(v.pos.x - focus.x, v.pos.z - focus.z) + (1 - v.spool) * 250 + (v === P.vehicle ? 30 : 0))) });
    this.sfx.ambience(dt, { rain: this.world.rain, inCar: !!P.vehicle, x: focus.x });
    this.radio.update(raw);

    // HUD
    const W = this.weapons;
    this.hud.update(raw, {
      stars: this.wanted.stars, seen: this.wanted.seen, cooldown: this.wanted.cooldown, cooldownNeeded: this.wanted.cooldownNeeded, lastKnown: this.wanted.lastKnown,
      clock: this.world.clockText, rain: this.world.rain, cash: this.progress.cash, rep: this.progress.rep,
      health: P.health, maxHealth: P.maxHealth, armor: P.armor, adrenaline: P.adrenaline, slowmo: this.slowT > 0,
      vehicle: P.vehicle, vehicleName: P.vehicle ? (P.vehicle.isHeli ? `${P.vehicle.name || 'Kestrel H-2'} · ALT ${Math.round(P.vehicle.alt)} m${P.vehicle.spool < 0.85 ? ' · ROTOR ' + Math.round(P.vehicle.spool / 0.85 * 100) + '%' : ''}` : P.vehicle.isPlane ? `${P.vehicle.name || 'Skylark 172'} · ALT ${Math.round(P.vehicle.alt)} m · THR ${Math.round(P.vehicle.thrust * 100)}%` : (P.vehicle.name || CAR_NAMES[P.vehicle.kind] || '')) : '',
      weapon: W.current, ammo: W.ammo, reloading: W.reloadT > 0, grenades: W.grenades, aiming: P.aiming, dead: P.dead, cinema,
      spread: W.spread(P), hitMark: W.hitMarkT, hitKill: W.hitKill, hitHead: W.hitHead,
      prompt: cinema ? '' : this._prompt(), player: focus, camYaw: this.rig.yaw, facing: P.vehicle ? P.vehicle.heading : P.facing,
      vehicles, npcs: this.npcs.list, markers: this.items.markers, objective: this.story.mission ? this.story.target : null, heli: H.active ? H.pos : null,
      route: this.route, routeColor: this.routeColor, waypoint: this.waypoint, gpsDist: this.gpsDist, gpsLabel: this.waypoint ? 'Waypoint' : this.jobs.running ? 'Job' : 'Objective',
    });
    if (P.aiming && !P.vehicle) this.hint('aim', 'PAGER: Aim with RMB for a tight crosshair. Headshots do 2.5x. 1-4 or the wheel switch guns, R reloads, Q swaps shoulder.');
    if (P.health < P.maxHealth * 0.35 && !P.dead) this.hint('lowhp', 'PAGER: Hurt? Red + pickups heal. Bodega Reyes sells medkits and armour.');
    this._render(raw);
    I.endFrame();
  }

  // What would E do here?
  _nearMarker() {
    const P = this.player; if (P.dead) return null;
    const m = this.items.markerAt(P.vehicle ? P.vehicle.pos : P.pos, !!P.vehicle);
    if (!m || m.id === 'obj') return null;
    if (m.id === 'mission' && this.story.mission) return null;
    return m;
  }
  _prompt() {
    const m = this._nearMarker(), P = this.player;
    if (this.interiors.robPrompt) return this.interiors.robPrompt;
    if (m) {
      if (m.id === 'mission') { const n = this.story.next; return n ? `E  Start mission: ${n.title}` : ''; }
      if (m.id.startsWith('shop_') || m.id.startsWith('in_shop_')) return `E  ${m.label}`;
      if (m.id.startsWith('door_')) return `E  Enter ${m.label}`;
      if (m.id === 'in_exit') return 'E  Go outside';
      if (m.id.startsWith('cart_')) return this.life.cartPrompt(m.id);
      if (m.id === 'evt_help') return 'E  Help the driver';
      if (m.id === 'evt') return P.prompt;
      if (m.id.startsWith('in_')) return `E  ${m.label}`;
      if (m.id.startsWith('front_')) { const f = FRONTS[m.id.slice(6)]; return `E  Buy ${f.name}  $${f.price.toLocaleString()}  (+$${f.income}/hr)`; }
    }
    return P.prompt;
  }
  _interact() {
    const m = this._nearMarker(); if (!m) return;
    if (m.id.startsWith('door_')) return this.interiors.enter(m.id.slice(5));
    if (m.id === 'in_exit') return this.interiors.exit();
    if (m.id === 'in_bed') return this._sleep();
    if (m.id === 'in_vault') return this.interiors.lootVault();
    if (m.id === 'in_act_shop_threads') return this.openShop('threads');
    if (m.id.startsWith('in_act_')) return this.interiors.act(m.id.slice(7));
    if (m.id.startsWith('cart_')) return this.life.buyCart(+m.id.slice(5));
    if (m.id === 'evt_help') return this.life.helpDriver();
    if (m.id === 'in_wardrobe') return this.openInventory('outfits');
    if (m.id === 'in_stash') return this.openInventory();
    if (m.id.startsWith('in_shop_')) return this.openShop(m.id.slice(8));
    if (m.id === 'in_bar') { if (this.progress.cash < 20) return this.hud.toast('$20 for a drink', 1.2); this.addCash(-20); this.player.health = Math.min(this.player.maxHealth, this.player.health + 15); this.hud.toast('Mojito. +15 health', 1.4); return; }
    if (m.id === 'mission') this.story.start();
    else if (m.id.startsWith('shop_')) this.openShop(m.id.slice(5));
    else if (m.id.startsWith('front_')) this.buyFront(m.id.slice(6));
  }
  _pager(dt) {
    if (this.pagerT > 0) { this.pagerT -= dt; return; }
    const t = this.pagerQ.shift(); if (!t) return;
    this.hud.pager(t); this.sfx.pager(); this.pagerT = 4.6;
  }

  _handleEvents(events) {
    const pv = this.player.vehicle, W = this.wanted;
    let shake = 0, loud = 0;
    for (const e of events) {
      const near = Math.hypot(e.x - this.player.pos.x, e.z - this.player.pos.z) < 40;
      if (e.type === 'crash' && e.v === pv && pv.isMoto && e.speed > 11 && !this._thrown) { this._thrown = true; setTimeout(() => this._thrown = false, 800); const P = this.player; P.forceExit(); P.vel.set(-pv.fwdX * 3, -pv.fwdZ * 3); P.vy = 5; P.grounded = false; this.damagePlayer(Math.min(45, e.speed * 2.2), null); this.hud.toast('Thrown off the bike!', 1.6); }
      if (e.type === 'carHit' && pv && pv.isMoto && (e.a === pv || e.b === pv) && e.speed > 9 && (pv.speed > 6 || e.speed > 15) && !this._thrown) { this._thrown = true; setTimeout(() => this._thrown = false, 800); const P = this.player; P.forceExit(); P.vy = 6; P.grounded = false; this.damagePlayer(Math.min(45, e.speed * 2.5), null); this.hud.toast('Thrown off the bike!', 1.6); }
      if (e.type === 'crash' && e.v === pv && e.speed > 5 && this._dr?.score > 0) { this._dr.score = 0; this._dr.t = 0; const d = $('drift'); d.classList.add('lost'); d.querySelector('b').textContent = 'CRASH'; setTimeout(() => d.classList.remove('show', 'lost'), 900); }
      if (e.type === 'crash' && e.v === pv) { shake = Math.max(shake, e.speed * 0.04); loud = Math.max(loud, e.speed / 8); if (e.speed > 8) this.fx.sparks(e.x, 0.8, e.z, 10); }
      if (e.type === 'carHit') {
        if (near && e.speed > 4) { loud = Math.max(loud, e.speed / 8); this.fx.sparks(e.x, 0.7, e.z, 6); }
        if (pv && (e.a === pv || e.b === pv)) {
          const other = e.a === pv ? e.b : e.a; shake = Math.max(shake, e.speed * 0.05); other.lastHitByPlayer = true;
          if (other.role === 'police') {
            if (other.ai?.pitting) { if (!this._pitCd || this._pitCd < performance.now()) { this.hud.toast('PIT manoeuvre!', 1.2); this._pitCd = performance.now() + 3000; } }
            else if (e.speed > 6 && pv.speed > 8 && pv.speed > other.speed) W.reportCrime('ramPolice', this.player.pos);
          } else if (other.role === 'civilian' && e.speed > 6) { W.reportCrime('hitCar', this.player.pos); if (other.ai) other.ai.panic = 8; }
        }
      }
    }
    if (shake) this.rig.addShake(Math.min(0.8, shake));
    if (loud > 0.5) this.sfx.crash(loud);
    // destroyed cars explode and hurt what's around them
    for (const v of this.spawner.vehicles) if (v.justDisabled) {
      v.justDisabled = false;
      if (v.lastHitByPlayer) W.reportCrime(v.role === 'police' ? 'destroyPolice' : 'destroyCar', this.player.pos);
      this.explode({ x: v.pos.x, y: v.y, z: v.pos.z }, 7, 70, v.lastHitByPlayer ? 'playerCar' : 'car');
      if (v === pv) this.hud.toast('This ride is finished. Press F to bail.', 2.5);
      if (v.role === 'police') v.sirenOn = false;
    }
  }

  _vehicleFx(v, dt) {
    const d = Math.hypot(v.pos.x - this.player.pos.x, v.pos.z - this.player.pos.z); if (d > 120) return;
    const bx = v.pos.x - v.fwdX * 1.6, bz = v.pos.z - v.fwdZ * 1.6;
    if (v.sliding > 5 && v.speed > 6 && Math.random() < 0.7) { const rx = -v.fwdZ, rz = v.fwdX; this.fx.tyreSmoke(bx + rx * 0.9, v.y, bz + rz * 0.9, 1); this.fx.tyreSmoke(bx - rx * 0.9, v.y, bz - rz * 0.9, 1); }
    if (v.boosting) for (const s of [-0.45, 0.45]) this.fx.nitro(v.pos.x - v.fwdX * 2.45 - v.fwdZ * s, v.y + 0.42, v.pos.z - v.fwdZ * 2.45 + v.fwdX * s, -v.fwdX * 12 + v.vx * 0.5, -v.fwdZ * 12 + v.vz * 0.5);
    if (v.isBoat) { if (v.speed > 3) for (let k = 0; k < 2; k++) this.fx.splash(bx + (Math.random() - 0.5) * 2, bz + (Math.random() - 0.5) * 2); }
    else if (v.isHeli) { if (v.spool > 0.6 && v.alt < 12 && Math.random() < 0.5) { const a = Math.random() * 6.28, r = 3 + Math.random() * 4; this.fx.dust(v.pos.x + Math.cos(a) * r, Math.max(0, v.y - v.alt) + 0.1, v.pos.z + Math.sin(a) * r); } }
    else if (v.speed > 8 && this.world.wetness > 0.5 && Math.random() < 0.3) this.fx.splash(bx, bz);
    const mh = v.maxHealth || 100;
    if (v.health < mh * 0.45 && Math.random() < (v.disabled ? 0.6 : 0.25)) this.fx.damageSmoke(v.pos.x + v.fwdX * 1.6, v.y + 1, v.pos.z + v.fwdZ * 1.6, v.health < mh * 0.2);
  }

  _headlights() {
    const n = this.world.night, v = this.player.vehicle;
    beamMat.opacity = Math.max(0, n - 0.15) * 0.45; beamMat.visible = beamMat.opacity > 0.005;
    headGlowMat.color.setRGB(1, 0.95, 0.85).multiplyScalar(0.6 + n * 2.6);
    if (v && n > 0.25) {
      this.headlight.intensity = 45 * n; this.headlight.position.set(v.pos.x + v.fwdX * 2.2, v.y + 0.8, v.pos.z + v.fwdZ * 2.2);
      this.headlight.target.position.set(v.pos.x + v.fwdX * 20, 0, v.pos.z + v.fwdZ * 20);
    } else this.headlight.intensity = 0;
  }

  // Title screen: slow VHS "cutscene" flyover down Ocean Drive.
  _intro(dt) {
    this.introT += dt; const t = this.introT * 0.05;
    const x = 243 + Math.sin(t * 2) * 3, z = 200 - (t * 90) % 400;
    this.camera.position.set(x, 7 + Math.sin(t * 3) * 1.5, z); this.camera.lookAt(x - 10, 6, z - 60);
    this.world.update(dt, new THREE.Vector3(x, 0, z), this.camera);
    for (const v of this.spawner.vehicles) v.sync(dt);
    this.fx.update(dt);
    this.post.vhs.enabled = true;
    this._render(dt);
  }

  // Dynamic resolution: if the frame rate sags, render fewer pixels; if there is
  // headroom, go back up. Keeps phones smooth without touching the quality menu.
  _autoRes(dt) {
    const p = this._perf; if (!this.started || this.menu || document.hidden) { p.t = 0; p.n = 0; return; }
    p.t += dt; p.n++; if (p.t < 2) return;
    const fps = p.n / p.t; p.t = 0; p.n = 0; if (p.cool > 0) { p.cool--; return; }
    let s = this.resScale;
    if (fps < 27 && s > 0.55) s = Math.max(0.55, s * 0.85);
    else if (fps > 52 && s < 1) s = Math.min(1, s * 1.1);
    if (s !== this.resScale) { this.resScale = s; this.renderer.setPixelRatio(this.basePR * s); this.resize(); p.cool = 1; return; }
    // already at the lowest resolution and still slow: drop heavy effects one step at a time
    if (fps < 24 && s <= 0.56 && this.ladder < 3) {
      this.ladder++; p.cool = 2;
      if (this.ladder === 1 && this.gtao?.enabled) this.gtao.enabled = false;
      else if (this.ladder <= 2) { const sh = this.world.sun.shadow; if (sh.mapSize.x > 1024) { sh.mapSize.set(1024, 1024); sh.map?.dispose(); sh.map = null; } this.shadowEvery = 3; this.smaa.enabled = false; }
      else { const order = ['low', 'medium', 'high', 'ultra'], i = order.indexOf(this.settings.quality); if (i > 0) { this.settings.quality = order[i - 1]; store.set(SET_KEY, this.settings); const sel = $('setQuality'); if (sel) sel.value = this.settings.quality; this.resScale = 0.8; this.applySettings(); this.hud.toast(`Graphics set to ${this.settings.quality} to keep it smooth (change in Pause)`, 3); } }
    }
  }

  // Drift scoring: hold a slide at speed to build points, cash them in when you straighten out.
  _drift(dt) {
    const v = this.player.vehicle, d = this._dr || (this._dr = { score: 0, t: 0, off: 0 }), el = $('drift');
    const ok = v && v.role === 'player' && !v.isHeli && !v.isPlane && v.kind !== 'boat' && !v.isMoto && v.kind !== 'tank';
    if (ok && v.sliding > 4.5 && v.speed > 10) {
      d.score += v.sliding * v.speed * dt * 0.9; d.t += dt; d.off = 0;
      if (d.t > 0.6) { el.classList.add('show'); el.classList.remove('lost'); el.querySelector('b').textContent = Math.floor(d.score).toLocaleString(); }
    } else if (d.score > 0) {
      d.off += dt;
      if (d.off > 0.9 || !ok) {
        const pay = d.t > 1 ? Math.floor(d.score / 8) : 0;
        if (pay >= 10) { this.addCash(pay); this.hud.toast(`Drift +$${pay.toLocaleString()}`, 1.4); if (pay > 400) this.addRep(1); }
        d.score = 0; d.t = 0; el.classList.remove('show');
      }
    }
  }

  // Daily bonus: come back each day for a bigger payout (7-day streak).
  _dailyBonus() {
    const today = new Date().toDateString(), d = store.get('solisbay.daily') || {};
    if (d.last === today) return;
    const yest = new Date(Date.now() - 864e5).toDateString();
    const streak = d.last === yest ? Math.min(7, (d.streak || 0) + 1) : 1, pay = 250 * streak;
    store.set('solisbay.daily', { last: today, streak });
    setTimeout(() => { this.addCash(pay); this.hud.toast(`Daily bonus: +$${pay.toLocaleString()} · day ${streak} streak${streak < 7 ? ' (come back tomorrow for more)' : ' (max)'}`, 4); this.save(); }, 4500);
  }

  _render(dt) {
    const n = this.world.night, U = this.grade.uniforms;
    const inside = !!this.interiors?.current;
    this.renderer.toneMappingExposure = inside ? 0.75 : this.world.exposure ?? 0.8;
    this.bloom.strength = inside ? 0.35 : 0.3 + n * 0.45 + (this.photo?.active ? 0.15 : 0) + this.world.rain * 0.1;
    this.bloom.threshold = inside ? 0.9 : 0.85 - n * 0.08;
    this.hurtT = Math.max(0, this.hurtT - dt * 1.4);
    const P = this.player, low = P.health < P.maxHealth * 0.25 && !P.dead ? 0.35 + Math.sin(performance.now() / 180) * 0.12 : 0;
    U.uTime.value += dt; U.uAmount.value = this.post.vhs.enabled ? this.post.vhs.uniforms.uAmount.value : 0;
    U.uHurt.value = Math.min(1, Math.max(this.hurtT, low)); U.uGray.value = this.grayT; U.uSlow.value += ((this.slowT > 0 ? 1 : 0) - U.uSlow.value) * Math.min(1, dt * 4);
    // phones: refresh the sun's shadow map every other frame (every third if struggling)
    const every = this.shadowEvery || (IS_TOUCH ? 2 : 1), sm = this.renderer.shadowMap; this._sf = (this._sf || 0) + 1;
    if (every > 1) { sm.autoUpdate = false; if (this._sf % every === 0) sm.needsUpdate = true; } else sm.autoUpdate = true;
    this.composer.render();
  }
}

// ---- boot -------------------------------------------------------------------
async function boot() {
  const status = $('loadstatus');
  try {
    // make sure the neon fonts are ready before we bake sign textures
    await Promise.race([Promise.all([document.fonts.load("80px 'Monoton'"), document.fonts.load("80px 'Yellowtail'"), document.fonts.load("20px 'VT323'")]), new Promise(r => setTimeout(r, 2500))]);
    status.textContent = 'Building Solis Bay…';
    await new Promise(r => setTimeout(r, 30));
    const game = window.game = new Game();
    game.loop();
    status.textContent = '';
    document.body.classList.add('ready');
    if (game.hasSave) $('continue').hidden = false;
    $('continue').addEventListener('click', () => game.start('story', false));
    $('play').addEventListener('click', () => game.start('story', true));
    $('free').addEventListener('click', () => game.start('free'));
    $('photoBtn').addEventListener('click', () => { game.start('free'); game.photo.enter(); });
    addEventListener('keydown', (e) => { if (!game.started && e.code === 'Enter') game.start('story', !game.hasSave); });
  } catch (err) {
    console.error(err);
    status.textContent = 'Could not start: ' + (err && err.message ? err.message : err) + '. This game needs WebGL 2.';
  }
}
boot();
