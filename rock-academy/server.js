const express = require('express'), path = require('path'), crypto = require('crypto');
const { createStore } = require('./store');
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const USER = process.env.ADMIN_USER || 'admin';
const PASS = process.env.ADMIN_PASSWORD || 'rock123';
const SECRET = process.env.AUTH_SECRET || ('rock:' + PASS);   // بيوقّع توكن الدخول (stateless عشان Vercel مالوش ذاكرة ثابتة)
const TOKEN_DAYS = 30;

// ---------- الرياضات ونسبة التقسيم ----------
const SPORTS = [
  { key: 'boxing',       name: 'ملاكمة (Boxing)' },
  { key: 'kungfu',       name: 'كونغ فو (Kung Fu)' },
  { key: 'mma',          name: 'MMA' },
  { key: 'kickboxing',   name: 'كيك بوكسينج (Kick Boxing)' },
  { key: 'kickboxing_w', name: 'كيك بوكسينج سيدات (Kick Boxing Women)' },
  { key: 'mma_w',        name: 'MMA سيدات (MMA Women)' }
];
const sportKeys = SPORTS.map(s => s.key);
const ACADEMY_SHARE = 0.5;           // 50% للأكاديمية — والباقي (50%) للمدرب
const round2 = n => Math.round(n * 100) / 100;
const uid = () => crypto.randomUUID();
const isMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
const curMonth = () => new Date().toISOString().slice(0, 7);

