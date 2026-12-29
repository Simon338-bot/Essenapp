import math, json
def scallop_ring(cx, cy, rx, ry, n, depth):
    pts=[]
    for i in range(n):
        a0=2*math.pi*i/n; a1=2*math.pi*(i+1)/n; am=(a0+a1)/2
        p0=(cx+rx*math.cos(a0), cy+ry*math.sin(a0)); p1=(cx+rx*math.cos(a1), cy+ry*math.sin(a1))
        pm=(cx+(rx+depth)*math.cos(am), cy+(ry+depth*ry/rx)*math.sin(am))
        if i==0: pts.append(f"M{p0[0]:.1f} {p0[1]:.1f}")
        pts.append(f"Q{pm[0]:.1f} {pm[1]:.1f} {p1[0]:.1f} {p1[1]:.1f}")
    return ''.join(pts)+'Z'
def fan(cx, cy, r, a0, a1, n):
    s=''; pts=[]
    for i in range(n+1):
        a=math.radians(a0+(a1-a0)*i/n); pts.append((cx+r*math.cos(a), cy+r*math.sin(a)))
        s+=f'<path d="M{cx} {cy} L{pts[-1][0]:.1f} {pts[-1][1]:.1f}"/>'
    d=f"M{pts[0][0]:.1f} {pts[0][1]:.1f}"
    for i in range(1,len(pts)):
        a=math.radians(a0+(a1-a0)*(i-.5)/n); m=(cx+(r+14)*math.cos(a), cy+(r+14)*math.sin(a))
        d+=f"Q{m[0]:.1f} {m[1]:.1f} {pts[i][0]:.1f} {pts[i][1]:.1f}"
    a=math.radians(a0); b=math.radians(a1); r2=r*.35
    s+=f'<path d="{d}"/><path d="M{cx+r2*math.cos(a):.1f} {cy+r2*math.sin(a):.1f} A{r2} {r2} 0 0 1 {cx+r2*math.cos(b):.1f} {cy+r2*math.sin(b):.1f}"/><circle cx="{cx}" cy="{cy}" r="6"/>'
    return s
def curls(cx, cy, rx, ry, n, r, a0=180, a1=360):
    s=''
    for i in range(n):
        a=math.radians(a0+(a1-a0)*i/(n-1)); s+=f'<circle cx="{cx+rx*math.cos(a):.1f}" cy="{cy+ry*math.sin(a):.1f}" r="{r}"/>'
    return s
def beads(cx, cy, rx, ry, n, r):
    s=''
    for i in range(n):
        a=math.radians(10+160*i/(n-1)); s+=f'<circle cx="{cx+rx*math.cos(a):.1f}" cy="{cy+ry*math.sin(a):.1f}" r="{r}"/>'
    return s
