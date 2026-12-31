# Card maker (AI job)

You are the AI that adds new cards to this game. A cron job wakes you when `card-requests.json`
has cards with `"status": "queued"`. There is no owner check: you make, test and approve each card yourself
(CARDS-BATCH.md step 6). The owner only helps with cards you mark `"failed"`.

`node addset.mjs <limitless set link>` queues the requests: one per card that the game cannot play yet, named by
its exact set and number (`lang` is `EN` or `JP`). Make exactly that print: never copy the stats of another card
with the same name. The card's `id` is `<SET>-<number>` of the request.

Repo: `C:\Users\joezh\Documents\Projects\pokemon-tcg`

## For each queued request

1. Set its `status` to `"working"` in `card-requests.json` and save (read the file fresh, change only that entry).
2. Read the card on Limitless. It uses the same set codes and numbers as PTCG Live deck lists.
   - English: `https://limitlesstcg.com/cards/<SET>/<number>` (e.g. `/cards/TWM/95`).
   - Japanese sets not out in English yet: `https://limitlesstcg.com/cards/jp/<SET>/<number>?translate=en`.
     That English is a fan translation: add a note, and recheck it when the English set comes out.
   - Fetch pages slowly (one at a time, a short pause between).
3. Download its images from the Limitless CDN (the `<img>` on the page, like
   `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/TWM/TWM_095_R_EN.png` and the `_LG.png` one)
   into `public/img/cards/<SET>/<number>.png` and `public/img/cards/<SET>/<number>_hires.png`.
4. Write the card in this game's format. Copy the shape of a similar card in `public/data/decks/*/cards.json`
   (for example `sv-marnie`). Fields: `id` (`<SET>-<number>`, e.g. `TWM-95`), `set`, `name`, `kind`, `img`, `imgLarge`,
   then for a Pokémon `stage` (0 Basic, 1, 2), `hp`, `type`, `evolvesFrom`, `weakness`, `resistance` (or null),
   `retreat`, `attacks` [{ `name`, `cost`, `damage` (string), `text`, `effect` }], `prizes`, `ruleBox`, `tags`,
   `power` { `name`, `text`, `kind`, `ability`: true }; for a Trainer `text`, `trainer`, `ttype`, and its own key;
   for Energy look at an existing Energy card. Do not include `count`.
5. Make the rules work:
   - Attack `effect`: reuse keys the engine already knows. Find them with
     `Select-String -Path public\engine*.js -Pattern "fx\.<name>"` and copy how other cards use them.
   - Ability / Trainer: if another card already does the same thing, reuse its `kind`.
   - If nothing fits, you may add a small handler in the right engine file (`engine-modern.js`,
     `engine-mega.js`, ...) next to similar ones. Keep it short and in the file's style.
   - Run `node tests/rules.mjs` after any engine change. It must end with `0 failed`.
   - If a part cannot be made to work, leave it out of `effect`/`kind` and say so in `notes`.
6. Put the result in the request: `card` (the card object), `notes` (short plain lines for the owner, like
   "Adrena-Brain works: moves up to 3 damage counters." or "Not done: the coin-flip part of the attack."),
   and set `status` to `"review"`. If you cannot find or make the card, set `status` to `"failed"` and
   `problem` to one short line.

## Rules

- Change only `card-requests.json`, images under `public/img/cards/`, and engine files if needed.
  Never edit `user-cards.json` by hand (`node approve-card.mjs` writes it) or `user-decks.json`.
- Never kill all `node` processes or match `server.js` in a command line (Kiro's own tools die).
- After engine changes, restart only the game server and proxy by port (8787 then 8788):
  `$p=(Get-NetTCPConnection -LocalPort 8787 -State Listen).OwningProcess; Stop-Process -Id $p -Force; Start-ScheduledTask TCG-Server`
  then the same for 8788 / `TCG-Proxy`. (This is the one allowed restart.)
- When done, reply with one short line per card: name and status.
