# WaxLyrical

The daily lyric game. One line from a well-known song every day, every letter hidden. Reveal words (−1 each), buy hints, and name the song. Same puzzle for everyone, rolls over at local midnight. Fridays are **Famous Friday**.

## Scoring
Start at 10. Reveal a word −1, wrong guess −1, hints: year −1, artist initials −1, artist −2. Hit 0 and you lose.

## Files
- `index.html`, `style.css`, `app.js`: the game (no build step, plain static files).
- `puzzles.js`: the generated day-by-day schedule. **Don't edit by hand.**
- `tools/puzzles.json`: the lyric bank. Add lines here, then run `node tools/build-schedule.mjs`.
  - `f: 1` marks a famous lyric (used on Fridays). `date: "MM-DD"` pins a lyric to a date (e.g. Last Christmas on 12-25).
  - Only append new puzzles or re-run with care: rebuilding reshuffles future days, so do it before those days are live.
- `account.js` + `config.js`: optional accounts and leaderboard via Supabase.
- `supabase/schema.sql`: database setup for accounts.

## Turning on accounts + leaderboard
1. Create a free project at supabase.com.
2. SQL Editor → paste `supabase/schema.sql` → Run.
3. Authentication → Sign In / Providers → Email: keep it enabled and **turn off "Confirm email"** (players get straight in, no verification).
4. Project Settings → API → copy the Project URL and the `anon` public key into `config.js`. (The anon key is meant to be public. Never put the `service_role` key in this repo.)

Sign-up is username + email + password. The leaderboard has All-time points and Today tabs.

## Exporting sign-up emails
Emails are stored only in Supabase's private `auth.users` table, never in this repo, and the public key can't read them.
To export them as XML, run `supabase/export_emails.sql` in the Supabase SQL Editor and copy the result.

## Test mode
`?test` plays a random puzzle and `?day=N` plays puzzle N. Test games never touch real stats or the leaderboard.

## Custom domain
Add a `CNAME` file containing the domain, point DNS at GitHub Pages, and set `siteUrl` in `config.js`.