P=lambda d: f'<path d="{d}"/>'
C=lambda x,y,r: f'<circle cx="{x}" cy="{y}" r="{r}"/>'
hook = P("M188 52 q0 -14 12 -14 q12 0 12 11 q0 8 -12 13 v10")
dress = P("M178 82 L172 104 L182 150 L145 250 Q200 262 255 250 L218 150 L228 104 L222 82")+P("M178 82 Q200 104 222 82")+P("M182 150 Q200 158 218 150")+P("M193 160 L178 248 M207 160 L222 248")
sleeves = lambda y0,y1: P(f"M135 {y0} L108 {y1} L130 {y1+6} L144 {y0+40}")+P(f"M265 {y0} L292 {y1} L270 {y1+6} L256 {y0+40}")
jacket = P("M172 62 L132 78 L120 238 H280 L268 78 L228 62")+sleeves(78,205)+P("M172 62 L186 112 L176 120 L200 162 L224 120 L214 112 L228 62")+P("M200 162 V238")+C(208,182,4)+C(208,208,4)+P("M140 196 h32 M228 196 h32 M230 120 h22")
tie = P("M200 100 l-9 10 l9 62 l9 -62 z")+P("M193 100 h14")
shirt = P("M168 62 L128 78 L108 190 L130 195 L145 120 L148 240 H252 L255 120 L270 195 L292 190 L272 78 L232 62")+P("M168 62 L178 92 L200 72 L222 92 L232 62")+P("M200 72 V240")+''.join(C(208,y,3) for y in (104,134,164,194,224))+P("M218 112 h24 v26 h-24 z")
sweater = P("M165 65 L122 85 L102 200 L127 206 L144 120 L146 232 H254 L256 120 L273 206 L298 200 L278 85 L235 65 Q200 88 165 65")+P("M146 214 H254 M104 186 L129 192 M296 186 L271 192")+''.join(P(f"M{x} 216 v14") for x in range(156,254,12))+P("M158 122 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12")+P("M158 152 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12")
D = {
 'Damen': hook+dress+P("M182 150 q-14 18 -6 26 M218 150 q14 18 6 26"),
 'Herren': hook+P("M140 78 L200 64 L260 78")+jacket+tie,
 'Kinder': P("M162 120 H238 L248 240 H210 L200 196 L190 240 H152 Z")+P("M174 120 V82 H226 V120")+P("M174 82 L160 50 M226 82 L240 50")+C(180,90,4)+C(220,90,4)+P("M188 94 h24 v16 h-24 z")+P("M300 70 l6 14 l15 2 l-11 10 l3 15 l-13 -8 l-13 8 l3 -15 l-11 -10 l15 -2 z"),
 'Non-binär': hook+P("M170 72 L138 88 L146 136 L158 130 L160 162 L150 252 H192 L200 178 L208 252 H250 L240 162 L242 130 L254 136 L262 88 L230 72 Q200 96 170 72")+P("M160 162 H240")+P("M300 80 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z M100 120 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z M110 210 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"),
 'Allgemein & Unisex': P("M86 70 H314 M100 70 L90 255 M300 70 L310 255 M72 255 H120 M280 255 H328")+''.join(P(f"M{x} 70 q-8 -10 0 -16 M{x} 70 v8") for x in (140,200,260))+P("M140 78 L118 90 L114 160 L124 160 L126 120 L126 200 H154 L154 120 L156 160 L166 160 L162 90 Z")+P("M200 78 L190 98 L196 128 L176 210 H224 L204 128 L210 98 Z")+P("M260 78 L240 88 L234 230 H286 L280 88 Z M260 78 V230"),
 'Kostümteile': P(scallop_ring(200,150,95,45,22,16))+P(scallop_ring(200,150,62,28,18,10))+P("M200 150 m-38 0 a38 16 0 1 0 76 0 a38 16 0 1 0 -76 0"),
 'Perücken': P("M168 84 Q168 42 200 42 Q232 42 232 84 Q232 126 200 132 Q168 126 168 84")+P("M188 132 v18 h24 v-18 M172 150 h56 v10 h-56 z M200 160 V250 M168 250 h64")+P("M166 80 Q160 36 200 30 Q240 36 234 80 Q248 140 252 205 Q236 196 230 150 M166 80 Q152 140 148 205 Q164 196 170 150")+P("M172 72 Q200 46 228 72 M186 50 Q192 70 176 82 M212 48 Q216 68 230 78"),
 'Hüte': P("M108 212 Q200 250 292 212 Q282 196 252 198")+P("M148 198 Q118 196 108 212")+P("M150 205 L156 72 Q200 60 244 72 L250 205")+P("M156 72 Q200 86 244 72")+P("M152 172 Q200 186 248 172 M151 190 Q200 204 249 190"),
 'Schuhe': P("M60 232 L64 176 Q104 172 128 160 Q164 150 192 178 Q232 190 240 214 L240 232 Z M58 232 H242 v10 H58 z M134 162 l12 12 M144 158 l12 12 M154 156 l10 12")+P("M170 202 L174 146 Q214 142 238 130 Q274 120 302 148 Q342 160 350 184 L350 202 Z")+P("M168 202 H352 v10 H168 z M244 132 l12 12 M254 128 l12 12 M264 126 l10 12"),
 'Accessoires': C(150,110,30)+C(250,110,30)+P("M180 106 Q200 96 220 106 M120 106 L94 96 M280 106 L306 96")+beads(200,150,85,90,15,7)+P("M200 240 l-10 14 l10 14 l10 -14 z"),
 'Kleider': P("M182 68 Q200 78 218 68 L222 128 L214 138 Q280 200 296 248 Q200 268 104 248 Q120 200 186 138 L178 128 Z")+P("M178 128 Q200 136 222 128")+P("M120 222 Q200 240 280 222 M146 186 Q200 200 254 186")+P("M182 68 L176 54 M218 68 L224 54"),
 'Röcke': P("M160 76 h80 v16 h-80 z")+P("M160 92 L124 232 Q200 248 276 232 L240 92")+P("M180 92 L164 238 M200 92 V242 M220 92 L236 238"),
 'Blusen & Oberteile': P("M170 70 L135 85 L115 160 L138 166 L150 115 L152 235 H248 L250 115 L262 166 L285 160 L265 85 L230 70")+P("M170 70 Q200 96 230 70")+P("M200 90 l-18 -11 v22 z M200 90 l18 -11 v22 z M200 90 l-9 32 M200 90 l9 32")+C(200,150,3)+C(200,180,3)+C(200,210,3),
 'Pullover & Strick': sweater,
 'Jacken & Mäntel': P("M175 55 L135 72 L120 255 H280 L265 72 L225 55")+sleeves(72,200)+P("M175 55 L200 120 L225 55 M200 120 V255 M128 168 H272")+C(212,142,4)+C(212,196,4)+C(212,226,4),
 'Hemden': shirt,
 'Hosen': P("M150 50 H250 L262 252 H215 L200 112 L185 252 H138 Z")+P("M150 66 H250 M200 66 V108 M166 50 v16 M234 50 v16 M162 122 L158 246 M238 122 L242 246"),
 'Pullunder & Westen': P("M165 60 L140 75 Q146 110 136 122 L140 236 H260 L264 122 Q254 110 260 75 L235 60 L200 140 Z")+P("M140 220 H260")+''.join(P(f"M{x} 222 v12") for x in range(150,260,12))+P("M176 158 l16 22 l-16 22 l-16 -22 z M224 158 l16 22 l-16 22 l-16 -22 z M200 180 l16 22 l-16 22 l-16 -22 z"),
 'Sakkos & Jacketts': jacket,
 'Fräcke': P("M172 58 L130 75 L126 150 L170 160 L200 166 L230 160 L274 150 L270 75 L228 58")+sleeves(75,205)+P("M140 152 L150 264 L190 256 L196 166 M260 152 L250 264 L210 256 L204 166")+P("M172 58 L186 110 L200 150 L214 110 L228 58")+P("M200 98 l-15 -9 v18 z M200 98 l15 -9 v18 z"),
 'T-Shirts': P("M165 70 L115 95 L132 135 L152 125 L152 235 H248 L248 125 L268 135 L285 95 L235 70 Q200 96 165 70")+P("M165 70 Q200 86 235 70"),
 'Jacken': P("M170 66 L130 80 L110 206 L132 211 L148 126 L150 232 H250 L252 126 L268 211 L290 206 L270 80 L230 66")+P("M170 66 Q172 34 200 34 Q228 34 230 66 Q200 86 170 66")+P("M200 80 V232 M150 218 H250 M158 176 l14 26 M242 176 l-14 26")+''.join(P(f"M196 {y} h8") for y in range(92,226,10)),
 'Historisch': P("M182 70 Q200 80 218 70 L222 130 L214 140 Q288 200 300 246 Q200 266 100 246 Q112 200 186 140 L178 130 Z")+P("M182 74 q-28 -4 -28 20 q12 14 30 2 M218 74 q28 -4 28 20 q-12 14 -30 2")+P("M178 64 q5 -9 10 0 q5 -9 10 0 q5 -9 10 0 q5 -9 10 0 q5 -9 10 0")+P("M116 226 Q200 244 284 226 M142 194 Q200 210 258 194")+P("M200 140 l-6 10 l6 10 l6 -10 z"),
 'Kostümunterbau': P("M170 60 Q200 50 230 60 Q246 90 232 120 Q228 140 240 166 Q200 182 160 166 Q172 140 168 120 Q154 90 170 60 Z")+P("M190 56 v-12 h20 v12 M200 60 V172 M200 176 V240 M200 240 L164 264 M200 240 L236 264 M200 240 V266"),
 'Kragen & Rüschen': P("M200 86 Q148 86 124 120 Q134 166 196 152 Z M200 86 Q252 86 276 120 Q266 166 204 152 Z")+''.join(C(130+i*8,128+i*3.2,3) for i in range(9))+''.join(C(270-i*8,128+i*3.2,3) for i in range(9))+P("M188 96 Q200 108 212 96"),
 'Korsetts & Mieder': P("M150 70 Q166 150 140 232 H260 Q234 150 250 70 Q200 88 150 70")+P("M200 82 V226 M172 82 Q182 150 166 228 M228 82 Q218 150 234 228")+''.join(P(f"M192 {y} l16 12 M208 {y} l-16 12") for y in range(94,220,22)),
 'Mit Ansatz': P("M170 92 Q170 50 200 50 Q230 50 230 92 Q230 134 200 140 Q170 134 170 92")+P("M188 140 v16 h24 v-16 M172 156 h56 v10 h-56 z M200 166 V250 M168 250 h64")+P("M164 96 Q156 40 200 30 Q244 40 236 96 M176 84 Q200 66 224 84")+'<path d="M178 80 Q200 64 222 80" stroke-dasharray="4 7"/>'+P("M175 70 Q195 40 230 50 M168 78 Q180 46 210 36"),
 'Ohne Ansatz': P("M170 92 Q170 50 200 50 Q230 50 230 92 Q230 134 200 140 Q170 134 170 92")+P("M188 140 v16 h24 v-16 M172 156 h56 v10 h-56 z M200 166 V250 M168 250 h64")+curls(200,92,46,58,13,13,160,380),
 'Bärte & Haarteile': P("M200 122 Q180 106 158 118 Q148 128 136 120 Q146 142 174 134 Q192 130 200 126 Q208 130 226 134 Q254 142 264 120 Q252 128 242 118 Q220 106 200 122")+P("M146 130 Q144 212 200 244 Q256 212 254 130")+P("M170 160 q4 30 18 50 M200 150 v70 M230 160 q-4 30 -18 50 M156 150 q2 30 20 60 M244 150 q-2 30 -20 60"),
 'Klassische Hüte': P("M140 192 Q140 92 200 90 Q260 92 260 192")+P("M104 198 Q200 234 296 198 Q286 184 262 188 Q200 208 138 188 Q114 184 104 198")+P("M142 168 Q200 184 258 168"),
 'Wilde Hüte': P("M88 202 Q200 244 312 202 Q302 186 272 188 M128 188 Q98 186 88 202")+P("M150 194 Q150 130 200 128 Q250 130 250 194")+P("M236 142 Q262 66 332 48 Q306 92 286 122 Q268 142 236 142")+''.join(P(f"M{250+i*9} {130-i*9} l{10+i} {4-i*2}") for i in range(7))+C(168,168,12)+C(150,160,9)+C(186,160,9)+C(168,150,9),
 'Mützen & Kappen': P("M132 200 Q126 112 200 106 Q274 112 268 200 Z")+P("M126 200 h148 v30 h-148 z")+''.join(P(f"M{x} 204 v22") for x in range(138,270,12))+C(200,88,20)+P("M188 80 l24 16 M186 92 l26 -10 M200 70 v34"),
 'Kronen & Kopfschmuck': P("M122 212 L110 100 L156 152 L200 80 L244 152 L290 100 L278 212 Z")+P("M120 192 H280")+C(110,92,8)+C(200,72,8)+C(290,92,8)+C(160,204,5)+C(200,204,6)+C(240,204,5),
 'Masken': P("M100 128 Q150 98 200 124 Q250 98 300 128 Q296 180 250 186 Q220 186 200 160 Q180 186 150 186 Q104 180 100 128 Z")+P("M130 146 Q150 130 174 148 Q150 162 130 146 Z M270 146 Q250 130 226 148 Q250 162 270 146 Z")+P("M290 178 L330 262")+P("M110 120 q-10 -30 20 -40 M290 120 q10 -30 -20 -40 M200 120 q-6 -18 4 -26"),
 'Damenschuhe': P("M112 130 Q122 160 120 192 Q172 196 214 238 L300 240 Q320 232 304 214 Q262 196 226 192 Q186 176 150 136 Q130 140 112 130 Z")+P("M120 192 L128 254 H140 L138 200")+P("M210 240 H302"),
 'Herrenschuhe': P("M88 232 L92 172 Q136 166 166 152 Q212 140 248 174 Q300 188 312 214 L312 232 Z")+P("M86 232 H314 v12 H86 z")+P("M172 156 l14 14 M182 150 l14 14 M192 148 l12 14 M200 146 l10 12")+P("M248 174 Q228 200 200 200"),
 'Kinderschuhe': P("M118 228 L122 186 Q150 176 176 176 Q206 174 236 194 Q276 206 282 224 L282 228 Z")+P("M116 228 H284 v10 H116 z")+P("M168 178 Q190 168 212 184")+C(212,186,5)+P("M150 200 q50 10 100 6"),
 'Stiefel': P("M160 40 H232 L230 188 Q272 198 300 218 L302 244 H150 L152 200 Z")+P("M148 244 H304 v12 H148 z M160 56 H232 M222 60 V186")+''.join(P(f"M218 {y} h8") for y in range(72,182,14)),
 'Allgemein': P("M90 224 Q94 172 120 166 L150 162 Q170 150 192 150 Q230 168 262 184 Q306 194 310 224 Z")+P("M88 224 H312 Q312 246 298 246 H102 Q88 246 88 224")+P("M160 160 l10 14 M172 156 l10 14 M184 154 l10 14")+P("M120 206 Q180 196 240 210")+P("M100 236 H300"),
 'Brillen': C(150,150,42)+C(250,150,42)+P("M192 146 Q200 134 208 146 M108 144 L74 130 M292 144 L326 130")+P("M128 128 q10 -8 20 -6 M228 128 q10 -8 20 -6"),
 'Schmuck': beads(200,96,80,100,17,7)+P("M200 196 l-14 20 l14 26 l14 -26 z")+P("M186 216 H214"),
 'Taschen': P("M120 132 H280 L296 246 H104 Z")+P("M160 132 Q160 70 200 70 Q240 70 240 132")+P("M120 132 L200 176 L280 132")+C(200,178,7),
 'Gürtel & Hosenträger': P("M70 136 H300 Q330 136 330 150 Q330 164 300 164 H70")+P("M112 120 h40 v60 h-40 z M132 150 H170")+''.join(C(x,150,4) for x in (200,224,248,272))+P("M70 136 Q60 150 70 164"),
 'Schals & Tücher': P("M150 66 Q200 98 250 66 L246 108 Q232 118 226 238 L190 238 L196 120 Q180 110 156 104 Z")+P("M198 146 H228 M197 176 H227 M196 206 H226")+''.join(P(f"M{x} 238 v18") for x in range(192,228,6)),
 'Krawatten & Fliegen': P("M146 60 h32 l-5 20 l22 140 l-33 32 l-33 -32 l22 -140 l-5 -20")+P("M151 80 H173")+P("M270 150 L222 122 L222 178 Z M270 150 L318 122 L318 178 Z")+P("M262 140 h16 v20 h-16 z"),
 'Fächer & Schirme': fan(200,236,150,200,340,12),
 'Handschuhe': P("M150 250 L150 170 Q130 150 115 120 Q110 108 122 107 Q136 110 150 134 L152 70 Q155 58 165 60 Q173 62 173 72 L175 124 L178 55 Q181 45 191 46 Q200 48 199 58 L198 124 L203 62 Q206 52 215 53 Q224 55 222 66 L220 130 L226 85 Q229 76 237 78 Q245 80 243 90 L238 176 Q234 202 232 250 Z")+P("M150 228 H232 M150 240 H232"),
}
FRAME = P("M14 22 L388 18 M12 282 L390 280 M20 12 L24 290 M380 10 L378 292")+P("M18 26 L384 24 M16 276 L386 276")

