(() => {
const store = window.RSF_STORE;
let state = { participants: [], teams: [], bracket: null };
let admin = false;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- Datos y sesión ---------- */
function banner(text) { const b = $('#banner'); b.textContent = text; b.hidden = !text; }
function renderAll() { renderTeams(); renderBracket(); stats(); renderTable(); }
async function reload() {
  admin = await store.isAdmin();
  const data = admin ? await store.loadAdmin() : await store.loadPublic();
  state = { participants: data.participants || [], teams: data.teams || [], bracket: data.bracket || null };
  document.body.classList.toggle('admin', admin);
  document.body.classList.toggle('remote', store.remote);
  renderAll();
  document.dispatchEvent(new CustomEvent('rsf:session', { detail: { admin: admin && store.remote } }));
}
async function persist(task) {
  try { await task(); }
  catch (err) {
    console.error(err);
    alert('No se pudo guardar. Revisa la conexión y tu sesión, y vuelve a intentarlo.');
    await reload().catch(() => {});
  }
}
const saveBracket = () => persist(() => store.saveBracket(state.bracket, state.teams));

/* ---------- Tabs ---------- */
function route() {
  const t = (location.hash || '#inicio').slice(1);
  let tab = document.getElementById(t)?.classList.contains('tab') ? t : 'inicio';
  if ((tab === 'participantes' || tab === 'evaluacion') && !admin) tab = 'acceso';
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === tab));
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  window.scrollTo(0, 0);
  if (tab === 'participantes') renderTable();
}
addEventListener('hashchange', route);
function stats() { $('#stat-part').textContent = state.participants.length; $('#stat-teams').textContent = state.teams.length; }

/* ---------- Registro de participantes ---------- */
const DOCS = { Estudiante: ['TI', 'RC', 'CC', 'CE', 'PPT', 'Otro'], Docente: ['CC', 'CE', 'PPT', 'Pasaporte', 'Otro'], Invitado: ['CC', 'CE', 'TI', 'PPT', 'Pasaporte', 'Otro'] };
const GRADOS = ['Preescolar', '1°', '2°', '3°', '4°', '5°', '6°', '7°', '8°', '9°', '10°', '11°', 'Universitario', 'Otro'];
const fld = (id, label, extra = '') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" ${extra}></div>`;
const DYN = {
  Estudiante: () => fld('institucion', 'Institución educativa', 'required') +
    `<div class="field"><label for="grado">Grado</label><select id="grado" name="grado" required><option value="">Seleccione…</option>${GRADOS.map(g => `<option>${g}</option>`).join('')}</select></div>` +
    fld('acudiente', 'Nombre del acudiente') + fld('telAcudiente', 'Teléfono del acudiente', 'type="tel"'),
  Docente: () => fld('institucion', 'Institución educativa', 'required') + fld('area', 'Área o asignatura', 'required') +
    fld('cargo', 'Cargo') + fld('telefono', 'Teléfono', 'type="tel"') + fld('correo', 'Correo electrónico', 'type="email"'),
  Invitado: () => fld('institucion', 'Entidad u organización', 'required') + fld('cargo', 'Cargo', 'required') +
    fld('telefono', 'Teléfono', 'type="tel"') + fld('correo', 'Correo electrónico', 'type="email"') +
    fld('acudiente', 'Acudiente (si es menor de edad)') + fld('telAcudiente', 'Teléfono del acudiente', 'type="tel"')
};
const role = () => document.querySelector('input[name=rol]:checked').value;
function drawFields() {
  const r = role();
  $('#dyn').innerHTML = DYN[r]();
  $('#tipoDoc').innerHTML = DOCS[r].map(d => `<option>${d}</option>`).join('');
  $('#edad').min = r === 'Estudiante' ? 3 : 14;
}
$('#role-seg').addEventListener('change', drawFields);

