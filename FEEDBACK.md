# Feedback job (AI job)

Goal: the computer player learns from the owner's comments. When a game ends, the game saves the comments
written during it to `feedback/<time>-<deck>-vs-<deck>.json` (`POST /api/feedback` in `server.js`). There is no cron. The owner says "process comments" in Discord, which opens a session here; you then handle the oldest file.
The owner approves the rules first (see Approval), then you fix, test and commit.

Repo: `C:\Users\joezh\Documents\Projects\pokemon-tcg`. `feedback/` is not in git.

## The file

- `decks`: `[{key, name}, ...]`. Player 0 is the owner, player 1 is the computer (PoryZero).
- `result`: `you`, `poryzero`, `quit` or similar. `turns`: how many turns.
- `comments`: `[{turn, text}]`. What the owner thinks was wrong (or good) about the computer's play on that turn.
- `log`: the game log, in order. Use it to see what the computer did on each commented turn.

## One run

1. `git status`. Ignore `effect-queue.json`, `cards-batch.lock` and `tcg.db.bak-*`. If any OTHER file under
   `public` or any `.js`/`.mjs` file has uncommitted changes you did not make, wait: a card batch may be running.
   Delete `feedback/batch.lock` and reply "busy, will retry".
2. Take the oldest `feedback/*.json`. If it has no comments, move it to `feedback/done/` and stop (step 8).
3. For each comment, find in the log what the computer did and what the owner says it should have done.
   Write down the general lesson (e.g. "keep one Supporter in hand", "attach to the Pokemon that attacks next turn").
   **Approval (required): STOP here.** Reply to the owner with, per comment, your understanding of what happened and the rule
   you will put in the AI (plain words, general, with where it goes). Make NO code change until the owner approves.
   If the owner corrects you, update the rule and ask again. Only after approval do steps 4 onward.
4. Find why the computer chose that move: `cpuScore` / `cpuPick` in `public/ai.js` (the CPU player and the search
   player's guide) and `public/search-ai.js` (the search player). Fix the cause with a general rule that helps
   every deck, not a patch for this one card or game. Keep the code style of the file.
5. Add a test to `tests/rules.mjs` that sets up the position (or a small one like it) and checks the computer now
   picks the better move. Run `node tests/rules.mjs` and `node tests/prizes.mjs`. Both must end with `0 failed`.
6. Check it did not get weaker: run
   `node tests/headless.mjs match --a <deck0 key> --b <deck1 key> --games 10 --rollouts 40 --seed 1`
   on the code before your change (`git stash` is not allowed: copy the old files to `$env:KIROCREW_SCRATCH` and
   swap them back) and after it. If it wins clearly less after, undo the change and write why in the notes.
   If a deck key is a user deck (`u-...`) the runner can't load, use `mel-lucario` vs `mel-greninja`.
7. Commit: `git add -- public tests; git commit -m "ai: <lesson>"`. Never push.
8. Move the file to `feedback/done/` and write `feedback/done/<same name>.notes.md`: each comment, the lesson,
   what you changed (or why you could not), and the commit sha.
9. If you changed `public`, restart the game server by port (see CARD-MAKER.md Rules). Delete `feedback/batch.lock`.
10. Reply with one line: the lessons learned and the commit sha, or why nothing changed.

## Rules

- A comment about a rules bug or the screen (not the computer's choice): fix it if it is clear and small, with a
  test; otherwise write it in the notes as "for the owner".
- Never touch `tcg.db` by hand, `.env`, the Cloudflare files, `effect-queue.json` or `card-requests.json`.
- Do not make the computer slower: `searchConfig.timeMs` stays as it is.
- If you get stuck, move the file to `feedback/done/` anyway with the notes, so it is not tried again.
