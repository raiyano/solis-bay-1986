// =============================================================================
// StoryMode.js — the campaign, adapted from the Solis Bay design doc.
//
// Missions are data: a list of steps that the runner executes in order.
// Every step pays something (cash + reputation) so progress always earns.
// Step types:
//   talk    {lines:[[speaker, text]...]}        voiced dialogue with subtitles
//   goto    {loc | x,z, r, vehicle?}            reach a marker
//   kill    {squad:[{faction, n, weapons, at, spread, boss}]}  clear enemies
//   steal   {kinds:[...]}                       get into a car of a kind
//   drive   {loc, time?}                        drive to a marker (in a car)
//   evade   {stars}                             forces heat, lose the cops
//   destroy {vehicle:{kind,color,at,heading}}   wreck a target car
//   buy     {front}                             buy a business
//   survive {time, squad}                       hold out while waves arrive
//   choice  {prompt, options:[{label, set, lines}]}
// Add a mission by appending to MISSIONS. Locations live in Items.LOC.
// =============================================================================
import { LOC, FRONTS } from './Items.js';
import { OUTFITS } from './Characters.js';
import { STAR_HEAT } from './WantedManager.js';

export const MISSIONS = [
  { id: 'prologue', act: 'Prologue', title: "Dead Man's Tide", giver: null, start: LOC.docks, hour: 23, pay: 150,
    reward: { cash: 500, rep: 5 },
    steps: [
      { type: 'talk', lines: [['thug', "Gold Tide's on the deck, Vega. Mister Ocampo sends his regards."], ['mateo', "Ocampo doesn't send regards. He sends bullets."], ['thug', 'Smart man. Shame you won\'t live to use it.']] },
      { type: 'kill', text: "Survive the ambush: take out Ocampo's men", squad: [{ faction: 'lobos', n: 6, weapons: ['pistol', 'pistol', 'smg'], at: { x: -200, z: -196 }, spread: 16 }] },
      { type: 'steal', text: 'Grab a car and get out of the docks', kinds: null, spawnCar: { kind: 'muscle', color: '#c0262d', x: -188, z: -166, heading: Math.PI / 2 } },
      { type: 'evade', text: 'The shooting brought the cops. Lose them', stars: 2 },
      { type: 'drive', text: "Get to Lu's bodega in Pequeña Havana", loc: 'bodega', r: 6 },
      { type: 'talk', lines: [['lu', 'Mateo? The news said you drowned in the harbor.'], ['mateo', 'The news was wrong. Ocampo set up the Gold Tide deal. I was meant to die with the evidence.'], ['lu', "Then you're a ghost with two hundred dollars. Come see me when you've slept."]] },
    ] },
  { id: 'homecoming', act: 'Act I · Salt and Ashes', title: 'Homecoming', giver: 'lu', start: LOC.bodega, pay: 200,
    reward: { cash: 800, rep: 5 },
    steps: [
      { type: 'talk', lines: [['lu', 'The families around here remember your father. They need a favor, and favors pay.'], ['lu', "Calder's collectors are shaking down the corner by the records shop. Make them leave."], ['mateo', 'Then I need bullets. Where does a dead man shop?'], ['lu', 'Armería Ocho. Tell them Lu sent you.']] },
      { type: 'goto', text: 'Stock up at Armería Ocho', loc: 'gunshop' },
      { type: 'goto', text: "Find Calder's collectors by the records shop", loc: 'records', r: 6 },
      { type: 'choice', prompt: "Four of Calder's collectors. How do you handle them?", options: [
        { label: 'Gun them down. Send Calder a message', set: { collectors: 'killed' }, journal: "Gunned down Calder's collectors. Dex Calder will remember.", lines: [['mateo', 'Tell Calder... actually, no. You won\'t be telling anyone.']] },
        { label: 'Offer them more money to work for you', set: { collectors: 'hired' }, journal: "Hired Calder's collectors. They're your crew now.", lines: [['mateo', 'Calder pays you peanuts. I pay double. Starting tonight, you work this corner for me.'], ['thug', '...Double? Boss, you got yourself a crew.']] },
      ] },
      { type: 'kill', when: f => f.collectors === 'killed', text: "Run Calder's collectors off the corner", squad: [{ faction: 'calder', n: 4, weapons: ['pistol'], at: { x: -40, z: 120 }, spread: 10 }] },
      { type: 'goto', text: 'Report back to Lu', loc: 'bodega' },
      { type: 'talk', lines: f => f.collectors === 'hired' ? [['lu', 'You hired them? Smart, or stupid. Either way, the corner is ours.'], ['lu', "Benny Szabo's back in town, too. He runs a garage up north."]] : [['lu', "That's the Mateo I remember. Benny Szabo's back in town, too. He runs a garage up north."]] },
    ] },
  { id: 'wheels', act: 'Act I · Salt and Ashes', title: "Benny's Wheels", giver: 'benny', start: LOC.bennyPed, pay: 250,
    reward: { cash: 1000, rep: 5 },
    steps: [
      { type: 'talk', lines: [['benny', 'Mateo Vega! I heard you were fish food, man!'], ['benny', 'Listen, I got a buyer for a Zenith GT. Wedge-shaped, pop-up lights, pure sin. There are a couple parked on Ocean Drive.'], ['mateo', 'And what do I get?'], ['benny', 'My garage, any time. Repairs, nitrous, and a respray that makes the cops forget your face.']] },
      { type: 'steal', text: 'Steal a Zenith GT (wedge coupe) from Ocean Drive', kinds: ['sports'] },
      { type: 'drive', text: "Bring it to Benny's Garage", loc: 'garage', r: 5 },
      { type: 'talk', lines: [['benny', "Beautiful. She's worth every penny you didn't pay. Garage is open to you now, partner."]] },
    ] },
  { id: 'insertcoin', act: 'Act I · Salt and Ashes', title: 'Insert Coin', giver: 'lu', start: LOC.bodega, pay: 300,
    reward: { cash: 1500, rep: 8 },
    steps: [
      { type: 'talk', lines: [['lu', "The Starlight Arcade on Ocean Drive owes a Calder loan shark more than it'll ever make."], ['lu', 'Clear his boys out and the owner will sell it for a song. Then it washes our money.'], ['mateo', "From smuggler to arcade king. Papa would laugh."]] },
      { type: 'goto', text: 'Go to the Starlight Arcade on Ocean Drive', loc: 'arcade' },
      { type: 'kill', text: "Clear out the loan shark's crew", squad: [{ faction: 'calder', n: 4, weapons: ['pistol', 'smg'], at: 'arcade', spread: 12 }, { faction: 'calder', n: 1, weapons: ['smg'], at: 'arcade', spread: 4, boss: { health: 160, armor: 60, name: 'Loan shark' } }] },
      { type: 'buy', text: 'Buy the Starlight Arcade ($1,000)', front: 'arcade' },
      { type: 'talk', lines: [['lu', 'Coins in, clean money out. Welcome to business, Mateo. The SMGs at Ocho are yours to buy now.']] },
    ] },
  { id: 'spark', act: 'Act II · Neon Wars', title: 'Spark', giver: 'dex', start: LOC.club, pay: 400,
    reward: { cash: 3000, rep: 8 },
    steps: [
      { type: 'talk', lines: [['dex', "So you're the ghost everybody's whispering about. Dex Calder. Charmed."], ['dex', 'Los Lobos run a cash van down Ocean Drive every night. Torch it, and they blame me.'], ['mateo', 'Which starts a war you want.'], ['dex', 'Which starts a war we both want, darling.']] },
      { type: 'choice', prompt: 'Whose side are you really on?', options: [
        { label: "Dex's: torch the Lobos van", set: { spark: 'dex' }, journal: 'Torched the Lobos cash van for Dex Calder.', lines: [['mateo', 'Fine. One van, extra crispy.']] },
        { label: "Nobody's: tip off the Lobos and ambush Dex's arsonists", set: { spark: 'lobos' }, journal: "Betrayed Dex to the Lobos. Ocampo's people now trust Mateo, a little.", lines: [['mateo', 'Sure, Dex. Consider it done.'], ['narrator', 'Mateo made one phone call to the Lobos. Then he went hunting for the men Dex had already sent.']] },
      ] },
      { type: 'destroy', when: f => f.spark !== 'lobos', text: 'Wreck the Lobos cash van', vehicle: { kind: 'van', color: '#1b1b22', at: { x: 236.4, z: -200 }, heading: 0 } },
      { type: 'kill', when: f => f.spark === 'lobos', text: "Ambush Dex's arsonists on the Strip", squad: [{ faction: 'calder', n: 5, weapons: ['pistol', 'smg'], at: { x: 170, z: -160 }, spread: 14 }] },
      { type: 'evade', text: 'Lose the heat', stars: 3 },
      { type: 'talk', lines: f => f.spark === 'lobos' ? [['thug', "Ocampo heard what you did, Vega. He says the door is open. For now."], ['mateo', 'Tell him I said thanks. For now.']] : [['dex', "Ha! The whole Strip's on fire and the Lobos are pointing at me. Partner, I like you. Come to Prisma soon."]] },
    ] },
  { id: 'velvet', act: 'Act II · Neon Wars', title: 'Velvet Rope', giver: 'dex', start: LOC.club, hour: 22, pay: 500,
    reward: { cash: 5000, rep: 10 },
    steps: [
      { type: 'talk', when: f => f.collectors === 'hired', lines: [['thug', "Boss, heads up. Calder's paying his boys triple tonight. Me and the guys turned him down. We've got your back inside."]] },
      { type: 'talk', lines: [['dex', 'Celebrity night at Club Prisma. Velvet rope, champagne, the works.'], ['dex', "Funny thing, Vega. Ocampo offered me more for your head than you'll make in a lifetime."], ['mateo', 'You always did talk too much, Dex.']] },
      { type: 'kill', text: "Survive Calder's crew. Take out Dex", dexTurns: true, squad: [{ faction: 'calder', n: f => 7 + (f.spark === 'lobos' ? 2 : 0) - (f.collectors === 'hired' ? 3 : 0), weapons: ['smg', 'pistol', 'smg'], at: 'club', spread: 18 }, { faction: 'calder', outfit: 'dex', n: 1, weapons: ['smg'], at: 'club', spread: 3, boss: { health: 320, armor: 120, name: 'Dex Calder' } }] },
      { type: 'evade', text: 'Lose the cops', stars: 3 },
      { type: 'talk', lines: [['lu', "You took Prisma? Mateo, it's yours now. Kevlar's at the bodega, and Ocho has shotguns. Just don't make me count bodies."]] },
    ] },
  { id: 'harbor', act: 'Act II · Neon Wars', title: 'Harbor Deal', giver: 'okafor', start: LOC.union, pay: 600,
    reward: { cash: 6000, rep: 10 },
    steps: [
      { type: 'talk', lines: [['okafor', 'Every container in Port Solano pays me, Mister Vega. Except the Okeelanta boys.'], ['okafor', "They're hiding a shipment by the cranes. Remind them, then deliver my car to Sunset Marina. Quickly."]] },
      { type: 'goto', text: 'Go to the Port Solano cranes', loc: 'docks' },
      { type: 'kill', text: 'Clear out the Okeelanta crew', squad: [{ faction: 'okeelanta', n: 7, weapons: ['shotgun', 'pistol', 'shotgun'], at: { x: -195, z: -200 }, spread: 18 }] },
      { type: 'talk', lines: [['mateo', "Crates of cash under the tarps. Okafor didn't mention that."]] },
      { type: 'choice', prompt: 'The Okeelanta shipment is pure cash.', options: [
        { label: "Deliver it to Okafor, as promised", set: { okafor: 'ally' }, journal: 'Delivered the shipment to Marguerite Okafor. The Harbor Union is an ally.', lines: [['mateo', 'A deal is a deal.']] },
        { label: 'Keep it (+$6,000), and make an enemy of the Union', set: { okafor: 'enemy' }, cash: 6000, journal: 'Stole the Union shipment. The Harbor Union wants Mateo dead.', lines: [['mateo', "Okafor can find another errand boy."]] },
      ] },
      { type: 'steal', when: f => f.okafor === 'ally', text: "Get in the Union's car", kinds: ['muscle'], spawnCar: { kind: 'muscle', color: '#e67e22', x: -180, z: -166, heading: Math.PI / 2 } },
      { type: 'drive', when: f => f.okafor === 'ally', text: 'Deliver it to Sunset Marina before time runs out', loc: 'marina', r: 7, time: 110 },
      { type: 'kill', when: f => f.okafor === 'enemy', text: 'Union enforcers want their money back. Survive', squad: [{ faction: 'union', n: 6, weapons: ['shotgun', 'smg', 'pistol'], at: { x: -180, z: -150 }, spread: 16 }] },
      { type: 'talk', lines: f => f.okafor === 'ally' ? [['okafor', 'Punctual. The Union remembers its friends. Ocho will sell you a rifle now, and the marina is for sale.']] : [['okafor', 'You have made an expensive mistake, Mister Vega. The Union never forgets.']] },
    ] },
  { id: 'swamp', act: 'Act III · Paradise Lost', title: 'Swamp Thunder', giver: 'lu', start: LOC.bodega, hour: 22, pay: 800,
    reward: { cash: 10000, rep: 12 },
    steps: [
      { type: 'talk', lines: [['lu', "Haldane's vice squad raids the Okeelanta lab tonight. If you want the swamp routes, get there first."], ['mateo', 'And Skip Thibodeaux?'], ['lu', 'Skip never surrenders. Be careful.']] },
      { type: 'goto', text: 'Reach the Okeelanta lab', loc: 'lab' },
      { type: 'kill', text: 'Take the lab from the Okeelanta Boys', squad: [{ faction: 'okeelanta', n: 8, weapons: ['shotgun', 'rifle', 'pistol'], at: { x: -200, z: -40 }, spread: 20 }, { faction: 'okeelanta', n: 1, weapons: ['shotgun'], at: { x: -200, z: -40 }, spread: 4, boss: { health: 300, armor: 100, name: 'Skip Thibodeaux' } }] },
      { type: 'choice', prompt: 'Skip Thibodeaux is down, but breathing.', options: [
        { label: 'Finish him', set: { skip: 'dead' }, journal: 'Executed Skip Thibodeaux. The Okeelanta Boys are finished.', lines: [['skip', 'Do it then, city boy.'], ['narrator', 'Mateo did.']] },
        { label: 'Spare him. The swamp will owe you', set: { skip: 'spared' }, journal: "Spared Skip Thibodeaux. The swamp owes Mateo a favor.", lines: [['skip', "...You're a strange kind of killer, Vega. When you need the swamp, the swamp will come."]] },
      ] },
      { type: 'talk', lines: [['haldane', 'This is Detective Haldane. Vega, you are surrounded. Put it down.'], ['mateo', "Detective, you're late again."]] },
      { type: 'evade', text: "Escape Haldane's raid", stars: 4 },
      { type: 'talk', lines: [['lu', "You're alive. Mateo... how many more? Tactical plates are at the bodega. I hope you don't need them."]] },
    ] },
  { id: 'paradise', act: 'Act IV · The King of Solis Bay', title: 'Paradise Falls', giver: 'lu', start: LOC.bodega, hour: 21, pay: 1500,
    reward: { cash: 50000, rep: 30 },
    steps: [
      { type: 'talk', lines: [['lu', "Ocampo's anniversary gala is tonight at the estate. Every ally he had is gone. It's just him now."], ['lu', 'Before you go... what am I to you, Mateo? Partner, or liability?']] },
      { type: 'choice', prompt: 'What happens to Lu?', options: [
        { label: 'Cut Lu out of the business to protect her', set: { lu: 'safe' }, lines: [['mateo', "You're out, Lu. Clean books, clean hands. It's the only way you live through this."], ['lu', "...Then come back alive, idiot."]] },
        { label: 'Keep Lu inside, whatever it costs', set: { lu: 'inside' }, lines: [['mateo', "I can't do this without you. You're in."], ['lu', 'Then we finish it together.']] },
      ] },
      { type: 'talk', lines: f => allyLines(f) },
      { type: 'goto', text: 'Storm the Ocampo estate', loc: 'villa' },
      { type: 'kill', text: "Break through Ocampo's guards", squad: [{ faction: 'lobos', n: f => Math.max(4, 12 - allies(f) * 2 - (f.lu === 'inside' ? 2 : 0) - (f.spark === 'lobos' ? 2 : 0)), weapons: ['rifle', 'smg', 'pistol', 'shotgun'], at: { x: -200, z: 196 }, spread: 22 }] },
      { type: 'kill', when: f => f.okafor === 'enemy', text: 'The Union picked tonight for revenge. Fight them off too', squad: [{ faction: 'union', n: 5, weapons: ['shotgun', 'rifle'], at: { x: -185, z: 175 }, spread: 12 }] },
      { type: 'kill', text: 'Finish Rafael Ocampo', squad: [{ faction: 'lobos', outfit: 'ocampo', n: 1, weapons: ['rifle'], at: { x: -200, z: 205 }, spread: 3, boss: { health: 520, armor: 200, name: 'Rafael Ocampo' } }, { faction: 'lobos', n: 4, weapons: ['rifle'], at: { x: -200, z: 205 }, spread: 10 }] },
      { type: 'talk', lines: [['ocampo', 'You were like a son to me, Mateo.'], ['mateo', 'You put your son in the harbor, Rafael.']] },
      { type: 'choice', prompt: 'Choose your ending', options: [
        { label: 'The Throne: rule Solis Bay alone', set: { ending: 'throne' }, lines: f => [['narrator', 'Mateo Vega took the city, and the city took everything else. At dawn he stood on the villa balcony, richer than anyone in Solis Bay, and entirely alone.'], ...epilogue(f)] },
        { label: 'The Tide Out: hand it to Lu and sail south', set: { ending: 'tide' }, lines: f => [['narrator', f.lu === 'inside' ? "Mateo signed everything over to Lu, who had bled beside him all night, and sailed south before sunrise." : "Mateo signed the fronts over to Lu's clean companies and sailed south before sunrise. Free, and haunted, and still looking back at the neon."], ...epilogue(f)] },
        { label: 'The Council: share the city with your allies', when: f => allies(f) >= 3, set: { ending: 'council' }, lines: f => [['narrator', 'No kings this time. The crew, the Union and the swamp each took a seat at Mateo\'s table, and for one summer Solis Bay knew something like peace.'], ...epilogue(f)] },
      ] },
    ] },
];
// Allies you earned through your choices, and what they say before the finale.
function allies(f) { return (f.collectors === 'hired') + (f.okafor === 'ally') + (f.skip === 'spared'); }
function allyLines(f) {
  const L = [];
  if (f.collectors === 'hired') L.push(['thug', 'The crew is with you, boss. We hit the east wall when you go in.']);
  if (f.okafor === 'ally') L.push(['okafor', "My dockers will block the road behind the estate. Nobody reinforces Ocampo tonight."]);
  if (f.skip === 'spared') L.push(['skip', "Told you the swamp would come. My boys took out his boats."]);
  if (!L.length) L.push(['mateo', 'No friends, no favors. Just me.']);
  return L;
}
function epilogue(f) {
  const L = [];
  L.push(['narrator', f.lu === 'safe' ? 'Lu Reyes opened a second bodega that winter, with clean books and no questions.' : f.ending === 'throne' ? 'Lu stayed inside, and the inside changed her. She stopped answering his calls.' : 'Lu ran the fronts like she ran the bodega: fair, tough, and on time.']);
  if (f.okafor === 'enemy') L.push(['narrator', 'The Harbor Union never forgave the stolen shipment. Every container that came in after was searched for his name.']);
  if (f.skip === 'spared') L.push(['narrator', 'Out in the swamp, Skip Thibodeaux raised a glass to the strange kind of killer who let him live.']);
  if (f.spark === 'lobos') L.push(['narrator', 'The Lobos who had trusted him learned too late what that was worth.']);
  return L;
}
const GIVER_OUTFIT = { lu: OUTFITS.lu, benny: OUTFITS.benny, dex: OUTFITS.dex, okafor: OUTFITS.okafor };

