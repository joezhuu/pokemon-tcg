# tcg.ninjaduo.com.au setup on this laptop

## Flow

Browser -> Cloudflare -> Tunnel `tcg` -> proxy on port 8788 -> game server on port 8787.

## Local parts

- Cloudflare Tunnel: `C:\Program Files (x86)\cloudflared\cloudflared.exe`
- Tunnel config: `C:\Users\joezh\.cloudflared\config.yml` (maps `tcg.ninjaduo.com.au` to `http://127.0.0.1:8788`)
- Tunnel secrets: `C:\Users\joezh\.cloudflared\cert.pem` and the tunnel `.json` file. Move only by secure copy. Do not paste.
- Proxy and launchers: `C:\Users\joezh\Documents\Projects\pokemon-tcg-proxy` (`proxy.mjs`, `server.log`, patch and test scripts)
- Game: `C:\Users\joezh\Documents\Projects\pokemon-tcg` (`server.js`, `db.js`, `cardload.mjs`, `public\`). Database: `tcg.db` in that folder.
- Scheduled tasks (run hidden at logon): `TCG-Tunnel`, `TCG-Server`, `TCG-Proxy`
- Running now: ports 8787 and 8788

## Cloud parts (outside this laptop)

- Cloudflare: tunnel `tcg`, its DNS record, and the `ninjaduo.com.au` nameservers (moved from VIPcontrol to Cloudflare)
- Shopify: old `/tcg` redirects removed

## Move to the new PC

1. Commit or back up the game repo. It has many uncommitted edits.
2. Copy `tcg.db`. It holds accounts and decks.
3. Copy `pokemon-tcg-proxy` and the tunnel files by secure copy.
4. On the new PC, install Node.js and `cloudflared`, then create the three tasks.
5. Start the tunnel with the same tunnel ID, or create a new tunnel and update the DNS record.

Risk: `tcg.db` and the tunnel credentials hold private data. Keep them out of chats and shared folders.
