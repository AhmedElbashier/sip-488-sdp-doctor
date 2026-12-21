# sip-488-sdp-doctor

Why does your WebRTC-to-SIP call fail with **488 Not Acceptable Here**? This zero-dependency TypeScript CLI parses a SIP INVITE + 488 (or an SDP offer vs a peer profile) and names the exact media profile, SRTP/DTLS, codec, rtcp-mux, or setup-role mismatch.

![Two paths for a browser WebRTC INVITE to a SIP trunk](docs/sdp-488-paths.png)

## Quick start

Requires Node.js 22.18+ (or 22 with TypeScript already built). No runtime dependencies.

```bash
npm ci
npm run build
node dist/cli.js samples/01-webrtc-to-pstn-trunk-488.sip --peer pstn-rtp
```

Exit codes: `0` PASS or WARN, `1` at least one FAIL finding, `64` usage error.

## Usage

```
sip-488-sdp-doctor <trace.sip | offer.sdp> [peer.sdp] [--peer <profile>] [--peer-sdp <file>] [--json] [--verbose] [--color|--no-color]
```

- A **SIP trace** with an INVITE carrying SDP, and optionally the `488 Not Acceptable Here` for the same Call-ID. `Warning` headers (RFC 3261 section 20.43) and `Reason` headers (RFC 3326) are read. If the 488 carries an SDP body with the peer's media capabilities (RFC 3261 section 21.4.26), it is used as the peer.
- A trace with a `200 OK` answer and no 488: the answer is used as the peer.
- **Two raw SDP files**: offer, then peer answer or capability. They can also be in one file separated by a line of `---` or `===`.
- `--peer <profile>`: `pstn-rtp`, `sdes-srtp`, `webrtc`, `freeswitch-default`, `asterisk-pjsip-ulaw`.
- `--peer-sdp <file>`: derive the peer capability from an SDP file.
- `--json`: full report, including every fix. `--verbose`: print every fix in the text report (by default the text report shows the primary fix per finding).

### Built-in peer profiles

| profile | transport | keying | voice codecs | notes |
|---|---|---|---|---|
| `pstn-rtp` | `RTP/AVP` | none | PCMU, PCMA | legacy trunk / PSTN gateway, no ICE, separate RTCP |
| `sdes-srtp` | `RTP/SAVP` | SDES `a=crypto` | PCMU, PCMA | no DTLS, no ICE |
| `webrtc` | `UDP/TLS/RTP/SAVPF` | DTLS `a=fingerprint` | Opus, PCMU, PCMA | ICE required, rtcp-mux |
| `freeswitch-default` | `RTP/AVP` | none | Opus, G722, PCMU, PCMA | vanilla `global_codec_prefs=OPUS,G722,PCMU,PCMA,H264,VP8` |
| `asterisk-pjsip-ulaw` | `RTP/AVP` | none | PCMU | `disallow=all` / `allow=ulaw`, default `media_encryption=no`, `ice_support=no` |

These are capability models for comparison, not a probe of a running server.

## What it checks