export class StoryMode {
  constructor(game) {
    this.g = game; this.mission = null; this.stepIdx = 0; this.state = 'idle'; this.talkingTo = null; this.contact = null; this.timer = 0;
  }
  get next() { return MISSIONS.find(m => !this.g.progress.done.has(m.id)); }
  get complete() { return !this.next; }

  // Place the next mission's contact + start marker.
  refresh() {
    const g = this.g; if (this.contact) { g.npcs.remove(this.contact); this.contact = null; }
    g.items.removeMarker('mission');
    const m = this.next; if (!m || this.mission) return;
    if (m.giver) { const p = m.giver === 'benny' ? LOC.bennyPed : m.start; this.contact = g.npcs.spawnContact(m.giver, GIVER_OUTFIT[m.giver], p.x + 1.2, p.z + 1.2, 0); }
    g.items.marker('mission', m.start.x, m.start.z, '#ff2f8f', `${m.title}`, { any: true, r: 1.8 });
  }

  start(m = this.next) {
    const g = this.g; if (!m || this.mission) return;
    this.mission = m; this.stepIdx = -1; this.earned = 0; g.items.removeMarker('mission');
    if (m.hour !== undefined) g.world.setHour(m.hour);
    if (m.id === 'prologue') { g.player.teleport(m.start.x, m.start.z, Math.PI); g.rig.snap = true; g.rig.yaw = Math.PI; }
    g.hud.titleCard(m.act, m.title); g.sfx.sting();
    setTimeout(() => this._advance(), 2600);
    this.state = 'card';
  }

