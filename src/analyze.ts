import {
  audioMedia, codecLabel, isVoice, parseSdp, summarize,
  type Codec, type MediaSummary,
} from './sdp.ts';
import {
  cseqMethod, header, isSipTrace, parseReasons, parseSipMessages, parseWarnings, WARN_CODES,
  type ReasonHeader, type SipMessage, type Warning,
} from './sip.ts';
import { PROFILES, type PeerProfile } from './profiles.ts';

export type Severity = 'FAIL' | 'WARN' | 'INFO' | 'OK';

export interface Finding {
  severity: Severity;
  code: string;
  message: string;
  lines: string[];
  rfc: string;
  fix: string[];
}

export interface OfferView {
  mediaLine: string;
  proto: string;
  port: number;
  keying: string;
  encryption: string;
  codecs: string[];
  rtcpMux: boolean;
  rtcpMuxOnly: boolean;
  setup: string | null;
  ice: boolean;
  direction: string;
}

export interface PeerView {
  name: string;
  source: string;
  description: string;
  role: string;
  transports: string[] | null;
  keying: string[] | null;
  codecs: string[] | null;
  rtcpMux: string;
  ice: string;
  setup: string | null;
  mediaLine?: string;
}

export interface ResponseView {
  statusLine: string;
  status: number;
  warnings: { code: number; meaning: string; agent: string; text: string }[];
  reasons: ReasonHeader[];
  hasSdpBody: boolean;
}

export interface Report {
  input: string;
  kind: 'sip-trace' | 'sdp-pair';
  offer: OfferView | null;
  peer: PeerView | null;
  response: ResponseView | null;
  findings: Finding[];
  verdict: 'FAIL' | 'WARN' | 'PASS';
}

export interface AnalyzeOptions {
  peer?: string;          // built-in profile name
  peerSdp?: string;       // SDP text of the peer answer / capability
  label?: string;
}

const RANK: Record<Severity, number> = { FAIL: 0, WARN: 1, INFO: 2, OK: 3 };

function codecKey(c: Codec): string {
  return `${c.name}/${c.clock ?? '?'}`;
}

function voiceKeys(s: MediaSummary): string[] {
  return [...new Set(s.codecs.filter(isVoice).map(codecKey))];
}

export function profileFromSdp(text: string, name: string, role: PeerProfile['role']): PeerProfile {
  const sdp = parseSdp(text);
  const m = audioMedia(sdp);
  if (!m) throw new Error(`${name}: no m=audio line in peer SDP`);
  const s = summarize(m);
  const keying: PeerProfile['keying'] = s.keying === 'dtls' ? ['dtls'] : s.keying === 'sdes' ? ['sdes'] : ['none'];
  return {
    name,
    source: 'sdp',
    description: `derived from ${name}: ${s.proto}, keying ${s.keying}`,
    transports: [s.proto.toUpperCase()],
    keying,
    codecs: voiceKeys(s),
    rtcpMux: s.rtcpMux ? 'supported' : role === 'answerer' ? 'unsupported' : 'unknown',
    ice: s.ice ? 'supported' : role === 'answerer' ? 'unsupported' : 'unknown',
    setup: s.setup,
    role,
    // media line kept for display via closure below
    ...({ mediaLine: s.mediaLine } as object),
  } as PeerProfile;
}

interface Extracted {
  kind: 'sip-trace' | 'sdp-pair';
  offerSdp: string | null;
  response: ResponseView | null;
  responseSdp: string | null;
  answerSdp: string | null;
  secondSdp?: string;
}

function responseView(m: SipMessage): ResponseView {
  return {
    statusLine: m.startLine,
    status: m.status ?? 0,
    warnings: parseWarnings(header(m, 'warning')).map((w: Warning) => ({ code: w.code, meaning: WARN_CODES[w.code] ?? 'unknown warn-code', agent: w.agent, text: w.text })),
    reasons: parseReasons(header(m, 'reason')),
    hasSdpBody: /m=audio/.test(m.body),
  };
}