let _store;
const store = () => _store || (_store = createStore());
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// ---------- Auth (توكن موقّع بـ HMAC، من غير حالة على السيرفر) ----------
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
function makeToken() {
  const p = Buffer.from(JSON.stringify({ exp: Date.now() + TOKEN_DAYS * 864e5 })).toString('base64url');
  return p + '.' + sign(p);
}
function validToken(t) {
  if (typeof t !== 'string') return false;
  const [p, sig] = t.split('.');
  if (!p || !sig) return false;
  const good = Buffer.from(sign(p)), got = Buffer.from(sig);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return false;
  try { return JSON.parse(Buffer.from(p, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}
const same = (a, b) => {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

app.post('/api/login', (req, res) => {
  if (process.env.VERCEL && !process.env.ADMIN_PASSWORD)
    return res.status(500).json({ error: 'لازم تضيف ADMIN_PASSWORD في Environment Variables على Vercel' });
  const { username, password } = req.body || {};
  if (same(username, USER) && same(password, PASS)) return res.json({ token: makeToken() });
  res.status(401).json({ error: 'بيانات الدخول غلط' });
});

app.use('/api', (req, res, next) =>
  validToken(req.headers['x-token']) ? next() : res.status(401).json({ error: 'unauthorized' }));

app.get('/api/config', (req, res) => res.json({ sports: SPORTS, academyShare: ACADEMY_SHARE }));

// ---------- Coaches ----------
app.get('/api/coaches', wrap(async (req, res) => res.json(await store().coaches())));
app.post('/api/coaches', wrap(async (req, res) => {
  const b = req.body;
  if (!b.name) return res.status(400).json({ error: 'اسم المدرب مطلوب' });
  const sports = (Array.isArray(b.sports) ? b.sports : []).filter(s => sportKeys.includes(s));
  if (!sports.length) return res.status(400).json({ error: 'اختار رياضة واحدة على الأقل للمدرب' });
  const c = { id: uid(), name: b.name, phone: b.phone || '', sports };
  await store().addCoach(c); res.json(c);
}));
app.delete('/api/coaches/:id', wrap(async (req, res) => {
  if (await store().coachInUse(req.params.id))
    return res.status(400).json({ error: 'مينفعش تحذف مدرب عنده لاعبين أو مدفوعات مسجلة' });
  await store().deleteCoach(req.params.id);
  res.json({ ok: true });
}));

// ---------- Players ----------
function stats(p, month, attendance, payments) {
  // الحصص بتتحسب لكل رياضة لوحدها (حضور رياضة الملاكمة مايأثرش على لاعب Kung Fu)
  const dates = [...new Set(attendance.filter(a => !a.sport || a.sport === p.sport).map(a => a.date))]
    .filter(d => d >= p.joinDate && d.startsWith(month));
  const mine = attendance.filter(a => a.playerId === p.id && dates.includes(a.date));
  const attended = mine.filter(a => a.present).length;
  const paid = payments.filter(x => x.playerId === p.id && x.month === month)
    .reduce((s, x) => s + x.amount, 0);
  const due = Math.max(p.fee - paid, 0);
  const status = paid <= 0 ? 'unpaid' : paid >= p.fee ? 'paid' : 'partial';
  return { ...p, attended, absent: dates.length - attended, sessions: dates.length, paid, due, status };
}
app.get('/api/players', wrap(async (req, res) => {
  const month = isMonth(req.query.month) ? req.query.month : curMonth();
  const [players, attendance, payments] =
    await Promise.all([store().players(), store().attendanceMonth(month), store().paymentsByMonth(month)]);
  res.json(players.map(p => stats(p, month, attendance, payments)));
}));
app.post('/api/players', wrap(async (req, res) => {
  const b = req.body;
  if (!b.name) return res.status(400).json({ error: 'الاسم مطلوب' });
  if (!sportKeys.includes(b.sport)) return res.status(400).json({ error: 'لازم تختار الرياضة' });
  const forSport = (await store().coaches()).filter(c => c.sports.includes(b.sport));
  let coachId = forSport.some(c => c.id === b.coachId) ? b.coachId : '';
  if (!coachId && forSport.length === 1) coachId = forSport[0].id;   // مدرب واحد للرياضة → يتحدد تلقائي
  const p = {
    id: uid(), name: b.name, phone: b.phone || '', age: +b.age || 0, weight: +b.weight || 0,
    level: b.level || 'مبتدئ', fee: +b.fee || 0, sport: b.sport, coachId,
    joinDate: /^\d{4}-\d{2}-\d{2}$/.test(b.joinDate || '') ? b.joinDate : new Date().toISOString().slice(0, 10)
  };
  await store().addPlayer(p); res.json(p);
}));
app.delete('/api/players/:id', wrap(async (req, res) => {
  await store().deletePlayer(req.params.id);   // بيمسح حضوره ومدفوعاته معاه
  res.json({ ok: true });
}));

// ---------- Attendance (لكل رياضة على حدة) ----------
app.get('/api/attendance', wrap(async (req, res) => {
  const { date, sport } = req.query, map = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return res.json(map);
  (await store().attendanceMonth(date.slice(0, 7)))
    .filter(a => a.date === date && (!sport || !a.sport || a.sport === sport))
    .forEach(a => map[a.playerId] = a.present);
  res.json(map);
}));
app.post('/api/attendance', wrap(async (req, res) => {
  const { date, sport, records } = req.body;
  if (!sportKeys.includes(sport)) return res.status(400).json({ error: 'اختار الرياضة' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return res.status(400).json({ error: 'تاريخ غير صحيح' });
  await store().replaceAttendanceDay(date, sport, Array.isArray(records) ? records : []);
  res.json({ ok: true });
}));

// ---------- Payments (50% أكاديمية / 50% مدرب) ----------
app.post('/api/payments', wrap(async (req, res) => {
  const { playerId, amount, month } = req.body;
  if (!(+amount > 0)) return res.status(400).json({ error: 'مبلغ غير صحيح' });
  if (!isMonth(month)) return res.status(400).json({ error: 'شهر غير صحيح' });
  const p = (await store().players()).find(x => x.id === playerId);
  if (!p) return res.status(404).json({ error: 'اللاعب مش موجود' });
  const amt = +amount, academyShare = round2(amt * ACADEMY_SHARE), coachShare = round2(amt - academyShare);
  await store().addPayment({
    id: uid(), playerId, amount: amt, month,
    date: new Date().toISOString().slice(0, 10),
    sport: p.sport || '', coachId: p.coachId || '', academyShare, coachShare   // snapshot وقت الدفع
  });
  res.json({ ok: true });
}));
app.get('/api/payments/:playerId', wrap(async (req, res) =>
  res.json(await store().paymentsOfPlayer(req.params.playerId))));

app.delete('/api/payments/item/:id', wrap(async (req, res) => {
  await store().deletePayment(req.params.id);
  res.json({ ok: true });
}));

// ---------- Summary: تقسيم المحصّل على الأكاديمية والمدربين والرياضات ----------
const shares = x => ({
  academy: x.academyShare ?? round2(x.amount * ACADEMY_SHARE),
  coach: x.coachShare ?? round2(x.amount - round2(x.amount * ACADEMY_SHARE))
});
const total = (arr, f) => round2(arr.reduce((s, x) => s + f(x), 0));
app.get('/api/summary', wrap(async (req, res) => {
  const month = isMonth(req.query.month) ? req.query.month : curMonth();
  const [pays, players, coaches] = await Promise.all([store().paymentsByMonth(month), store().players(), store().coaches()]);
  const agg = arr => ({
    collected: total(arr, x => x.amount),
    academy: total(arr, x => shares(x).academy),
    coach: total(arr, x => shares(x).coach)
  });
  const coachIds = new Set(coaches.map(c => c.id));
  res.json({
    month, split: ACADEMY_SHARE, totals: agg(pays),
    bySport: SPORTS.map(s => ({
      key: s.key, name: s.name,
      players: players.filter(p => p.sport === s.key).length,
      ...agg(pays.filter(x => x.sport === s.key))
    })),
    byCoach: coaches.map(c => ({
      id: c.id, name: c.name, sports: c.sports,
      players: players.filter(p => p.coachId === c.id).length,
      ...agg(pays.filter(x => x.coachId === c.id))
    })),
    unassigned: agg(pays.filter(x => !coachIds.has(x.coachId)))   // مدفوعات لاعبين من غير مدرب
  });
}));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'خطأ في السيرفر: ' + err.message });
});

module.exports = app;
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`Rock Academy running on http://localhost:${PORT}`));
}
