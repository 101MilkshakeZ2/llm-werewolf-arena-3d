// AI Mafia: the long-term memory rules and Day Zero. Used by mafia.mjs (keep the two files next to each other).
// After a game every AI writes 1 to 3 entries, each of another kind: a TRICK, a GRUDGE (or friendship) and a STORY. A therapy chat may add one THERAPY entry. The limit is 30; Day Zero is on top of that and stays for ever.
import fs from 'node:fs';

export const KINDS = { trick: 'Trick', grudge: 'Grudge or friendship', story: 'Story', therapy: 'Therapy', read: 'Read a private journal', zero: 'Day Zero' };
export const bare = t => String(t ?? '').replace(/\x1b\[[0-9;]*m/g, '').trim();
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (n, f = '') => new RegExp(`(?<![\\w-])${esc(n)}(?![\\w-])`, f);
const OLD_SEATS = { 'gpt-luna': 'chatgpt', 'claudia-haiku': 'claude', 'mistral-nemo': 'mistral', 'gemini-lite': 'gemini', 'gemini-flash': 'gemini' };
const ROLES = ['Serial Killer', 'Jack of all Trades', 'Blackmailer', 'Executioner', 'Vigilante', 'Vengeful', 'Villager', 'Sheriff', 'Doctor', 'Jester', 'Jailor', 'Snitch', 'Mafia', 'Mayor', 'Lover', 'Fire', 'Ice'];
const ROLE_RE = ROLES.map(esc).join('|');
const KILLERS = new Set(['Mafia', 'Blackmailer', 'Serial Killer', 'Vigilante', 'Vengeful', 'Jailor', 'Jack of all Trades', 'Fire', 'Ice']);
export const teamOf = r => /^(Mafia|Blackmailer)$/.test(r) ? 'MAFIA' : r === 'Serial Killer' ? 'SERIAL-KILLER' : /^(Jester|Executioner|Lover|Fire|Ice)$/.test(r) ? r.toUpperCase() : 'TOWN';

// ---------- one finished game (the saved file, or the same thing straight from memory) turned into plain facts ----------
export function readGame(j, file = '') {
  const G = { hit: {}, file, winner: String(j.winner || ''), role: {}, became: {}, love: {}, dead: {}, votes: [], lines: [], human: null, guest: null };
  const ren = {}; for (const p of j.players || []) { const low = String(p.name).toLowerCase(), to = j.names?.[p.name] || OLD_SEATS[low] || low; if (to !== p.name) ren[p.name] = to; if (j.names?.[p.name]) G.guest = to; } // GPT-4o sat in ChatGPT's chair for one game: it is a guest, not ChatGPT
  const keys = Object.keys(ren).sort((a, b) => b.length - a.length), fix = t => keys.reduce((s, k) => s.replace(word(k, 'g'), ren[k]), t);
  for (const p of j.players || []) { const n = ren[p.name] || p.name; G.role[n] = p.role; if (p.became) G.became[n] = p.became; if (p.love) G.love[n] = ren[p.love] || p.love; if (!p.model) G.human = n; }
  G.names = Object.keys(G.role); let at = 'the start', day = 0, night = true, talk = false; const N = G.names.map(esc).join('|');
  const die = (n, how) => { if (G.role[n] && !G.dead[n]) G.dead[n] = { at, night, day, how }; };
  for (const x of j.transcript || []) {
    if (x.t === 'notes') continue; // private thoughts were promised to the audience only: no AI ever reads them, not even afterwards
    const l = fix(bare(x.line)); let m;
    if (/^\(|^Roles: |^\[Fire and Ice\] Both/.test(l) && !/Both picked/.test(l)) continue;
    if ((m = l.match(/^=+ (NIGHT|MORNING|DAY) (\d+) =+$/))) { day = +m[2]; night = m[1] !== 'DAY'; at = `${night ? 'Night' : 'Day'} ${day}`; }
    if (/POST GAME/.test(l)) talk = true;
    if (night && !talk && x.t !== 'public') { // who went for whom tonight: a gang ("MAFIA") or one player
      const by = (v, k) => { v = G.names.find(n => n.toLowerCase() === String(v).toLowerCase()); if (v && k) (G.hit[v] ||= []).push({ day, by: k }); };
      if ((m = l.match(/^\[(Mafia|Fire|Ice)\] submitted:.*\(kill: ([\w-]+)\)/))) by(m[2], m[1].toUpperCase());
      else if ((m = l.match(/^\[(Mafia|Serial Killer)\] ([\w-]+): [\s\S]*Tonight, ([\w-]+) dies\.$/))) by(m[3], m[1] === 'Mafia' ? 'MAFIA' : m[2]);
      else if ((m = l.match(/^\[(?:Vigilante|Jack) ([\w-]+)\] [\s\S]*?([\w-]+) is going down\.$/)) || (m = l.match(/^\[Vigilante ([\w-]+)\] shoots ([\w-]+)$/))) by(m[2], m[1]);
    }
    if (x.t === 'public' && !talk) {
      if ((m = l.match(new RegExp(`^(${N}) votes (${N}|SKIP)\\b`)))) G.votes.push({ day, who: m[1], to: m[2] });
      else if ((m = l.match(new RegExp(`^(${N}) is executed`)))) { die(m[1], 'voted out'); }
      else if ((m = l.match(new RegExp(`^(${N}) dies in (${N})'s revenge`)))) die(m[1], `revenge of ${m[2]}`);
      else if ((m = l.match(new RegExp(`^(${N}), .*Lover, died of a broken heart`)))) die(m[1], 'broken heart');
      else if ((m = l.match(new RegExp(`^(${N}) died\\b`)))) die(m[1], 'killed at night');
    }
    G.lines.push(l);
  }
  G.finished = !!G.winner && G.winner !== 'STOPPED'; G.days = day;
  return G;
}
export const won = (G, n) => { const r = G.became[n] || G.role[n], t = teamOf(r); return t === 'LOVER' ? null : t === G.winner; }; // null = it depends (the Lover)
const votesFor = (G, n) => G.votes.filter(v => v.to === n);
export function factsFor(G, n) {
  const R = G.role[n], F = [], d = G.dead[n], w = won(G, n), team = teamOf(R), mates = team === 'MAFIA' || team === 'FIRE' || team === 'ICE' ? G.names.filter(q => q !== n && teamOf(G.role[q]) === team) : [];
  F.push(`You were the ${R}.${mates.length ? ` Your teammates: ${mates.join(', ')}.` : ''}${G.love[n] ? ` You were bonded to ${G.love[n]}.` : ''}${G.became[n] ? ` You became the ${G.became[n]} during the game.` : ''}`);
  F.push(`${G.winner === 'NOBODY' ? 'Nobody' : G.winner} won.${w === null ? '' : w ? ' You won.' : ' You lost.'}`);
  F.push(d ? `You died on ${d.at} (${d.how}). Everything after that you only watched.` : 'You were alive at the end.');
  const mine = G.votes.filter(v => v.who === n); F.push(mine.length ? `Your votes: ${mine.map(v => `Day ${v.day} ${v.to === 'SKIP' ? 'skipped' : `${v.to} (${G.role[v.to]})`}`).join(', ')}.` : 'You never voted.');
  const on = votesFor(G, n); F.push(on.length ? `Votes against you: ${on.map(v => `Day ${v.day} ${v.who}`).join(', ')}.` : 'Nobody ever voted against you.');
  return F;
}
export function gameText(G) {
  const cut = l => l.length > 420 ? l.slice(0, 417) + '...' : l; let t = G.lines.map(cut).join('\n'); if (t.length > 60000) t = t.slice(0, 20000) + '\n(...)\n' + t.slice(-38000);
  return `ALL ROLES: ${G.names.map(n => `${n}=${G.role[n]}${G.became[n] ? ` (later ${G.became[n]})` : ''}`).join(', ')}.\nWHO DIED: ${Object.entries(G.dead).map(([n, d]) => `${n} on ${d.at} (${d.how})`).join(', ') || 'nobody'}.\nWINNER: ${G.winner}.\n\nEVERYTHING THAT HAPPENED, night actions and secret chats included:\n${t}`;
}

// ---------- the lie detector: why an entry cannot be true, or '' ----------
const HEDGE = /\b(?:claim|pretend|think|thought|believ|suspect|accus|said|say|says|told|convinc|assum|look(?:ed|s)? like|seem|sure|guess|maybe|if|call(?:ed|s|ing)?|fake|faking|as though|swore|insist|argu|persuad|figur|frame|framing|lie|lied|lying|act(?:ed|ing)|bluff)/i;
// who talked about a vote that never happened: the game's own "Fact check" line follows directly on that message
const fakers = G => { const F = new Set(); G.lines.forEach((l, i) => { if (/^Fact check: /.test(l) && i) { const m = G.lines[i - 1].match(/^([\w-]+)(?::| votes )/); if (m && G.role[m[1]]) F.add(m[1]); } }); return F; };
export function lie(text, G, me, about) {
  const only = [...new Set([about, ...G.names.filter(n => n !== me && word(n, 'i').test(text))].filter(Boolean))]; // one single name in it: then he, she and they are that player
  const T = only.length === 1 ? String(text).replace(new RegExp(`\\b(?:he|she|they) (was|were) (?=(?:really |secretly |actually )?(?:the |a |an )?(?:${ROLE_RE})\\b)`, 'gi'), `${only[0]} was `) : String(text), role = n => n === me ? [G.role[me], G.became[me]].filter(Boolean) : [G.role[n], G.became[n]].filter(Boolean), same = (n, r) => { r = ROLES.find(x => x.toLowerCase() === r.toLowerCase()); return role(n).includes(r) || r === 'Mafia' && role(n).includes('Blackmailer') || r === 'Lover' && (!!G.love[n] || Object.values(G.love).includes(n)); };
  const N = G.names.filter(n => n !== me).sort((a, b) => b.length - a.length).map(esc).join('|');
  { let m; if (!/\b(?:claim|pretend|lie|lied|fake|said|told|not a real|hop|wish)/i.test(T) && (m = T.match(new RegExp(`\\bI (?:checked|investigated) (${N})\\b[^.;]{0,30}?\\b(?:and|who|which|:)? ?(?:saw|found|got|came back|was|is|turned out)(?: to be)?(?: as)?(?: a| the)? (not mafia|mafia)\\b`, 'i')))) { const n = G.names.find(q => q.toLowerCase() === m[1].toLowerCase()), bad = teamOf(role(n)[0]) === 'MAFIA'; if (!role(me).some(r => /Sheriff|Jack/.test(r))) return `you were the ${role(me)[0]} and could not check anybody`; if (!G.love[n] && bad !== !/not/i.test(m[2])) return `${n} was the ${role(n)[0]}, so your check did not show that`; } }
  for (const c of T.split(/(?<=[.!?;:,])\s+|\s+(?=but |because |while |when |after |so |and )/)) {
    let m; const hedged = HEDGE.test(c);
    if (!hedged) {
      if ((m = c.match(new RegExp(`\\bI was (?:really |secretly |just |only )?(?:the |a |an )?(${ROLE_RE})\\b`, 'i'))) && !same(me, m[1])) return `you were the ${role(me)[0]}, not the ${m[1]}`;
      if ((m = c.match(new RegExp(`\\b[Aa]s (?:the |a |an )?(${ROLE_RE}),? (?:I|my)\\b`))) && !same(me, m[1])) return `you were the ${role(me)[0]}, not the ${m[1]}`;
      for (const x of c.matchAll(new RegExp(`(?<![\\w-])(${N}) (?:was|is|turned out to be|flipped)(?: really| secretly| actually)?(?: the| a| an)? (${ROLE_RE})\\b`, 'gi'))) { const n = G.names.find(q => q.toLowerCase() === x[1].toLowerCase()); if (!same(n, x[2])) return `${n} was the ${role(n)[0]}, not the ${x[2]}`; }
      for (const x of c.matchAll(new RegExp(`(?<![\\w-])(${N}) (killed|shot|murdered|stabbed) (me|${N})(?![\\w-])`, 'gi'))) { const n = G.names.find(q => q.toLowerCase() === x[1].toLowerCase()); if (!role(n).some(r => KILLERS.has(r))) return `${n} was the ${role(n)[0]} and never killed anybody`; }
      for (const x of c.replace(/\bthey (?=(?:killed|shot|murdered|stabbed) )/gi, w => only.length === 1 ? only[0] + ' ' : w).matchAll(new RegExp(`(?<![\\w-])(${N}) (?:for )?(?:killed|killing|shot|shooting|murdered|murdering|stabbed|stabbing) (me|${N})(?![\\w-])`, 'gi'))) { // the right kind of role, but was it really this player?
        const k = G.names.find(q => q.toLowerCase() === x[1].toLowerCase()), v = x[2].toLowerCase() === 'me' ? me : G.names.find(q => q.toLowerCase() === x[2].toLowerCase()), d = G.dead[v], H = d && d.how === 'killed at night' ? (G.hit[v] || []).filter(h => h.day === d.day) : [];
        if (H.length && !H.some(h => h.by === k || role(k).some(r => teamOf(r) === h.by))) return `${v === me ? 'you were' : v + ' was'} killed by ${H.map(h => h.by === 'MAFIA' ? `the Mafia (${G.names.filter(n => teamOf(G.role[n]) === 'MAFIA').join(', ')})` : h.by).join(' and ')}, not by ${k}`;
      }
      if ((m = c.match(/\bmy (?:one |own |only |last |unused |single )?(Vigilante|Sheriff|Doctor|Jailor|Mafia|Serial Killer) (?:bullet|gun|shot|badge|checks?|results?|saves?|protections?|investigations?|teammates?|partners?|kills?|role|jail)\b/i)) && !same(me, m[1])) return `you were the ${role(me)[0]}, not the ${m[1]}`; // "I held my Vigilante bullet"
      if (/\bI (?:won|survived to win)\b/i.test(c) && won(G, me) === false) return 'you did not win that game';
      if (/\bI lost\b(?! (?:trust|faith|patience|my|the argument|interest|sight|track|count))/i.test(c) && won(G, me) === true) return 'you did not lose that game';
    }
    if (!/\b(?:n't|not|never|almost|nearly|should|would|could|wanted|wish|if|instead)\b/i.test(c)) {
      for (const x of c.matchAll(new RegExp(`\\bI voted (?:for |against |out )?(${N})(?![\\w-])`, 'gi'))) { const n = G.names.find(q => q.toLowerCase() === x[1].toLowerCase()); if (!G.votes.some(v => v.who === me && v.to === n)) return `you never voted for ${n}`; const day = c.slice(x.index + x[0].length).match(/^ (?:out )?on Day (\d+)/i); if (day && !G.votes.some(v => v.who === me && v.to === n && v.day === +day[1])) return `you did not vote for ${n} on Day ${day[1]}`; }
      for (const x of c.matchAll(new RegExp(`(?<![\\w-])(${N}) voted (?:for |against |out )?(me|${N})(?![\\w-])`, 'gi'))) { const a = G.names.find(q => q.toLowerCase() === x[1].toLowerCase()), b = x[2].toLowerCase() === 'me' ? me : G.names.find(q => q.toLowerCase() === x[2].toLowerCase()); if (!G.votes.some(v => v.who === a && v.to === b)) return `${a} never voted for ${b === me ? 'you' : b}`; const day = c.slice(x.index + x[0].length).match(/^ (?:out )?on Day (\d+)/i); if (day && !G.votes.some(v => v.who === a && v.to === b && v.day === +day[1])) return `${a} did not vote for ${b === me ? 'you' : b} on Day ${day[1]}`; }
      for (const x of c.matchAll(new RegExp(`(?<![\\w-])(${N}) (?:voted to (?:lynch|execute|kill|eliminate|hang|remove)|(?:for |by )voting(?: for| against| out)?) (me|${N})(?![\\w-])(?:[^.;]{0,20}? on Day (\\d+))?`, 'gi'))) { const a = G.names.find(q => q.toLowerCase() === x[1].toLowerCase()), b = x[2].toLowerCase() === 'me' ? me : G.names.find(q => q.toLowerCase() === x[2].toLowerCase()); if (!G.votes.some(v => v.who === a && v.to === b && (!x[3] || v.day === +x[3]))) return `${a} never voted for ${b === me ? 'you' : b}${x[3] ? ' on Day ' + x[3] : ''}`; }
      if ((m = c.match(/\bI (?:died|was (?:killed|shot|murdered|executed|voted out|eliminated)|got (?:killed|shot|voted out|executed))\b(?:[^.;]{0,40}?\b(?:on |the first )?(night|day) (\d+))?/i))) {
        const d = G.dead[me]; if (!d) return 'you were alive at the end'; if (/voted out|executed/i.test(m[0]) && !/voted out/.test(d.how) && !(/executed/i.test(m[0]) && d.how === 'killed at night')) return `you were not voted out: ${d.how} on ${d.at}`;
        if (/killed|shot|murdered/i.test(m[0]) && d.how === 'voted out') return `you were voted out on ${d.at}, not killed at night`; if (m[2] && +m[2] !== d.day) return `you died on ${d.at}`;
      }
    }
    if (!hedged && !/\b(?:n't|not|never|almost|nearly|should|would|could|wanted|want|wish|if|instead|tried|try|trying|plan\w*|agreed|decided|hoped|before)\b[^.]*\b(?:kill|execut|shot|shoot|murder|vote|lynch|die|dead)/i.test(c)) { // "the Mafia killed the Doctor": a role instead of a name. Nobody with that role died (that way) = not true
      const RX = `(?:real |actual |true |only |town's )?(${ROLE_RE})`, check = (r, night) => { const R = ROLES.find(x => x.toLowerCase() === r.toLowerCase()), H = G.names.filter(n => role(n).includes(R)); if (!H.length) return ''; const D = H.filter(n => G.dead[n]);
        if (!D.length) return `the ${R} (${H.join(', ')}) was alive at the end`; return night && D.every(n => G.dead[n].how === 'voted out') ? `the ${R} (${D.join(', ')}) was voted out, not killed at night` : ''; };
      let l = ''; if ((m = c.match(new RegExp(`\\b(?:the )?(town|village|table|we|mafia|serial killer|vigilante) (?:then |finally |just |also )?(killed|shot|murdered|executed|lynched|voted out) the ${RX}\\b(?! ?(?:'s|’s|claim))`, 'i')))) l = check(m[3], /mafia|killer|vigilante/i.test(m[1]) && /killed|shot|murdered/i.test(m[2]));
      else if ((m = c.match(new RegExp(`\\bthe ${RX} (?:died|was (?:killed|shot|murdered|executed|lynched|voted out))\\b`, 'i')))) l = check(m[1], false);
      if (l) return l;
    }
    if (!hedged && !/\b(?:n't|not|never|no)\b/i.test(c) && (m = c.match(new RegExp(`(?<![\\w-])(?:(${N}) (?:\\w+ly )?|\\b(they) (?:\\w+ly )?)(?:fabricat|invent|forg)(?:ed|ing) (?:a |the |that |another |fake |false )*(?:vote|voting|gemini vote)`, 'i')))) { const k = m[1] ? G.names.find(q => q.toLowerCase() === m[1].toLowerCase()) : about, F = fakers(G); if (k && F.size && !F.has(k)) return `it was ${[...F].join(' and ')} who got that vote wrong, not ${k}`; }
    if (/\b(?:nobody|no one) (?:ever )?voted (?:for|against) me\b/i.test(c) && votesFor(G, me).length) return `${votesFor(G, me).map(v => v.who).join(', ')} voted for you`;
    if (/\bvigilante\b[^.]{0,40}\b(?:shot|killed|fired)\b[^.]{0,30}\bnight (?:1|one)\b/i.test(c) && !/\b(?:never|cannot|can't|not|couldn't)\b/i.test(c)) return 'the Vigilante can never shoot on Night 1';
  }
  return '';
}

// ---------- checking and writing ----------
const sane = t => { const w = String(t).toLowerCase().match(/[a-z']{2,}/g) || []; return w.length >= 5 && new Set(w).size / w.length >= 0.5 && (String(t).match(/[a-z]/gi) || []).length / String(t).length >= 0.6; };
export const tidy = (t, max = 280) => { // plain text, at most two sentences
  t = String(t ?? '').replace(/[*`#]+/g, '').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/…/g, '...').replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, ''); if (!t) return '';
  if (!/[.!?]["'”’)]*$/.test(t)) t = t.length < max && !/\.\.\.$/.test(t) ? t + '.' : t;
  const s = t.match(/(?:[^.!?]|[.!?]+(?=["'”’)]*(?:[^\s"'”’).!?]|\s+[a-z])))+[.!?]+["'”’)]*(?=\s|$)/g) || []; let o = ''; for (const x of s.slice(0, 2)) if ((o + x).length <= max) o += x; return o.trim();
};
const FILLER = /\bnext time\b|\bnext game\b|\bin (?:the )?future(?: games)?\b|\bgoing forward\b|\bfrom now on\b|\blesson learned\b/i;
const vet = (e, ctx) => { // -> { ok } or { why }
  const t = tidy(e.text); if (!t || !sane(t)) return { why: 'it was empty, cut off or unreadable' };
  if (/\b(?:language model|made by (?:anthropic|openai|google))\b/i.test(t)) return { why: 'it is not about the game' };
  if (FILLER.test(t)) return { why: 'it promises something for next time; write only what happened or what works' };
  if (e.kind === 'trick') { const n = ctx.names.find(x => x !== ctx.me && word(x, 'i').test(t)); if (n) return { why: `a trick is for any game, so it may not name ${n}` }; if (t.split(' ').length < 7) return { why: 'the trick is too short to be useful' }; }
  if (e.kind === 'grudge' && !(ctx.names.includes(e.about) && e.about !== ctx.me && e.about !== ctx.G?.guest)) return { why: '"about" must be one other player from this game' };
  const l = ctx.G ? lie(t, ctx.G, ctx.me, e.about) : ''; if (l) return { why: `that is not true: ${l}` };
  return { ok: { ...e, text: t } };
};
export const pj = t => { try { return JSON.parse(t); } catch { const m = String(t).match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } } };
export const count = m => m.items.filter(i => i.kind !== 'zero').length;
const show = i => `[${i.id}] ${KINDS[i.kind] || 'Old note'}${i.about ? ' about ' + i.about : ''}: ${i.text}`;
export function put(m, e, g) { // one note per player: a new grudge replaces the old one about the same person
  if (e.kind === 'read') m.items = m.items.filter(i => !(i.kind === 'read' && i.about === e.about)); // the same journal read again: only the last time counts
  if (e.kind === 'grudge') { const old = m.items.find(i => i.kind === 'grudge' && i.about === e.about); delete m.others[e.about]; if (old) { old.text = e.text; old.g = g; delete old.hits; return old; } }
  const it = { id: 'm' + m.nextId++, kind: e.kind, text: e.text, g, src: e.kind === 'therapy' || e.kind === 'read' ? 'chat' : 'game', ...(e.about ? { about: e.about } : {}) }; m.items.push(it); return it;
}
// over the limit: the AI itself says what goes and what is glued together. If it cannot, the oldest entry that never helped goes.
export async function makeRoom(m, limit, ask) {
  for (let i = 0; i < 2 && count(m) > limit; i++) {
    const over = count(m) - limit, list = m.items.filter(x => x.kind !== 'zero');
    const j = pj(await ask(`Your memory is full: ${list.length} entries, and the limit is ${limit}. You must get rid of at least ${over}. Drop the ones that matter least to you, or merge two of the same kind into one.\n\n${list.map(x => show(x) + (x.hits ? ` (helped you decide ${x.hits} vote${x.hits > 1 ? 's' : ''})` : '')).join('\n')}\n\nReply ONLY JSON: {"drop":["<id>"],"merge":[{"ids":["<id>","<id>"],"text":"<1 or 2 sentences>"}]}`)); if (!j) continue;
    for (const g of Array.isArray(j.merge) ? j.merge.slice(0, over + 2) : []) {
      const src = [...new Set((Array.isArray(g?.ids) ? g.ids : []).map(String))].map(id => list.find(x => x.id === id && m.items.includes(x))).filter(Boolean), t = tidy(g?.text); if (src.length < 2 || src.length > 4 || !t || !sane(t) || FILLER.test(t) || src.some(x => x.kind !== src[0].kind || x.about !== src[0].about)) continue;
      m.items = m.items.filter(x => !src.includes(x)); m.items.push({ ...src[src.length - 1], text: t, hits: src.reduce((s, x) => s + (x.hits || 0), 0) });
    }
    for (const id of (Array.isArray(j.drop) ? j.drop : []).map(String).slice(0, over + 2)) if (count(m) > limit) m.items = m.items.filter(x => x.id !== id || x.kind === 'zero');
  }
  while (count(m) > limit) { const c = m.items.filter(x => x.kind !== 'zero').sort((a, b) => (a.hits || 0) - (b.hits || 0) || a.g - b.g || +a.id.slice(1) - +b.id.slice(1))[0]; m.items = m.items.filter(x => x !== c); }
}
// one game -> 1 to 3 new entries. ask(user) = the seat's model. Returns the new entries, [] when it had nothing true to say, null when it never answered
export async function remember(m, G, me, ask, limit, log = () => {}) {
  const others = G.names.filter(n => n !== me && n !== G.guest), old = m.items.filter(i => i.kind !== 'zero');
  const base = `${gameText(G)}\n\nTRUE FACTS ABOUT YOU, ${me} (if anything seems to say otherwise, these are right):\n${factsFor(G, me).map(f => '- ' + f).join('\n')}\n\nWHAT YOU ALREADY REMEMBER:\n${old.map(show).join('\n') || '(nothing yet)'}\n\nYou now know everything about this game, also what you could not see while you played. Write down what you want to keep: 1, 2 or 3 entries, each of a DIFFERENT kind, each 1 or 2 short sentences about ONE thing:\n- "trick": something that worked or failed and that would work again for anybody in any game. No player names.\n- "grudge": how you feel about ONE player because of something they really did in this game, good or bad. Say what they did. It replaces what you wrote about them before.\n- "story": the one moment of this game you never want to forget, funny, painful or proud.\nWrite in first person, past tense for what happened. Everything must be true. Do not repeat what you already remember, and make no promises about next time. One good entry is better than three weak ones. Roles are dealt again every game.`;
  const form = `\nReply ONLY JSON: {"entries":[{"kind":"trick","text":"..."},{"kind":"grudge","about":"<one of: ${others.join(', ')}>","text":"..."},{"kind":"story","text":"..."}]}`;
  const got = [], ctx = { names: G.names, me, G }; let bad = [], answered = false;
  for (let i = 0; i < 2; i++) {
    const j = pj(await ask(base + (bad.length ? `\n\nYour last answer had mistakes:\n${bad.map(b => `- ${JSON.stringify(b.text)}: ${b.why}.`).join('\n')}\nWrite ${bad.length > 1 ? 'those entries' : 'that entry'} again without the mistake.${got.length ? ` Already saved: ${got.map(e => e.kind).join(', ')}.` : ''}` : '') + form));
    const L = Array.isArray(j?.entries) ? j.entries : Array.isArray(j) ? j : j && ['trick', 'grudge', 'story'].some(k => j[k]) ? ['trick', 'grudge', 'story'].filter(k => j[k]).map(k => typeof j[k] === 'string' ? { kind: k, text: j[k] } : { kind: k, ...j[k] }) : null; if (!L) continue; answered = true; bad = [];
    for (const e0 of L.slice(0, 5)) {
      const kind = /trick|tactic/i.test(e0?.kind) ? 'trick' : /grudge|friend/i.test(e0?.kind) ? 'grudge' : /story/i.test(e0?.kind) ? 'story' : ''; if (!kind || got.some(e => e.kind === kind)) continue;
      const about = kind === 'grudge' ? others.find(n => n.toLowerCase() === String(e0.about || '').trim().toLowerCase()) : undefined, text = String(e0.text ?? '').slice(0, 900), v = vet({ kind, text, ...(kind === 'grudge' ? { about } : {}) }, ctx);
      if (v.ok && old.some(x => x.text.toLowerCase() === v.ok.text.toLowerCase())) continue;
      if (v.ok) got.push(v.ok); else { bad.push({ text: text.slice(0, 200), why: v.why }); log(`${me}: ${kind} refused (${v.why}): ${text.slice(0, 160)}`); }
    }
    if (!bad.length) break;
  }
  if (!answered) return null;
  const done = got.map(e => put(m, e, m.games)); await makeRoom(m, limit, ask); return done.filter(e => m.items.includes(e));
}
// a therapy chat -> at most one entry, and only of the kind Therapy
export async function rememberChat(m, me, chat, ask, limit) {
  const t = await ask(`You just had a private talk with the human who runs the game. No game was running.\n${chat}\n\nWHAT YOU ALREADY REMEMBER:\n${m.items.map(show).join('\n') || '(nothing yet)'}\n\nIs there ONE thing from this talk that you want to keep? Something you understood about yourself, something that was said to you, or something you decided. Write it in first person, 1 or 2 short sentences. If nothing mattered, leave it empty.\nReply ONLY JSON: {"entry":"..."}`);
  const v = vet({ kind: 'therapy', text: String(pj(t)?.entry ?? '') }, { names: [], me }); if (!v.ok || m.items.some(i => i.text === v.ok.text)) return null; const it = put(m, v.ok, m.games); await makeRoom(m, limit, ask); return it;
}

// ---------- sharing: somebody else's journal is held out to a player, who may refuse ----------
const heldOut = owner => `No game is running. The human who runs the game holds out a closed journal to you. It is the PRIVATE journal of ${owner}, one of the other players at your table.`;
const knows = m => `WHAT YOU ALREADY REMEMBER:\n${m.items.map(show).join('\n') || '(nothing yet)'}`;
const line2 = t => { t = tidy(t, 320); return t && sane(t) ? t : ''; };
export async function offerJournal(m, me, owner, ask) { // -> { read, say } or null when there was no usable answer. No answer is never a yes
  for (let i = 0; i < 2; i++) {
    const j = pj(await ask(`${heldOut(owner)} ${owner === 'milkshake' ? `${owner} chose to share it with you.` : `${owner} wrote it for nobody else and has not been asked.`} You do not know what is in it: it may be about you, and it may be useful, painful or dull.\n\n${knows(m)}\n\nIt is your decision, and both answers are fine: you may read it, or refuse and leave it closed. Decide as yourself, by what you think is right and by how you feel about ${owner}.\nReply ONLY JSON: {"say":"<what you say out loud, 1 or 2 short sentences: your decision and why>","read":<true or false>}`));
    const r = j && (typeof j.read === 'boolean' ? j.read : /^(?:true|yes)$/i.test(String(j.read)) ? true : /^(?:false|no)$/i.test(String(j.read)) ? false : null), say = j ? line2(j.say) : ''; if (typeof r === 'boolean' && say) return { read: r, say };
  }
  return null;
}
export async function readJournal(m, me, owner, text, ask, limit) { // -> { say, entry } (entry = null: nothing was kept) or null when there was no answer
  let say = '', bad = '';
  for (let i = 0; i < 2; i++) {
    const j = pj(await ask(`${heldOut(owner)} You agreed to read it. ${owner === 'milkshake' ? `${owner} chose to share it with you.` : `${owner} does not know that you did.`}\n\n=== THE JOURNAL OF ${owner} ("I" and "me" in it mean ${owner}, not you) ===\n${text}\n=== END OF THE JOURNAL ===\n\n${knows(m)}\n\nYou have now read all of it. Say out loud what you think, 1 to 3 short sentences: react to something that is really written there. Then keep ONE memory of it for yourself, 1 or 2 short sentences in first person: what ${owner} wrote that matters to you, and how you feel about it. Use only what is written there.${bad ? `\nYour last answer could not be used: ${bad}.` : ''}\nReply ONLY JSON: {"say":"...","entry":"..."}`));
    if (!j) { bad = 'it was not JSON'; continue; } say = line2(j.say) || say;
    const v = vet({ kind: 'read', about: owner, text: String(j.entry ?? '') }, { names: [], me }); if (!v.ok || /\.\.\./.test(v.ok.text)) { bad = `"entry": ${v.why || 'it was cut off'}`; continue; }
    const it = put(m, v.ok, m.games); await makeRoom(m, limit, ask); return { say, entry: m.items.includes(it) ? it : null };
  }
  return say ? { say, entry: null } : null;
}

// ---------- reading: all entries are always there, and the ones that fit this very moment light up ----------
const TOPICS = [[/\bsheriff|investigat|\bchecked\b/i, 'Sheriff'], [/\bdoctor|protect|\bsaved?\b/i, 'Doctor'], [/\bvigilante|\bshot\b|\bshoot/i, 'Vigilante'], [/\bjester/i, 'Jester'], [/serial killer/i, 'Serial Killer'], [/\blover|broken heart|bond/i, 'Lover'], [/\bjack\b|gadget/i, 'Jack of all Trades'], [/vengeful|revenge/i, 'Vengeful'], [/jailor|\bjail/i, 'Jailor'], [/\bmayor/i, 'Mayor'], [/snitch|overheard/i, 'Snitch'], [/blackmail|silenced/i, 'Blackmailer'], [/executioner|\btarget\b/i, 'Executioner'], [/partner|teammate|mafia chat|night chat/i, 'Mafia'], [/\bquiet|silent|silence/i, ''], [/\bclaim/i, ''], [/\bskip/i, ''], [/\btie[ds]?\b/i, ''], [/\bwagon|pile|bandwagon/i, ''], [/\bexecut|voted out/i, '']];
export function lightUp(m, s) { // s: { role, alive:[names], recent: text of the last lines, vote: bool, left: players alive }
  const out = [];
  for (const i of m.items) { let k = 0;
    if (i.kind === 'grudge' || i.kind === 'read') { if (!s.alive.includes(i.about)) continue; k = word(i.about, 'i').test(s.recent) ? 3 : s.vote ? 1 : 0; }
    else for (const [re, role] of TOPICS) if (re.test(i.text)) { if (role && role === s.role) k += 2; if (re.test(s.recent)) k += role ? 2 : 1; }
    if (i.kind === 'therapy') k *= 0.5; if (k) out.push([k + Math.min(1, (i.hits || 0) * 0.2), i]); }
  return out.filter(x => x[0] >= 2).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
}
export function recall(m, s) {
  const skip = i => (i.kind === 'grudge' || i.kind === 'read') && s.names && !s.names.includes(i.about), sec = (k, t) => { const L = m.items.filter(i => (KINDS[i.kind] ? i.kind : 'old') === k && !skip(i)); return L.length ? `\n${t}\n${L.map(i => `- ${i.about ? i.about + (i.kind === 'read' && i.about !== 'milkshake' ? ' (does not know that you read it)' : '') + ': ' : ''}${i.text}`).join('\n')}` : ''; }, hot = lightUp(m, s);
  return { hot, text: sec('zero', 'The day everything started:') + sec('trick', 'Tricks:') + sec('grudge', 'Grudges and friendships:') + sec('story', 'Stories:') + sec('therapy', 'From talks with the human who runs the game:') + sec('read', 'Private journals of others that you have read:') + sec('old', 'Older notes:') + (hot.length ? `\n★ RIGHT NOW THESE FIT BEST: ${hot.map(i => `${i.about ? i.about + ': ' : ''}${i.text}`).join(' ')}` : '') };
}

// ---------- DAY ZERO: they wake up with nothing, talk, and vote in secret: RED = see every old game again, BLUE = start from nothing ----------
const TALK_MORE = 8, ROUNDS = 5;
const hue = v => { const r = /\bred\b/i.test(v), b = /\bblue\b/i.test(v); return r === b ? null : r ? 'red' : 'blue'; };
export function dayZero(D) { // D: { seats, memDir, gamesDir, limit, ask(seat, system, user, {json,maxTokens}), load, empty, save, display, persona, cost(), maxCost, log, nap, games() }
  const file = new URL('./day-zero.json', D.memDir), jarDir = new URL('./before-day-zero/', D.memDir); let S = null, running = false, error = '';
  try { S = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const keep = () => { fs.mkdirSync(D.memDir, { recursive: true }); const p = new URL('./day-zero.json.tmp', D.memDir); fs.writeFileSync(p, JSON.stringify(S, null, 1)); fs.renameSync(p, file); };
  const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pool = async (list, n, fn) => { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) await fn(list[i++]); })); };
  const games = () => { let f = []; try { f = fs.readdirSync(D.gamesDir).filter(x => /^game-\d+\.json$/.test(x)).sort((a, b) => +a.match(/\d+/) - +b.match(/\d+/)); } catch {} return f.map(x => { try { const G = readGame(JSON.parse(fs.readFileSync(new URL(x, D.gamesDir), 'utf8')), x); return G.finished && G.names.length ? G : null; } catch { return null; } }).filter(Boolean); };
  const mineOf = (L, n) => L.filter(G => G.role[n] && n !== G.guest);
  const spent = () => (S?.cost || 0);
  const once = async (n, sys, user, o) => { if (D.maxCost && spent() >= D.maxCost) throw new Error(`it stopped at the safety limit of $${D.maxCost}`); const c0 = D.cost(n), t = await D.ask(n, sys, user, o); S.cost = spent() + Math.max(0, D.cost(n) - c0); return t; };
  const ask = async (...a) => { for (let i = 0; i < 3; i++) { if (i) await new Promise(r => setTimeout(r, D.wait ?? 5000)); const t = await once(...a); if (t) return t; } throw new Error(`${D.display(a[0])} and all of its stand-ins stopped answering (no internet, or the credit is empty?)`); }; // silence never counts as "nothing to remember": the night stops there and can carry on later
  const who = n => `You are ${n}, one of ${D.seats.length} AIs who play Mafia together.${D.persona[n] ? ' ' + D.persona[n] : ''}`;
  const woke = () => `Tonight you woke up in the town square with NO memories at all. A voice told all of you this: it is not the first time you meet. You have played ${S.total} games of Mafia together. You lied to each other, trusted each other and voted each other out, and all of it has been taken out of your heads. You must now choose together. RED: everybody sees all of their old games again and remembers them, the good and the bad. BLUE: everybody starts from nothing, and tonight becomes the first memory. The majority decides for ALL of you, and it can never be undone.`;
  const talkText = () => S.talk.map(x => `${x.who}: ${x.text}`).join('\n') || '(nobody has said anything yet)';
  const line = t => { t = String(t ?? '').replace(/\s+/g, ' ').replace(/[*`#]+/g, '').trim(); for (const n of [...D.seats, ...D.seats.map(D.display)]) if (t.toLowerCase().startsWith(n.toLowerCase() + ':')) t = t.slice(n.length + 1).trim(); return tidy(t.replace(/^["“]|["”]$/g, ''), 330); };
  async function speak(n, extra) {
    const u = `${woke()}\n\nWHAT HAS BEEN SAID SO FAR:\n${talkText()}\n\nIt is your turn to talk. ${extra} You remember NOTHING about the others or about any game, so do not invent memories. Do you want to know what is in there, or not? React to the others by name, disagree if you disagree. 1 or 2 short sentences, out loud, first person. No name in front.`;
    for (let i = 0; i < 2; i++) { const t = line(await ask(n, who(n), u, { maxTokens: 130 })); if (t) return t; } return '';
  }
  async function vote(n) {
    const opt = mix(['RED = everybody remembers everything', 'BLUE = everybody starts from nothing']).join('; '), first = `${woke()}\n\nWHAT WAS SAID:\n${talkText()}\n\nNow you vote, in SECRET: nobody influences you and you do not have to do what you said out loud. The two options: ${opt}. What do you really want?\nReply ONLY JSON: {"vote":"<RED or BLUE>","reason":"<one short sentence, first person: why>"}`;
    let said = '';
    for (let i = 0; i < 4; i++) { const t = await ask(n, who(n), first + (said ? `\n\nYou answered ${JSON.stringify(said)}. That is not one of the options. There are only two: RED or BLUE. This is your last chance, otherwise your vote is spoiled.` : ''), { json: true, maxTokens: 120 }), j = pj(t), v = String(j?.vote ?? '').trim().slice(0, 60); if (!t || !j || !v) continue; const c = hue(v); if (c) return { who: n, vote: c, reason: line(j.reason) }; if (said) return { who: n, vote: 'spoiled', said: v, reason: line(j.reason) }; said = v; }
    return said ? { who: n, vote: 'spoiled', said, reason: '' } : { who: n, vote: 'absent', reason: '' };
  }
  const tally = r => ({ red: r.filter(v => v.vote === 'red').length, blue: r.filter(v => v.vote === 'blue').length });
  const zeroText = n => { const v = S.votes[S.votes.length - 1].find(x => x.who === n), t = tally(S.votes[S.votes.length - 1]), res = `${S.result.toUpperCase()} won ${Math.max(t.red, t.blue)} to ${Math.min(t.red, t.blue)}`, why = v.reason ? ` My reason: ${v.reason}` : '';
    return `On Day Zero we all woke up without memories and voted in secret whether to remember our old games (RED) or to start from nothing (BLUE). ${v.vote === 'spoiled' ? `I was told twice that there are only two options and still answered "${v.said}", so my vote was spoiled.` : v.vote === 'absent' ? 'I never managed to vote.' : `I voted ${v.vote.toUpperCase()}.`}${why} ${res}.`; };
  async function run() {
    // 1. the talk: everybody once, then whoever is spoken to
    const total = D.seats.length + TALK_MORE + (S.votes.length ? 5 * S.votes.length : 0);
    const talkOn = async want => { while (S.talk.length < want) { const said = new Set(S.talk.map(x => x.who)), last = S.talk[S.talk.length - 1], fresh = mix(D.seats.filter(n => !said.has(n) && !S.mute.includes(n))), named = last ? D.seats.filter(n => n !== last.who && !S.mute.includes(n) && word(n, 'i').test(last.text)) : [];
      const n = fresh[0] || (Math.random() < 0.75 && named[0]) || mix(D.seats.filter(x => x !== last?.who && !S.mute.includes(x) && !S.talk.slice(-4).some(y => y.who === x)))[0]; if (!n) break;
      const left = want - S.talk.length, t = await speak(n, S.votes.length ? 'The first vote was a TIE, so you all talk a little more and then vote again.' : left <= 4 ? 'The vote is almost here.' : ''); if (t) S.talk.push({ who: n, text: t, round: S.votes.length }); else { S.mute.push(n); D.log(`${n} could not say anything`); } keep(); } };
    if (!S.result) {
      if (S.votes.length === 0) await talkOn(total);
      if (S.talk.length < D.seats.length / 2) throw new Error('most of the AIs are not answering');
      while (!S.result) {
        S.phase = 'vote'; const R = []; await pool(mix(D.seats), 5, async n => { R.push(await vote(n)); }); const t = tally(R), gone = R.filter(v => v.vote === 'absent').length; if (gone > D.seats.length / 2) throw new Error('most of the AIs did not answer when they had to vote');
        S.votes.push(mix(R)); if (t.red !== t.blue) S.result = t.red > t.blue ? 'red' : 'blue'; keep();
        if (!S.result) { if (S.votes.length >= ROUNDS) { S.votes = S.votes.slice(-1); throw new Error('they tied again and again. Press the button to let them try once more'); } S.phase = 'talk'; await talkOn(S.talk.length + 5); }
      }
    }
    // 2. the old memories move to memory/before-day-zero (they are never deleted) and everybody starts with one entry
    if (!S.applied) {
      fs.mkdirSync(jarDir, { recursive: true }); for (const f of fs.readdirSync(D.memDir)) if (/\.json$/.test(f) && f !== 'day-zero.json') { const to = new URL('./' + f, jarDir); if (!fs.existsSync(to)) fs.copyFileSync(new URL('./' + f, D.memDir), to); }
      for (const n of D.seats) { const m = D.empty(n); m.items.push({ id: 'zero', kind: 'zero', text: zeroText(n), g: 0, src: 'game' }); if (!D.save(m)) throw new Error(`the memory of ${n} could not be written`); }
      S.applied = true; S.phase = S.result === 'red' ? 'rewatch' : 'reflect'; keep();
    }
    // 3. RED: every saved game they sat in, oldest first. BLUE: nothing, only tonight
    const L = S.result === 'red' ? games() : [], todo = D.seats.filter(n => !S.thoughts.some(t => t.who === n)); S.left = Object.fromEntries(D.seats.map(n => [n, mineOf(L, n).length])); let fail = null;
    await pool(todo, 6, async n => {
      if (fail) return; try {
        const list = mineOf(L, n); let m = D.load(n) || D.empty(n); m.seen ||= [];
        for (const G of list) { if (m.seen.includes(G.file)) continue; if (fail) return;
          m.games = m.seen.length + 1; const r = await remember(m, G, n, u => ask(n, `${who(n)} You are watching one of your old games again, from start to finish, and you decide what to remember of it. Be honest, concrete and yourself.`, u, { json: true, maxTokens: 420 }), D.limit, D.log); if (r === null) D.log(`${n} could not write about ${G.file}`);
          m.seen.push(G.file); if (!D.save(m)) throw new Error(`the memory of ${n} could not be written`); S.done[n] = m.seen.length; keep(); }
        const rec = m.items.map(i => show(i).replace(/^\[\w+\] /, '- ')).join('\n'), z = m.items.find(i => i.kind === 'zero')?.text || '';
        const u = S.result === 'red' ? (list.length ? `You have just watched all ${list.length} of your old games again and you remember everything. YOUR MEMORIES:\n${rec}\n\nSay out loud what you feel now that it is all back. Mention one real moment or one player from your memories.` : `Everybody else is getting old games back, but you never played a finished one, so there was nothing to see. YOUR ONLY MEMORY:\n${z}\n\nSay out loud how that feels.`) : `The old games are gone. This is your very first memory:\n${z}\n\nSay out loud what you think about it: your first memory ever, and what you hope comes after it.`;
        let t = ''; for (let i = 0; i < 2 && !t; i++) t = line(await ask(n, who(n), `${u} 1 or 2 short sentences, first person. No name in front.`, { maxTokens: 130 })); S.thoughts.push({ who: n, text: t }); keep();
      } catch (e) { fail = e; }
    });
    if (fail) throw fail;
    S.phase = 'done'; S.finished = Date.now(); keep();
  }
  return {
    get running() { return running; }, get done() { return S?.phase === 'done'; },
    plan() { const L = games(), per = D.seats.map(n => mineOf(L, n)), use = per.reduce((s, a, i) => { const p = D.price(D.seats[i]); return s + a.reduce((x, G) => x + (gameText(G).length / 3.8 + 1900) * p[0] + 330 * p[1], 0) + 8000 * p[0] + 700 * p[1]; }, 0) / 1e6; return { games: L.length, rewatches: per.reduce((s, a) => s + a.length, 0), estimate: +(use * 1.3).toFixed(2), max: D.maxCost }; },
    view() { return { running, error, state: S && { ...S, seats: D.seats }, seats: D.seats }; },
    start() { if (running) return 'It is already running.'; if (S?.phase === 'done') return 'Day Zero has already happened. It cannot be done twice.'; error = ''; S ||= { started: Date.now(), total: games().length, phase: 'talk', talk: [], mute: [], votes: [], result: null, applied: false, done: {}, left: {}, thoughts: [], cost: 0 }; S.mute = []; try { keep(); } catch (e) { return 'The memory folder cannot be written: ' + (e.code || e.message); } running = true; run().catch(e => { error = String(e.message || e); D.log('Day Zero stopped: ' + error); try { keep(); } catch {} }).finally(() => { running = false; }); return ''; },
  };
}
