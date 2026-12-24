import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyze, type Report } from '../src/analyze.ts';
import { codecs, audioMedia, parseSdp, summarize } from '../src/sdp.ts';
import { parseWarnings, parseSipMessages } from '../src/sip.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const sample = (n: string) => readFileSync(`${root}samples/${n}`, 'utf8');
const codes = (r: Report) => r.findings.map((f) => f.code);
const cli = (...args: string[]) => spawnSync(process.execPath, [`${root}dist/cli.js`, ...args], { cwd: root, encoding: 'utf8' });

const S1 = '01-webrtc-to-pstn-trunk-488.sip';

test('01: WebRTC offer vs pstn-rtp fails on the transport profile', () => {
  const r = analyze(sample(S1), { peer: 'pstn-rtp' });
  assert.equal(r.verdict, 'FAIL');
  const f = r.findings.find((x) => x.code === 'TRANSPORT_PROFILE_MISMATCH')!;
  assert.ok(f);
  assert.equal(f.severity, 'FAIL');
  assert.deepEqual(f.lines, ['m=audio 54312 UDP/TLS/RTP/SAVPF 111 63 126']);
  assert.match(f.rfc, /RFC 5764/);
  assert.ok(f.fix.some((x) => x.includes('transport-protocol=RTP/AVP')));
});

test('01: DTLS keying, rtcp-mux-only, codec and ICE findings against a plain RTP trunk', () => {
  const c = codes(analyze(sample(S1), { peer: 'pstn-rtp' }));
  for (const want of ['KEYING_MISMATCH', 'RTCP_MUX_ONLY_REJECTED', 'NO_COMMON_CODEC', 'ICE_UNSUPPORTED_BY_PEER']) assert.ok(c.includes(want), want);
  const r = analyze(sample(S1), { peer: 'pstn-rtp' });
  assert.equal(r.findings.find((x) => x.code === 'ICE_UNSUPPORTED_BY_PEER')!.severity, 'WARN');
  assert.equal(r.offer!.keying, 'dtls');
  assert.equal(r.offer!.setup, 'actpass');
  assert.equal(r.offer!.rtcpMuxOnly, true);
});

test('01: findings are ranked FAIL before WARN before INFO', () => {
  const sev = analyze(sample(S1), { peer: 'pstn-rtp' }).findings.map((f) => f.severity);
  const order = { FAIL: 0, WARN: 1, INFO: 2, OK: 3 } as Record<string, number>;
  for (let i = 1; i < sev.length; i++) assert.ok(order[sev[i - 1]!]! <= order[sev[i]!]!);
});

test('Warning header 302 is parsed from the 488 and explained with RFC 3261 section 20.43', () => {
  const r = analyze(sample(S1), { peer: 'pstn-rtp' });
  assert.equal(r.response!.status, 488);
  assert.deepEqual(r.response!.warnings.map((w) => [w.code, w.meaning]), [[302, 'Incompatible transport protocol']]);
});

test('Warning parser handles multiple comma-separated values and warn-codes 304/305/306/370', () => {
  const w = parseWarnings(['305 a.example.invalid "Incompatible media format", 306 b.example.invalid "Attribute not understood"', '370 c.example.invalid "Insufficient bandwidth"', '304 d.example.invalid "Media type not available"']);
  assert.deepEqual(w.map((x) => x.code), [305, 306, 370, 304]);
  assert.equal(w[1]!.text, 'Attribute not understood');
  const msgs = parseSipMessages(sample('03-codec-mismatch-opus-vs-g711.sip'));
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0]!.method, 'INVITE');
  assert.match(msgs[0]!.body, /^v=0/);
});

test('02: DTLS a=fingerprint vs SDES trunk is a keying mismatch, Warning 306 reported', () => {
  const r = analyze(sample('02-dtls-vs-sdes-trunk-488.sip'), { peer: 'sdes-srtp' });
  const f = r.findings.find((x) => x.code === 'KEYING_MISMATCH')!;
  assert.match(f.message, /DTLS \(a=fingerprint\), peer expects SDES \(a=crypto\)/);
  assert.match(f.lines[0]!, /^a=fingerprint:sha-256 /);
  assert.ok(f.fix.some((x) => x.includes('transport-protocol=RTP/SAVP')));
  assert.equal(r.response!.warnings[0]!.code, 306);
  assert.equal(r.offer!.rtcpMuxOnly, false);
  assert.ok(!codes(r).includes('RTCP_MUX_ONLY_REJECTED'));
});

