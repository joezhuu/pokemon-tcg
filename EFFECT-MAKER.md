# Effect maker (AI job)

You teach the game engine the card effects it does not know yet. A job wakes you when
`effect-queue.json` has `"status": "queued"` (written by `node cardload.mjs ...` after a card load).

Repo: `C:\Users\joezh\Documents\Projects\pokemon-tcg`

## Steps

1. Run `git status`. If there are uncommitted changes you did not make, stop and report.
   Create a branch: `git switch -c effects-<date>`.
2. Set `status` to `"working"` in `effect-queue.json`.
3. Take the effects in the file, most common first (`count`). Work in batches of about 20.
   For each effect sentence:
   - Find how the engine runs a similar effect: `Select-String -Path public\engine*.js -Pattern "fx\."`.
   - Add the code for the sentence to `CODED` in `effect-codes.mjs` (key: the sentence as printed).
   - If the engine has no step (`op`) for it, add a small handler in the right `public\engine*.js` file,
     next to similar ones, in that file's style. Keep it short.
   - An effect you cannot make work: leave it out. Do not guess.
4. After each batch run `node tests/rules.mjs`. It must end with `0 failed`. If it fails, undo that batch.
5. Run `node cardload.mjs --remap`. It applies the new codes to stored cards.
6. Commit each batch: `git commit -am "effects: <short list>"`.
7. Run `node cardload.mjs --queue` to rebuild the list. Repeat from step 3 until it is empty
   or only effects you could not make remain.
8. Restart the game: `Stop-ScheduledTask TCG-Server; Start-ScheduledTask TCG-Server`.
9. Switch back to `main` and merge the branch only if tests pass: `git switch main; git merge effects-<date>`.
10. Set `status` to `"idle"` in `effect-queue.json`. Report: effects done, effects left, tests result.

## Rules

- Change only `effect-codes.mjs`, `public\engine*.js`, `effect-queue.json` and the DB through `cardload.mjs --remap`.
- Never touch `tcg.db` by hand, `.env`, or the Cloudflare files.
- Never push.
- Back up first: `Copy-Item tcg.db tcg.db.bak-<date>`.