export function extract(text: string, secondSdp?: string): Extracted {
  if (isSipTrace(text)) {
    const msgs = parseSipMessages(text);
    const invite = msgs.find((m) => m.method === 'INVITE' && /m=/.test(m.body));
    const callId = invite ? header(invite, 'call-id')[0] : undefined;
    const sameCall = (m: SipMessage) => !callId || header(m, 'call-id')[0] === callId;
    const r488 = msgs.find((m) => m.status === 488 && cseqMethod(m) === 'INVITE' && sameCall(m));
    const ok = msgs.find((m) => m.status === 200 && cseqMethod(m) === 'INVITE' && sameCall(m) && /m=/.test(m.body));
    return {
      kind: 'sip-trace',
      secondSdp,
      offerSdp: invite?.body ?? null,
      response: r488 ? responseView(r488) : null,
      responseSdp: r488 && /m=/.test(r488.body) ? r488.body : null,
      answerSdp: secondSdp ?? (!r488 && ok ? ok.body : null),
    };
  }
  // raw SDP: one file may hold offer and answer separated by a line starting with --- or ===
  const parts = text.split(/\n\s*(?:-{3,}|={3,})[^\n]*\n/);
  const offer = parts[0] ?? text;
  const peer = secondSdp ?? (parts.length > 1 ? parts.slice(1).join('\n') : undefined);
  return { kind: 'sdp-pair', offerSdp: offer, response: null, responseSdp: null, answerSdp: peer ?? null };
}

function offerView(s: MediaSummary): OfferView {
  const enc = s.keying === 'dtls' ? 'DTLS-SRTP (a=fingerprint)' : s.keying === 'sdes' ? `SDES-SRTP (a=crypto ${s.cryptoSuites.join(', ')})` : 'none (plain RTP)';
  return {
    mediaLine: s.mediaLine,
    proto: s.proto,
    port: s.port,
    keying: s.keying,
    encryption: s.dtlsTransport && !s.fingerprint ? 'DTLS declared by transport, but no a=fingerprint' : enc,
    codecs: s.codecs.map(codecLabel),
    rtcpMux: s.rtcpMux,
    rtcpMuxOnly: s.rtcpMuxOnly,
    setup: s.setup,
    ice: s.ice,
    direction: s.direction,
  };
}

function peerView(p: PeerProfile): PeerView {
  return {
    name: p.name,
    source: p.source,
    description: p.description,
    role: p.role,
    transports: p.transports,
    keying: p.keying,
    codecs: p.codecs,
    rtcpMux: p.rtcpMux,
    ice: p.ice,
    setup: p.setup,
    mediaLine: (p as PeerProfile & { mediaLine?: string }).mediaLine,
  };
}

const FIX_RTPENGINE_AVP = 'Kamailio + rtpengine: rtpengine_offer("transport-protocol=RTP/AVP replace-origin replace-session-connection ICE=remove DTLS=off rtcp-mux-demux")';