test('03: RTP/AVP matches but Opus-only vs G.711/G.729 trunk = zero common codecs (peer caps from 488 body)', () => {
  const r = analyze(sample('03-codec-mismatch-opus-vs-g711.sip'));
  assert.equal(r.peer!.name, '488 body (media capabilities)');
  assert.deepEqual(r.peer!.codecs, ['OPUS/48000'].filter(() => false).concat(['PCMU/8000', 'PCMA/8000', 'G729/8000']));
  assert.deepEqual(codes(r).filter((c) => c !== 'WARNING_305'), ['NO_COMMON_CODEC']);
  assert.ok(r.findings[0]!.lines.includes('m=audio 9000 RTP/AVP 0 8 18 101'));
  assert.equal(r.response!.hasSdpBody, true);
});

test('static payload types resolve per RFC 3551 Table 4 (0 PCMU, 8 PCMA, 9 G722, 18 G729, 13 CN)', () => {
  const m = audioMedia(parseSdp('v=0\r\nm=audio 9000 RTP/AVP 0 8 9 18 13 111\r\na=rtpmap:111 opus/48000/2\r\n'))!;
  assert.deepEqual(codecs(m).map((c) => `${c.pt}:${c.name}/${c.clock}:${c.source}`), [
    '0:PCMU/8000:static', '8:PCMA/8000:static', '9:G722/8000:static', '18:G729/8000:static', '13:CN/8000:static', '111:OPUS/48000:rtpmap',
  ]);
});

test('telephone-event and CN alone do not count as a common voice codec', () => {
  const offer = 'v=0\nm=audio 5000 RTP/AVP 9 101 13\na=rtpmap:101 telephone-event/8000\n';
  const peer = 'v=0\nm=audio 6000 RTP/AVP 0 101 13\na=rtpmap:101 telephone-event/8000\n';
  const r = analyze(offer, {}, peer);
  assert.ok(codes(r).includes('NO_COMMON_CODEC'));
  const ok = analyze('v=0\nm=audio 5000 RTP/AVP 9 101\na=rtpmap:101 telephone-event/8000\n', {}, 'v=0\nm=audio 6000 RTP/AVP 0 9\n');
  assert.equal(ok.verdict, 'PASS');
});

test('04: both sides a=setup:active is a DTLS role collision, and the offer is not actpass', () => {
  const r = analyze(sample('04-dtls-setup-collision.sip'), { peerSdp: sample('04-peer-answer-active.sdp') });
  assert.equal(r.verdict, 'FAIL');
  assert.ok(codes(r).includes('DTLS_SETUP_COLLISION'));
  assert.ok(codes(r).includes('OFFER_SETUP_NOT_ACTPASS'));
  const viaSecondFile = cli('samples/04-dtls-setup-collision.sip', 'samples/04-peer-answer-active.sdp', '--json');
  assert.equal(viaSecondFile.status, 1);
  assert.ok(JSON.parse(viaSecondFile.stdout).findings.some((f: { code: string }) => f.code === 'DTLS_SETUP_COLLISION'));
});

test('DTLS offer without a=fingerprint fails; SAVPF offer with setup actpass and matching answer passes', () => {
  const noFp = 'v=0\nm=audio 5000 UDP/TLS/RTP/SAVPF 111\na=rtpmap:111 opus/48000/2\na=setup:actpass\n';
  assert.ok(codes(analyze(noFp)).includes('DTLS_NO_FINGERPRINT'));
  const offer = 'v=0\nm=audio 5000 UDP/TLS/RTP/SAVPF 111\na=rtpmap:111 opus/48000/2\na=fingerprint:sha-256 AA:BB\na=setup:actpass\na=rtcp-mux\na=ice-ufrag:aa\n';
  const answer = 'v=0\nm=audio 6000 UDP/TLS/RTP/SAVPF 111\na=rtpmap:111 opus/48000/2\na=fingerprint:sha-256 CC:DD\na=setup:passive\na=rtcp-mux\na=ice-ufrag:bb\n';
  const r = analyze(offer, {}, answer);
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.findings));
});

test('05: translated RTP/AVP offer toward pstn-rtp passes cleanly', () => {
  const r = analyze(sample('05-healthy-translated-offer.sip'), { peer: 'pstn-rtp' });
  assert.equal(r.verdict, 'PASS');
  assert.deepEqual(codes(r), ['COMPATIBLE']);
  assert.equal(r.peer!.name, 'pstn-rtp');
  const noPeer = analyze(sample('05-healthy-translated-offer.sip'));
  assert.equal(noPeer.verdict, 'PASS');
  assert.deepEqual(noPeer.peer!.codecs, ['PCMU/8000']);
});

