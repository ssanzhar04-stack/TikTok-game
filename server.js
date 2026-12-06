const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const lib = require('tiktok-live-connector');
const Conn = lib.TikTokLiveConnection || lib.WebcastPushConnection;
const USER = (process.env.TIKTOK_USER || '').replace('@', '').trim();
const PORT = process.env.PORT || 3000;

const page = () => fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
  .replace('<!--LIVE-->', '<script>window.LIVE=true</script>');
const server = http.createServer((q, r) => {
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  r.end(page());
});
const wss = new WebSocketServer({ server });
const send = o => { const s = JSON.stringify(o); wss.clients.forEach(c => c.readyState === 1 && c.send(s)); };

// Команда зрителя: комментарий «1» или «2». Если не писал — по хэшу id.
const teams = new Map();
const uid = d => String(d.userId || (d.user && d.user.userId) || d.uniqueId || (d.user && d.user.uniqueId) || '0');
const team = d => {
  const id = uid(d);
  if (!teams.has(id)) teams.set(id, [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 2);
  return teams.get(id);
};

function start() {
  if (!USER) { console.log('Не указан TIKTOK_USER (ник без @)'); return; }
  const c = new Conn(USER);
  c.on('chat', d => {
    const t = String(d.comment || '').trim();
    if (t === '1') teams.set(uid(d), 0);
    if (t === '2') teams.set(uid(d), 1);
  });
  c.on('like', d => send({ type: 'like', team: team(d), n: d.likeCount || 1 }));
  c.on('gift', d => {
    if (d.giftType === 1 && d.repeatEnd === false) return; // ждём конец серии
    const g = d.giftDetails || {};
    const coins = (d.diamondCount || g.diamondCount || 1) * (d.repeatCount || 1);
    send({ type: 'gift', team: team(d), coins, name: d.giftName || g.giftName || 'Подарок', user: d.uniqueId || (d.user && d.user.uniqueId) || '' });
  });
  c.on('disconnected', () => setTimeout(start, 5000));
  c.connect().then(() => console.log('Подключено к @' + USER))
    .catch(e => { console.log('Ошибка подключения:', e.message || e); setTimeout(start, 10000); });
}
server.listen(PORT, () => { console.log('Игра: порт ' + PORT); start(); });
