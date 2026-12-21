"""Two paths for a browser WebRTC INVITE to a SIP trunk. usage: python3 scripts/render_diagram.py docs/sdp-488-paths.png
Illustration of samples 01 (top) and 05 (bottom), not a measurement."""
import sys
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]
S = 2
W, H = 1200 * S, 675 * S
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
M = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
MB = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
def fnt(p, s): return ImageFont.truetype(p, s * S)

BG = (248, 250, 252); INK = (15, 23, 42); MUTED = (71, 85, 105)
RED = (200, 30, 45); REDBG = (254, 236, 238); REDBOX = (255, 255, 255)
GREEN = (21, 128, 61); GREENBG = (232, 247, 238)
BLUE = (29, 78, 216); SLATE = (51, 65, 85)

img = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(img)
def text(x, y, s, f, fill, anchor='la'): d.text((x * S, y * S), s, font=f, fill=fill, anchor=anchor)
def rbox(x, y, w, h, fill, outline, lw=2, r=12):
    d.rounded_rectangle([x * S, y * S, (x + w) * S, (y + h) * S], radius=r * S, fill=fill, outline=outline, width=lw * S)
def arrow(x0, y0, x1, y1, color, lw=4):
    d.line([x0 * S, y0 * S, x1 * S, y1 * S], fill=color, width=lw * S)
    import math
    a = math.atan2(y1 - y0, x1 - x0); L = 13
    p = [(x1, y1), (x1 - L * math.cos(a - 0.45), y1 - L * math.sin(a - 0.45)), (x1 - L * math.cos(a + 0.45), y1 - L * math.sin(a + 0.45))]
    d.polygon([(px * S, py * S) for px, py in p], fill=color)

text(600, 22, 'Same browser INVITE, two paths to the SIP trunk', fnt(FB, 30), INK, 'ma')
text(600, 62, 'The m= line and the keying attributes decide whether the trunk answers 488 or 200 OK', fnt(F, 18), MUTED, 'ma')

def lane(top, color, bg, title, badge):
    rbox(20, top, 1160, 285, bg, color, 3, 16)
    text(40, top + 14, title, fnt(FB, 21), color)
    text(1160, top + 16, badge, fnt(FB, 19), color, 'ra')

# ---------- top: red ----------
T = 98
lane(T, RED, REDBG, 'Direct: browser WebRTC offer sent straight to the trunk', 'SIP/2.0 488 Not Acceptable Here')
by = T + 58; bh = 200
rbox(40, by, 330, bh, REDBOX, SLATE, 2)
text(205, by + 12, 'Browser WebRTC (offer)', fnt(FB, 18), INK, 'ma')
for i, l in enumerate(['m=audio 54312 UDP/TLS/RTP/SAVPF 111', 'a=rtpmap:111 opus/48000/2', 'a=fingerprint:sha-256 ...', 'a=setup:actpass', 'a=rtcp-mux-only', 'a=ice-ufrag:...']):
    text(56, by + 44 + i * 25, l, fnt(MB if i in (0, 2, 4) else M, 15), RED if i in (0, 2, 4) else SLATE)

rbox(800, by, 360, bh, REDBOX, SLATE, 2)
text(980, by + 12, 'SIP Trunk / Legacy PBX', fnt(FB, 18), INK, 'ma')
text(980, by + 36, 'expects:', fnt(F, 15), MUTED, 'ma')
for i, l in enumerate(['m=audio ... RTP/AVP 0 8', '0 PCMU / 8 PCMA (G.711)', 'no DTLS, no a=fingerprint', 'separate RTCP on port+1', 'no ICE']):
    text(818, by + 62 + i * 25, l, fnt(MB if i < 3 else M, 15), RED if i < 3 else SLATE)

arrow(375, by + 70, 795, by + 70, RED)
text(585, by + 44, 'INVITE + SDP (unchanged)', fnt(FB, 16), RED, 'ma')
arrow(795, by + 140, 375, by + 140, RED)
text(585, by + 150, 'SIP/2.0 488 Not Acceptable Here', fnt(MB, 17), RED, 'ma')
text(585, by + 176, 'Warning: 302 ... "Incompatible transport protocol"', fnt(M, 13), RED, 'ma')

# ---------- bottom: green ----------
B = 398
lane(B, GREEN, GREENBG, 'Translated: a media gateway / B2BUA rewrites the offer before the trunk', 'SIP/2.0 200 OK')
by = B + 58
rbox(40, by, 250, bh, 'white', SLATE, 2)
text(165, by + 12, 'Browser WebRTC', fnt(FB, 18), INK, 'ma')
for i, l in enumerate(['UDP/TLS/RTP/SAVPF', 'opus/48000/2', 'a=fingerprint (DTLS)', 'ICE + rtcp-mux']):
    text(56, by + 48 + i * 26, l, fnt(M, 15), SLATE)

rbox(360, by, 380, bh, 'white', BLUE, 3)
text(550, by + 12, 'Kamailio + rtpengine / B2BUA', fnt(FB, 18), BLUE, 'ma')
for i, l in enumerate(['SAVPF -> RTP/AVP', 'terminate DTLS + ICE', 'anchor RTCP (rtcp-mux-demux)', 'offer / transcode PCMU, PCMA']):
    text(376, by + 48 + i * 26, l, fnt(MB, 15), BLUE)
text(550, by + 160, 'rtpengine_offer("transport-protocol=RTP/AVP', fnt(M, 12), SLATE, 'ma')
text(550, by + 176, 'ICE=remove DTLS=off rtcp-mux-demux ...")', fnt(M, 12), SLATE, 'ma')

rbox(810, by, 350, bh, 'white', SLATE, 2)
text(985, by + 12, 'SIP Trunk', fnt(FB, 18), INK, 'ma')
for i, l in enumerate(['m=audio 30000 RTP/AVP 0 8 101', 'PCMU / PCMA', 'plain RTP, separate RTCP', 'no ICE, no DTLS']):
    text(826, by + 48 + i * 26, l, fnt(MB if i == 0 else M, 15), GREEN if i < 2 else SLATE)

arrow(294, by + 60, 356, by + 60, GREEN)
arrow(744, by + 60, 806, by + 60, GREEN)
arrow(806, by + 140, 744, by + 140, GREEN)
text(775, by + 150, '200 OK', fnt(MB, 15), GREEN, 'ma')
arrow(356, by + 140, 294, by + 140, GREEN)

text(600, 694 - 14, 'Samples 01 and 05 from sip-488-sdp-doctor. RFC 5737 documentation addresses. Illustration, not a measurement.', fnt(F, 13), MUTED, 'ma')
img = img.resize((1200, 675), Image.LANCZOS)
img.save(out, optimize=True)
print(out, img.size)