$('#form-part').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, msg = $('#msg-part'), btn = f.querySelector('[type=submit]');
  let ok = true;
  f.querySelectorAll('[required]').forEach(el => {
    const bad = !el.value.trim() || !el.checkValidity();
    (el.type === 'checkbox' ? el.parentElement : el).classList.toggle('bad', bad);
    if (bad) ok = false;
  });
  if (!ok) return flash(msg, 'Revisa los campos marcados.', false);
  const d = Object.fromEntries(new FormData(f).entries());
  delete d.autoriza;
  Object.keys(d).forEach(k => d[k] = d[k].trim());
  if (Number(d.edad) < 18 && !d.acudiente) {
    f.querySelector('[name=acudiente]')?.classList.add('bad');
    return flash(msg, 'Para menores de edad escribe el nombre del acudiente.', false);
  }
  btn.disabled = true;
  try {
    await store.addParticipant(d);
    f.reset(); drawFields();
    flash(msg, '✔ Participante registrado.', true);
    if (admin) await reload();
  } catch (err) {
    console.error(err);
    flash(msg, err.code === '23505' ? 'Ese documento ya está registrado.' : 'No se pudo registrar. Intenta de nuevo.', false);
  } finally { btn.disabled = false; }
});
function flash(el, t, ok) { el.textContent = t; el.className = 'msg ' + (ok ? 'ok' : 'err'); setTimeout(() => el.textContent = '', 4000); }

function detalle(p) {
  if (p.rol === 'Estudiante') return [p.grado && 'Grado ' + p.grado, p.acudiente && 'Acud.: ' + p.acudiente].filter(Boolean).join(' · ');
  if (p.rol === 'Docente') return [p.area, p.cargo].filter(Boolean).join(' · ');
  return p.cargo || '';
}
function renderTable() {
  const q = $('#q').value.toLowerCase(), fr = $('#f-rol').value;
  const rows = state.participants.filter(p => (!fr || p.rol === fr) && (!q || JSON.stringify(p).toLowerCase().includes(q)));
  $('#tbl tbody').innerHTML = rows.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.rol)}</td><td>${esc(p.nombres)}</td><td>${esc(p.edad)}</td><td>${esc(p.tipoDoc)} ${esc(p.numDoc)}</td><td>${esc(p.ciudad)}</td><td>${esc(p.institucion)}</td><td>${esc(detalle(p))}</td><td><button class="x" data-del="${p.id}" title="Eliminar">✕</button></td></tr>`).join('') || '<tr><td colspan="9">Sin registros.</td></tr>';
}
$('#q').addEventListener('input', renderTable);
$('#f-rol').addEventListener('change', renderTable);
$('#tbl').addEventListener('click', e => {
  const id = e.target.dataset.del;
  if (id && confirm('¿Eliminar este registro?')) { state.participants = state.participants.filter(p => p.id !== id); renderTable(); stats(); persist(() => store.deleteParticipant(id)); }
});
function csv(rows) {
  return '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`).join(',')).join('\r\n');
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#btn-csv').addEventListener('click', () => {
  const h = ['Tipo', 'Nombres', 'Edad', 'Tipo doc', 'Número doc', 'Ciudad', 'Institución/entidad', 'Grado', 'Área', 'Cargo', 'Acudiente', 'Tel. acudiente', 'Teléfono', 'Correo', 'Fecha'];
  download('participantes_rsf2026.csv', csv([h, ...state.participants.map(p => [p.rol, p.nombres, p.edad, p.tipoDoc, p.numDoc, p.ciudad, p.institucion, p.grado, p.area, p.cargo, p.acudiente, p.telAcudiente, p.telefono, p.correo, p.fecha])]));
});

