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
   A Special Energy also gets its own round icon, cut from its card (skip it if one with that name exists).
   Rules for the icon (examples: Legacy Energy TWM 167, Boomerang Energy TWM 166):
   - The icon is a plain circle cut from the card picture, nothing added: no white rim, no shading.
     Use the Limitless picture (`tpci/<SET>/<SET>_<NUM>_R_EN_LG.png`, 460x640).
   - The circle: centred on the art window (x 18-440, y 88-409), 8 px below its middle, radius 154.
     That is centre 231,257, r 154, the script's default. It matches the game's own icons
     (Legacy Energy 227,252 r151; Boomerang Energy 236,260 r158).
   - Cut it with the script. It writes `public/img/energy/<name-slug>.svg` and adds the card to
     `ENERGY_ICONS` in `public/energy-icons.js`:
     `powershell -NoProfile -ExecutionPolicy Bypass -File cut-special-energy-icon.ps1 -Set TWM -Number 166 -Name "Boomerang Energy"`
   - If the card's main symbol is cut off, move the circle with `-Cx -Cy -R` and rerun.
   - Check it at 15, 20, 34 and 96 px in the browser before you finish.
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


