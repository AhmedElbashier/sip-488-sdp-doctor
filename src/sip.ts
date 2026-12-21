// Splits a text SIP trace into messages and pulls out the INVITE offer and any 488 response.
import { splitLines } from './sdp.ts';

export interface SipMessage {
  startLine: string;
  method: string | null;   // request method, null for responses
  status: number | null;   // response status, null for requests
  reason: string | null;
  headers: { name: string; value: string }[];
  body: string;
}

export interface Warning { code: number; agent: string; text: string; raw: string }
export interface ReasonHeader { protocol: string; cause: string | null; text: string | null; raw: string }

const COMPACT: Record<string, string> = { v: 'via', f: 'from', t: 'to', i: 'call-id', m: 'contact', l: 'content-length', c: 'content-type' };

function canon(name: string): string {
  const n = name.trim().toLowerCase();
  return COMPACT[n] ?? n;
}

export function isSipTrace(text: string): boolean {
  return splitLines(text).some((l) => /^(INVITE|ACK|BYE|CANCEL|OPTIONS|UPDATE|PRACK|INFO|REFER)\s+\S+\s+SIP\/2\.0/i.test(l.trim()) || /^SIP\/2\.0\s+\d{3}/.test(l.trim()));
}

// Trace exporters sometimes prefix lines (timestamps, arrows). Strip a leading
// "[...]", "12:00:00.000" or "|" prefix only when the rest looks like SIP.
function clean(line: string): string {
  const t = line.replace(/\s+$/, '');
  const m = /^(?:\s*(?:\[[^\]]*\]|\d{1,2}:\d{2}:\d{2}(?:\.\d+)?|[|>])\s+)+(.*)$/.exec(t);
  if (m && /^([A-Za-z-]+:|SIP\/2\.0|[a-z]=|$)/.test(m[1] ?? '')) return m[1] ?? '';
  return t;
}

export function parseSipMessages(text: string): SipMessage[] {
  const lines = splitLines(text).map(clean);
  const msgs: SipMessage[] = [];
  let i = 0;
  const isStart = (l: string) => /^[A-Z]+\s+\S+\s+SIP\/2\.0\s*$/.test(l) || /^SIP\/2\.0\s+\d{3}/.test(l);
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!isStart(line.trim())) { i++; continue; }
    const startLine = line.trim();
    i++;
    const headers: { name: string; value: string }[] = [];
    while (i < lines.length && (lines[i] ?? '').trim() !== '') {
      const h = lines[i] ?? '';
      if (/^[ \t]/.test(h) && headers.length) headers[headers.length - 1]!.value += ' ' + h.trim();
      else {
        const c = h.indexOf(':');
        if (c > 0) headers.push({ name: canon(h.slice(0, c)), value: h.slice(c + 1).trim() });
      }
      i++;
    }
    i++; // blank line
    const bodyLines: string[] = [];
    const cl = headers.find((h) => h.name === 'content-length');
    while (i < lines.length && !isStart((lines[i] ?? '').trim())) {
      bodyLines.push(lines[i] ?? '');
      i++;
    }
    let body = bodyLines.join('\n');
    if (cl && /^\d+$/.test(cl.value)) {
      // honour Content-Length only loosely: keep SDP lines
    }
    body = body.split('\n').filter((l) => /^[a-z]=/.test(l.trim())).map((l) => l.trim()).join('\n');
    const req = /^([A-Z]+)\s+\S+\s+SIP\/2\.0/.exec(startLine);
    const res = /^SIP\/2\.0\s+(\d{3})\s*(.*)$/.exec(startLine);
    msgs.push({
      startLine,
      method: req ? req[1]! : null,
      status: res ? Number(res[1]) : null,
      reason: res ? (res[2] ?? '').trim() : null,
      headers,
      body,
    });
  }
  return msgs;
}

export function header(m: SipMessage, name: string): string[] {
  return m.headers.filter((h) => h.name === name).map((h) => h.value);
}

export function cseqMethod(m: SipMessage): string | null {
  const c = header(m, 'cseq')[0];
  if (!c) return null;
  return c.trim().split(/\s+/)[1]?.toUpperCase() ?? null;
}

// RFC 3261 section 20.43: Warning = "Warning" HCOLON warning-value *(COMMA warning-value)
// warning-value = warn-code SP warn-agent SP warn-text
export function parseWarnings(values: string[]): Warning[] {
  const out: Warning[] = [];
  for (const v of values) {
    const re = /(\d{3})\s+(\S+)\s+"((?:[^"\\]|\\.)*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(v))) out.push({ code: Number(m[1]), agent: m[2]!, text: m[3]!, raw: m[0] });
  }
  return out;
}

export const WARN_CODES: Record<number, string> = {
  300: 'Incompatible network protocol',
  301: 'Incompatible network address formats',
  302: 'Incompatible transport protocol',
  303: 'Incompatible bandwidth units',
  304: 'Media type not available',
  305: 'Incompatible media format',
  306: 'Attribute not understood',
  307: 'Session description parameter not understood',
  330: 'Multicast not available',
  331: 'Unicast not available',
  370: 'Insufficient bandwidth',
  399: 'Miscellaneous warning',
};

// RFC 3326: Reason = "Reason" HCOLON reason-value *(COMMA reason-value)
export function parseReasons(values: string[]): ReasonHeader[] {
  return values.map((v) => {
    const protocol = v.split(';')[0]!.trim();
    const cause = /;\s*cause\s*=\s*([^;\s]+)/i.exec(v)?.[1] ?? null;
    const text = /;\s*text\s*=\s*"([^"]*)"/i.exec(v)?.[1] ?? null;
    return { protocol, cause, text, raw: v };
  });
}
