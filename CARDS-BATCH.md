# Card batch (AI job)

Goal: make every card in tcg.db playable (English, and Japanese cards with no English version), with no owner
step: `node addset.mjs <link>` queues them, you make, test and approve them. `card-requests.json` holds the cards still to do
(`"status": "queued"`). A cron wakes you; you do one batch.

Repo: `C:\Users\joezh\Documents\Projects\pokemon-tcg`. Read `CARD-MAKER.md` first: it says how to write one card
in this game's format (steps 1-6 and the Rules). This file only changes the batch and the approval.

## One batch

1. `git status`. Ignore these files, they are not yours and not a problem: `effect-queue.json`, `cards-batch.lock`,
   `tcg.db.bak-*`. If any OTHER file under `public` or any `.js`/`.mjs` file has uncommitted changes you did not make,
   stop and report. Never commit the ignored files.
2. Take the first 8 requests with `"status": "queued"`. Set them to `"working"` and save
   (read the file fresh, change only those entries).
3. Make each card as in CARD-MAKER.md. Reuse an engine key or `kind` another card already has before you write
   a new handler. Trainers, Stadiums, Tools and Special Energy need their own rules too.
   Do not leave a rule out silently: a card whose rules you cannot make work is `"failed"` with a short `problem`.
   A Special Energy gets its round icon by itself (`public/energy-icons.js`), so there is nothing to draw:
   - The card must have `kind: 'energy'`, a `special` value and its `img`. `tests/rules.mjs` fails if one is missing.
   - The icon is a plain circle cut from the card picture, nothing added: no rim, no shading.
     Default circle on a 460x640 picture: centre 231,257, radius 154 (the art window, 8 px below its middle).
     It matches the game's own icons (Legacy Energy 227,252 r151; Boomerang Energy 236,260 r158).
   - Look at the icon at 96 px. If the card's main symbol (its orb or orbs) is cut off or too small, add the
     card id to `ICON_FIT` in `public/energy-icons.js` with its own circle (same 460x640 pixels), like
     Team Rocket's Energy, Double Turbo Energy or Jet Energy. Old cards (base sets) nearly always need one.
   - The attached card then shows just that one icon, not its type icons.
4. Put the result in the request (`card`, `notes`) and set `"status": "review"`.
5. Run `node tests/rules.mjs`. It must end with `0 failed`. If it fails because of your change, undo that card's
   engine change and mark the card `"failed"`.
6. Approve every finished card: `node approve-card.mjs <id> <id> ...`. The owner wants this step automatic:
   never wait for the owner. (Do not edit `user-cards.json` by hand.)
7. Commit: `git add -A -- public; git commit -m "cards: <names>"`. Never push. (`card-requests.json` and `user-cards.json` are not in git; do not add them.)
8. Restart the game server by port (see CARD-MAKER.md Rules), then delete `cards-batch.lock`.
9. Reply with one line: how many done, how many failed, how many are still queued.

## Rules

- Same as CARD-MAKER.md. Also never touch `tcg.db` by hand, `.env`, the Cloudflare files or `effect-queue.json`.
- Fetch Limitless pages slowly (3 seconds between).
- If Limitless is down or blocks you, mark the batch back to `"queued"`, delete `cards-batch.lock`, and report.