test('zero-port m=audio and a=inactive are reported as warnings', () => {
  const r = analyze('v=0\nm=audio 0 RTP/AVP 0\na=inactive\n', { peer: 'pstn-rtp' });
  assert.ok(codes(r).includes('ZERO_PORT'));
  assert.ok(codes(r).includes('DIRECTION'));
  assert.equal(r.verdict, 'WARN');
});

const audioDir = (sdp: string) => summarize(audioMedia(parseSdp(sdp))!).direction;

test('media-level a=inactive overrides session-level a=sendrecv', () => {
  assert.equal(audioDir('v=0\na=sendrecv\nm=audio 5000 RTP/AVP 0\na=inactive\n'), 'inactive');
});

test('media-level a=sendonly overrides session-level a=sendrecv', () => {
  assert.equal(audioDir('v=0\na=sendrecv\nm=audio 5000 RTP/AVP 0\na=sendonly\n'), 'sendonly');
});

test('media-level a=recvonly overrides session-level a=sendonly', () => {
  assert.equal(audioDir('v=0\na=sendonly\nm=audio 5000 RTP/AVP 0\na=recvonly\n'), 'recvonly');
});

test('media-level a=sendrecv overrides session-level a=inactive', () => {
  assert.equal(audioDir('v=0\na=inactive\nm=audio 5000 RTP/AVP 0\na=sendrecv\n'), 'sendrecv');
});

test('session-level a=recvonly is inherited when the media has no direction', () => {
  assert.equal(audioDir('v=0\na=recvonly\nm=audio 5000 RTP/AVP 0\n'), 'recvonly');
});

test('missing session and media direction defaults to sendrecv', () => {
  assert.equal(audioDir('v=0\nm=audio 5000 RTP/AVP 0\n'), 'sendrecv');
});

test('two media sections: only the one with its own direction overrides the session', () => {
  const sdp = parseSdp('v=0\na=sendonly\nm=audio 5000 RTP/AVP 0\na=recvonly\nm=audio 5002 RTP/AVP 0\n');
  assert.equal(sdp.media.length, 2);
  assert.equal(summarize(sdp.media[0]!).direction, 'recvonly');
  assert.equal(summarize(sdp.media[1]!).direction, 'sendonly');
});

test('built-in profiles: asterisk-pjsip-ulaw rejects PCMA-only, freeswitch-default accepts Opus', () => {
  const pcma = 'v=0\nm=audio 5000 RTP/AVP 8\n';
  assert.ok(codes(analyze(pcma, { peer: 'asterisk-pjsip-ulaw' })).includes('NO_COMMON_CODEC'));
  const opus = 'v=0\nm=audio 5000 RTP/AVP 111\na=rtpmap:111 opus/48000/2\n';
  assert.equal(analyze(opus, { peer: 'freeswitch-default' }).verdict, 'PASS');
  assert.ok(codes(analyze(opus, { peer: 'asterisk-pjsip-ulaw' })).includes('NO_COMMON_CODEC'));
});

test('a 488 without any peer capability is not reported as PASS', () => {
  const r = analyze(sample(S1));
  assert.equal(r.verdict, 'WARN');
  assert.ok(codes(r).includes('UNDIAGNOSED_488'));
});

test('CLI: --json emits the report, exit codes follow the verdict, bad profile is a usage error', () => {
  const j = cli('samples/01-webrtc-to-pstn-trunk-488.sip', '--peer', 'pstn-rtp', '--json');
  assert.equal(j.status, 1);
  const parsed = JSON.parse(j.stdout) as Report;
  assert.equal(parsed.verdict, 'FAIL');
  assert.equal(parsed.offer!.proto, 'UDP/TLS/RTP/SAVPF');
  assert.equal(parsed.peer!.name, 'pstn-rtp');
  assert.ok(parsed.findings.every((f) => Array.isArray(f.lines) && Array.isArray(f.fix)));
  const ok = cli('samples/05-healthy-translated-offer.sip', '--peer', 'pstn-rtp');
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /Verdict: PASS/);
  assert.equal(cli('samples/01-webrtc-to-pstn-trunk-488.sip', '--peer', 'nope').status, 64);
  assert.equal(cli().status, 64);
});

test('CLI: human report names offer, peer, offending line and fix', () => {
  const out = cli('samples/01-webrtc-to-pstn-trunk-488.sip', '--peer', 'pstn-rtp').stdout;
  for (const s of ['m=audio 54312 UDP/TLS/RTP/SAVPF 111 63 126', 'Peer        pstn-rtp', 'RTCP_MUX_ONLY_REJECTED', 'a=rtcp-mux-only', 'rtpengine_offer(', 'RFC 8858']) assert.ok(out.includes(s), s);
});
