#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { analyze, type Report, type Severity } from './analyze.ts';
import { PROFILES } from './profiles.ts';

const USAGE = `usage: sip-488-sdp-doctor <trace.sip | offer.sdp> [peer.sdp] [--peer <profile>] [--peer-sdp <file>] [--json] [--verbose] [--color|--no-color]

  <trace.sip>        SIP trace containing an INVITE (with SDP) and optionally a 488 / 200 OK
  <offer.sdp>        raw SDP offer; give the peer answer/capability as a second file,
                     or in the same file separated by a line of --- or ===
  --peer <profile>   ${Object.keys(PROFILES).join(' | ')}
  --peer-sdp <file>  derive the peer capability from an SDP file
  --json             machine-readable report

exit codes: 0 = PASS/WARN, 1 = FAIL findings, 64 = usage error`;

const argv = process.argv.slice(2);
const verbose = argv.includes('--verbose');
const json = argv.includes('--json');
const color = !argv.includes('--no-color') && (argv.includes('--color') || (!!process.stdout.isTTY && !process.env.NO_COLOR));
let peerName: string | undefined;
let peerSdpFile: string | undefined;
const files: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a === '--peer') peerName = argv[++i];
  else if (a.startsWith('--peer=')) peerName = a.slice(7);
  else if (a === '--peer-sdp') peerSdpFile = argv[++i];
  else if (a.startsWith('--peer-sdp=')) peerSdpFile = a.slice(11);
  else if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
  else if (a === '--verbose' || a === '--json' || a === '--color' || a === '--no-color') continue;
  else if (a.startsWith('--')) { console.error(`unknown option ${a}\n${USAGE}`); process.exit(64); }
  else files.push(a);
}
if (!files.length || files.length > 2) { console.error(USAGE); process.exit(64); }

const paint = (code: string, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const TAG: Record<Severity, string> = { FAIL: paint('1;31', 'FAIL'), WARN: paint('33', 'WARN'), INFO: paint('36', 'INFO'), OK: paint('32', 'OK  ') };
const yn = (b: boolean) => (b ? 'yes' : 'no');

function wrap(text: string, width: number, indent: string): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > width) { out.push(cur); cur = indent + w; }
    else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  return out;
}

const WIDTH = Number(process.env.COLUMNS) > 60 ? Math.min(Number(process.env.COLUMNS), 160) : 150;

function render(r: Report): void {
  const W = WIDTH;
  const IND = ' '.repeat(12);
  const put = (label: string, text: string) => {
    const ls = wrap(text, W - 12, '');
    console.log(`${label.padEnd(12)}${ls[0] ?? ''}`);
    for (const l of ls.slice(1)) console.log(IND + l);
  };
  console.log(paint('1', `== ${r.input}`) + `  (${r.kind})`);
  if (r.offer) {
    const o = r.offer;
    put(r.kind === 'sdp-pair' ? 'Offer' : 'Offer', `${o.mediaLine}`);
    put('', `${o.proto} | ${o.encryption} | rtcp-mux ${yn(o.rtcpMux)}${o.rtcpMuxOnly ? ' (only)' : ''} | setup ${o.setup ?? '-'} | ICE ${yn(o.ice)} | ${o.direction}`);
    put('', `codecs: ${o.codecs.join(', ')}`);
  }
  if (r.response) {
    put('Response', r.response.statusLine);
    for (const w of r.response.warnings) put('', `Warning: ${w.code} ${w.agent} "${w.text}" -> ${w.meaning} (RFC 3261 section 20.43)`);
    for (const x of r.response.reasons) put('', `Reason: ${x.raw}`);
    if (!r.response.warnings.length && !r.response.reasons.length) put('', `(no Warning or Reason header${r.response.hasSdpBody ? '' : ', no SDP body'})`);
  }
  if (r.peer) {
    const p = r.peer;
    put('Peer', `${p.name} [${p.source}]${p.mediaLine ? '  ' + p.mediaLine : ''}`);
    put('', `${p.transports?.join(' / ') ?? '?'} | keying ${p.keying?.join('/') ?? '?'} | codecs ${p.codecs?.join(', ') ?? '?'} | rtcp-mux ${p.rtcpMux} | ICE ${p.ice}${p.setup ? ' | setup ' + p.setup : ''}`);
  }
  console.log(paint('1', 'Findings'));
  for (const f of r.findings) {
    const sev = f.severity === 'OK' ? 'OK  ' : f.severity;
    const code = f.code.padEnd(26);
    const ls = wrap(f.message, W - 34, '');
    console.log(`  ${TAG[f.severity]} ${code} ${ls[0] ?? ''}`);
    for (const l of ls.slice(1)) console.log(' '.repeat(34) + l);
    void sev;
    const sub = ' '.repeat(34);
    for (const l of f.lines) console.log(`${sub}${paint('2', '>')} ${l}`);
    const detail = f.severity !== 'INFO' && f.severity !== 'OK';
    const rfc = detail && f.rfc ? `RFC: ${f.rfc}` : '';
    if (detail && f.fix.length) {
      const primary = f.fix.find((x) => x.includes('rtpengine')) ?? f.fix[0]!;
      const others = f.fix.filter((x) => x !== primary);
      const fl = wrap(`${rfc ? rfc + '  |  ' : ''}fix: ${primary}`, W - 34, '');
      console.log(`${sub}${fl[0]}`);
      for (const l of fl.slice(1)) console.log(`${sub}${l}`);
      if (verbose) for (const x of others) for (const l of wrap(x, W - 34 - 5, '')) console.log(`${sub}     ${l}`);
    } else if (rfc) console.log(`${sub}${rfc}`);
  }
  const v = r.verdict === 'FAIL' ? paint('1;31', 'FAIL') : r.verdict === 'WARN' ? paint('33', 'WARN') : paint('1;32', 'PASS');
  const n = (s: Severity) => r.findings.filter((f) => f.severity === s).length;
  console.log(`${paint('1', 'Verdict:')} ${v}  (${n('FAIL')} fail, ${n('WARN')} warn)`);
}

try {
  const text = readFileSync(files[0]!, 'utf8');
  const second = files[1] ? readFileSync(files[1], 'utf8') : undefined;
  const peerSdp = peerSdpFile ? readFileSync(peerSdpFile, 'utf8') : undefined;
  const report = analyze(text, { peer: peerName, peerSdp, label: files.join(' vs ') }, second);
  if (json) console.log(JSON.stringify(report, null, 2));
  else render(report);
  process.exit(report.verdict === 'FAIL' ? 1 : 0);
} catch (e) {
  console.error(`error: ${(e as Error).message}`);
  process.exit(64);
}
