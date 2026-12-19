(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const START = 10;
  const HINTS = { year: 1, initials: 1, artist: 2 };

  // ---------- puzzle of the day (same for everyone, rolls over at local midnight) ----------
  const DATA = JSON.parse(decodeURIComponent(escape(atob(window.WAX_DATA.split('').reverse().join('')))));
  const [ey, em, ed] = window.WAX_EPOCH.split('-').map(Number);
  const now = new Date();
  const todayIdx = Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(ey, em - 1, ed)) / 86400000));
  // Test mode: ?test plays a random puzzle, ?day=N plays puzzle #N. Never touches real stats or the leaderboard.
  const qs = new URLSearchParams(location.search);
  const TEST = qs.has('test') || qs.has('day');
  const dayIdx = !TEST ? todayIdx
    : qs.get('day') ? Math.max(0, (parseInt(qs.get('day'), 10) || 1) - 1)
    : Math.floor(Math.random() * DATA.length);
  const puzzleNo = dayIdx + 1;
  const P = DATA[dayIdx % DATA.length];

  // ---------- helpers ----------
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\(.*?\)/g, ' ').replace(/&/g, 'and').replace(/^\s*the\s+/, '').replace(/[^a-z0-9]/g, '');
  const lev = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  // Typo tolerance: allowed edits grow with length (short titles like "Red" must be exact).
  const allowed = len => len < 4 ? 0 : len <= 7 ? 1 : Math.max(2, Math.floor(len * 0.25));
  const targets = () => [P.t, ...P.alt, P.l].map(norm).filter(Boolean);
  // A guess counts if it matches the song title (or an accepted alternative) OR the lyric line itself, give or take typos.
  const isRight = g => { const n = norm(g); return !!n && targets().some(k => n === k || lev(n, k) <= allowed(k.length)); };
  // Close but not close enough: no penalty, just a nudge to check spelling.
  // Only for longer answers (short ones would leak the answer), and capped per game so it can't be farmed.
  const isClose = g => { const n = norm(g); return n.length >= 4 && targets().some(k => k.length >= 6 && lev(n, k) <= Math.ceil(k.length * 0.35)); };
  const isLetter = c => /[\p{L}\p{N}]/u.test(c);
  const words = P.l.split(/\s+/);
  const initials = P.a.replace(/\s+ft\..*$/, '').split(/[\s-]+/).map(w => (w.match(/[\p{L}\p{N}]/u) || [''])[0].toUpperCase()).join('.') + '.';
  let toastT;
  const toast = (msg, ms = 1800) => { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); };

  // ---------- persistence ----------
  const KEY = (TEST ? 'wax:test:' : 'wax:day:') + puzzleNo;
  const HIST = TEST ? 'wax:testhistory' : 'wax:history';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const S = load(KEY, { revealed: [], wrong: [], hints: [], status: 'playing' });
  const score = () => Math.max(0, START - S.revealed.length - S.wrong.length - S.hints.reduce((a, h) => a + HINTS[h], 0));
  const history = () => load(HIST, {});

  function computeStats(h) {
    const nums = Object.keys(h).map(Number).sort((a, b) => a - b);
    const played = nums.length, wins = nums.filter(n => h[n].won).length;
    let best = 0, run = 0, prev = null;
    for (const n of nums) { if (h[n].won && (prev === null || n === prev + 1) ) run++; else run = h[n].won ? 1 : 0; best = Math.max(best, run); prev = n; }
    let streak = 0, n = h[puzzleNo] ? puzzleNo : puzzleNo - 1;
    while (h[n] && h[n].won) { streak++; n--; }
    const dist = Array(11).fill(0); nums.forEach(n => { if (h[n].won) dist[h[n].score]++; else dist[0]++; });
    const avg = played ? (nums.reduce((a, n) => a + (h[n].won ? h[n].score : 0), 0) / played) : 0;
    return { played, win: played ? Math.round(wins / played * 100) : 0, streak, best, avg: avg.toFixed(1), dist };
  }

  // ---------- render ----------
  function renderLyric() {
    const done = S.status !== 'playing';
    const el = $('lyric'); el.innerHTML = '';
    words.forEach((w, i) => {
      const b = document.createElement('button');
      const shown = S.revealed.includes(i);
      b.className = 'word ' + (shown ? 'shown' : done ? 'shown free' : 'hidden');
      b.disabled = shown || done;
      b.setAttribute('aria-label', shown || done ? w : `Hidden word ${i + 1}, ${[...w].filter(isLetter).length} letters. Reveal for 1 point`);
      for (const c of w) {
        const s = document.createElement('span');
        if (isLetter(c)) { s.className = 'ch'; s.textContent = (shown || done) ? c : ''; }
        else { s.className = 'ch p'; s.textContent = c; }
        b.appendChild(s);
      }
      b.addEventListener('click', () => reveal(i));
      el.appendChild(b);
    });
  }
  function renderHints() {
    const out = $('hint-out'); out.innerHTML = '';
    document.querySelectorAll('.hint').forEach(b => {
      const h = b.dataset.hint;
      b.disabled = S.status !== 'playing' || S.hints.includes(h) || (h === 'initials' && S.hints.includes('artist'));
    });
    const add = t => { const s = document.createElement('span'); s.textContent = t; out.appendChild(s); };
    if (S.hints.includes('year')) add('Year: ' + P.y);
    if (S.hints.includes('initials') && !S.hints.includes('artist')) add('Artist: ' + initials);
    if (S.hints.includes('artist')) add('Artist: ' + P.a);
  }
  function renderWrong() {
    const w = $('wrong'); w.innerHTML = '';
    S.wrong.forEach(g => { const s = document.createElement('span'); s.textContent = g; w.appendChild(s); });
  }
  function shareText() {
    const grid = words.map((_, i) => S.revealed.includes(i) ? '🟨' : '⬛').join('');
    const extras = '❌'.repeat(S.wrong.length) + '💡'.repeat(S.hints.length);
    const head = `WaxLyrical #${puzzleNo}${P.f ? ' (Famous Friday)' : ''} ${S.status === 'won' ? score() : 'X'}/10`;
    const url = (window.WAX_CONFIG && window.WAX_CONFIG.siteUrl) || location.origin + location.pathname;
    return `${head}\n${grid}${extras ? '\n' + extras : ''}\n${url}`;
  }
  function render() {
    $('puzzle-no').textContent = '#' + puzzleNo;
    $('badge').hidden = !P.f;
    $('score').textContent = score();
    renderLyric(); renderHints(); renderWrong();
    const done = S.status !== 'playing';
    $('guess-area').hidden = done;
    $('tip').hidden = done;
    $('result').hidden = !done;
    $('record').classList.toggle('spin', S.status === 'won');
    if (done) {
      const sc = score();
      $('result-title').textContent = S.status === 'won'
        ? (sc === 10 ? 'Perfect 10! 🔥' : sc >= 8 ? 'Nailed it.' : sc >= 5 ? 'Got there.' : 'Phew, scraped it.')
        : 'The record stopped.';
      $('r-song').textContent = P.t; $('r-artist').textContent = P.a; $('r-year').textContent = P.y;
      // Spotify player for the song, shown whenever the answer is revealed (win or lose).
      const pl = $('player');
      if (pl.dataset.for !== String(puzzleNo)) {
        pl.dataset.for = String(puzzleNo); pl.innerHTML = '';
        if (P.sp && /^[A-Za-z0-9]{22}$/.test(P.sp)) {
          const f = document.createElement('iframe');
          f.src = 'https://open.spotify.com/embed/track/' + P.sp + '?utm_source=generator&theme=0';
          f.width = '100%'; f.height = '152'; f.loading = 'lazy'; f.title = 'Listen to ' + P.t + ' on Spotify';
          f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
          pl.appendChild(f);
        } else {
          const l = document.createElement('a'); l.className = 'btn';
          l.href = 'https://open.spotify.com/search/' + encodeURIComponent(P.t + ' ' + P.a); l.target = '_blank'; l.rel = 'noopener';
          l.textContent = 'Listen on Spotify'; pl.appendChild(l);
        }
      }
      $('share-grid').textContent = shareText().split('\n').slice(1, -1).join('\n');
      $('signup-nudge').hidden = !(window.WaxAccount && window.WaxAccount.enabled && !window.WaxAccount.signedIn);
    }
  }
  const bump = () => { const p = document.querySelector('.score-pill'); p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); };

  // ---------- actions ----------
  function persist() { save(KEY, S); }
  function finish(status) {
    S.status = status; persist();
    const h = history();
    const rec = { score: status === 'won' ? score() : 0, won: status === 'won', reveals: S.revealed.length, wrong: S.wrong.length, hints: S.hints.length };
    h[puzzleNo] = rec; save(HIST, h);
    render();
    if (!TEST && window.WaxAccount) window.WaxAccount.submit(puzzleNo, rec);
    setTimeout(openStats, status === 'won' ? 1400 : 900);
  }
  function lose() { finish('lost'); }
  function reveal(i) {
    if (S.status !== 'playing' || S.revealed.includes(i)) return;
    S.revealed.push(i); persist(); bump();
    if (score() <= 0) return lose();
    render();
  }
  function useHint(h) {
    if (S.status !== 'playing' || S.hints.includes(h)) return;
    S.hints.push(h); persist(); bump();
    if (score() <= 0) return lose();
    render();
  }
  function guess(g) {
    g = g.trim(); if (!g || S.status !== 'playing') return;
    if (S.wrong.some(w => norm(w) === norm(g))) { toast('Already tried that one'); return; }
    if (isRight(g)) { finish('won'); toast(score() === 10 ? 'PERFECT' : 'Correct!'); return; }
    if ((S.nudges || 0) < 3 && isClose(g)) { S.nudges = (S.nudges || 0) + 1; persist(); toast('So close! Check your spelling (no penalty)', 2400); return; }
    S.wrong.push(g); persist(); bump();
    const f = $('guess-form'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    if (score() <= 0) return lose();
    toast('Nope, −1'); render();
  }

  // ---------- autocomplete ----------
  const input = $('guess'), list = $('suggest');
  let active = -1, items = [];
  function suggest() {
    const q = norm(input.value);
    items = q.length < 2 ? [] : window.WAX_TITLES.filter(t => norm(t).includes(q)).slice(0, 8);
    active = -1;
    list.innerHTML = '';
    items.forEach((t, i) => {
      const li = document.createElement('li'); li.textContent = t; li.setAttribute('role', 'option');
      li.addEventListener('mousedown', e => { e.preventDefault(); input.value = t; list.hidden = true; });
      list.appendChild(li);
    });
    list.hidden = !items.length;
  }
  input.addEventListener('input', suggest);
  input.addEventListener('blur', () => setTimeout(() => list.hidden = true, 100));
  input.addEventListener('keydown', e => {
    if (list.hidden || !items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      [...list.children].forEach((li, i) => li.classList.toggle('active', i === active));
    } else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); input.value = items[active]; list.hidden = true; }
    else if (e.key === 'Escape') list.hidden = true;
  });
  $('guess-form').addEventListener('submit', e => { e.preventDefault(); list.hidden = true; guess(input.value); input.value = ''; });
  document.querySelectorAll('.hint').forEach(b => b.addEventListener('click', () => useHint(b.dataset.hint)));
  $('give-up').addEventListener('click', () => { if (S.status === 'playing') lose(); });

  // ---------- dialogs ----------
  function openStats() {
    const st = computeStats(history());
    $('s-played').textContent = st.played; $('s-win').textContent = st.win; $('s-streak').textContent = st.streak;
    $('s-best').textContent = st.best; $('s-avg').textContent = st.avg;
    const max = Math.max(1, ...st.dist), today = history()[puzzleNo];
    $('dist').innerHTML = '';
    for (let s = 10; s >= 0; s--) {
      const row = document.createElement('div'); row.className = 'row' + (today && (today.won ? today.score : 0) === s ? ' today' : '');
      const lab = document.createElement('label'); lab.textContent = s === 0 ? 'X' : s;
      const bar = document.createElement('i'); bar.textContent = st.dist[s]; bar.style.width = (8 + 92 * st.dist[s] / max) + '%';
      row.append(lab, bar); $('dist').appendChild(row);
    }
    $('dlg-stats').showModal();
  }
  $('btn-stats').addEventListener('click', openStats);
  $('btn-stats2').addEventListener('click', openStats);
  $('btn-help').addEventListener('click', () => $('dlg-help').showModal());
  $('btn-share').addEventListener('click', async () => {
    const txt = shareText();
    try {
      if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ text: txt });
      else { await navigator.clipboard.writeText(txt); toast('Copied to clipboard'); }
    } catch { /* share sheet dismissed */ }
  });
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

  // ---------- countdown ----------
  function tick() {
    const n = new Date(), next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    const s = Math.max(0, Math.floor((next - n) / 1000));
    $('countdown').textContent = [s / 3600, (s % 3600) / 60, s % 60].map(v => String(Math.floor(v)).padStart(2, '0')).join(':');
    if (s === 0) setTimeout(() => location.reload(), 1500);
  }
  setInterval(tick, 1000); tick();

  // ---------- boot ----------
  if (TEST) {
    localStorage.removeItem(KEY); Object.assign(S, { revealed: [], wrong: [], hints: [], status: 'playing' });
    const b = $('badge'); const tb = document.createElement('a');
    tb.className = 'badge test'; tb.textContent = 'Test mode · new lyric ↻'; tb.href = '?test';
    b.after(tb);
  }
  render();
  // How to play: shown to people without an account. account.js calls this once it knows (or straight away if accounts are off).
  function maybeShowHelp() {
    if (TEST || localStorage.getItem('wax:hasAccount') || sessionStorage.getItem('wax:helpShown')) return;
    if (document.querySelector('dialog[open]')) return;
    sessionStorage.setItem('wax:helpShown', '1'); $('dlg-help').showModal();
  }
  if (!(window.WAX_CONFIG && window.WAX_CONFIG.supabaseUrl)) maybeShowHelp();

  // API for account.js
  window.WaxApp = {
    puzzleNo, history, render, maybeShowHelp, test: TEST,
    mergeHistory(remote) { const h = history(); Object.assign(h, remote); save(HIST, h); },
    toast
  };
})();