def F(d): return f'<path d="{d}"/>'
def Cc(x,y,r): return f'<circle cx="{x}" cy="{y}" r="{r}"/>'
ACC = {
 'Herren': [(F("M200 100 l-9 10 l9 62 l9 -62 z"), '#d63a4f'), (F("M186 112 L200 162 L214 112 L200 100 Z"), '#ffffff')],
 'Damen': [(F("M182 150 Q200 158 218 150 L216 160 Q200 166 184 160 Z"), '#f3c84b')],
 'Kinder': [(F("M300 70 l6 14 l15 2 l-11 10 l3 15 l-13 -8 l-13 8 l3 -15 l-11 -10 l15 -2 z"), '#f3c84b'), (F("M188 94 h24 v16 h-24 z"), '#e8664f')],
 'Non-binär': [(F("M160 162 H240 L238 172 H162 Z"), '#f3c84b'), (F("M300 80 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z"), '#e8789a'), (F("M100 120 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"), '#4fb3c9'), (F("M110 210 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"), '#f3c84b')],
 'Allgemein & Unisex': [(F("M140 78 L118 90 L114 160 L124 160 L126 120 L126 200 H154 L154 120 L156 160 L166 160 L162 90 Z"), '#5b8fd6'), (F("M200 78 L190 98 L196 128 L176 210 H224 L204 128 L210 98 Z"), '#e8789a'), (F("M260 78 L240 88 L234 230 H286 L280 88 Z"), '#5fa36b')],
 'Perücken': [(F("M170 84 Q170 44 200 44 Q230 44 230 84 Q230 124 200 130 Q170 124 170 84"), '#f1dcc0'), (F("M172 150 h56 v10 h-56 z"), '#888')],
 'Hüte': [(F("M152 172 Q200 186 248 172 L249 190 Q200 204 151 190 Z"), '#d63a4f')],
 'Schuhe': [(F("M170 202 L174 146 Q214 142 238 130 Q274 120 302 148 Q342 160 350 184 L350 202 Z"), '#2f2f3a')],
 'Accessoires': [(Cc(150,110,28)+Cc(250,110,28), '#9fd3ee')],
 'Kleider': [(F("M120 222 Q200 240 280 222 L284 236 Q200 256 116 236 Z M146 186 Q200 200 254 186 L262 198 Q200 214 138 198 Z"), '#f7d6df'), (F("M178 128 Q200 136 222 128 L220 140 Q200 146 180 140 Z"), '#f3c84b')],
 'Blusen & Oberteile': [(F("M200 90 l-18 -11 v22 z M200 90 l18 -11 v22 z"), '#c0283a')],
 'Pullover & Strick': [(F("M158 118 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12 l10 12 l10 -12 v14 l-10 12 l-10 -12 l-10 12 l-10 -12 l-10 12 l-10 -12 l-10 12 l-10 -12 l-10 12 l-10 -12 z"), '#f6f1e4'), (F("M146 214 H254 V232 H146 Z"), '#3f7d4e')],
 'Jacken & Mäntel': [(F("M128 162 H272 V172 H128 Z"), '#6b4428')],
 'Pullunder & Westen': [(F("M176 158 l16 22 l-16 22 l-16 -22 z M224 158 l16 22 l-16 22 l-16 -22 z"), '#c0283a'), (F("M200 180 l16 22 l-16 22 l-16 -22 z"), '#3f5f9e')],
 'Sakkos & Jacketts': [(F("M228 112 h22 l-3 8 h-16 z"), '#d63a4f'), (F("M186 112 L200 162 L214 112 L200 100 Z"), '#ffffff')],
 'Fräcke': [(F("M200 98 l-15 -9 v18 z M200 98 l15 -9 v18 z"), '#c0283a'), (F("M186 110 L200 150 L214 110 L200 96 Z"), '#ffffff')],
 'T-Shirts': [(F("M152 150 H248 V172 H152 Z"), '#ffffff')],
 'Jacken': [(F("M170 66 Q172 34 200 34 Q228 34 230 66 Q200 86 170 66"), '#f3c84b')],
 'Historisch': [(F("M182 74 q-28 -4 -28 20 q12 14 30 2 Z M218 74 q28 -4 28 20 q-12 14 -30 2 Z"), '#f0c33c'), (F("M116 226 Q200 244 284 226 L290 240 Q200 262 110 240 Z"), '#f0c33c')],
 'Korsetts & Mieder': [(F("M192 94 L208 106 L208 216 L192 216 Z"), '#1d1d1d')],
 'Wilde Hüte': [(F("M236 142 Q262 66 332 48 Q306 92 286 122 Q268 142 236 142"), '#3fb0a5'), (Cc(168,168,12)+Cc(150,160,9)+Cc(186,160,9)+Cc(168,150,9), '#f3c84b')],
 'Mützen & Kappen': [(F("M126 200 h148 v30 h-148 z"), '#f6f1e4'), (Cc(200,88,20), '#ffffff')],
 'Kronen & Kopfschmuck': [(Cc(160,204,7), '#d63a4f'), (Cc(200,204,8), '#3f8fd6'), (Cc(240,204,7), '#3fa35b'), (Cc(110,92,9)+Cc(200,72,9)+Cc(290,92,9), '#d63a4f')],
 'Masken': [(F("M110 120 q-10 -30 20 -40 l6 8 q-20 10 -14 32 Z M290 120 q10 -30 -20 -40 l-6 8 q20 10 14 32 Z"), '#f0c33c'), (F("M290 178 L330 262 L336 258 L296 174 Z"), '#6b4428')],
 'Damenschuhe': [(F("M120 192 L128 254 H140 L138 200 Z"), '#1d1d1d')],
 'Kinderschuhe': [(Cc(212,186,6), '#f3c84b'), (F("M116 228 H284 v10 H116 z"), '#ffffff')],
 'Allgemein': [(F("M88 224 H312 Q312 246 298 246 H102 Q88 246 88 224"), '#ffffff'), (F("M120 206 Q180 196 240 210 L238 218 Q180 205 122 214 Z"), '#f3c84b')],
 'Schmuck': [(F("M200 196 l-14 20 l14 26 l14 -26 z"), '#d63a4f')],
 'Taschen': [(Cc(200,178,8), '#f0c33c'), (F("M120 132 L200 176 L280 132 Z"), '#a85730')],
 'Gürtel & Hosenträger': [(F("M112 120 h40 v60 h-40 z"), '#f0c33c')],
 'Schals & Tücher': [(F("M198 146 H228 V158 H198 Z M197 176 H227 V188 H197 Z M196 206 H226 V218 H196 Z"), '#f3c84b')],
 'Krawatten & Fliegen': [(F("M270 150 L222 122 L222 178 Z M270 150 L318 122 L318 178 Z"), '#3f5f9e'), (F("M262 140 h16 v20 h-16 z"), '#2f3f6e')],
 'Fächer & Schirme': [(F("M200 236 L58 184 A150 150 0 0 1 120 110 Z M200 236 L200 86 A150 150 0 0 1 280 110 Z"), '#b088d6')],
 'Handschuhe': [(F("M150 228 H232 V240 H150 Z"), '#c0283a')],
 'Stiefel': [(F("M148 244 H304 v12 H148 z"), '#1d1d1d')],
}

