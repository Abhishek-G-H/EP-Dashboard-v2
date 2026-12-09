// Extract vendor API response bodies from a HAR capture WITHOUT headers, cookies, tokens or query strings.
// Usage: bun scripts/har-extract.ts <plant-dir>   (reads <plant-dir>/network.har, writes <plant-dir>/extracted/*.json + index.json)
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: har-extract.ts <plant-dir>');
const har = JSON.parse(fs.readFileSync(path.join(dir, 'network.har'), 'utf8'));
const out = path.join(dir, 'extracted'); fs.mkdirSync(out, { recursive: true });
const SECRETISH = /pass(word)?|token|secret|cookie|auth|session|key/i;
const scrub = (v: any): any => Array.isArray(v) ? v.map(scrub) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRETISH.test(k) ? '[REDACTED]' : scrub(x)])) : v;

const index: any[] = []; let n = 0;
for (const e of har.log.entries) {
  const u = new URL(e.request.url);
  const mime: string = e.response.content?.mimeType ?? '';
  const text: string | undefined = e.response.content?.text;
  if (!/json/i.test(mime) || !text) continue;
  let body: any; try { body = JSON.parse(e.response.content.encoding === 'base64' ? Buffer.from(text, 'base64').toString('utf8') : text); } catch { continue; }
  let req: any = null; try { if (e.request.postData?.text) req = scrub(JSON.parse(e.request.postData.text)); } catch { req = '[non-json request body omitted]'; }
  const file = `${String(++n).padStart(3, '0')}.json`;
  fs.writeFileSync(path.join(out, file), JSON.stringify({ method: e.request.method, path: u.pathname, query: scrub(Object.fromEntries(u.searchParams)), status: e.response.status, startedDateTime: e.startedDateTime, request: req, response: scrub(body) }));
  index.push({ file, method: e.request.method, host: u.host, path: u.pathname, status: e.response.status, startedDateTime: e.startedDateTime, bytes: text.length });
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 1));
console.log(`${dir}: ${index.length} JSON API responses extracted of ${har.log.entries.length} entries`);