| code | severity | meaning | reference |
|---|---|---|---|
| `TRANSPORT_PROFILE_MISMATCH` | FAIL | offer `m=` protocol (e.g. `UDP/TLS/RTP/SAVPF`) is not one the peer accepts (e.g. `RTP/AVP`, `RTP/SAVP`) | RFC 4566, RFC 5764, RFC 3711, RFC 3264 |
| `KEYING_MISMATCH` | FAIL | DTLS `a=fingerprint` vs SDES `a=crypto` vs plain RTP | RFC 8122, RFC 5763, RFC 4568 |
| `DTLS_NO_FINGERPRINT` | FAIL | `UDP/TLS/RTP/...` declared without `a=fingerprint` | RFC 5763 section 5, RFC 8122 |
| `SAVP_NO_KEY` | FAIL | `RTP/SAVP` without `a=crypto` or `a=fingerprint` | RFC 4568, RFC 3711 |
| `NO_COMMON_CODEC` | FAIL | no shared voice codec; `telephone-event`, `CN`, `RED` ignored; static payload types resolved from RFC 3551 Table 4 (0 PCMU, 8 PCMA, 9 G722, 13 CN, 18 G729) | RFC 3264 section 6, RFC 3551 |
| `RTCP_MUX_ONLY_REJECTED` | FAIL | offer requires `a=rtcp-mux-only`, peer needs separate RTCP | RFC 8858 section 4.3, RFC 5761 |
| `DTLS_SETUP_COLLISION` | FAIL | offer and answer both `a=setup:active` or both `passive` | RFC 5763 section 5, RFC 4145 |
| `ANSWER_SETUP_ACTPASS` | FAIL | answer uses `a=setup:actpass` | RFC 5763 section 5 |
| `OFFER_SETUP_NOT_ACTPASS` | FAIL/WARN | initial DTLS offer missing `a=setup`, or not `actpass` | RFC 5763 section 5 |
| `ICE_REQUIRED_BY_PEER` | FAIL | WebRTC peer requires ICE, offer has none | RFC 8445, RFC 8839 |
| `ICE_UNSUPPORTED_BY_PEER` | WARN | offer has ICE, peer does not support it | RFC 8445, RFC 8839 |
| `ZERO_PORT`, `DIRECTION` | WARN | `m=audio 0`, or `a=sendonly` / `a=recvonly` / `a=inactive` | RFC 3264 |
| `WARNING_nnn`, `REASON`, `BARE_488` | INFO | what the 488 itself says (warn-codes 300-307, 330, 331, 370, 399) | RFC 3261 section 20.43, RFC 3326 |

## Example

![Terminal output for sample 01](docs/terminal-output.png)

```text
$ node dist/cli.js samples/01-webrtc-to-pstn-trunk-488.sip --peer pstn-rtp
```

Full text output of all samples: [docs/demo-output.txt](docs/demo-output.txt). Test run: [docs/test-output.txt](docs/test-output.txt).

## Samples

All samples use RFC 5737 documentation addresses (198.51.100.0/24, 203.0.113.0/24) and `example.invalid` domains.

| file | scenario | expected |
|---|---|---|
| `samples/01-webrtc-to-pstn-trunk-488.sip` + `--peer pstn-rtp` | `UDP/TLS/RTP/SAVPF` + Opus + DTLS + `a=rtcp-mux-only`, 488 with `Warning: 302` | FAIL |
| `samples/02-dtls-vs-sdes-trunk-488.sip` + `--peer sdes-srtp` | DTLS `a=fingerprint` vs SDES `a=crypto`, 488 with `Warning: 306` | FAIL |
| `samples/03-codec-mismatch-opus-vs-g711.sip` | `RTP/AVP` on both sides, Opus-only offer, 488 body lists 0/8/18 | FAIL |
| `samples/04-dtls-setup-collision.sip` + `samples/04-peer-answer-active.sdp` | offer `a=setup:active`, answer `a=setup:active` | FAIL |
| `samples/05-healthy-translated-offer.sip` + `--peer pstn-rtp` | offer after rtpengine translation, trunk answers 200 OK | PASS |

## Fix snippets used in the report

Checked against the rtpengine NG control protocol docs, the Kamailio rtpengine module docs, `configs/samples/pjsip.conf.sample` (Asterisk) and the FreeSWITCH vanilla config:

```
# Kamailio + rtpengine, WebRTC leg -> plain RTP trunk
rtpengine_offer("transport-protocol=RTP/AVP replace-origin replace-session-connection ICE=remove DTLS=off rtcp-mux-demux")

# rtpengine, toward an SDES trunk
rtpengine_offer("transport-protocol=RTP/SAVP ICE=remove DTLS=off")

# rtpengine, add G.711 by transcoding
rtpengine_offer("transport-protocol=RTP/AVP codec-transcode-PCMU codec-transcode-PCMA")
```

```ini
; Asterisk PJSIP: browser-facing endpoint
webrtc=yes            ; also enables rtcp_mux, use_avpf, ice_support; defaults media_encryption=dtls, dtls_setup=actpass

; Asterisk PJSIP: plain trunk endpoint
media_encryption=no
use_avpf=no
ice_support=no
```

## Development

```bash
npm run typecheck
npm test        # builds, then runs node:test
```

## License

MIT (c) 2026 Ahmed Elbashier