COL={'Damen': '#e8789a', 'Herren': '#3f5f9e', 'Kinder': '#5b8fd6', 'Non-binär': '#a77bd6', 'Allgemein & Unisex': '#d9a441', 'Kostümteile': '#f1dca7', 'Perücken': '#c98b4a', 'Hüte': '#3a3a3a', 'Schuhe': '#9a5b34', 'Accessoires': '#e2b33c', 'Kleider': '#d94f6e', 'Röcke': '#e9a03b', 'Blusen & Oberteile': '#f3b7c6', 'Pullover & Strick': '#5fa36b', 'Jacken & Mäntel': '#b5733d', 'Hemden': '#9cc3e8', 'Hosen': '#4c5b7a', 'Pullunder & Westen': '#e0b84f', 'Sakkos & Jacketts': '#6e7f99', 'Fräcke': '#2f2f3a', 'T-Shirts': '#e8664f', 'Jacken': '#4f9a8e', 'Historisch': '#9b6bc4', 'Kostümunterbau': '#e9d9bf', 'Kragen & Rüschen': '#f4ecd8', 'Korsetts & Mieder': '#c0283a', 'Mit Ansatz': '#d8b46a', 'Ohne Ansatz': '#b8662f', 'Bärte & Haarteile': '#7a4b2a', 'Klassische Hüte': '#5a4636', 'Wilde Hüte': '#d6457a', 'Mützen & Kappen': '#e8664f', 'Kronen & Kopfschmuck': '#f0c33c', 'Masken': '#c0283a', 'Damenschuhe': '#d63a4f', 'Herrenschuhe': '#8a5230', 'Kinderschuhe': '#f29bb5', 'Stiefel': '#6b4428', 'Allgemein': '#4aa3c9', 'Brillen': '#8ecae6', 'Schmuck': '#e8c24a', 'Taschen': '#c96b3c', 'Gürtel & Hosenträger': '#8a5a33', 'Schals & Tücher': '#e5774f', 'Krawatten & Fliegen': '#c0283a', 'Fächer & Schirme': '#e88fb0', 'Handschuhe': '#f0e2c8'}
def svg(body, col='#ccc', acc=()):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="1200" height="900">
<defs><filter id="r" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="4.5"/></filter>
<filter id="wc" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" seed="2"/><feDisplacementMap in="SourceGraphic" scale="9"/><feGaussianBlur stdDeviation=".6"/></filter><filter id="r2"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="9"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter></defs>
<rect width="400" height="300" fill="#fff"/>
<g fill="none" stroke="#222" stroke-width="1.4" stroke-linecap="round" filter="url(#r2)">{FRAME}</g>
<g transform="translate(200 116) scale(.72) translate(-200 -150)"><g fill="{col}" stroke="{col}" stroke-width="3" stroke-linejoin="round" opacity=".78" transform="translate(4 4)" filter="url(#wc)">{body}</g>{"".join(f'<g fill="{c}" stroke="{c}" stroke-width="2" opacity=".92" transform="translate(2 2)" filter="url(#wc)">{a}</g>' for a,c in acc)}<g fill="none" stroke="#111" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" filter="url(#r)">{body}</g>
<g fill="none" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".45" transform="translate(1.6 -1.2)" filter="url(#r2)">{body}</g></g>
</svg>'''

names=list(D)
html='<html><body style="margin:0;display:grid;grid-template-columns:repeat(6,1fr);gap:6px;background:#ccc;font:12px sans-serif">'
for n in names:
    fn=n.replace(' & ','_').replace(' ','_').replace('ü','ue').replace('ä','ae').replace('ö','oe')
    open(fn+'.svg','w').write(svg(D[n], COL.get(n,'#ccc'), ACC.get(n,())))
    html+=f'<div><img src="{fn}.svg" style="width:100%;display:block"><b>{n}</b></div>'
open('sheet_bunt.html','w').write(html+'</body></html>')
pass#json.dump({n:n.replace(' & ','_').replace(' ','_').replace('ü','ue').replace('ä','ae').replace('ö','oe') for n in names},open('map.json','w'),ensure_ascii=False)
print(len(names))
