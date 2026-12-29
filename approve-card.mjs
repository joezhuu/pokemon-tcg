// Approves finished card requests (status "review") the same way the owner's button does, then lists the result.
// Usage: node approve-card.mjs <request id> [<request id> ...]
import { decide } from './cardreview.js';
for (const id of process.argv.slice(2)) {
  const r = await decide(id, true);
  console.log(id, r.status, r.body?.name || r.body?.error || '');
}
