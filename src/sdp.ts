// Minimal SDP (RFC 4566) parser focused on the audio media description.

export interface Attr { name: string; value: string; line: string }

export interface Codec {
  pt: number;
  name: string;       // upper-case encoding name, e.g. PCMU, OPUS
  clock: number | null;
  channels: number | null;
  source: 'static' | 'rtpmap' | 'unknown';
  line: string;       // the a=rtpmap line, or the m= line for static types
}

export interface MediaDesc {
  type: string;
  port: number;
  proto: string;
  formats: string[];
  line: string;
  attrs: Attr[];      // media-level attributes (session-level ones inherited where RFC 4566 allows)
}

export interface Sdp {
  lines: string[];
  sessionAttrs: Attr[];
  media: MediaDesc[];
}

// RFC 3551 Table 4: static payload types for audio.
export const STATIC_PT: Record<number, { name: string; clock: number; channels: number }> = {
  0: { name: 'PCMU', clock: 8000, channels: 1 },
  3: { name: 'GSM', clock: 8000, channels: 1 },
  4: { name: 'G723', clock: 8000, channels: 1 },
  5: { name: 'DVI4', clock: 8000, channels: 1 },
  6: { name: 'DVI4', clock: 16000, channels: 1 },
  7: { name: 'LPC', clock: 8000, channels: 1 },
  8: { name: 'PCMA', clock: 8000, channels: 1 },
  9: { name: 'G722', clock: 8000, channels: 1 },
  10: { name: 'L16', clock: 44100, channels: 2 },
  11: { name: 'L16', clock: 44100, channels: 1 },
  12: { name: 'QCELP', clock: 8000, channels: 1 },
  13: { name: 'CN', clock: 8000, channels: 1 },
  14: { name: 'MPA', clock: 90000, channels: 0 },
  15: { name: 'G728', clock: 8000, channels: 1 },
  16: { name: 'DVI4', clock: 11025, channels: 1 },
  17: { name: 'DVI4', clock: 22050, channels: 1 },
  18: { name: 'G729', clock: 8000, channels: 1 },
};

// Payload formats that carry no voice and are ignored when looking for a common codec.
export const NON_VOICE = new Set(['TELEPHONE-EVENT', 'CN', 'RED']);

// Session-level attributes that apply to a media description unless overridden (RFC 4566 section 6).
const INHERITABLE = new Set(['fingerprint', 'setup', 'ice-ufrag', 'ice-pwd', 'sendrecv', 'sendonly', 'recvonly', 'inactive', 'rtcp-mux']);
// The four direction attributes are one setting: a media-level direction overrides any session-level one.
const DIRECTION_ATTRS = new Set(['sendrecv', 'sendonly', 'recvonly', 'inactive']);

export function splitLines(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n');
}

export function parseSdp(text: string): Sdp {
  const lines = splitLines(text).map((l) => l.trimEnd()).filter((l) => /^[a-z]=/.test(l));
  const sessionAttrs: Attr[] = [];
  const media: MediaDesc[] = [];
  let cur: MediaDesc | null = null;
  for (const line of lines) {
    const type = line[0];
    const rest = line.slice(2);
    if (type === 'm') {
      const parts = rest.trim().split(/\s+/);
      cur = {
        type: parts[0] ?? '',
        port: Number(parts[1] ?? '0'),
        proto: parts[2] ?? '',
        formats: parts.slice(3),
        line,
        attrs: [],
      };
      media.push(cur);
      continue;
    }
    if (type === 'a') {
      const i = rest.indexOf(':');
      const a: Attr = i >= 0 ? { name: rest.slice(0, i), value: rest.slice(i + 1).trim(), line } : { name: rest.trim(), value: '', line };
      (cur ? cur.attrs : sessionAttrs).push(a);
    }
  }
  for (const m of media) {
    for (const a of sessionAttrs) {
      if (!INHERITABLE.has(a.name)) continue;
      const overridden = DIRECTION_ATTRS.has(a.name)
        ? m.attrs.some((x) => DIRECTION_ATTRS.has(x.name))
        : m.attrs.some((x) => x.name === a.name);
      if (!overridden) m.attrs.push(a);
    }
  }
  return { lines, sessionAttrs, media };
}

export function audioMedia(sdp: Sdp): MediaDesc | undefined {
  return sdp.media.find((m) => m.type === 'audio');
}

export function attr(m: MediaDesc, name: string): Attr | undefined {
  return m.attrs.find((a) => a.name === name);
}
export function attrs(m: MediaDesc, name: string): Attr[] {
  return m.attrs.filter((a) => a.name === name);
}
export function has(m: MediaDesc, name: string): boolean {
  return m.attrs.some((a) => a.name === name);
}