/* ---------- Equipos ---------- */
const MAXT = 16, MINT = 4;
function renderTeams() {
  $('#team-count').textContent = `(${state.teams.length}/${MAXT})`;
  $('#team-list').innerHTML = state.teams.map(t => `<li><div><b>${esc(t.nombre)}</b><small>${esc(t.inst)} · ${esc(t.ciudad)}</small></div><button class="x" data-tdel="${t.id}" title="Eliminar">✕</button></li>`).join('') || '<li><small>Aún no hay equipos.</small></li>';
}
$('#form-team').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#msg-team');
  let ok = true;
  e.target.querySelectorAll('[required]').forEach(el => { const bad = !el.value.trim(); el.classList.toggle('bad', bad); if (bad) ok = false; });
  if (!ok) return flash(msg, 'Completa los campos obligatorios.', false);
  if (state.teams.length >= MAXT) return flash(msg, `Máximo ${MAXT} equipos.`, false);
  const nombre = $('#tNombre').value.trim();
  if (state.teams.some(t => t.nombre.toLowerCase() === nombre.toLowerCase())) return flash(msg, 'Ya existe un equipo con ese nombre.', false);
  if (state.bracket && !confirm('Ya hay un sorteo realizado. Al agregar equipos deberás sortear de nuevo. ¿Continuar?')) return;
  const form = e.target, hadDraw = !!state.bracket;
  const team = { id: uid(), nombre, robot: $('#tRobot').value.trim(), inst: $('#tInst').value.trim(), ciudad: $('#tCiudad').value.trim(), docente: $('#tDocente').value.trim(), integrantes: $('#tInt').value.trim() };
  const btn = form.querySelector('[type=submit]');
  btn.disabled = true;
  try {
    await store.addTeam(team);
    state.teams.push(team); state.bracket = null;
    if (hadDraw) await store.saveBracket(null, state.teams);
    form.reset(); renderTeams(); renderBracket(); stats();
    flash(msg, '✔ Equipo agregado.', true);
  } catch (err) {
    console.error(err);
    flash(msg, err.code === '23505' ? 'Ya existe un equipo con ese nombre.' : 'No se pudo guardar el equipo.', false);
  } finally { btn.disabled = false; }
});
$('#team-list').addEventListener('click', e => {
  const id = e.target.dataset.tdel;
  if (!id || !confirm('¿Eliminar este equipo? Se reiniciarán las llaves.')) return;
  state.teams = state.teams.filter(t => t.id !== id); state.bracket = null; renderTeams(); renderBracket(); stats();
  persist(async () => { await store.deleteTeam(id); await store.saveBracket(null, state.teams); });
});
$('#btn-teams-csv').addEventListener('click', () => download('equipos_futbot_rsf2026.csv', csv([['Equipo', 'Robot', 'Institución', 'Ciudad', 'Docente asesor', 'Integrantes'], ...state.teams.map(t => [t.nombre, t.robot, t.inst, t.ciudad, t.docente, (t.integrantes || '').replace(/\n/g, '; ')])])));

/* ---------- Sorteo y llaves ---------- */
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function draw() {
  const n = state.teams.length;
  if (n < MINT) return alert(`Se necesitan al menos ${MINT} equipos para el sorteo.`);
  if (state.bracket && !confirm('Ya existe un sorteo. ¿Realizar uno nuevo y perder los resultados?')) return;
  let S = 4; while (S < n) S *= 2;
  const M = S / 2, byes = S - n;
  const order = shuffle(state.teams.map(t => t.id));
  const byeAt = new Set(Array.from({ length: byes }, (_, k) => Math.floor((k + 0.5) * M / byes)));
  let k = 0;
  const r0 = [];
  for (let i = 0; i < M; i++) {
    if (byeAt.has(i)) r0.push({ a: order[k++], b: 'BYE', w: null });
    else { r0.push({ a: order[k++], b: order[k++], w: null }); }
  }
  const rounds = [r0];
  for (let m = M / 2; m >= 1; m /= 2) rounds.push(Array.from({ length: m }, () => ({ w: null })));
  state.bracket = { S, order, rounds, drawnAt: Date.now() };
  saveBracket(); renderBracket(true); $('#stage').scrollIntoView({ behavior: 'smooth' });
}
$('#btn-draw').addEventListener('click', draw);
$('#btn-reset').addEventListener('click', () => { if (state.bracket && confirm('¿Borrar el sorteo y los resultados?')) { state.bracket = null; saveBracket(); renderBracket(); } });

