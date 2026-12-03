'use strict';
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const express = require('express');
const { Server } = require('socket.io');
const BOARD = require('./public/data/board.json');

if (BOARD.length !== 40) throw new Error(`Board must have 40 spaces; found ${BOARD.length}`);
const sets = Object.groupBy ? Object.groupBy(BOARD.map((x, i) => ({ ...x, i })).filter(x => x.kind === 'property'), x => x.set)
  : BOARD.reduce((a, x, i) => { if (x.kind === 'property') (a[x.set] ||= []).push({ ...x, i }); return a; }, {});
const groupMembers = Object.values(sets);
const railRent = [25, 50, 100, 200];
const chanceCards = [
  { title: 'Премия за кассовый успех', text: 'Студия начисляет дивиденды: получи $50.', money: 50 },
  { title: 'Штраф за скорость', text: 'Заплати штраф $15.', money: -15 },
  { title: 'Вечер премьеры!', text: 'Отправляйся на Sunrise Pier. За проход через старт получи $200.', to: 0, collect: true },
  { title: 'Перепутали гримёрки', text: 'Иди прямо в Green Room.', jail: true },
  { title: 'Все на борт!', text: 'Отправляйся на следующую железную дорогу. Если она занята, заплати двойную ренту.', nearestRail: true },
  { title: 'Три шага назад', text: 'Отступи на три клетки.', back: 3 }
];
const chestCards = [
  { title: 'Счастливый бухгалтер', text: 'Нашёлся забытый гонорар: получи $100.', money: 100 },
  { title: 'Починка занавеса', text: 'Заплати за ремонт $50.', money: -50 },
  { title: 'Инвестиции окупились', text: 'Банк выплачивает $100.', money: 100 },
  { title: 'Большая премьера', text: 'Отправляйся на Sunrise Pier. За проход через старт получи $200.', to: 0, collect: true },
  { title: 'Счёт за лечение', text: 'Заплати $100.', money: -100 },
  { title: 'Вызов в Green Room', text: 'Иди прямо в Green Room.', jail: true }
];
const colors = ['#bc4237', '#427c91', '#d6aa49', '#588568', '#806395', '#d47a45', '#438985', '#72614b'];
const rooms = new Map();
const id = () => crypto.randomBytes(12).toString('hex');
const code = () => crypto.randomBytes(3).toString('hex').toUpperCase();
const dice = () => crypto.randomInt(1, 7);
const clean = (x, n = 24) => String(x || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, n);
const countOwned = (r, p, kind) => Object.keys(r.owner).filter(i => BOARD[i].kind === kind && r.owner[i] === p).length;
const isAlive = r => r.players.filter(p => !p.out);
const playerOf = (r, pid) => r.players.find(p => p.id === pid);
const current = r => r.players[r.turn];
const addLog = (r, text, kind = 'note') => { r.log.push({ id: id(), text, kind, at: Date.now() }); if (r.log.length > 80) r.log.shift(); };
const ownsGroup = (r, pid, set) => groupMembers.find(g => g[0]?.set === set)?.every(x => r.owner[x.i] === pid);
const mortgagedGroup = (r, set) => groupMembers.find(g => g[0]?.set === set)?.some(x => r.mortgage[x.i]);

function publicState(r) {
  return {
    code: r.code, host: r.host, started: r.started, phase: r.phase, turn: r.started ? current(r)?.id : null,
    dice: r.dice, doubles: r.doubles, pending: r.pending, auction: r.auction, trade: r.trade,
    winner: r.winner, log: r.log, chat: r.chat,
    owner: r.owner, buildings: r.buildings, mortgage: r.mortgage,
    players: r.players.map(p => ({ id:p.id, name:p.name, color:p.color, position:p.position, money:p.money,
      jail:p.jail, out:p.out, online:p.online, owned:Object.values(r.owner).filter(x => x === p.id).length }))
  };
}
function push(r) { r.lastActive = Date.now(); io.to(r.code).emit('state', publicState(r)); }
function freshRoom() {
  let c; do c = code(); while (rooms.has(c));
  return { code:c, host:null, players:[], started:false, turn:0, phase:'lobby', dice:[0,0], doubles:0,
    owner:{}, buildings:{}, mortgage:{}, pending:null, auction:null, trade:null, winner:null, log:[], chat:[], lastActive:Date.now() };
}
function makePlayer(r, name, color) {
  const p = { id:id(), secret:id(), name:clean(name) || 'Player', color:colors.includes(color)?color:colors[r.players.length % colors.length], position:0,
    money:1500, jail:0, out:false, online:false, lastChat:0 };
  r.players.push(p); return p;
}
function attach(socket, r, p) { if(socket.data.room&&socket.data.room!==r.code)socket.leave(socket.data.room); socket.join(r.code); socket.data.room = r.code; socket.data.player = p.id; p.online = true; push(r); }
function context(socket) { const r = rooms.get(socket.data.room); const p = r && playerOf(r, socket.data.player); return r && p ? [r, p] : [null, null]; }

