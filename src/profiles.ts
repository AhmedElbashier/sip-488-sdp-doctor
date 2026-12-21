// Built-in peer capability profiles. They describe what the far side is willing to
// accept; --peer-sdp <file> derives the same shape from a real SDP instead.

export interface PeerProfile {
  name: string;
  source: 'builtin' | 'sdp' | 'inferred';
  description: string;
  transports: string[] | null;      // accepted media transport profiles, null = unknown
  keying: ('dtls' | 'sdes' | 'none')[] | null;
  codecs: string[] | null;          // voice codecs as NAME/CLOCK, null = unknown
  rtcpMux: 'supported' | 'unsupported' | 'unknown';
  ice: 'required' | 'supported' | 'unsupported' | 'unknown';
  setup: string | null;             // a=setup value the peer itself puts in SDP, if known
  role: 'answerer' | 'offerer' | 'capability';
}

export const PROFILES: Record<string, PeerProfile> = {
  'pstn-rtp': {
    name: 'pstn-rtp',
    source: 'builtin',
    description: 'legacy SIP trunk / PSTN gateway: plain RTP/AVP, G.711 PCMU/PCMA, no SRTP, no ICE, separate RTCP',
    transports: ['RTP/AVP'],
    keying: ['none'],
    codecs: ['PCMU/8000', 'PCMA/8000'],
    rtcpMux: 'unsupported',
    ice: 'unsupported',
    setup: null,
    role: 'capability',
  },
  'sdes-srtp': {
    name: 'sdes-srtp',
    source: 'builtin',
    description: 'SIP peer that wants SDES-SRTP (RFC 4568): RTP/SAVP with a=crypto, G.711, no DTLS, no ICE',
    transports: ['RTP/SAVP'],
    keying: ['sdes'],
    codecs: ['PCMU/8000', 'PCMA/8000'],
    rtcpMux: 'unknown',
    ice: 'unsupported',
    setup: null,
    role: 'capability',
  },
  'webrtc': {
    name: 'webrtc',
    source: 'builtin',
    description: 'browser / WebRTC peer: UDP/TLS/RTP/SAVPF, DTLS-SRTP a=fingerprint, ICE, rtcp-mux, Opus + G.711',
    transports: ['UDP/TLS/RTP/SAVPF'],
    keying: ['dtls'],
    codecs: ['OPUS/48000', 'PCMU/8000', 'PCMA/8000'],
    rtcpMux: 'supported',
    ice: 'required',
    setup: null,
    role: 'capability',
  },
  'freeswitch-default': {
    name: 'freeswitch-default',
    source: 'builtin',
    description: 'FreeSWITCH vanilla SIP profile: plain RTP/AVP, global_codec_prefs OPUS,G722,PCMU,PCMA (conf/vanilla/vars.xml), no ICE unless enabled',
    transports: ['RTP/AVP'],
    keying: ['none'],
    codecs: ['OPUS/48000', 'G722/8000', 'PCMU/8000', 'PCMA/8000'],
    rtcpMux: 'unknown',
    ice: 'unknown',
    setup: null,
    role: 'capability',
  },
  'asterisk-pjsip-ulaw': {
    name: 'asterisk-pjsip-ulaw',
    source: 'builtin',
    description: 'Asterisk PJSIP endpoint with disallow=all / allow=ulaw and default media_encryption=no, ice_support=no, webrtc=no',
    transports: ['RTP/AVP'],
    keying: ['none'],
    codecs: ['PCMU/8000'],
    rtcpMux: 'unknown',
    ice: 'unsupported',
    setup: null,
    role: 'capability',
  },
};
