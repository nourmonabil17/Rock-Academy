// طبقة التخزين: Supabase (Postgres) لما المتغيرات تكون موجودة، وملف JSON محلي للتجربة على جهازك.
const fs = require('fs'), path = require('path');

const SB_URL = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

const nextMonth = m => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`; };

// ================= Supabase =================
function supabaseStore() {
  const { createClient } = require('@supabase/supabase-js');
  const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const PAGE = 1000;   // Supabase بيرجّع 1000 صف كحد أقصى في الطلب الواحد، فبنقرا على صفحات
  async function all(build) {
    let out = [];
    for (let from = 0; ; from += PAGE) {
      const rows = ok(await build().order('seq').range(from, from + PAGE - 1));
      out = out.concat(rows);
      if (rows.length < PAGE) return out;
    }
  }
  const coachOut = r => ({ id: r.id, name: r.name, phone: r.phone || '', sports: r.sports || [] });
  const playerOut = r => ({
    id: r.id, name: r.name, phone: r.phone || '', age: +r.age, weight: +r.weight, level: r.level,
    fee: +r.fee, sport: r.sport, coachId: r.coach_id || '', joinDate: r.join_date
  });
  const payOut = r => ({
    id: r.id, playerId: r.player_id, amount: +r.amount, month: r.month, date: r.date, sport: r.sport || '',
    coachId: r.coach_id || '', academyShare: +r.academy_share, coachShare: +r.coach_share
  });
  return {
    kind: 'supabase',
    async coaches() { return (await all(() => sb.from('coaches').select('*'))).map(coachOut); },
    async addCoach(c) { ok(await sb.from('coaches').insert({ id: c.id, name: c.name, phone: c.phone, sports: c.sports })); },
    async coachInUse(id) {
      const a = ok(await sb.from('players').select('id').eq('coach_id', id).limit(1));
      const b = ok(await sb.from('payments').select('id').eq('coach_id', id).limit(1));
      return a.length > 0 || b.length > 0;
    },
    async deleteCoach(id) { ok(await sb.from('coaches').delete().eq('id', id)); },

    async players() { return (await all(() => sb.from('players').select('*'))).map(playerOut); },
    async addPlayer(p) {
      ok(await sb.from('players').insert({
        id: p.id, name: p.name, phone: p.phone, age: p.age, weight: p.weight, level: p.level, fee: p.fee,
        sport: p.sport, coach_id: p.coachId || null, join_date: p.joinDate
      }));
    },
    async deletePlayer(id) { ok(await sb.from('players').delete().eq('id', id)); },   // الحضور والمدفوعات بتتمسح تلقائي (cascade)

    async attendanceMonth(month) {
      const rows = await all(() => sb.from('attendance').select('date,sport,player_id,present')
        .gte('date', month + '-01').lt('date', nextMonth(month)));
      return rows.map(r => ({ date: r.date, sport: r.sport, playerId: r.player_id, present: r.present }));
    },
    async replaceAttendanceDay(date, sport, records) {
      ok(await sb.from('attendance').delete().eq('date', date).eq('sport', sport));
      const seen = new Set(), rows = [];
      for (const r of records) if (!seen.has(r.playerId)) { seen.add(r.playerId); rows.push({ date, sport, player_id: r.playerId, present: !!r.present }); }
      if (rows.length) ok(await sb.from('attendance').insert(rows));
    },

    async paymentsByMonth(month) { return (await all(() => sb.from('payments').select('*').eq('month', month))).map(payOut); },
    async paymentsOfPlayer(pid) { return (await all(() => sb.from('payments').select('*').eq('player_id', pid))).map(payOut); },
    async addPayment(p) {
      ok(await sb.from('payments').insert({
        id: p.id, player_id: p.playerId, amount: p.amount, month: p.month, date: p.date, sport: p.sport,
        coach_id: p.coachId || null, academy_share: p.academyShare, coach_share: p.coachShare
      }));
    },
    async deletePayment(id) { ok(await sb.from('payments').delete().eq('id', id)); }
  };
}

// ================= ملف JSON محلي (للتجربة بس) =================
function fileStore() {
  const DB = path.join(__dirname, 'data', 'db.json');
  fs.mkdirSync(path.dirname(DB), { recursive: true });
  let db = { players: [], attendance: [], payments: [], coaches: [] };
  if (fs.existsSync(DB)) db = { ...db, ...JSON.parse(fs.readFileSync(DB, 'utf8')) };
  const save = () => fs.writeFileSync(DB, JSON.stringify(db, null, 2));
  return {
    kind: 'file',
    coaches: async () => db.coaches,
    async addCoach(c) { db.coaches.push(c); save(); },
    coachInUse: async id => db.players.some(p => p.coachId === id) || db.payments.some(p => p.coachId === id),
    async deleteCoach(id) { db.coaches = db.coaches.filter(c => c.id !== id); save(); },
    players: async () => db.players,
    async addPlayer(p) { db.players.push(p); save(); },
    async deletePlayer(id) {
      db.players = db.players.filter(p => p.id !== id);
      db.attendance = db.attendance.filter(a => a.playerId !== id);
      db.payments = db.payments.filter(a => a.playerId !== id); save();
    },
    attendanceMonth: async m => db.attendance.filter(a => a.date.startsWith(m)),
    async replaceAttendanceDay(date, sport, records) {
      db.attendance = db.attendance.filter(a => !(a.date === date && a.sport === sport))
        .concat(records.map(r => ({ date, sport, playerId: r.playerId, present: !!r.present }))); save();
    },
    paymentsByMonth: async m => db.payments.filter(p => p.month === m),
    paymentsOfPlayer: async pid => db.payments.filter(p => p.playerId === pid),
    async addPayment(p) { db.payments.push(p); save(); },
    async deletePayment(id) { db.payments = db.payments.filter(p => p.id !== id); save(); }
  };
}

function createStore() {
  if (SB_URL && SB_KEY) return supabaseStore();
  if (process.env.VERCEL)
    throw new Error('Supabase مش متوصل: ضيف SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY في Environment Variables.');
  return fileStore();
}
module.exports = { createStore };
