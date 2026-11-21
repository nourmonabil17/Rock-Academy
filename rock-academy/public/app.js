const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => new Date().toISOString().slice(0, 10);
const num = n => (+(+n).toFixed(2)).toLocaleString('en-US');
let token = localStorage.getItem('rock_token'), tab = 'dashboard', month = today().slice(0, 7), attDate = today();
let cfg = null, sportFilter = '', attSport = '';
const LABELS = { paid: 'دفع كامل', partial: 'عليه جزء', unpaid: 'لسه مدفعش' };
const sportName = k => cfg.sports.find(s => s.key === k)?.name || '—';
const pct = () => Math.round(cfg.academyShare * 100);

async function api(url, method = 'GET', body) {
  const r = await fetch('/api' + url, {
    method, headers: { 'Content-Type': 'application/json', 'x-token': token || '' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (r.status === 401 && url !== '/login') { logout(); throw new Error('unauthorized'); }
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'حصل خطأ');
  return data;
}
function logout() { localStorage.removeItem('rock_token'); token = null; cfg = null; render(); }

function loginView() {
  $('#app').innerHTML = `<div class="login"><h1>🥊 ROCK <span>ACADEMY</span></h1>
  <p style="color:var(--muted)">لوحة تحكم الأدمن</p>
  <form id="lf"><label>اسم المستخدم<input name="username" required></label>
  <label>كلمة السر<input name="password" type="password" required></label>
  <button class="btn primary">دخول</button><div class="err" id="err"></div></form></div>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { const r = await api('/login', 'POST', f); token = r.token; localStorage.setItem('rock_token', token); render(); }
    catch (er) { $('#err').textContent = er.message; }
  };
}

async function render() {
  if (!token) return loginView();
  const tabs = { dashboard: '📊 الرئيسية', players: '🥊 اللاعبين', coaches: '🧑‍🏫 المدربين', attendance: '✅ الحضور', payments: '💰 المدفوعات' };
  $('#app').innerHTML = `<header><div class="logo">🥊 ROCK <span>ACADEMY</span></div>
  <button class="btn" id="lo">خروج</button></header>
  <nav>${Object.entries(tabs).map(([k, v]) => `<button class="${k === tab ? 'active' : ''}" data-t="${k}">${v}</button>`).join('')}</nav>
  <main id="main"></main>`;
  $('#lo').onclick = logout;
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
  try {
    if (!cfg) { cfg = await api('/config'); attSport ||= cfg.sports[0].key; }
    await views[tab]();
  } catch (e) { if (e.message !== 'unauthorized') alert(e.message); }
}

const monthPicker = () => `<label>الشهر<input type="month" id="mp" value="${month}"></label>`;
const bindMonth = () => $('#mp').onchange = e => { month = e.target.value; render(); };
const sportPicker = () => `<label>الرياضة<select id="sf"><option value="">كل الرياضات</option>
  ${cfg.sports.map(s => `<option value="${s.key}" ${s.key === sportFilter ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`;
const bindSport = () => $('#sf').onchange = e => { sportFilter = e.target.value; render(); };
const byFilter = ps => sportFilter ? ps.filter(p => p.sport === sportFilter) : ps;

const views = {
  async dashboard() {
    const [ps, att, sm] = await Promise.all([
      api('/players?month=' + month), api('/attendance?date=' + today()), api('/summary?month=' + month)]);
    const count = s => ps.filter(p => p.status === s).length;
    const remaining = ps.reduce((s, p) => s + p.due, 0);
    const presentToday = Object.values(att).filter(Boolean).length;
    $('#main').innerHTML = `<div class="toolbar">${monthPicker()}</div><div class="grid">
    <div class="stat">لاعبين<b>${ps.length}</b></div>
    <div class="stat g">حضروا النهارده<b>${presentToday}</b></div>
    <div class="stat g">دفع كامل<b>${count('paid')}</b></div>
    <div class="stat o">عليهم جزء<b>${count('partial')}</b></div>
    <div class="stat r">لسه مدفعوش<b>${count('unpaid')}</b></div>
    <div class="stat g">المحصّل<b>${num(sm.totals.collected)}</b></div>
    <div class="stat g">حصة الأكاديمية (${pct()}%)<b>${num(sm.totals.academy)}</b></div>
    <div class="stat o">حصة المدربين (${100 - pct()}%)<b>${num(sm.totals.coach)}</b></div>
    <div class="stat r">المتبقي<b>${num(remaining)}</b></div></div>
    <div class="card"><h2>📈 حسب الرياضة</h2><div class="table-wrap"><table>
    <tr><th>الرياضة</th><th>لاعبين</th><th>المحصّل</th><th>الأكاديمية</th><th>المدربين</th></tr>
    ${sm.bySport.map(s => `<tr><td><b>${esc(s.name)}</b></td><td>${s.players}</td><td>${num(s.collected)}</td>
    <td style="color:var(--green)">${num(s.academy)}</td><td style="color:var(--orange)">${num(s.coach)}</td></tr>`).join('')}
    </table></div></div>`;
    bindMonth();
  },

  async players() {
    const [all, coaches] = await Promise.all([api('/players?month=' + month), api('/coaches')]);
    const ps = byFilter(all);
    const coachName = id => coaches.find(c => c.id === id)?.name || '—';
    $('#main').innerHTML = `<div class="card"><h2>➕ تسجيل لاعب جديد</h2>
    <div class="ask">هيلعب في أنهي رياضة؟</div>
    <div class="chips" id="chips">${cfg.sports.map(s => `<button type="button" class="chip" data-sp="${s.key}">${esc(s.name)}</button>`).join('')}</div>
    <form id="pf" style="display:none"><input type="hidden" name="sport">
    <label>الاسم<input name="name" required></label>
    <label>التليفون<input name="phone"></label>
    <label>السن<input name="age" type="number"></label>
    <label>الوزن (كجم)<input name="weight" type="number"></label>
    <label>المستوى<select name="level"><option>مبتدئ</option><option>متوسط</option><option>محترف</option></select></label>
    <label>المدرب<select name="coachId" id="co"></select></label>
    <label>الاشتراك الشهري<input name="fee" type="number" required></label>
    <label>تاريخ الانضمام<input name="joinDate" type="date" value="${today()}"></label>
    <button class="btn primary">حفظ اللاعب</button></form></div>
    <div class="card"><h2>قائمة اللاعبين (${ps.length})</h2><div class="toolbar">${monthPicker()}${sportPicker()}</div>
    <div class="table-wrap"><table><tr><th>الاسم</th><th>الرياضة</th><th>المدرب</th><th>التليفون</th><th>المستوى</th><th>حضر</th><th>غاب</th><th>الاشتراك</th><th>الحالة</th><th></th></tr>
    ${ps.map(p => `<tr><td><b>${esc(p.name)}</b></td><td><span class="tag">${esc(sportName(p.sport))}</span></td><td>${esc(coachName(p.coachId))}</td>
    <td>${esc(p.phone)}</td><td>${esc(p.level)}</td>
    <td style="color:var(--green)">${p.attended}</td><td style="color:#ff5470">${p.absent}</td><td>${p.fee}</td>
    <td><span class="badge ${p.status}">${LABELS[p.status]}</span></td>
    <td><button class="btn danger" data-del="${p.id}">حذف</button></td></tr>`).join('')}</table></div></div>`;
    bindMonth(); bindSport();

    const form = $('#pf');
    document.querySelectorAll('.chip').forEach(c => c.onclick = () => {
      document.querySelectorAll('.chip').forEach(x => x.classList.toggle('sel', x === c));
      form.sport.value = c.dataset.sp;
      const list = coaches.filter(k => k.sports.includes(c.dataset.sp));
      $('#co').innerHTML = list.length
        ? (list.length > 1 ? '<option value="">— اختار المدرب —</option>' : '') + list.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')
        : '<option value="">لا يوجد مدرب للرياضة دي</option>';
      form.style.display = ''; form.name.focus();
    });
    form.onsubmit = async e => {
      e.preventDefault();
      if (!form.sport.value) return alert('اختار الرياضة الأول');
      try { await api('/players', 'POST', Object.fromEntries(new FormData(form))); render(); } catch (er) { alert(er.message); }
    };
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (confirm('متأكد من حذف اللاعب وكل بياناته؟')) { await api('/players/' + b.dataset.del, 'DELETE'); render(); }
    });
  },

  async coaches() {
    const [coaches, sm] = await Promise.all([api('/coaches'), api('/summary?month=' + month)]);
    const u = sm.unassigned;
    $('#main').innerHTML = `<div class="card"><h2>➕ إضافة مدرب</h2><form id="cf">
    <label>الاسم<input name="name" required></label>
    <label>التليفون<input name="phone"></label>
    <label style="grid-column:1/-1">الرياضات اللي بيدربها
    <div class="checks">${cfg.sports.map(s => `<label><input type="checkbox" name="sports" value="${s.key}">${esc(s.name)}</label>`).join('')}</div></label>
    <button class="btn primary">حفظ المدرب</button></form></div>
    <div class="card"><h2>🧑‍🏫 المدربين ومستحقاتهم (${100 - pct()}% من اشتراكات لاعبينهم)</h2>
    <div class="toolbar">${monthPicker()}</div><div class="table-wrap"><table>
    <tr><th>المدرب</th><th>الرياضات</th><th>لاعبين</th><th>المحصّل من لاعبينه</th><th>مستحقاته</th><th></th></tr>
    ${sm.byCoach.map(c => `<tr><td><b>${esc(c.name)}</b></td>
    <td>${c.sports.map(s => `<span class="tag">${esc(sportName(s))}</span>`).join('')}</td><td>${c.players}</td>
    <td>${num(c.collected)}</td><td style="color:var(--orange);font-weight:bold">${num(c.coach)}</td>
    <td><button class="btn danger" data-del="${c.id}">حذف</button></td></tr>`).join('')
      || '<tr><td colspan="6" class="muted">لسه مفيش مدربين</td></tr>'}
    ${u.coach > 0 ? `<tr><td><b>بدون مدرب</b></td><td class="muted" colspan="2">لاعبين متسجلين من غير مدرب</td><td>${num(u.collected)}</td>
    <td style="color:var(--orange);font-weight:bold">${num(u.coach)}</td><td></td></tr>` : ''}
    </table></div></div>`;
    bindMonth();
    $('#cf').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try { await api('/coaches', 'POST', { name: f.get('name'), phone: f.get('phone'), sports: f.getAll('sports') }); render(); }
      catch (er) { alert(er.message); }
    };
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('حذف المدرب؟')) return;
      try { await api('/coaches/' + b.dataset.del, 'DELETE'); render(); } catch (er) { alert(er.message); }
    });
  },

  async attendance() {
    const all = await api('/players?month=' + attDate.slice(0, 7));
    const ps = all.filter(p => p.sport === attSport);
    const saved = await api(`/attendance?date=${attDate}&sport=${attSport}`);
    const state = {}; ps.forEach(p => state[p.id] = saved[p.id] ?? false);
    $('#main').innerHTML = `<div class="card"><h2>✅ تسجيل الحضور</h2>
    <div class="toolbar"><label>الرياضة<select id="as">${cfg.sports.map(s => `<option value="${s.key}" ${s.key === attSport ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <label>تاريخ التمرين<input type="date" id="ad" value="${attDate}"></label>
    <button class="btn gold" id="all">الكل حاضر</button><button class="btn primary" id="sv">💾 حفظ الحضور</button></div>
    <div class="table-wrap"><table><tr><th>اللاعب</th><th>الحالة</th></tr>
    ${ps.map(p => `<tr><td><b>${esc(p.name)}</b></td><td><button class="toggle" data-id="${p.id}"></button></td></tr>`).join('')
      || '<tr><td colspan="2" class="muted">مفيش لاعبين في الرياضة دي</td></tr>'}</table></div></div>`;
    const paint = () => document.querySelectorAll('.toggle').forEach(b => {
      const on = state[b.dataset.id]; b.textContent = on ? 'حاضر ✔' : 'غايب ✖'; b.className = 'toggle ' + (on ? 'present' : 'absent');
    });
    paint();
    document.querySelectorAll('.toggle').forEach(b => b.onclick = () => { state[b.dataset.id] = !state[b.dataset.id]; paint(); });
    $('#all').onclick = () => { ps.forEach(p => state[p.id] = true); paint(); };
    $('#ad').onchange = e => { attDate = e.target.value; render(); };
    $('#as').onchange = e => { attSport = e.target.value; render(); };
    $('#sv').onclick = async () => {
      try {
        await api('/attendance', 'POST', { date: attDate, sport: attSport, records: ps.map(p => ({ playerId: p.id, present: state[p.id] })) });
        alert('تم حفظ الحضور ✔');
      } catch (er) { alert(er.message); }
    };
  },

  async payments() {
    const ps = byFilter(await api('/players?month=' + month));
    $('#main').innerHTML = `<div class="card"><h2>💰 المدفوعات</h2><div class="toolbar">${monthPicker()}${sportPicker()}</div>
    <div class="table-wrap"><table><tr><th>اللاعب</th><th>الرياضة</th><th>الاشتراك</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th><th></th></tr>
    ${ps.map(p => `<tr><td><b>${esc(p.name)}</b></td><td><span class="tag">${esc(sportName(p.sport))}</span></td><td>${p.fee}</td><td style="color:var(--green)">${p.paid}</td>
    <td style="color:#ff5470">${p.due}</td><td><span class="badge ${p.status}">${LABELS[p.status]}</span></td>
    <td><button class="btn gold" data-pay="${p.id}">${p.due > 0 ? 'تسجيل دفعة' : 'السجل'}</button></td></tr>`).join('')}</table></div></div>`;
    bindMonth(); bindSport();
    document.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => payModal(ps.find(p => p.id === b.dataset.pay)));
  }
};

async function payModal(p) {
  const [allHist, coaches] = await Promise.all([api('/payments/' + p.id), api('/coaches')]);
  const hist = allHist.filter(x => x.month === month);
  const coach = coaches.find(c => c.id === p.coachId)?.name || 'بدون مدرب';
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="box"><h2>💰 ${esc(p.name)} — ${month}</h2>
  <p><span class="tag">${esc(sportName(p.sport))}</span> المدرب: <b>${esc(coach)}</b></p>
  <p style="margin-top:8px">الاشتراك: <b>${p.fee}</b> | المدفوع: <b style="color:var(--green)">${p.paid}</b> | المتبقي: <b style="color:#ff5470">${p.due}</b></p>
  <div class="split">كل دفعة بتتقسم: <b>${pct()}%</b> للأكاديمية و <b>${100 - pct()}%</b> للمدرب (${esc(coach)})</div>
  ${p.due > 0 ? `<button class="btn gold" id="full" style="width:100%;margin:6px 0 14px">✔ دفع الاشتراك كامل (${p.due})</button>
  <p style="color:var(--muted);margin-bottom:8px">أو دفع جزء من الاشتراك:</p>
  <div class="toolbar"><label>المبلغ<input type="number" id="amt" min="1" max="${p.due}" placeholder="مثلاً ${Math.round(p.due / 2)}"></label>
  <button class="btn primary" id="part">تسجيل المبلغ</button></div>` : '<p style="color:var(--green);margin:14px 0">✔ الاشتراك مدفوع بالكامل</p>'}
  <h3 style="margin:14px 0 8px">سجل الدفعات</h3>
  ${hist.length ? hist.map(h => {
    const a = h.academyShare ?? h.amount * cfg.academyShare, c = h.coachShare ?? h.amount - a;
    return `<div class="hrow"><span>${h.date}</span><b>${h.amount}</b>
    <span class="muted" style="font-size:12px">أكاديمية ${num(a)} • مدرب ${num(c)}</span>
    <button class="btn danger" data-del="${h.id}">إلغاء</button></div>`;
  }).join('') : '<p style="color:var(--muted)">لا توجد دفعات</p>'}
  <button class="btn" id="close" style="margin-top:16px">إغلاق</button></div>`;
  document.body.appendChild(m);
  const done = () => { m.remove(); render(); };
  const pay = async amount => { try { await api('/payments', 'POST', { playerId: p.id, amount, month }); done(); } catch (e) { alert(e.message); } };
  m.querySelector('#close').onclick = () => m.remove();
  if (p.due > 0) {
    m.querySelector('#full').onclick = () => pay(p.due);
    m.querySelector('#part').onclick = () => {
      const a = +m.querySelector('#amt').value;
      if (!(a > 0)) return alert('اكتب مبلغ صحيح');
      if (a > p.due) return alert('المبلغ أكبر من المتبقي (' + p.due + ')');
      pay(a);
    };
  }
  m.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (confirm('إلغاء الدفعة دي؟')) { await api('/payments/item/' + b.dataset.del, 'DELETE'); done(); }
  });
}
render();
