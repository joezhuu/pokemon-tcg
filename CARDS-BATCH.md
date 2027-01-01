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
   - Open the card's Limitless picture (`tpci/<SET>/<SET>_<NUM>_R_EN_LG.png`, 460x640) and find the big
     round Energy orb in the art. Guess its centre and radius in pixels.
   - Cut it with the script. It fits your guess to the orb's edge, cuts just inside it, writes
     `public/img/energy/<name-slug>.svg` (round, white rim, like the Basic icons) and adds the card to
     `ENERGY_ICONS` in `public/energy-icons.js`:
     `powershell -NoProfile -ExecutionPolicy Bypass -File cut-special-energy-icon.ps1 -Set TWM -Number 167 -Name "Legacy Energy" -Cx 184 -Cy 244 -R 111`
   - Open the `<slug>-check.png` it prints. The red circle must sit on the orb's edge, with no
     background inside the white circle. If it is off, guess again (or raise `-Search`) and rerun.
   - Only when the art has no single round orb (e.g. the two orbs on Team Rocket's Energy), draw the icon
     by hand instead, like `team-rockets-energy.svg`: a disc (`r=30` at 32,32) in the card's colour, the
     printed design clipped inside it, and the same white rim.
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


