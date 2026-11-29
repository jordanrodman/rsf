// Capa de datos: Supabase si hay configuración, o localStorage en modo local.
window.RSF_STORE = (() => {
  const cfg = window.RSF_CONFIG || {};
  const remote = !!(cfg.url && cfg.key);
  const LS = 'rsf2026';

  if (!remote) {
    let db = { participants: [], teams: [], bracket: null };
    try { db = Object.assign(db, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) {}
    const write = () => { try { localStorage.setItem(LS, JSON.stringify(db)); } catch (e) {} };
    const copy = v => JSON.parse(JSON.stringify(v));
    return {
      remote,
      isAdmin: async () => true,
      loadPublic: async () => ({ bracket: copy(db.bracket), teams: copy(db.teams) }),
      loadAdmin: async () => copy(db),
      addParticipant: async p => {
        if (db.participants.some(x => x.tipoDoc === p.tipoDoc && x.numDoc === p.numDoc)) throw { code: '23505' };
        db.participants.push({ id: Date.now().toString(36), fecha: new Date().toISOString(), ...p }); write();
      },
      deleteParticipant: async id => { db.participants = db.participants.filter(p => p.id !== id); write(); },
      addTeam: async t => { db.teams.push(t); write(); },
      deleteTeam: async id => { db.teams = db.teams.filter(t => t.id !== id); write(); },
      saveBracket: async bracket => { db.bracket = copy(bracket); write(); }
    };
  }

  if (!window.supabase) return { remote, unavailable: true };
  const sb = window.supabase.createClient(cfg.url, cfg.key);
  const check = ({ data, error }) => { if (error) throw error; return data; };

  // [campo en la app, columna en la base de datos]
  const COLS = [['rol', 'rol'], ['nombres', 'nombres'], ['edad', 'edad'], ['tipoDoc', 'tipo_doc'], ['numDoc', 'num_doc'], ['ciudad', 'ciudad'],
    ['institucion', 'institucion'], ['grado', 'grado'], ['area', 'area'], ['cargo', 'cargo'], ['acudiente', 'acudiente'],
    ['telAcudiente', 'tel_acudiente'], ['telefono', 'telefono'], ['correo', 'correo']];
  const toRow = p => Object.assign(Object.fromEntries(COLS.map(([a, c]) => [c, p[a] || null])), { edad: Number(p.edad), autorizacion: true });
  const fromRow = r => Object.assign(Object.fromEntries(COLS.map(([a, c]) => [a, r[c] ?? ''])), { id: r.id, fecha: r.created_at });

  // Supabase devuelve máximo 1000 filas por consulta: se piden por páginas.
  async function all(table) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const page = check(await sb.from(table).select('*').order('created_at').order('id').range(from, from + 999));
      out.push(...page);
      if (page.length < 1000) return out;
    }
  }
  async function loadPublic() {
    const row = check(await sb.from('championship').select('data').eq('id', 1).maybeSingle());
    const d = row && row.data;
    return { bracket: d ? d.bracket : null, teams: d ? d.teams : [] };
  }
  let queue = Promise.resolve(); // los guardados del cuadro se envían en orden

  return {
    remote,
    sb,
    signIn: async (email, password) => { check(await sb.auth.signInWithPassword({ email, password })); },
    signOut: async () => { await sb.auth.signOut(); },
    isAdmin: async () => {
      const { session } = check(await sb.auth.getSession());
      return session ? check(await sb.rpc('is_admin')) === true : false;
    },
    loadPublic,
    loadAdmin: async () => {
      const [participants, teams, pub] = await Promise.all([all('participants'), all('teams'), loadPublic()]);
      return { participants: participants.map(fromRow), teams, bracket: pub.bracket };
    },
    // Sin .select(): el público puede insertar pero no leer.
    addParticipant: async p => { check(await sb.from('participants').insert(toRow(p))); },
    deleteParticipant: async id => { check(await sb.from('participants').delete().eq('id', id)); },
    addTeam: async t => { check(await sb.from('teams').insert(t)); },
    deleteTeam: async id => { check(await sb.from('teams').delete().eq('id', id)); },
    saveBracket: (bracket, teams) => {
      const data = bracket ? JSON.parse(JSON.stringify({ bracket, teams: teams.map(t => ({ id: t.id, nombre: t.nombre, inst: t.inst })) })) : null;
      const run = queue.then(async () => { check(await sb.from('championship').upsert({ id: 1, data, updated_at: new Date().toISOString() })); });
      queue = run.catch(() => {});
      return run;
    }
  };
})();