function bankruptcy(r, p, creditor) {
  for (const [tile,owner] of Object.entries(r.owner)) if(owner===p.id&&r.buildings[tile]) { p.money+=Math.floor((BOARD[tile].house||0)*r.buildings[tile]/2); delete r.buildings[tile]; }
  if(creditor)creditor.money+=p.money;
  p.out = true; p.money = 0;
  for (const [tile, owner] of Object.entries(r.owner)) if (owner === p.id) {
    if (creditor) r.owner[tile] = creditor.id;
    else { delete r.owner[tile]; delete r.buildings[tile]; delete r.mortgage[tile]; }
  }
  addLog(r, `${p.name} объявлен банкротом${creditor ? `; свидетельства переходят игроку ${creditor.name}` : ''}.`, 'bad');
  const alive = isAlive(r);
  if (alive.length === 1) { r.winner = alive[0].id; r.phase = 'over'; addLog(r, `${alive[0].name} выигрывает шоу!`, 'win'); }
}
function pay(r, p, amount, creditor = null) {
  amount = Math.max(0, Math.floor(amount));
  if (p.money < amount) { bankruptcy(r, p, creditor); return false; }
  p.money -= amount; if (creditor) creditor.money += amount;
  return true;
}
function sendToJail(r, p) { p.position = 10; p.jail = 1; r.doubles = 0; r.pending = null; r.auction = null; addLog(r, `${p.name} отправляется в Green Room.`, 'bad'); }
function move(r, p, steps, collect = true) {
  const target = p.position + steps;
  if (collect && steps > 0 && target >= 40) { p.money += 200; addLog(r, `${p.name} проходит Sunrise Pier и получает $200.`, 'good'); }
  p.position = (target + 40) % 40;
}
function drawCard(deck) { return deck[crypto.randomInt(0, deck.length)]; }
function rentFor(r, tile, p, diceTotal) {
  const t = BOARD[tile], owner = playerOf(r, r.owner[tile]);
  if (!owner || r.mortgage[tile]) return 0;
  if (t.kind === 'rail') return railRent[countOwned(r, owner.id, 'rail') - 1] * (r.doubleRail === tile ? 2 : 1);
  if (t.kind === 'utility') return diceTotal * (countOwned(r, owner.id, 'utility') === 2 ? 10 : 4);
  const buildings = r.buildings[tile] || 0;
  const fullSet = ownsGroup(r, owner.id, t.set) && !mortgagedGroup(r, t.set);
  return t.rent[buildings] * (fullSet && buildings === 0 ? 2 : 1);
}
function cardEffect(r, p, card, diceTotal) {
  addLog(r, `${p.name}: ${card.title} — ${card.text}`, 'event');
  if (card.money > 0) p.money += card.money;
  else if (card.money < 0) pay(r, p, -card.money);
  if (card.jail && !p.out) sendToJail(r, p);
  if (card.to != null && !p.out) { move(r, p, (card.to - p.position + 40) % 40, card.collect); land(r, p, diceTotal); }
  if (card.back && !p.out) { move(r, p, -card.back, false); land(r, p, diceTotal); }
  if (card.nearestRail && !p.out) {
    const next = BOARD.findIndex((t, i) => i > p.position && t.kind === 'rail');
    const dest = next < 0 ? BOARD.findIndex(t => t.kind === 'rail') : next;
    move(r, p, (dest - p.position + 40) % 40, true); r.doubleRail = dest; land(r, p, diceTotal); r.doubleRail = null;
  }
}
function land(r, p, diceTotal) {
  if (p.out) return;
  const i = p.position, t = BOARD[i], ownerId = r.owner[i], owner = ownerId && playerOf(r, ownerId);
  if (t.kind === 'property' || t.kind === 'rail' || t.kind === 'utility') {
    if (ownerId == null) { r.pending = i; r.phase = 'buy'; addLog(r, `${p.name} попадает на ${t.name}. Клетку можно купить за $${t.price}.`, 'event'); return; }
    if (ownerId !== p.id && !r.mortgage[i]) { const amount = rentFor(r, i, p, diceTotal); addLog(r, `${p.name} платит игроку ${owner.name} ренту $${amount} за ${t.name}.`, 'bad'); pay(r, p, amount, owner); }
  } else if (t.kind === 'tax') { addLog(r, `${p.name} платит налог $${t.price}.`, 'bad'); pay(r, p, t.price); }
  else if (t.kind === 'goJail') sendToJail(r, p);
  else if (t.kind === 'chance' || t.kind === 'chest') cardEffect(r, p, drawCard(t.kind === 'chance' ? chanceCards : chestCards), diceTotal);
}
function nextTurn(r) {
  r.pending = null; r.auction = null; r.trade = null; r.doubles = 0;
  let tries = 0; do { r.turn = (r.turn + 1) % r.players.length; tries++; } while (current(r).out && tries <= r.players.length);
  if (isAlive(r).length <= 1) { r.winner = isAlive(r)[0]?.id || null; r.phase = 'over'; return; }
  r.phase = 'roll'; addLog(r, `Ход игрока ${current(r).name}.`, 'turn');
}
function beginAuction(r, tile, seller) {
  const order = r.players.map((p, i) => ({ p, i })).filter(x => !x.p.out && x.p.id !== seller.id).map(x => x.p.id);
  if (!order.length) { r.phase = r.doubles ? 'roll' : 'end'; r.pending = null; return; }
  r.auction = { tile, order, cursor:0, high:0, bidder:null, passed:[] };
  r.pending = null; r.phase = 'auction';
  addLog(r, `Начинается аукцион за ${BOARD[tile].name}.`, 'event');
}
function validateTrade(r, from, to, offer, request) {
  const cleanTiles = xs => Array.isArray(xs) ? [...new Set(xs.map(Number))] : [];
  const a = { cash:Math.max(0, Math.floor(+offer?.cash || 0)), tiles:cleanTiles(offer?.tiles) };
  const b = { cash:Math.max(0, Math.floor(+request?.cash || 0)), tiles:cleanTiles(request?.tiles) };
  if (a.cash > from.money || b.cash > to.money) return null;
  if(a.tiles.some(i=>b.tiles.includes(i)))return null;
  for (const tile of a.tiles) if (!Number.isInteger(tile) || tile < 0 || tile > 39 || r.owner[tile] !== from.id) return null;
  for (const tile of b.tiles) if (!Number.isInteger(tile) || tile < 0 || tile > 39 || r.owner[tile] !== to.id) return null;
  if (a.tiles.some(i => r.buildings[i]) || b.tiles.some(i => r.buildings[i])) return null;
  return { from:from.id, to:to.id, offer:a, request:b, at:Date.now() };
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors:{ origin:false }, maxHttpBufferSize:1e6 });
const threePath = path.join(__dirname, 'node_modules', 'three');
app.use('/vendor/three', express.static(path.join(threePath, 'build'), { maxAge:'1d' }));
app.use('/vendor/three-addons', express.static(path.join(threePath, 'examples', 'jsm'), { maxAge:'1d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.type('text').send('ok'));

io.on('connection', socket => {
  const reply = (cb, value) => { if (typeof cb === 'function') cb(value); };
  socket.on('room:create', ({ name,color } = {}, cb) => {
    const r = freshRoom(), p = makePlayer(r, name,color); r.host = p.id; rooms.set(r.code, r); attach(socket, r, p);
    reply(cb, { ok:true, code:r.code, pid:p.id, secret:p.secret, state:publicState(r) });
  });
  socket.on('room:join', ({ code:c, name,color } = {}, cb) => {
    const r = rooms.get(clean(c, 6).toUpperCase());
    if (!r) return reply(cb, { ok:false, error:'Room not found.' });
    if (r.started) return reply(cb, { ok:false, error:'This show has already started.' });
    if (r.players.length >= 8) return reply(cb, { ok:false, error:'This room is full.' });
    const p = makePlayer(r, name,color); if(!r.players.some(x=>x.id===r.host&&x.online))r.host=p.id; attach(socket, r, p); reply(cb, { ok:true, code:r.code, pid:p.id, secret:p.secret, state:publicState(r) });
  });
  socket.on('room:resume', ({ code:c, pid, secret } = {}, cb) => {
    const r = rooms.get(clean(c, 6).toUpperCase()), p = r && playerOf(r, pid);
    if (!p || p.secret !== secret) return reply(cb, { ok:false, error:'Saved session expired.' });
    attach(socket, r, p); reply(cb, { ok:true, state:publicState(r) });
  });
  socket.on('room:leave', () => { const [r,p]=context(socket);if(!r||!p)return;p.online=false;socket.leave(r.code);socket.data.room=null;socket.data.player=null;if(!r.started){r.players=r.players.filter(x=>x.id!==p.id);if(r.host===p.id)r.host=r.players[0]?.id||null;if(!r.players.length)rooms.delete(r.code)}else if(r.host===p.id){const next=r.players.find(x=>x.online&&!x.out);if(next)r.host=next.id}addLog(r,`${p.name} left the room.`, 'note');if(rooms.has(r.code))push(r); });
  socket.on('room:start', () => {
    const [r, p] = context(socket);
    if (!r || r.started || p.id !== r.host || r.players.length < 2) return;
    r.started = true; r.phase = 'roll'; r.turn = 0; addLog(r, `Шоу начинается! Первым ходит ${current(r).name}.`, 'win'); push(r);
  });
  socket.on('act', action => {
    const [r, p] = context(socket); if (!r || !r.started || r.phase === 'over' || !action || p.out) return;
    const ownsTurn = current(r)?.id === p.id;
    const diceTotal = r.dice[0] + r.dice[1];
    if(action.type==='chat'){const text=clean(action.text,200);if(!text||Date.now()-p.lastChat<800)return;p.lastChat=Date.now();r.chat.push({id:id(),name:p.name,color:p.color,text,at:Date.now()});if(r.chat.length>60)r.chat.shift();return push(r)}
    if (action.type === 'bid' || action.type === 'auction:pass') {
      const a = r.auction; if (!a || a.order[a.cursor] !== p.id) return;
      if (action.type === 'bid') {
        const amount = Math.floor(+action.amount || 0);
        if (amount <= a.high || amount > p.money || amount < a.high + 1) return;
        a.high = amount; a.bidder = p.id; a.passed = [];
        addLog(r, `${p.name} предлагает $${amount}.`, 'event');
      } else {
        if (!a.passed.includes(p.id)) a.passed.push(p.id);
        addLog(r, `${p.name} пропускает торги.`, 'note');
      }
      a.cursor = (a.cursor + 1) % a.order.length;
      const still = a.order.filter(pid => !a.passed.includes(pid) && pid !== a.bidder);
      if (!still.length) {
        if (a.bidder) { const winner = playerOf(r, a.bidder); winner.money -= a.high; r.owner[a.tile] = winner.id; addLog(r, `${winner.name} получает ${BOARD[a.tile].name} за $${a.high}.`, 'good'); }
        r.auction = null; r.phase = r.doubles ? 'roll' : 'end';
      } else a.cursor = a.order.indexOf(still[0]);
      return push(r);
    }
    if (action.type === 'trade:offer') {
      const target = playerOf(r, action.to);
      if (!ownsTurn || r.trade || r.phase === 'auction' || !target || target.out || target.id === p.id) return;
      const offer = validateTrade(r, p, target, action.offer, action.request); if (!offer) return;
      r.trade = offer; addLog(r, `${p.name} предлагает обмен игроку ${target.name}.`, 'event'); return push(r);
    }
    if (action.type === 'trade:accept' || action.type === 'trade:reject') {
      const t = r.trade; if (!t || t.to !== p.id) return;
      if (action.type === 'trade:accept') {
        const from = playerOf(r, t.from), to = playerOf(r, t.to);
        if (!from || !to || from.money < t.offer.cash || to.money < t.request.cash) { r.trade = null; return push(r); }
        from.money = from.money - t.offer.cash + t.request.cash; to.money = to.money - t.request.cash + t.offer.cash;
        for (const i of t.offer.tiles) r.owner[i] = to.id;
        for (const i of t.request.tiles) r.owner[i] = from.id;
        addLog(r, `${from.name} и ${to.name} заключают сделку.`, 'good');
      } else addLog(r, `Предложение от ${playerOf(r, t.from)?.name || 'игрока'} отклонено.`, 'note');
      r.trade = null; return push(r);
    }
    if (!ownsTurn) return;
    switch (action.type) {
      case 'roll': {
        if (r.phase !== 'roll') break;
        const a = dice(), b = dice(); r.dice = [a,b];
        if (p.jail) {
          if (a === b) { p.jail = 0; addLog(r, `${p.name} выбрасывает дубль и выходит из Green Room.`, 'good'); }
          else if (p.jail >= 3) { p.jail = 0; addLog(r, `${p.name} платит $50 и выходит из Green Room.`, 'bad'); if (!pay(r,p,50)) { nextTurn(r); break; } }
          else { p.jail++; addLog(r, `${p.name} остаётся в Green Room (попытка ${p.jail} из 3).`, 'note'); r.phase = 'end'; break; }
        }
        r.doubles = a === b ? r.doubles + 1 : 0;
        if (r.doubles >= 3) { sendToJail(r,p); r.phase = 'end'; break; }
        move(r,p,a+b); addLog(r, `${p.name} бросает ${a} + ${b}.`, 'turn'); land(r,p,a+b);
        if(r.phase==='over')break;
        if(p.out){nextTurn(r);break;}
        if (r.phase !== 'over' && r.phase !== 'buy' && r.phase !== 'auction') r.phase = p.out ? 'end' : (a === b && !p.jail ? 'roll' : 'end');
        break;
      }
      case 'buy':
        if (r.phase !== 'buy' || r.pending == null) break;
        { const t = BOARD[r.pending]; if (p.money < t.price) break; p.money -= t.price; r.owner[r.pending] = p.id; addLog(r, `${p.name} покупает ${t.name} за $${t.price}.`, 'good'); r.pending = null; r.phase = r.doubles ? 'roll' : 'end'; }
        break;
      case 'pass':
        if (r.phase !== 'buy' || r.pending == null) break; beginAuction(r,r.pending,p); break;
      case 'jail:pay':
        if (r.phase !== 'roll' || !p.jail || p.money < 50) break; p.money -= 50; p.jail = 0; addLog(r, `${p.name} платит $50 и выходит из Green Room.`, 'good'); break;
      case 'end': if (r.phase === 'end') nextTurn(r); break;
      case 'build': {
        if (!['roll','buy','end'].includes(r.phase) || !Number.isInteger(+action.tile)) break;
        const i = +action.tile, t = BOARD[i], set = t?.set; if (!set || r.owner[i] !== p.id || !ownsGroup(r,p.id,set) || mortgagedGroup(r,set)) break;
        const members = groupMembers.find(g => g[0]?.set === set); if (!members || members.some(x => r.mortgage[x.i])) break;
        const levels = members.map(x => r.buildings[x.i] || 0), level = r.buildings[i] || 0, min = Math.min(...levels), max = Math.max(...levels);
        if (action.delta === -1 && level > 0 && level === max && max <= min + 1) { p.money += Math.floor(t.house/2); r.buildings[i] = level-1; addLog(r, `${p.name} продаёт здание на ${t.name}.`, 'good'); }
        else if (action.delta === 1 && level < 5 && p.money >= t.house && level === min && max <= min + 1) { p.money -= t.house; r.buildings[i] = level+1; addLog(r, `${p.name} строит на ${t.name}.`, 'good'); }
        break;
      }
      case 'mortgage': {
        const i=+action.tile,t=BOARD[i]; if (r.owner[i]!==p.id||!t?.price||r.mortgage[i]||groupMembers.find(g=>g.some(x=>x.i===i))?.some(x=>r.buildings[x.i])) break;
        r.mortgage[i]=true; p.money+=Math.floor(t.price/2); addLog(r, `${p.name} закладывает ${t.name}.`, 'note'); break;
      }
      case 'unmortgage': {
        const i=+action.tile,t=BOARD[i]; if(r.owner[i]!==p.id||!r.mortgage[i]) break;
        const fee=Math.ceil(t.price*.55); if(p.money<fee) break; p.money-=fee; delete r.mortgage[i]; addLog(r, `${p.name} снимает залог с ${t.name} за $${fee}.`, 'good'); break;
      }
    }
    push(r);
  });
  socket.on('disconnect', () => { const [r,p]=context(socket); if(p){p.online=false;if(r.host===p.id){const next=r.players.find(x=>x.online&&!x.out);if(next)r.host=next.id}addLog(r,`${p.name} stepped away.`, 'note');push(r);} });
});

setInterval(() => { const now=Date.now(); for(const [c,r] of rooms) if(!r.players.some(p=>p.online)&&now-r.lastActive>6*60*60*1000)rooms.delete(c); }, 10*60*1000).unref();
const port=Number(process.env.PORT)||3000;
server.listen(port,'0.0.0.0',()=>console.log(`YOZMAZ MONOPOLY listening on ${port}`));
