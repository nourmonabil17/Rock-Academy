// بينقل بيانات data/db.json القديمة لـ Supabase (مرة واحدة، بعد ما تشغّل supabase/schema.sql).
// PowerShell:
//   $env:SUPABASE_URL="..."; $env:SUPABASE_SERVICE_ROLE_KEY="..."; npm run migrate
const fs = require('fs'), path = require('path');
const { createClient } = require('@supabase/supabase-js');
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!url || !key) { console.error('حط SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY الأول'); process.exit(1); }
const file = path.join(__dirname, '..', 'data', 'db.json');
if (!fs.existsSync(file)) { console.error('مفيش data/db.json'); process.exit(1); }
const db = { players: [], attendance: [], payments: [], coaches: [], ...JSON.parse(fs.readFileSync(file, 'utf8')) };
const sb = createClient(url, key, { auth: { persistSession: false } });
const insert = async (table, rows) => {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from(table).insert(rows.slice(i, i + 500));
    if (error) { console.error(table, 'فشل:', error.message); process.exit(1); }
  }
};
(async () => {
  const coachIds = new Set(db.coaches.map(c => c.id));
  const playerById = new Map(db.players.map(p => [p.id, p]));
  await insert('coaches', db.coaches.map(c => ({ id: c.id, name: c.name, phone: c.phone || '', sports: c.sports || [] })));
  await insert('players', db.players.map(p => ({
    id: p.id, name: p.name, phone: p.phone || '', age: p.age || 0, weight: p.weight || 0, level: p.level || 'مبتدئ',
    fee: p.fee || 0, sport: p.sport || 'boxing', coach_id: coachIds.has(p.coachId) ? p.coachId : null,
    join_date: p.joinDate || new Date().toISOString().slice(0, 10)
  })));
  await insert('payments', db.payments.filter(x => playerById.has(x.playerId)).map(x => ({
    id: x.id, player_id: x.playerId, amount: x.amount, month: x.month, date: x.date || new Date().toISOString().slice(0, 10),
    sport: x.sport || '', coach_id: coachIds.has(x.coachId) ? x.coachId : null,
    academy_share: x.academyShare ?? 0, coach_share: x.coachShare ?? 0
  })));
  // سجلات حضور قديمة من غير رياضة: بناخد رياضة اللاعب. وبنشيل التكرار.
  const seen = new Set(), att = [];
  for (const a of db.attendance) {
    const p = playerById.get(a.playerId); if (!p) continue;
    const sport = a.sport || p.sport, k = `${a.date}|${sport}|${a.playerId}`;
    if (seen.has(k)) continue; seen.add(k);
    att.push({ date: a.date, sport, player_id: a.playerId, present: !!a.present });
  }
  await insert('attendance', att);
  console.log(`تم: ${db.coaches.length} مدرب، ${db.players.length} لاعب، ${db.payments.length} دفعة، ${att.length} سجل حضور`);
})();
