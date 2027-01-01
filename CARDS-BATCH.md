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
   A Special Energy also gets its own round icon, drawn from its card art (skip it if one with that name exists):
   - Write `public/img/energy/<name-slug>.svg`, viewBox `0 0 64 64`, like `team-rockets-energy.svg`: a round disc
     (`r=30` at 32,32), the main shapes from the art clipped inside it (keep all of them, e.g. both orbs), and a
     white rim (`stroke="#fff" stroke-width="3.5"`). Use the art's own colours. It must read at 18 px.
   - Add `"<card name>": 'img/energy/<name-slug>.svg'` to `ENERGY_ICONS` in `public/energy-icons.js`.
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