export function analyze(text: string, opts: AnalyzeOptions = {}, secondSdp?: string): Report {
  const ex = extract(text, secondSdp);
  const findings: Finding[] = [];
  const add = (f: Finding) => findings.push(f);
  const label = opts.label ?? 'input';

  if (!ex.offerSdp || !/m=/.test(ex.offerSdp)) {
    add({ severity: 'FAIL', code: 'NO_OFFER', message: 'No SDP offer with an m= line found (expected an INVITE with application/sdp, or a raw SDP offer).', lines: [], rfc: 'RFC 3261 section 13 / RFC 4566', fix: [] });
    return { input: label, kind: ex.kind, offer: null, peer: null, response: ex.response, findings, verdict: 'FAIL' };
  }
  const offerSdp = parseSdp(ex.offerSdp);
  const om = audioMedia(offerSdp);
  if (!om) {
    add({ severity: 'FAIL', code: 'NO_AUDIO', message: 'The offer has no m=audio media description.', lines: offerSdp.media.map((m) => m.line), rfc: 'RFC 4566 section 5.14', fix: [] });
    return { input: label, kind: ex.kind, offer: null, peer: null, response: ex.response, findings, verdict: 'FAIL' };
  }
  const o = summarize(om);

  // Resolve the peer.
  let peer: PeerProfile | null = null;
  if (opts.peerSdp) peer = profileFromSdp(opts.peerSdp, 'peer-sdp', looksLikeAnswer(opts.peerSdp, o) ? 'answerer' : 'capability');
  else if (opts.peer) {
    const p = PROFILES[opts.peer];
    if (!p) throw new Error(`unknown --peer profile '${opts.peer}' (known: ${Object.keys(PROFILES).join(', ')})`);
    peer = p;
  } else if (ex.responseSdp) peer = profileFromSdp(ex.responseSdp, '488 body (media capabilities)', 'capability');
  else if (ex.answerSdp) peer = profileFromSdp(ex.answerSdp, ex.secondSdp ? 'peer SDP (second file)' : ex.kind === 'sdp-pair' ? 'peer SDP' : '200 OK answer', 'answerer');

  // 1. Offer-internal checks.
  if (o.port === 0) {
    add({ severity: 'WARN', code: 'ZERO_PORT', message: 'm=audio port is 0: the offer marks the audio stream as disabled/rejected, so there is no audio to negotiate.', lines: [o.mediaLine], rfc: 'RFC 3264 section 8.2', fix: ['Send the offer with a non-zero audio port unless you really mean to disable audio.'] });
  }
  if (o.direction === 'inactive' || o.direction === 'sendonly' || o.direction === 'recvonly') {
    add({ severity: 'WARN', code: 'DIRECTION', message: `Offer audio direction is a=${o.direction}${o.direction === 'inactive' ? ' (on hold / no media in either direction)' : ''}; a strict peer or policy may refuse it, and it is not a two-way call.`, lines: [o.lines.direction ?? o.mediaLine], rfc: 'RFC 4566 section 6 / RFC 3264 section 6.1', fix: ['Use a=sendrecv for a normal two-way call.'] });
  }
  if (o.dtlsTransport && !o.fingerprint) {
    add({ severity: 'FAIL', code: 'DTLS_NO_FINGERPRINT', message: `Transport ${o.proto} means DTLS-SRTP, but the offer has no a=fingerprint, so the peer cannot bind the DTLS certificate.`, lines: [o.mediaLine], rfc: 'RFC 5763 section 5 / RFC 8122', fix: ['Add the a=fingerprint (and a=setup) attributes generated by the DTLS stack, or have the gateway rewrite the leg to RTP/AVP.'] });
  }
  if (o.secure && !o.dtlsTransport && o.keying !== 'sdes' && !o.fingerprint) {
    add({ severity: 'FAIL', code: 'SAVP_NO_KEY', message: `Transport ${o.proto} is an SRTP profile but the offer carries neither a=crypto (SDES) nor a=fingerprint (DTLS).`, lines: [o.mediaLine], rfc: 'RFC 4568 / RFC 3711', fix: ['Offer a=crypto for SDES-SRTP, or use RTP/AVP if the leg is unencrypted.'] });
  }
  if (o.rtcpMuxOnly && !o.lines.rtcpMux) {
    add({ severity: 'WARN', code: 'RTCP_MUX_ONLY_WITHOUT_MUX', message: 'a=rtcp-mux-only is present without a=rtcp-mux.', lines: [o.lines.rtcpMuxOnly!], rfc: 'RFC 8858 section 4.2', fix: ['Always send a=rtcp-mux together with a=rtcp-mux-only.'] });
  }
  const webrtcOffer = o.dtlsTransport || (o.keying === 'dtls' && o.ice);
  if (webrtcOffer && o.fingerprint && o.setup !== 'actpass') {
    add({ severity: o.setup === null ? 'FAIL' : 'WARN', code: 'OFFER_SETUP_NOT_ACTPASS', message: o.setup === null ? 'WebRTC/DTLS offer has no a=setup attribute.' : `Initial DTLS-SRTP offer uses a=setup:${o.setup}; the offerer must use a=setup:actpass.`, lines: [o.lines.setup ?? o.lines.fingerprint ?? o.mediaLine], rfc: 'RFC 5763 section 5', fix: ['The offerer MUST use a=setup:actpass; only the answerer picks active or passive.'] });
  }

  // 2. Response hints.
  if (ex.response) {
    for (const w of ex.response.warnings) {
      add({ severity: 'INFO', code: `WARNING_${w.code}`, message: `488 carries Warning: ${w.code} ${w.agent} "${w.text}" (${w.meaning}).`, lines: [], rfc: 'RFC 3261 section 20.43', fix: [] });
    }
    for (const rr of ex.response.reasons) {
      add({ severity: 'INFO', code: 'REASON', message: `488 carries Reason: ${rr.raw}`, lines: [], rfc: 'RFC 3326', fix: [] });
    }
    if (!ex.response.warnings.length && !ex.response.reasons.length && !ex.response.hasSdpBody) {
      add({ severity: 'INFO', code: 'BARE_488', message: 'The 488 has no Warning, Reason or SDP capability body, so the cause has to come from comparing the offer with the peer.', lines: [], rfc: 'RFC 3261 section 21.4.26', fix: [] });
    }
  }

  // 3. Offer vs peer.
  if (peer) {
    const pTransports = peer.transports?.map((t) => t.toUpperCase()) ?? null;
    const oProto = o.proto.toUpperCase();
    if (pTransports && !pTransports.includes(oProto)) {
      add({
        severity: 'FAIL', code: 'TRANSPORT_PROFILE_MISMATCH',
        message: `Media transport profile mismatch: offer uses ${o.proto}, peer accepts ${pTransports.join(' / ')}.`,
        lines: [o.mediaLine, ...(peerView(peer).mediaLine ? [peerView(peer).mediaLine!] : [])],
        rfc: 'RFC 4566 section 5.14 / RFC 5764 (UDP/TLS/RTP/SAVP[F]) / RFC 3711 (RTP/SAVP) / RFC 3264',
        fix: [
          pTransports.includes('RTP/SAVP') && !pTransports.includes('RTP/AVP')
            ? 'Kamailio + rtpengine: rtpengine_offer("transport-protocol=RTP/SAVP replace-origin replace-session-connection ICE=remove DTLS=off") (SDES is offered by default when encryption is desired)'
            : FIX_RTPENGINE_AVP,
          'Terminate WebRTC on a B2BUA / media gateway (Kamailio + rtpengine, FreeSWITCH, Asterisk) and rewrite the profile.',
          'Asterisk PJSIP trunk: media_encryption=no use_avpf=no rtcp_mux=no ice_support=no (webrtc=yes only on the browser endpoint)',
          'FreeSWITCH: bridge to the trunk from a plain SIP profile (inbound/outbound-codec-prefs)',
        ],
      });
    }

    // keying
    if (peer.keying) {
      const ok = peer.keying.includes(o.keying);
      if (!ok) {
        const want = peer.keying.join('/');
        let msg = `Encryption/keying mismatch: offer uses ${o.keying === 'dtls' ? 'DTLS-SRTP' : o.keying === 'sdes' ? 'SDES-SRTP' : 'no encryption'}, peer expects ${want === 'none' ? 'unencrypted RTP' : want.toUpperCase()}.`;
        if (o.keying === 'dtls' && peer.keying.includes('sdes')) msg = 'Encryption/keying mismatch: offer keys SRTP with DTLS (a=fingerprint), peer expects SDES (a=crypto). The two keying methods are not interchangeable.';
        if (o.keying === 'sdes' && peer.keying.includes('dtls')) msg = 'Encryption/keying mismatch: offer keys SRTP with SDES (a=crypto), peer expects DTLS-SRTP (a=fingerprint).';
        const lines = [o.lines.fingerprint, ...(o.lines.crypto ?? [])].filter((x): x is string => !!x);
        add({
          severity: 'FAIL', code: 'KEYING_MISMATCH', message: msg,
          lines: lines.length ? lines : [o.mediaLine],
          rfc: 'RFC 8122 / RFC 5763 (DTLS fingerprint), RFC 4568 (SDES a=crypto)',
          fix: o.keying === 'dtls' && peer.keying.includes('sdes')
            ? ['Let the gateway terminate DTLS and originate SDES toward the trunk.', 'rtpengine: rtpengine_offer("transport-protocol=RTP/SAVP ICE=remove DTLS=off") (SDES is offered by default when encryption is desired)', 'Asterisk PJSIP trunk endpoint: media_encryption=sdes']
            : o.keying === 'dtls'
              ? ['Terminate DTLS-SRTP on the gateway and forward plain RTP to the trunk.', FIX_RTPENGINE_AVP, 'Asterisk PJSIP trunk endpoint: media_encryption=no']
              : ['Align the SRTP keying on both legs, or translate it on a B2BUA.'],
        });
      }
    }

    // codecs
    if (peer.codecs) {
      const ov = voiceKeys(o);
      const common = ov.filter((c) => peer!.codecs!.includes(c));
      if (ov.length && !common.length) {
        const pm = peer.source === 'sdp' ? parseSdp(opts.peerSdp ?? ex.responseSdp ?? ex.answerSdp ?? '') : null;
        const pml = pm ? audioMedia(pm)?.line : undefined;
        add({
          severity: 'FAIL', code: 'NO_COMMON_CODEC',
          message: `Zero common audio codecs: offer has ${ov.join(', ')}, peer has ${peer.codecs.join(', ')} (telephone-event, CN and RED ignored).`,
          lines: [o.mediaLine, ...o.codecs.filter(isVoice).filter((c) => c.source === 'rtpmap').map((c) => c.line), ...(pml ? [pml] : [])],
          rfc: 'RFC 3264 section 6 / RFC 3551 Table 4 (0 PCMU, 8 PCMA, 9 G722, 18 G729)',
          fix: [
            'Offer G.711 alongside Opus from the browser leg, or transcode on the media gateway.',
            'rtpengine: rtpengine_offer("transport-protocol=RTP/AVP codec-transcode-PCMU codec-transcode-PCMA ...")',
            'FreeSWITCH: enable mod_opus and keep OPUS in the codec prefs, or transcode to PCMU/PCMA.',
            'Asterisk: add the codec to allow= on the endpoint, e.g. allow=opus, or transcode.',
          ],
        });
      }
    }

    // rtcp-mux-only
    if (o.rtcpMuxOnly && peer.rtcpMux === 'unsupported') {
      add({
        severity: 'FAIL', code: 'RTCP_MUX_ONLY_REJECTED',
        message: 'Offer requires multiplexed RTP/RTCP (a=rtcp-mux-only), peer needs separate RTCP (typically RTP port + 1) and does not accept rtcp-mux.',
        lines: [o.lines.rtcpMuxOnly!],
        rfc: 'RFC 8858 section 4.3 / RFC 5761',
        fix: ['Anchor media on the gateway so each leg gets its own RTCP behaviour.', 'rtpengine toward the trunk: rtcp-mux-demux (do not offer rtcp-mux to the other side, accept it back from the offerer)'],
      });
    } else if (o.rtcpMux && !o.rtcpMuxOnly && peer.rtcpMux === 'unsupported') {
      add({ severity: 'INFO', code: 'RTCP_MUX_OPTIONAL', message: 'Offer proposes a=rtcp-mux but not rtcp-mux-only; a peer without rtcp-mux can still answer with separate RTCP.', lines: [o.lines.rtcpMux ?? o.mediaLine], rfc: 'RFC 5761 / RFC 8858', fix: [] });
    }

    // ICE
    if (o.ice && peer.ice === 'unsupported') {
      add({
        severity: 'WARN', code: 'ICE_UNSUPPORTED_BY_PEER',
        message: 'Offer carries ICE (a=ice-ufrag / a=candidate); the peer does not support ICE. Strip or anchor ICE on the gateway.',
        lines: [o.lines.ice ?? o.mediaLine],
        rfc: 'RFC 8445 / RFC 8839',
        fix: ['rtpengine: ICE=remove toward the trunk (strips ICE attributes and anchors media).'],
      });
    } else if (!o.ice && peer.ice === 'required') {
      add({ severity: 'FAIL', code: 'ICE_REQUIRED_BY_PEER', message: 'Peer is a WebRTC endpoint that requires ICE, but the offer has no ICE credentials.', lines: [o.mediaLine], rfc: 'RFC 8445 / RFC 8839', fix: ['rtpengine toward the browser: transport-protocol=UDP/TLS/RTP/SAVPF ICE=force rtcp-mux-offer rtcp-mux-require SDES-off'] });
    }

    // DTLS setup roles
    if (o.keying === 'dtls' && peer.keying?.includes('dtls')) {
      const ps = peer.setup;
      if (peer.role === 'answerer' && ps === 'actpass') {
        add({ severity: 'FAIL', code: 'ANSWER_SETUP_ACTPASS', message: 'The answer uses a=setup:actpass; the answerer must choose active or passive.', lines: [o.lines.setup ?? o.mediaLine], rfc: 'RFC 5763 section 5', fix: ['Answer with a=setup:active or a=setup:passive.'] });
      } else if (o.setup && ps && o.setup === ps && (ps === 'active' || ps === 'passive')) {
        add({
          severity: 'FAIL', code: 'DTLS_SETUP_COLLISION',
          message: `DTLS role collision: both sides use a=setup:${ps}, so ${ps === 'active' ? 'both sides act as the DTLS client and neither takes the server role' : 'both sides wait as the DTLS server and neither sends the ClientHello'}.`,
          lines: [o.lines.setup ?? '', ''].filter(Boolean),
          rfc: 'RFC 5763 section 5 / RFC 4145',
          fix: ['The offerer must send a=setup:actpass and the answerer must pick the opposite role (active or passive).', 'Asterisk: dtls_setup=actpass on the WebRTC endpoint lets Asterisk choose.'],
        });
      }
    }
  } else if (!ex.response) {
    add({ severity: 'INFO', code: 'NO_PEER', message: 'No peer profile or peer SDP given; only offer-internal checks were run. Add --peer <profile> or a second SDP file.', lines: [], rfc: '', fix: [] });
  } else {
    add({ severity: 'INFO', code: 'NO_PEER', message: 'A 488 was found but no peer capability is known (no --peer and no SDP body in the 488); only offer-internal checks were run.', lines: [], rfc: 'RFC 3261 section 21.4.26', fix: [] });
  }

  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  let verdict: Report['verdict'] = findings.some((f) => f.severity === 'FAIL') ? 'FAIL' : findings.some((f) => f.severity === 'WARN') ? 'WARN' : 'PASS';
  const undiagnosed488 = !!ex.response && !peer && verdict === 'PASS';
  if (undiagnosed488) verdict = 'WARN';
  if (undiagnosed488) findings.push({ severity: 'WARN', code: 'UNDIAGNOSED_488', message: 'The trace contains a 488, but no peer capability was available to compare against, so the cause is not determined. Pass --peer <profile> or the peer SDP.', lines: [], rfc: '', fix: [] });
  if (verdict === 'PASS') {
    findings.push({ severity: 'OK', code: 'COMPATIBLE', message: peer ? `Offer is compatible with ${peer.name}: transport, keying and at least one voice codec match.` : 'No offer-internal problem found.', lines: [], rfc: '', fix: [] });
  }
  return { input: label, kind: ex.kind, offer: offerView(o), peer: peer ? peerView(peer) : null, response: ex.response, findings, verdict };
}

// An SDP that is an answer normally carries a=setup:active/passive for DTLS; treat
// any peer SDP as an answer unless it says actpass (then it is itself an offer).
function looksLikeAnswer(peerText: string, o: MediaSummary): boolean {
  const pm = audioMedia(parseSdp(peerText));
  if (!pm) return false;
  const ps = summarize(pm);
  if (ps.setup === 'actpass') return false;
  return ps.setup !== null || o.setup === 'actpass' || !ps.ice || true;
}
