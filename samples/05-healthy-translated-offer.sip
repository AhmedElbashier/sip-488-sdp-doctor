INVITE sip:441632960123@trunk.example.invalid SIP/2.0
Via: SIP/2.0/WSS 9k2fa8bd01lm.invalid;branch=z9hG4bK7a1c2e;rport
Max-Forwards: 70
To: <sip:441632960123@trunk.example.invalid>
From: "Browser" <sip:alice@example.invalid>;tag=7f3a91
Call-ID: c5-translated@gateway.example.invalid
CSeq: 1 INVITE
Contact: <sip:alice@9k2fa8bd01lm.invalid;transport=wss>
User-Agent: kamailio
Allow: INVITE,ACK,CANCEL,BYE,OPTIONS
Content-Type: application/sdp
Content-Length: 175

v=0
o=rtpengine 2891 2892 IN IP4 203.0.113.10
s=-
c=IN IP4 203.0.113.10
t=0 0
m=audio 30000 RTP/AVP 0 8 101
a=rtpmap:101 telephone-event/8000
a=sendrecv
a=rtcp:30001
SIP/2.0 200 OK
Via: SIP/2.0/WSS 9k2fa8bd01lm.invalid;branch=z9hG4bK7a1c2e;rport;received=198.51.100.23
To: <sip:441632960123@trunk.example.invalid>;tag=b4e2d0
From: "Browser" <sip:alice@example.invalid>;tag=7f3a91
Call-ID: c5-translated@gateway.example.invalid
CSeq: 1 INVITE
Server: trunk-sbc
Contact: <sip:441632960123@203.0.113.50>
Content-Type: application/sdp
Content-Length: 148

v=0
o=trunk 7 7 IN IP4 203.0.113.50
s=-
c=IN IP4 203.0.113.50
t=0 0
m=audio 9100 RTP/AVP 0 101
a=rtpmap:101 telephone-event/8000
a=sendrecv