export function codecs(m: MediaDesc): Codec[] {
  const rtpmap = new Map<number, Attr>();
  for (const a of attrs(m, 'rtpmap')) {
    const mm = /^(\d+)\s+(\S+)/.exec(a.value);
    if (mm) rtpmap.set(Number(mm[1]), a);
  }
  const out: Codec[] = [];
  for (const f of m.formats) {
    if (!/^\d+$/.test(f)) continue;
    const pt = Number(f);
    const r = rtpmap.get(pt);
    if (r) {
      const enc = r.value.replace(/^\d+\s+/, '').split('/');
      out.push({
        pt,
        name: (enc[0] ?? '').toUpperCase(),
        clock: enc[1] ? Number(enc[1]) : null,
        channels: enc[2] ? Number(enc[2]) : null,
        source: 'rtpmap',
        line: r.line,
      });
    } else if (STATIC_PT[pt]) {
      const s = STATIC_PT[pt];
      out.push({ pt, name: s.name, clock: s.clock, channels: s.channels, source: 'static', line: m.line });
    } else {
      out.push({ pt, name: `PT${pt}`, clock: null, channels: null, source: 'unknown', line: m.line });
    }
  }
  return out;
}

export function codecLabel(c: Codec): string {
  const clock = c.clock ? `/${c.clock}` : '';
  const ch = c.channels && c.channels > 1 ? `/${c.channels}` : '';
  return `${c.name}${clock}${ch} (pt ${c.pt})`;
}

export function isVoice(c: Codec): boolean {
  return !NON_VOICE.has(c.name) && c.source !== 'unknown';
}

export type Direction = 'sendrecv' | 'sendonly' | 'recvonly' | 'inactive';
export function direction(m: MediaDesc): { dir: Direction; line: string | null } {
  for (const d of ['sendrecv', 'sendonly', 'recvonly', 'inactive'] as Direction[]) {
    const a = attr(m, d);
    if (a) return { dir: d, line: a.line };
  }
  return { dir: 'sendrecv', line: null };
}

export type Keying = 'dtls' | 'sdes' | 'none';

export interface MediaSummary {
  mediaLine: string;
  type: string;
  port: number;
  proto: string;
  secure: boolean;
  feedback: boolean;
  dtlsTransport: boolean;
  keying: Keying;
  fingerprint: string | null;
  cryptoSuites: string[];
  codecs: Codec[];
  rtcpMux: boolean;
  rtcpMuxOnly: boolean;
  setup: string | null;
  ice: boolean;
  iceUfrag: string | null;
  candidates: number;
  direction: Direction;
  lines: { fingerprint?: string; crypto?: string[]; setup?: string; rtcpMuxOnly?: string; rtcpMux?: string; ice?: string; direction?: string };
}

export function summarize(m: MediaDesc): MediaSummary {
  const proto = m.proto.toUpperCase();
  const fp = attr(m, 'fingerprint');
  const crypto = attrs(m, 'crypto');
  const setup = attr(m, 'setup');
  const muxOnly = attr(m, 'rtcp-mux-only');
  const mux = attr(m, 'rtcp-mux');
  const ufrag = attr(m, 'ice-ufrag');
  const cands = attrs(m, 'candidate');
  const dir = direction(m);
  const dtlsTransport = proto.startsWith('UDP/TLS/RTP/');
  const keying: Keying = fp || dtlsTransport ? 'dtls' : crypto.length ? 'sdes' : 'none';
  return {
    mediaLine: m.line,
    type: m.type,
    port: m.port,
    proto: m.proto,
    secure: /SAVP/.test(proto),
    feedback: /AVPF$/.test(proto),
    dtlsTransport,
    keying,
    fingerprint: fp ? fp.value : null,
    cryptoSuites: crypto.map((c) => c.value.split(/\s+/)[1] ?? '').filter(Boolean),
    codecs: codecs(m),
    rtcpMux: !!mux || !!muxOnly,
    rtcpMuxOnly: !!muxOnly,
    setup: setup ? setup.value.toLowerCase() : null,
    ice: !!ufrag || cands.length > 0,
    iceUfrag: ufrag ? ufrag.value : null,
    candidates: cands.length,
    direction: dir.dir,
    lines: {
      fingerprint: fp?.line,
      crypto: crypto.map((c) => c.line),
      setup: setup?.line,
      rtcpMuxOnly: muxOnly?.line,
      rtcpMux: mux?.line,
      ice: ufrag?.line ?? cands[0]?.line,
      direction: dir.line ?? undefined,
    },
  };
}
