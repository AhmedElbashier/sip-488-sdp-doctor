INVITE sip:441632960123@trunk.example.invalid SIP/2.0
Via: SIP/2.0/WSS 9k2fa8bd01lm.invalid;branch=z9hG4bK7a1c2e;rport
Max-Forwards: 70
To: <sip:441632960123@trunk.example.invalid>
From: "Browser" <sip:alice@example.invalid>;tag=7f3a91
Call-ID: c1-webrtc-pstn@9k2fa8bd01lm.invalid
CSeq: 1 INVITE
Contact: <sip:alice@9k2fa8bd01lm.invalid;transport=wss>
User-Agent: browser-softphone/1.0
Allow: INVITE,ACK,CANCEL,BYE,OPTIONS
Content-Type: application/sdp
Content-Length: 709

v=0
o=- 4611731400430051336 2 IN IP4 127.0.0.1
s=-
t=0 0
a=group:BUNDLE 0
a=msid-semantic: WMS 3f1c
m=audio 54312 UDP/TLS/RTP/SAVPF 111 63 126
c=IN IP4 198.51.100.23
a=rtcp:9 IN IP4 0.0.0.0
a=candidate:1 1 udp 2113937151 198.51.100.23 54312 typ host generation 0
a=ice-ufrag:kx9T
a=ice-pwd:Qv2m8s0pLd4rZt7yHn1bXc3w
a=ice-options:trickle
a=fingerprint:sha-256 7B:8C:2F:31:0A:9D:44:E1:5C:6B:77:20:3E:91:AF:08:D4:52:C7:19:6E:B0:3A:F5:88:41:2D:C3:9A:17:E6:50
a=setup:actpass
a=mid:0
a=sendrecv
a=rtcp-mux
a=rtcp-mux-only
a=rtpmap:111 opus/48000/2
a=rtcp-fb:111 transport-cc
a=fmtp:111 minptime=10;useinbandfec=1
a=rtpmap:63 red/48000/2
a=fmtp:63 111/111
a=rtpmap:126 telephone-event/8000
SIP/2.0 488 Not Acceptable Here
Via: SIP/2.0/WSS 9k2fa8bd01lm.invalid;branch=z9hG4bK7a1c2e;rport;received=198.51.100.23
To: <sip:441632960123@trunk.example.invalid>;tag=b4e2d0
From: "Browser" <sip:alice@example.invalid>;tag=7f3a91
Call-ID: c1-webrtc-pstn@9k2fa8bd01lm.invalid
CSeq: 1 INVITE
Server: trunk-sbc
Warning: 302 trunk.example.invalid "Incompatible transport protocol"
Content-Length: 0

