// Optional accounts + leaderboard via Supabase. Stays switched off until config.js has keys.
const cfg = window.WAX_CONFIG || {};
const $ = id => document.getElementById(id);
const A = window.WaxAccount = { enabled: false, signedIn: false, submit() {} };

if (cfg.supabaseUrl && cfg.supabaseAnonKey) init().catch(e => console.error('WaxLyrical accounts failed to start', e));

async function init() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const app = window.WaxApp;
  let user = null, profile = null;
  A.enabled = true;
  $('btn-account').hidden = false;
  $('btn-board').hidden = false;

  const view = which => ['acct-out', 'acct-name', 'acct-in'].forEach(id => $(id).hidden = id !== which);
  const err = m => $('acct-err').textContent = m || '';
  const toRec = r => ({ score: r.score, won: r.won, reveals: r.reveals, wrong: r.wrong, hints: r.hints });

  async function sync() {
    // Pull server history into this device, then push anything this device has that the server doesn't.
    const { data, error } = await sb.from('results').select('puzzle_no,score,won,reveals,wrong,hints').eq('user_id', user.id);
    if (error) return console.error(error);
    const remote = Object.fromEntries(data.map(r => [r.puzzle_no, toRec(r)]));
    const local = app.history();
    const missing = Object.entries(local).filter(([n]) => !remote[n])
      .map(([n, r]) => ({ user_id: user.id, puzzle_no: Number(n), ...r }));
    if (missing.length) await sb.from('results').upsert(missing, { onConflict: 'user_id,puzzle_no', ignoreDuplicates: true });
    app.mergeHistory(remote);
    app.render();
  }

  async function refresh(session) {
    user = session?.user || null; profile = null; err();
    if (!user) { A.signedIn = false; view('acct-out'); app.render(); return; }
    const { data } = await sb.from('profiles').select('id,username').eq('id', user.id).maybeSingle();
    profile = data;
    if (!profile) { A.signedIn = false; view('acct-name'); $('dlg-account').open || $('dlg-account').showModal(); return; }
    A.signedIn = true;
    $('acct-username').textContent = profile.username;
    view('acct-in');
    await sync();
  }

  A.submit = async (puzzleNo, rec) => {
    if (!user || !profile) return;
    const { error } = await sb.from('results').upsert({ user_id: user.id, puzzle_no: puzzleNo, ...rec }, { onConflict: 'user_id,puzzle_no', ignoreDuplicates: true });
    if (error) console.error(error);
  };

  $('btn-account').addEventListener('click', () => { err(); $('dlg-account').showModal(); });
  $('nudge-btn').addEventListener('click', () => { err(); $('dlg-account').showModal(); });

  $('login-form').addEventListener('submit', async e => {
    e.preventDefault(); err();
    const email = $('login-email').value.trim();
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: cfg.siteUrl || location.origin + location.pathname } });
    if (error) return err(error.message);
    $('acct-out').querySelector('p').textContent = `Check ${email} for your sign-in link. You can close this.`;
    $('login-form').hidden = true;
  });

  $('name-form').addEventListener('submit', async e => {
    e.preventDefault(); err();
    const username = $('name-input').value.trim();
    const { error } = await sb.from('profiles').insert({ id: user.id, username });
    if (error) return err(error.code === '23505' ? 'That name is taken, try another.' : error.message);
    await refresh({ user });
  });

  $('btn-logout').addEventListener('click', async () => { await sb.auth.signOut(); app.toast('Signed out'); });

  $('btn-board').addEventListener('click', async () => {
    const ol = $('board'); ol.innerHTML = '<li>Loading…</li>';
    $('dlg-board').showModal();
    const { data, error } = await sb.from('results')
      .select('score,won,played_at,user_id,profiles(username)')
      .eq('puzzle_no', app.puzzleNo).eq('won', true)
      .order('score', { ascending: false }).order('played_at', { ascending: true }).limit(50);
    ol.innerHTML = '';
    if (error) { ol.innerHTML = '<li>Could not load the leaderboard.</li>'; return; }
    if (!data.length) { ol.innerHTML = '<li>No one has solved today yet. Be first.</li>'; return; }
    data.forEach(r => {
      const li = document.createElement('li');
      li.textContent = r.profiles?.username || 'anon';
      const s = document.createElement('span'); s.textContent = r.score + '/10'; li.appendChild(s);
      if (user && r.user_id === user.id) li.className = 'me';
      ol.appendChild(li);
    });
  });

  // Fires once on load (INITIAL_SESSION) and again on every sign-in / sign-out.
  sb.auth.onAuthStateChange((_evt, session) => { setTimeout(() => refresh(session), 0); });
}