const teamById = id => state.teams.find(t => t.id === id);
// El partido por el 3er puesto ('third') lo juegan los perdedores de las semifinales.
function slots(r, i) {
  const R = state.bracket.rounds;
  if (r === 'third') return R[R.length - 2].map((m, k) => m.w ? slots(R.length - 2, k).find(id => id !== m.w) : null);
  if (r === 0) return [R[0][i].a, R[0][i].b];
  return [R[r - 1][2 * i].w, R[r - 1][2 * i + 1].w];
}
function normalize() {
  const R = state.bracket.rounds;
  const update = (m, r, i) => {
    const [a, b] = slots(r, i);
    if (r === 0 && b === 'BYE') { m.w = a; return; }
    const sig = a + '|' + b;
    if (m.k !== sig) { m.k = sig; m.sa = m.sb = m.pa = m.pb = null; if (r > 0 || b !== 'BYE') m.w = null; }
    if (m.w && m.w !== a && m.w !== b) m.w = null;
    const num = v => v !== null && v !== undefined && v !== '';
    if (num(m.sa) && num(m.sb)) {
      if (m.sa !== m.sb) m.w = m.sa > m.sb ? a : b;
      else if (num(m.pa) && num(m.pb) && m.pa !== m.pb) m.w = m.pa > m.pb ? a : b;
      else if (m.w && (m.autoW === m.w)) m.w = null;
      m.autoW = m.w;
    }
  };
  R.forEach((round, r) => round.forEach((m, i) => update(m, r, i)));
  // Los sorteos anteriores a este cambio no traen el partido: se crea aquí.
  update(state.bracket.third = state.bracket.third || { w: null }, 'third', 0);
}
const matchAt = (r, i) => r === 'third' ? state.bracket.third : state.bracket.rounds[r][i];
const matchOf = el => matchAt(el.dataset.r === 'third' ? 'third' : +el.dataset.r, +el.dataset.i);
function teamCard(id, delay, clickable, m, side) {
  if (id === 'BYE') return `<div class="team bye">BYE</div>`;
  const t = teamById(id);
  if (!t) return `<div class="team empty">Por definir</div>`;
  const cls = m && m.w ? (m.w === id ? 'win' : 'lose') : '';
  const seed = state.bracket.order.indexOf(id) + 1;
  const tie = m && m.sa != null && m.sa === m.sb;
  const stepper = (f, label, extra = '') => `<span class="step ${extra}">${extra ? '<i>Pen.</i>' : ''}<button type="button" data-f="${f}" data-d="-1" aria-label="Restar ${label} a ${esc(t.nombre)}" ${m[f] ? '' : 'disabled'}>−</button><output>${m[f] ?? 0}</output><button type="button" data-f="${f}" data-d="1" aria-label="Sumar ${label} a ${esc(t.nombre)}">+</button></span>`;
  const score = clickable ? `<span class="sc-box">${stepper('s' + side, 'gol')}${tie ? stepper('p' + side, 'penal', 'pen') : ''}</span>` : '';
  const shown = !admin && m && m['s' + side] != null ? `<span class="sc-box"><span class="sc">${esc(m['s' + side])}</span>${tie && m['p' + side] != null ? `<span class="sc pen">${esc(m['p' + side])}</span>` : ''}</span>` : '';
  return `<div class="team ${cls}" ${clickable ? `data-pick="${id}"` : ''} style="animation-delay:${delay}ms" title="${esc(t.nombre)} — ${esc(t.inst)}"><span class="n">${seed}</span><b>${esc(t.nombre)}</b><small>${esc(t.inst)}</small>${score}${shown}</div>`;
}
const CUP = `<svg class="cup" viewBox="0 0 100 120" fill="#fff"><path d="M25 8h50v30c0 18-11 30-25 32-14-2-25-14-25-32z"/><path d="M25 14H8c0 18 7 30 20 33l2-8c-8-3-12-10-13-19h8zM75 14h17c0 18-7 30-20 33l-2-8c8-3 12-10 13-19h-8z" opacity=".9"/><rect x="44" y="70" width="12" height="18"/><path d="M32 112c0-12 8-20 18-20s18 8 18 20z"/><circle cx="50" cy="32" r="5" fill="#0a1ea8"/></svg>`;
function matchHtml(r, i, side, delayBase) {
  const m = matchAt(r, i);
  const [a, b] = slots(r, i);
  const clickable = admin && a && b && a !== 'BYE' && b !== 'BYE' && teamById(a) && teamById(b);
  return `<div class="match ${side}" data-r="${r}" data-i="${i}">${teamCard(a, delayBase, clickable, m, 'a')}${teamCard(b, delayBase + 80, clickable, m, 'b')}</div>`;
}
function renderBracket(animate) {
  const stage = $('#stage');
  $('#no-draw').hidden = !!state.bracket;
  if (!state.bracket) { stage.style.display = 'none'; $('#bracket').innerHTML = ''; return; }
  stage.style.display = '';
  normalize();
  const { S, rounds } = state.bracket, R = rounds.length;
  const names = { 16: ['Octavos', 'Cuartos', 'Semifinal', 'Final'], 8: ['Cuartos', 'Semifinal', 'Final'], 4: ['Semifinal', 'Final'] }[S];
  const left = [], right = [];
  for (let r = 0; r < R - 1; r++) {
    const half = rounds[r].length / 2;
    const col = (side, from, to) => `<div class="col"><div class="rname">${names[r]}</div>${Array.from({ length: to - from }, (_, k) => matchHtml(r, from + k, side, (r * 5 + k) * 120)).join('')}</div>`;
    left.push(col('L', 0, half)); right.unshift(col('R', half, half * 2));
  }
  const final = rounds[R - 1][0];
  const champ = teamById(final.w);
  const third = teamById(state.bracket.third.w);
  const center = `<div class="col center-col"><div class="rname">Final</div>${CUP}${matchHtml(R - 1, 0, '', 400)}${champ ? `<div class="champ">🏆 Campeón<br>${esc(champ.nombre)}</div>` : ''}<div class="rname third-name">3er puesto</div>${matchHtml('third', 0, '', 600)}${third ? `<div class="champ third">🥉 Tercer puesto<br>${esc(third.nombre)}</div>` : ''}</div>`;
  $('#bracket').classList.toggle('noanim', !animate);
  $('#bracket').innerHTML = left.join('') + center + right.join('');
  drawLines();
}
// Líneas de los cruces: una llave une los dos equipos y sale hacia su casilla en la ronda siguiente.
function drawLines() {
  const box = $('#bracket');
  box.querySelector('.lines')?.remove();
  if (!state.bracket || !box.offsetWidth) return;
  // offsetTop/Left no se ven afectados por la animación de entrada de las tarjetas.
  const pos = el => {
    let x = 0, y = 0;
    for (let n = el; n && n !== box; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { left: x, right: x + el.offsetWidth, y: y + el.offsetHeight / 2 };
  };
  const cards = (r, i) => [...box.querySelectorAll(`.match[data-r="${r}"][data-i="${i}"] .team`)].map(pos);
  const { rounds } = state.bracket;
  let d = '';
  rounds.slice(0, -1).forEach((round, r) => round.forEach((m, i) => {
    const [a, b] = cards(r, i), target = cards(r + 1, i >> 1)[i % 2];
    if (!a || !b || !target) return;
    const toRight = target.left > a.left;
    const x1 = toRight ? a.right : a.left, x2 = toRight ? target.left : target.right;
    // La llave del partido y el tramo hacia la siguiente ronda van en columnas distintas,
    // para que las líneas de partidos vecinos no se junten.
    const dir = toRight ? 1 : -1, xm = x1 + 9 * dir, xv = x1 + 19 * dir, mid = (a.y + b.y) / 2;
    d += `M${x1} ${a.y}H${xm}V${b.y}H${x1}M${xm} ${mid}H${xv}V${target.y}H${x2}`;
  }));
  box.insertAdjacentHTML('afterbegin', `<svg class="lines" width="${box.scrollWidth}" height="${box.scrollHeight}" aria-hidden="true"><path d="${d}"/></svg>`);
}
// Se redibujan al abrir la pestaña o cambiar el tamaño.
new ResizeObserver(drawLines).observe($('#bracket'));
// Botones + / −: al marcar el primer gol, el rival queda en 0.
function addScore(btn) {
  const mEl = btn.closest('.match'), m = matchOf(mEl);
  const f = btn.dataset.f, goals = f[0] === 's';
  const [x, y] = goals ? ['sa', 'sb'] : ['pa', 'pb'];
  m[x] = m[x] ?? 0; m[y] = m[y] ?? 0;
  m[f] = Math.max(0, Math.min(99, m[f] + Number(btn.dataset.d)));
  if (goals && m.sa !== m.sb) m.pa = m.pb = null;
  normalize(); saveBracket(); renderBracket();
  document.querySelector(`.match[data-r="${mEl.dataset.r}"][data-i="${mEl.dataset.i}"] [data-f="${f}"][data-d="${btn.dataset.d}"]:enabled`)?.focus({ preventScroll: true });
}
$('#bracket').addEventListener('click', e => {
  const btn = e.target.closest('button[data-f]');
  if (btn) return addScore(btn);
  if (e.target.closest('.sc-box')) return;
  const card = e.target.closest('[data-pick]');
  if (!card) return;
  const m = matchOf(card.closest('.match'));
  m.w = m.w === card.dataset.pick ? null : card.dataset.pick;
  normalize(); saveBracket(); renderBracket();
});

/* ---------- Acceso de organizadores ---------- */
$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, msg = $('#msg-login'), btn = f.querySelector('[type=submit]');
  btn.disabled = true;
  try {
    await store.signIn($('#email').value.trim(), $('#password').value);
    await reload();
    if (!admin) { await store.signOut(); return flash(msg, 'Este usuario no tiene permiso de organizador.', false); }
    f.reset(); location.hash = '#participantes'; route();
  } catch (err) {
    console.error(err);
    flash(msg, 'No fue posible ingresar. Revisa correo y contraseña.', false);
  } finally { btn.disabled = false; }
});
$('#btn-logout').addEventListener('click', async () => {
  await store.signOut();
  state.participants = []; $('#tbl tbody').innerHTML = '';
  await reload(); location.hash = '#inicio';
});

/* ---------- Init ---------- */
// El público ve los resultados actualizados cada 15 segundos.
setInterval(async () => {
  if (!store.remote || admin || document.hidden || !$('#futbot').classList.contains('on')) return;
  try {
    const d = await store.loadPublic();
    if (JSON.stringify(d.bracket) === JSON.stringify(state.bracket)) return;
    state.bracket = d.bracket; state.teams = d.teams; renderBracket();
  } catch (err) { console.error(err); }
}, 15000);

(async () => {
  drawFields(); route();
  if (store.unavailable) return banner('No se pudo cargar la conexión con la base de datos. Revisa tu internet y recarga la página.');
  if (!store.remote) banner('Modo local: los datos se guardan solo en este navegador.');
  try { await reload(); route(); }
  catch (err) { console.error(err); banner('No se pudo conectar con la base de datos. Recarga la página.'); }
})();
})();