  _loc(s) { if (typeof s === 'string') { const l = LOC[s]; const lm = this.g.world.landmarks; if (s === 'arcade' && lm.STARLIGHT) return lm.STARLIGHT; if (s === 'club' && lm.PRISMA) return lm.PRISMA; return l; } return s; }

  _advance() {
    const g = this.g, m = this.mission; if (!m) return;
    if (this.stepIdx >= 0) this._pay(this.step);
    this.stepIdx++; this._cleanupStep();
    while (this.step && this.step.when && !this.step.when(g.progress.flags)) this.stepIdx++;
    const s = this.step;
    if (!s) return this._complete();
    this.state = 'run'; this.timer = s.time || 0; this.target = null; g.hud.objective('');
    switch (s.type) {
      case 'talk': this._talk(typeof s.lines === 'function' ? s.lines(g.progress.flags) : s.lines); break;
      case 'goto': case 'drive': { const p = this._loc(s.loc) || s; this.target = { x: p.x, z: p.z }; g.items.marker('obj', p.x, p.z, '#ffd36b', s.text, { r: s.r || 2, any: true }); g.hud.objective(s.text); break; }
      case 'kill': {
        this.target = null; let total = 0;
        if (s.dexTurns && this.contact) { g.npcs.remove(this.contact); this.contact = null; }
        for (const sq of s.squad) {
          const at = this._loc(sq.at);
          const count = typeof sq.n === 'function' ? sq.n(g.progress.flags) : sq.n;
          for (let i = 0; i < count; i++) {
            const a = Math.random() * 6.28, r = Math.random() * sq.spread;
            const n = g.npcs.spawnEnemy(sq.faction, at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, sq.weapons[i % sq.weapons.length], { group: 'mission', outfit: sq.outfit, alerted: Math.random() < 0.5, ...(sq.boss ? { health: sq.boss.health, armor: sq.boss.armor, boss: true } : {}) });
            if (sq.boss) n.bossName = sq.boss.name;
            total++;
          }
        }
        this.killTotal = total; g.hud.objective(s.text, `0/${total}`); break;
      }
      case 'steal': if (s.spawnCar) { const c = s.spawnCar; this.car = g.spawner.spawnParked(c.x, c.z, c.heading, c.kind, c.color); this.car.keep = true; this.target = { x: c.x, z: c.z }; } g.hud.objective(s.text); break;
      case 'evade': g.wanted.heat = Math.max(g.wanted.heat, STAR_HEAT[s.stars - 1] + 1); g.wanted.stars = Math.max(g.wanted.stars, s.stars); g.wanted.lastKnown.copy(g.player.pos); g.wanted.cooldown = 0; g.hud.objective(s.text); g.voice.bark('dispatch', ['All units, all units, suspect sighted. Converge on his position.'], 'dispatch', 1); break;
      case 'destroy': { const v = s.vehicle; this.car = g.spawner.spawnTarget(v.kind, v.color, v.at.x, v.at.z, v.heading); this.car.health = 140; g.hud.objective(s.text); break; }
      case 'buy': { const f = FRONTS[s.front], p = this._loc(f.loc); g.progress.unlocked.add(f.unlock); g.onProgress?.(); this.target = { x: p.x, z: p.z }; g.hud.objective(s.text); if (g.progress.fronts.has(s.front)) setTimeout(() => this._advance(), 50); break; }
      case 'choice': this._choice(s); break;
      case 'survive': g.hud.objective(s.text); break;
    }
  }
  get step() { return this.mission?.steps[this.stepIdx]; }
  _pay(s) {
    if (!s || s.type === 'talk' || s.type === 'choice') return;
    const cash = this.mission.pay, g = this.g; g.addCash(cash); g.addRep(1); this.earned += cash;
    g.hud.stepDone(`+$${cash.toLocaleString()} · +1 Rep`); g.sfx.stepDone();
  }
  async _talk(lines) {
    const g = this.g; document.body.classList.add('cinema'); g.post.vhs.enabled = true; this.state = 'talk'; this.skip = false;
    for (const [spk, text] of lines) {
      if (!this.mission) break;
      this.talkingTo = spk; await Promise.race([g.voice.say(spk, text), new Promise(r => { this._skipLine = r; })]);
      g.voice.stop(); await new Promise(r => setTimeout(r, 180));
    }
    this.talkingTo = null; document.body.classList.remove('cinema'); g.post.vhs.enabled = g.settings.vhs;
    if (this.mission) this._advance();
  }
  skipLine() { this._skipLine?.(); }
  _choice(s) {
    const g = this.g; this.state = 'choice';
    const opts = s.options.filter(o => !o.when || o.when(g.progress.flags));
    g.hud.choice(s.prompt, opts.map(o => o.label), (i) => {
      const o = opts[i], f = g.progress.flags; Object.assign(f, o.set);
      if (o.journal) (f.journal = f.journal || []).push(o.journal);
      if (o.cash) g.addCash(o.cash);
      g.hud.toast('This will be remembered.', 2.2); g.save();
      this.state = 'run'; this._talkThenAdvance(typeof o.lines === 'function' ? o.lines(f) : o.lines);
    });
  }
  async _talkThenAdvance(lines) { this.stepIdx = this.stepIdx; await this._talk(lines); }
  _cleanupStep() { this.g.items.removeMarker('obj'); }

