// Calificación de proyectos: pantalla del jurado y administración (requiere Supabase).
(() => {
const store = window.RSF_STORE;
const sb = store.sb;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const check = ({ data, error }) => { if (error) throw error; return data; };

// Rúbrica: cada criterio se califica de 1 a 5; los pesos suman 100.
const RUBRICA = [
  { id: 'problema', nombre: 'Resuelve un problema real', peso: 30, ayuda: '¿La necesidad es real y la solución sirve para atenderla?' },
  { id: 'funcionamiento', nombre: 'Funcionamiento y dominio técnico', peso: 25, ayuda: '¿El prototipo o programa funciona y el equipo explica cómo lo hizo?' },
  { id: 'innovacion', nombre: 'Innovación y creatividad', peso: 25, ayuda: '¿Aporta una idea propia o una forma distinta de resolverlo?' },
  { id: 'claridad', nombre: 'Claridad de la presentación', peso: 20, ayuda: '¿Explican con orden el problema, la solución y los resultados?' }
];
const NIVELES = ['', 'Insuficiente', 'Básico', 'Aceptable', 'Bueno', 'Excelente'];
const MUNICIPIOS = ['Istmina', 'Belén de Bajirá'];
const CATEGORIAS = ['Pensamiento computacional (PSeInt)', 'Desarrollo web (Industrias 4.0)', 'STEM (Robótica o electrónica)'];
const total = s => RUBRICA.reduce((t, c) => t + (Number(s[c.id]) || 0) / 5 * c.peso, 0);
const options = (list, sel, all) => (all ? `<option value="">${all}</option>` : '') + list.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
function say(el, text, ok) { el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }

$('#rubrica').innerHTML = RUBRICA.map(c => `<li><b>${c.nombre} (${c.peso}%)</b>: ${c.ayuda}</li>`).join('');
if (!sb) {
  $('#jury-login').innerHTML = '<p class="full">La calificación necesita la conexión con la base de datos.</p>';
  return;
}

/* ================= Jurado ================= */
const KEY = 'rsf_jurado';
let code = '';
try { code = sessionStorage.getItem(KEY) || ''; } catch (e) {}
let session = null, openId = null;

async function loadSession() {
  const data = check(await sb.rpc('jury_session', { p_code: code }));
  session = data || null;
  renderJury();
  return !!data;
}
function setCode(v) { code = v; try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch (e) {} }

function renderJury() {
  $('#jury-login').hidden = !!session;
  $('#jury-area').hidden = !session;
  if (!session) { $('#jury-list').innerHTML = ''; return; }
  const done = session.projects.filter(p => p.score).length;
  $('#jury-name').textContent = session.nombre;
  $('#jury-progress').textContent = `${done} de ${session.projects.length} proyectos calificados`;
  $('#jury-closed').hidden = session.abierta;
  const fm = $('#jury-muni').value, fe = $('#jury-state').value;
  const list = session.projects.filter(p => (!fm || p.municipio === fm) && (!fe || (fe === 'ok') === !!p.score));
  $('#jury-list').innerHTML = list.map(p => `<article class="proj ${p.score ? 'done' : ''}" data-id="${esc(p.id)}">
    <button type="button" class="proj-head" aria-expanded="${p.id === openId}">
      <span><b>${esc(p.nombre)}</b><small>${esc(p.municipio)} · ${esc(p.categoria)}</small>${p.integrantes ? `<small>${esc(p.integrantes)}</small>` : ''}</span>
      <span class="pill">${p.score ? total(p.score).toFixed(0) + ' / 100' : 'Pendiente'}</span>
    </button>${p.id === openId ? scoreForm(p) : ''}</article>`).join('') || '<p class="empty-note">No hay proyectos con ese filtro.</p>';
}
function scoreForm(p) {
  const s = p.score || {}, off = session.abierta ? '' : 'disabled';
  return `<form class="score-form" novalidate>${RUBRICA.map(c => `<fieldset ${off}><legend>${c.nombre} <small>(${c.peso}%)</small></legend><p>${c.ayuda}</p><div class="seg scale">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="${c.id}" value="${n}" ${s[c.id] === n ? 'checked' : ''}><span title="${NIVELES[n]}">${n}</span></label>`).join('')}</div></fieldset>`).join('')}
    <p class="hint">1 Insuficiente · 2 Básico · 3 Aceptable · 4 Bueno · 5 Excelente</p>
    <label>Observaciones (opcional)<textarea name="observaciones" rows="3" maxlength="1000" ${off}>${esc(s.observaciones || '')}</textarea></label>
    <div class="actions wrap"><strong class="live">Total: ${p.score ? total(s).toFixed(0) : '–'} / 100</strong><button class="btn orange" ${off}>Guardar calificación</button><span class="msg" role="status"></span></div>
  </form>`;
}

$('#jury-login').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#msg-jury');
  setCode($('#jury-code').value.trim().toUpperCase());
  try {
    if (!await loadSession()) { setCode(''); return say(msg, 'Clave no válida.', false); }
    e.target.reset(); msg.textContent = '';
  } catch (err) { console.error(err); say(msg, 'No se pudo conectar. Intenta de nuevo.', false); }
});
$('#jury-exit').addEventListener('click', () => { setCode(''); session = null; openId = null; renderJury(); });
$('#jury-muni').innerHTML = options(MUNICIPIOS, '', 'Todos los municipios');
$('#jury-muni').addEventListener('change', renderJury);
$('#jury-state').addEventListener('change', renderJury);

$('#jury-list').addEventListener('click', e => {
  const head = e.target.closest('.proj-head');
  if (!head) return;
  const id = head.parentElement.dataset.id;
  openId = openId === id ? null : id;
  renderJury();
});
const values = f => Object.fromEntries(new FormData(f).entries());
$('#jury-list').addEventListener('change', e => {
  const f = e.target.closest('.score-form');
  if (!f) return;
  const v = values(f);
  f.querySelector('.live').textContent = `Total: ${RUBRICA.some(c => v[c.id]) ? total(v).toFixed(0) : '–'} / 100`;
});
$('#jury-list').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, msg = f.querySelector('.msg'), btn = f.querySelector('.btn');
  const id = f.parentElement.dataset.id, v = values(f);
  if (RUBRICA.some(c => !v[c.id])) return say(msg, 'Califica los cuatro criterios.', false);
  btn.disabled = true;
  const score = { observaciones: v.observaciones.trim() };
  RUBRICA.forEach(c => score[c.id] = Number(v[c.id]));
  try {
    check(await sb.rpc('jury_save', { p_code: code, p_project: id, p_problema: score.problema, p_funcionamiento: score.funcionamiento, p_innovacion: score.innovacion, p_claridad: score.claridad, p_obs: score.observaciones }));
    session.projects.find(p => p.id === id).score = score;
    openId = null; renderJury();
    say($('#msg-saved'), '✔ Calificación guardada.', true);
    setTimeout(() => $('#msg-saved').textContent = '', 4000);
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    const m = String(err.message || '');
    say(msg, m.includes('evaluacion_cerrada') ? 'La evaluación está cerrada.' : m.includes('codigo_invalido') ? 'Tu clave ya no está activa.' : 'No se guardó. Revisa tu conexión e intenta de nuevo.', false);
  }
});

/* ================= Organizadores ================= */
let admin = false;
let data = { projects: [], jurors: [], scores: [], abierta: true };

async function all(table, order) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select('*');
    order.forEach(c => q = q.order(c));
    const page = check(await q.range(from, from + 999));
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
async function loadAdmin() {
  if (!admin) return;
  try {
    const [projects, jurors, scores, settings] = await Promise.all([
      all('projects', ['municipio', 'nombre']), all('jurors', ['created_at']), all('scores', ['juror_id', 'project_id']),
      sb.from('jury_settings').select('*').eq('id', 1).maybeSingle().then(check)
    ]);
    data = { projects, jurors, scores, abierta: !!settings?.abierta };
    $('#eval-error').hidden = true;
    renderAdmin();
  } catch (err) {
    console.error(err);
    $('#eval-error').hidden = false;
  }
}
async function act(fn) {
  try { check(await fn()); }
  catch (err) { console.error(err); alert('No se pudo guardar el cambio.'); }
  await loadAdmin();
}

function results() {
  return data.projects.map(p => {
    const s = data.scores.filter(x => x.project_id === p.id);
    const avg = f => s.length ? s.reduce((t, x) => t + f(x), 0) / s.length : 0;
    return { ...p, n: s.length, total: avg(total), ...Object.fromEntries(RUBRICA.map(c => [c.id, avg(x => x[c.id])])) };
  });
}
// Desempate: problema real y, si persiste, funcionamiento.
const cmp = (a, b) => (b.total - a.total) || (b.problema - a.problema) || (b.funcionamiento - a.funcionamiento);

function renderAdmin() {
  $('#eval-state').textContent = data.abierta ? 'Evaluación ABIERTA' : 'Evaluación CERRADA';
  $('#btn-eval-toggle').textContent = data.abierta ? 'Cerrar evaluación' : 'Abrir evaluación';

  $('#juror-list').innerHTML = data.jurors.map(j => {
    const assigned = data.projects.filter(p => (!j.municipio || p.municipio === j.municipio) && (!j.categoria || p.categoria === j.categoria));
    const done = data.scores.filter(s => s.juror_id === j.id && assigned.some(p => p.id === s.project_id)).length;
    return `<tr><td>${esc(j.nombre)}</td><td><code class="code">${esc(j.codigo)}</code></td><td>${esc(j.municipio || 'Todos')}</td><td>${esc(j.categoria || 'Todas')}</td><td>${done} / ${assigned.length}</td>
      <td><button class="link" data-toggle="${esc(j.id)}">${j.activo ? 'Desactivar' : 'Activar'}</button> <button class="x" data-jdel="${esc(j.id)}" title="Eliminar">✕</button></td></tr>`;
  }).join('') || '<tr><td colspan="6">Aún no hay jurados.</td></tr>';

  const fm = $('#res-muni').value, fc = $('#res-cat').value, rows = results();
  const groups = [];
  MUNICIPIOS.filter(m => !fm || m === fm).forEach(m => CATEGORIAS.filter(c => !fc || c === fc).forEach(c => {
    const g = rows.filter(r => r.municipio === m && r.categoria === c).sort(cmp);
    if (g.length) groups.push(`<h4>${esc(m)} · ${esc(c)}</h4><div class="table-wrap"><table><thead><tr><th>Puesto</th><th>Proyecto</th>${RUBRICA.map(k => `<th title="${k.nombre}">${k.nombre.split(' ')[0]}</th>`).join('')}<th>Total</th><th>Jurados</th></tr></thead><tbody>${g.map((r, i) => `<tr><td>${r.n ? i + 1 : '–'}</td><td>${esc(r.nombre)}</td>${RUBRICA.map(k => `<td>${r.n ? r[k.id].toFixed(1) : '–'}</td>`).join('')}<td><b>${r.n ? r.total.toFixed(1) : '–'}</b></td><td>${r.n}</td></tr>`).join('')}</tbody></table></div>`);
  }));
  $('#res').innerHTML = groups.join('') || '<p class="empty-note">No hay proyectos.</p>';

  $('#proj-list').innerHTML = data.projects.map(p => `<tr><td>${esc(p.municipio)}</td><td>${esc(p.nombre)}</td><td><select data-cat="${esc(p.id)}">${options(CATEGORIAS, p.categoria)}</select></td><td><input data-int="${esc(p.id)}" value="${esc(p.integrantes || '')}" maxlength="500" placeholder="Nombres"></td><td><button class="x" data-pdel="${esc(p.id)}" title="Eliminar">✕</button></td></tr>`).join('') || '<tr><td colspan="5">Sin proyectos.</td></tr>';
}

$('#j-muni').innerHTML = options(MUNICIPIOS, '', 'Todos');
$('#j-cat').innerHTML = options(CATEGORIAS, '', 'Todas');
$('#res-muni').innerHTML = options(MUNICIPIOS, '', 'Todos los municipios');
$('#res-cat').innerHTML = options(CATEGORIAS, '', 'Todas las categorías');
$('#p-muni').innerHTML = options(MUNICIPIOS);
$('#p-cat').innerHTML = options(CATEGORIAS);
$('#res-muni').addEventListener('change', renderAdmin);
$('#res-cat').addEventListener('change', renderAdmin);
$('#btn-eval-refresh').addEventListener('click', loadAdmin);
$('#btn-eval-toggle').addEventListener('click', () => {
  if (confirm(data.abierta ? '¿Cerrar la evaluación? Los jurados no podrán cambiar notas.' : '¿Abrir la evaluación?'))
    act(() => sb.from('jury_settings').update({ abierta: !data.abierta }).eq('id', 1));
});

// Clave corta sin caracteres que se confundan (0/O, 1/I/L).
function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(6)), n => abc[n % abc.length]).join('');
}
$('#form-juror').addEventListener('submit', async e => {
  e.preventDefault();
  const nombre = $('#j-nombre').value.trim(), msg = $('#msg-juror');
  if (!nombre) return say(msg, 'Escribe el nombre del jurado.', false);
  const codigo = newCode();
  try {
    check(await sb.from('jurors').insert({ nombre, codigo, municipio: $('#j-muni').value || null, categoria: $('#j-cat').value || null }));
    $('#j-nombre').value = '';
    say(msg, `✔ Clave de ${nombre}: ${codigo}`, true);
    await loadAdmin();
  } catch (err) { console.error(err); say(msg, 'No se pudo registrar el jurado.', false); }
});
$('#juror-list').addEventListener('click', e => {
  const { toggle, jdel } = e.target.dataset;
  if (toggle) act(() => sb.from('jurors').update({ activo: !data.jurors.find(j => j.id === toggle).activo }).eq('id', toggle));
  if (jdel && confirm('¿Eliminar este jurado? También se borran sus calificaciones.')) act(() => sb.from('jurors').delete().eq('id', jdel));
});
$('#form-project').addEventListener('submit', async e => {
  e.preventDefault();
  const nombre = $('#p-nombre').value.trim();
  if (!nombre) return;
  await act(() => sb.from('projects').insert({ nombre, municipio: $('#p-muni').value, categoria: $('#p-cat').value }));
  $('#p-nombre').value = '';
});
$('#proj-list').addEventListener('change', e => {
  const { cat, int } = e.target.dataset;
  if (cat) act(() => sb.from('projects').update({ categoria: e.target.value }).eq('id', cat));
  if (int) act(() => sb.from('projects').update({ integrantes: e.target.value.trim() || null }).eq('id', int));
});
$('#proj-list').addEventListener('click', e => {
  const id = e.target.dataset.pdel;
  if (id && confirm('¿Eliminar este proyecto? También se borran sus calificaciones.')) act(() => sb.from('projects').delete().eq('id', id));
});

function download(name, rows) {
  const text = '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#btn-res-csv').addEventListener('click', () => download('resultados_jurados.csv', [
  ['Municipio', 'Categoría', 'Proyecto', ...RUBRICA.map(c => c.nombre), 'Total', 'Jurados'],
  ...results().sort((a, b) => a.municipio.localeCompare(b.municipio) || a.categoria.localeCompare(b.categoria) || cmp(a, b))
    .map(r => [r.municipio, r.categoria, r.nombre, ...RUBRICA.map(c => r.n ? r[c.id].toFixed(2) : ''), r.n ? r.total.toFixed(2) : '', r.n])
]));
$('#btn-det-csv').addEventListener('click', () => download('calificaciones_detalle.csv', [
  ['Jurado', 'Municipio', 'Proyecto', ...RUBRICA.map(c => c.nombre), 'Total', 'Observaciones'],
  ...data.scores.map(s => {
    const j = data.jurors.find(x => x.id === s.juror_id), p = data.projects.find(x => x.id === s.project_id);
    return [j?.nombre, p?.municipio, p?.nombre, ...RUBRICA.map(c => s[c.id]), total(s).toFixed(2), s.observaciones];
  })
]));

/* ================= Sesión y navegación ================= */
document.addEventListener('rsf:session', e => {
  admin = e.detail.admin;
  if (admin) return loadAdmin();
  data = { projects: [], jurors: [], scores: [], abierta: true };
  ['#juror-list', '#res', '#proj-list', '#msg-juror'].forEach(s => $(s).textContent = '');
});
addEventListener('hashchange', () => {
  if (location.hash === '#evaluacion') loadAdmin();
  if (location.hash === '#jurados' && code) loadSession().catch(console.error);
});
if (code) loadSession().catch(console.error);
})();
