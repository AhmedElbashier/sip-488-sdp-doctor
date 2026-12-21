INVITE sip:441632960123@trunk.example.invalid SIP/2.0
Via: SIP/2.0/WSS 9k2fa8bd01lm.invalid;branch=z9hG4bK7a1c2e;rport
Max-Forwards: 70
To: <sip:441632960123@trunk.example.invalid>
From: "Browser" <sip:alice@example.invalid>;tag=7f3a91
Call-ID: c3-opus-g711@gateway.example.invalid
CSeq: 1 INVITE
Contact: <sip:alice@9k2fa8bd01lm.invalid;transport=wss>
User-Agent: media-gateway
Allow: INVITE,ACK,CANCEL,BYE,OPTIONS
Content-Type: application/sdp
Content-Length: 225

v=0
o=gateway 2891 2891 IN IP4 203.0.113.10
s=-
c=IN IP4 203.0.113.10
t=0 0
m=audio 16420 RTP/AVP 111 126
a=rtpmap:111 opus/48000/2
a=fmtp:111 minptime=10;useinbandfec=1
a=rtpmap:126 telephone-event/8000
a=sendrecv
SIP/2.0 488 Not Acceptable Here
Via: SIP/2.0/WSS 9k2fa8bd01lm.invalid;branch=z9hG4bK7a1c2e;rport;received=198.51.100.23
To: <sip:441632960123@trunk.example.invalid>;tag=b4e2d0
From: "Browser" <sip:alice@example.invalid>;tag=7f3a91
Call-ID: c3-opus-g711@gateway.example.invalid
CSeq: 1 INVITE
Server: trunk-sbc
Warning: 305 trunk.example.invalid "Incompatible media format"
Content-Type: application/sdp
Content-Length: 164

v=0
o=trunk 1 1 IN IP4 203.0.113.50
s=-
c=IN IP4 203.0.113.50
t=0 0
m=audio 9000 RTP/AVP 0 8 18 101
a=rtpmap:18 G729/8000
a=rtpmap:101 telephone-event/8000