  fail(reason) {
    const g = this.g, m = this.mission; if (!m) return;
    const show = () => { g.hud.big('MISSION FAILED', 'failed', 2.8); g.hud.toast(reason, 3); g.sfx.fail(); }; if (g.wastedT || g.bustedT) setTimeout(show, 3000); else show();
    this._end(); g.voice.stop(); document.body.classList.remove('cinema');
  }
  _end() {
    const g = this.g; g.npcs.clearGroup('mission'); g.items.removeMarker('obj'); g.hud.objective('');
    if (this.car && this.car.role !== 'player') { this.car.keep = false; }
    this.car = null; this.mission = null; this.state = 'idle'; setTimeout(() => this.refresh(), 3000);
  }
  _complete() {
    const g = this.g, m = this.mission, r = m.reward;
    g.progress.done.add(m.id); g.progress.unlocked.add(m.id); g.addCash(r.cash); g.addRep(r.rep);
    g.hud.passed(m.title, r.cash + this.earned, r.rep); g.sfx.passed();
    this._end(); g.onProgress?.(); g.save();
    if (m.id === 'paradise') setTimeout(() => g.hud.ending(g.progress.flags), 4500);
  }

  update(dt) {
    const g = this.g, P = g.player, s = this.step;
    if (!this.mission) {
      // start the next mission by stepping into its marker and pressing E
      const m = this.next; if (m && m.giver === null && !g.progress.done.size && g.mode === 'story' && !this._autoStarted) { this._autoStarted = true; this.start(m); }
      return;
    }
    if (this.state !== 'run' || !s) return;
    if (P.dead) return this.fail('You were killed.');
    if (this.timer > 0) { this.timer -= dt; g.hud.timer(this.timer); if (this.timer <= 0) return this.fail('Out of time.'); } else g.hud.timer(0);
    const v = P.vehicle;
    switch (s.type) {
      case 'goto': if (Math.hypot(P.pos.x - this.target.x, P.pos.z - this.target.z) < (s.r || 2) + (v ? 2 : 0)) this._advance(); break;
      case 'drive': if (v && Math.hypot(P.pos.x - this.target.x, P.pos.z - this.target.z) < (s.r || 4) + 1) this._advance(); else if (!v) g.hud.objective(s.text + ' (get in a car)'); else g.hud.objective(s.text); break;
      case 'kill': {
        const left = g.npcs.alive('mission').length; g.hud.objective(s.text, `${this.killTotal - left}/${this.killTotal}`);
        const boss = g.npcs.alive('mission').find(n => n.boss); g.hud.boss(boss ? { name: boss.bossName, hp: boss.health / boss.maxHealth, armor: boss.armor } : null);
        if (left === 0) { g.hud.boss(null); this._advance(); }
        else { // point at the nearest enemy
          let best = null, bd = 1e9; for (const n of g.npcs.alive('mission')) { const d = Math.hypot(n.pos.x - P.pos.x, n.pos.z - P.pos.z); if (d < bd) { bd = d; best = n; } }
          this.target = best ? { x: best.pos.x, z: best.pos.z } : null;
        }
        break;
      }
      case 'steal': if (v && (!s.kinds || s.kinds.includes(v.kind)) && (!s.spawnCar || v === this.car || !s.kinds)) this._advance(); break;
      case 'evade': if (g.wanted.stars === 0) this._advance(); break;
      case 'destroy': if (this.car) { this.target = { x: this.car.pos.x, z: this.car.pos.z }; if (this.car.disabled) this._advance(); } break;
      case 'buy': if (g.progress.fronts.has(s.front)) this._advance(); break;
    }
  }
}
