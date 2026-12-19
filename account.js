// Accounts + leaderboard via Supabase. Stays switched off until config.js has keys.
// Sign-up is username + email + password with NO email verification (turn off "Confirm email" in Supabase).
// Emails live only in Supabase's private auth table: never in this repo, never readable by other players.
const cfg = window.WAX_CONFIG || {};
const $ = id => document.getElementById(id);
const A = window.WaxAccount = { enabled: false, signedIn: false, submit() {} };

if (cfg.supabaseUrl && cfg.supabaseAnonKey) init().catch(e => { console.error('WaxLyrical accounts failed to start', e); window.WaxApp?.maybeShowHelp(); });

async function init() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const app = window.WaxApp;
  let user = null, profile = null, mode = 'signup', board = 'all', first = true;
  A.enabled = true;
  $('btn-account').hidden = false;
  $('btn-board').hidden = false;

  const view = which => ['acct-out', 'acct-name', 'acct-in'].forEach(id => $(id).hidden = id !== which);
  const err = m => $('acct-err').textContent = m || '';
  const toRec = r => ({ score: r.score, won: r.won, reveals: r.reveals, wrong: r.wrong, hints: r.hints });
  const nameOk = n => /^[A-Za-z0-9_-]{2,20}$/.test(n);

  function setMode(m) {
    mode = m; err();
    const up = m === 'signup';
    $('acct-title').textContent = up ? 'Sign up' : 'Sign in';
    $('acct-blurb').textContent = up ? 'Get on the leaderboard and keep your streak on every device.' : 'Welcome back.';
    $('auth-name').hidden = !up; $('auth-name').required = up;
    $('auth-pass').autocomplete = up ? 'new-password' : 'current-password';
    $('auth-submit').textContent = up ? 'Sign up' : 'Sign in';
    $('auth-switch-text').textContent = up ? 'Already have an account?' : 'New here?';
    $('auth-switch').textContent = up ? 'Sign in' : 'Sign up';
  }
  setMode('signup');
  $('auth-switch').addEventListener('click', () => setMode(mode === 'signup' ? 'signin' : 'signup'));

  async function sync() {
    if (app.test) return;
    const { data, error } = await sb.from('results').select('puzzle_no,score,won,reveals,wrong,hints').eq('user_id', user.id);
    if (error) return console.error(error);
    const remote = Object.fromEntries(data.map(r => [r.puzzle_no, toRec(r)]));
    const missing = Object.entries(app.history()).filter(([n]) => !remote[n])
      .map(([n, r]) => ({ user_id: user.id, puzzle_no: Number(n), ...r }));
    if (missing.length) await sb.from('results').upsert(missing, { onConflict: 'user_id,puzzle_no', ignoreDuplicates: true });
    app.mergeHistory(remote);
    app.render();
  }

  async function refresh(session) {
    user = session?.user || null; profile = null;
    if (!user) {
      A.signedIn = false; view('acct-out'); app.render();
      if (first) app.maybeShowHelp();
      first = false; return;
    }
    first = false;
    localStorage.setItem('wax:hasAccount', '1');
    const { data } = await sb.from('profiles').select('id,username').eq('id', user.id).maybeSingle();
    profile = data;
    if (!profile) {
      // Signed up but the username didn't save (e.g. it was taken at the last second).
      const wanted = user.user_metadata?.username;
      if (wanted && !(await sb.from('profiles').insert({ id: user.id, username: wanted })).error) return refresh({ user });
      A.signedIn = false; view('acct-name'); $('dlg-account').open || $('dlg-account').showModal(); return;
    }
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

  const openAcct = () => { err(); $('dlg-account').showModal(); };
  $('btn-account').addEventListener('click', openAcct);
  $('nudge-btn').addEventListener('click', openAcct);

  $('auth-form').addEventListener('submit', async e => {
    e.preventDefault(); err();
    const email = $('auth-email').value.trim(), password = $('auth-pass').value;
    const btn = $('auth-submit'); btn.disabled = true;
    try {
      if (mode === 'signup') {
        const username = $('auth-name').value.trim();
        if (!nameOk(username)) return err('Username: 2 to 20 letters, numbers, _ or -.');
        const { data: taken } = await sb.from('profiles').select('id').ilike('username', username).maybeSingle();
        if (taken) return err('That username is taken, try another.');
        const { data, error } = await sb.auth.signUp({ email, password, options: { data: { username } } });
        if (error) return err(error.message);
        if (!data.session) return err('Sign-up worked, but email confirmation is still switched on in Supabase. Turn off "Confirm email" so players get straight in.');
        const ins = await sb.from('profiles').insert({ id: data.user.id, username });
        if (ins.error && ins.error.code !== '23505') console.error(ins.error);
        app.toast('Welcome, ' + username + '!');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) return err(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
        app.toast('Signed in');
      }
      $('auth-pass').value = '';
    } finally { btn.disabled = false; }
  });

  $('name-form').addEventListener('submit', async e => {
    e.preventDefault(); err();
    const username = $('name-input').value.trim();
    const { error } = await sb.from('profiles').insert({ id: user.id, username });
    if (error) return err(error.code === '23505' ? 'That name is taken, try another.' : error.message);
    await refresh({ user });
  });

  $('btn-logout').addEventListener('click', async () => { await sb.auth.signOut(); app.toast('Signed out'); });

  async function loadBoard() {
    const ol = $('board'); ol.innerHTML = '<li>Loading…</li>'; $('board-me').textContent = '';
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.board === board));
    let rows, error;
    if (board === 'all') {
      ({ data: rows, error } = await sb.from('leaderboard_alltime').select('user_id,username,points,played').order('points', { ascending: false }).limit(50));
      rows = rows?.map(r => ({ id: r.user_id, name: r.username, val: r.points + ' pts', sub: r.played + ' played' }));
    } else {
      ({ data: rows, error } = await sb.from('results').select('score,played_at,user_id,profiles(username)')
        .eq('puzzle_no', app.puzzleNo).eq('won', true)
        .order('score', { ascending: false }).order('played_at', { ascending: true }).limit(50));
      rows = rows?.map(r => ({ id: r.user_id, name: r.profiles?.username || 'anon', val: r.score + '/10' }));
    }
    ol.innerHTML = '';
    if (error) { ol.innerHTML = '<li>Could not load the leaderboard.</li>'; return console.error(error); }
    if (!rows.length) { ol.innerHTML = '<li>Nobody on the board yet. Be first.</li>'; return; }
    rows.forEach(r => {
      const li = document.createElement('li');
      li.append(r.name);
      if (r.sub) { const sm = document.createElement('small'); sm.textContent = r.sub; li.appendChild(sm); }
      const s = document.createElement('span'); s.textContent = r.val; li.appendChild(s);
      if (user && r.id === user.id) li.className = 'me';
      ol.appendChild(li);
    });
    if (!A.signedIn) $('board-me').textContent = 'Sign up to get your name on here.';
  }
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => { board = t.dataset.board; loadBoard(); }));
  $('btn-board').addEventListener('click', () => { $('dlg-board').showModal(); loadBoard(); });

  // Fires once on load (INITIAL_SESSION) and again on every sign-in / sign-out.
  sb.auth.onAuthStateChange((_evt, session) => { setTimeout(() => refresh(session), 0); });
}
