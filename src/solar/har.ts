import fs from 'node:fs';
import { sha256 } from './ingest.ts';

export interface EsenzCapture { dashboard: any; graph: any; capturedAt: Date; digest: string; basis: string }

/**
 * Reads ONLY the JSON response bodies of the eSenz dashboard and graph calls from a HAR capture.
 * Request/response headers, cookies and query strings (which carry the access key) are never read or retained.
 * The capture time is the dashboard request's startedDateTime, an actual timestamp from the capture.
 */
export function readEsenzHar(file: string): EsenzCapture {
  const entries: any[] = JSON.parse(fs.readFileSync(file, 'utf8'))?.log?.entries ?? [];
  const pick = (p: string) => {
    const e = entries.find((x) => { try { return new URL(x.request.url).pathname === p && x.response.status === 200 && x.response.content?.text; } catch { return false; } });
    if (!e) throw new Error(`HAR ${file}: no successful ${p} response`);
    const text = e.response.content.encoding === 'base64' ? Buffer.from(e.response.content.text, 'base64').toString('utf8') : e.response.content.text;
    return { body: JSON.parse(text), text, at: new Date(e.startedDateTime) };
  };
  const d = pick('/api/megawatt-dashboard'), g = pick('/api/megawatt-graph');
  return { dashboard: d.body, graph: g.body, capturedAt: d.at, digest: sha256(Buffer.from(d.text), Buffer.from(g.text)), basis: 'HAR dashboard request startedDateTime' };
}
