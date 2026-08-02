// Renders the app icons from the same equations the app uses, so the icon is a real
// (if simplified) sundial: equinox at 37.8N, the sky ring shading from night to day,
// the bronze below-horizon band, and the sun's altitude curve with the sun on it.
//
//   node tools/make-icons.js
//
// No dependencies — PNG is encoded by hand with the built-in zlib.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ---------------------------------------------------------------- png encoding
const CRC = (() => {
  const t = new Int32Array(256);
  for(let n=0;n<256;n++){
    let c = n;
    for(let k=0;k<8;k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf){
  let c = ~0;
  for(let i=0;i<buf.length;i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}
function chunk(type, data){
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePNG(w, h, rgb){                       // rgb: Buffer of w*h*3
  const raw = Buffer.alloc((w*3 + 1)*h);
  for(let y=0;y<h;y++){
    raw[y*(w*3+1)] = 0;                              // filter: none
    rgb.copy(raw, y*(w*3+1) + 1, y*w*3, (y+1)*w*3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;   // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, {level: 9})),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// ---------------------------------------------------------------- the app's maths
const D2R = Math.PI/180, R2D = 180/Math.PI;
const LAT = 37.77, DEC = 0;                          // equinox: a symmetric, legible curve

const altAt = H => Math.asin(Math.sin(LAT*D2R)*Math.sin(DEC*D2R) +
                             Math.cos(LAT*D2R)*Math.cos(DEC*D2R)*Math.cos(H*D2R))*R2D;
const TOP = 1.15*Math.max(90 - Math.abs(LAT - DEC), 90 - Math.abs(LAT + DEC), 5);

const TWILIGHT = [[0,2.6021],[-6,0.5315],[-12,-2.0969],[-18,-3.2218]];
function sunIllum(h){
  if(h >= 0) return 400 + 105000*Math.pow(Math.sin(h*D2R), 1.2);
  for(let i=0;i<TWILIGHT.length-1;i++){
    const [h1,l1] = TWILIGHT[i], [h2,l2] = TWILIGHT[i+1];
    if(h <= h1 && h >= h2) return Math.pow(10, l1 + (l2-l1)*(h-h1)/(h2-h1));
  }
  return Math.pow(10, TWILIGHT[3][1]);
}
const L_NIGHT = TWILIGHT[3][1], L_DAY = Math.log10(105400);
const daylight = h => Math.max(0, Math.min(1, (Math.log10(sunIllum(h)) - L_NIGHT)/(L_DAY - L_NIGHT)));
const mix = (a,b,t) => a.map((v,i) => v + (b[i]-v)*t);
// The app's own sky colours, brightened for the ring — at 32 px the real ones read as black.
const skyOuter = alt => mix([10,13,22], [44,84,146], daylight(alt));
const skyInner = alt => mix([16,20,32], [40,74,124], daylight(alt));

// ---------------------------------------------------------------- the picture
const BG      = [11,13,18];
const BRONZE0 = [67,45,25], BRONZE1 = [77,56,35];
const GOLD    = [255,199,74];
const STARS   = [[0.09,-0.14],[-0.15,0.05],[0.04,0.16],[-0.06,-0.05],[0.17,0.07]];

const H_SUN = -60;                                   // sun sits mid-morning, upper left

// s scales the drawing: 1 for a normal icon, 0.8 to keep a maskable icon's safe zone.
// px is one output pixel in the same units — the thin features are floored against it so
// the 32 px favicon doesn't dissolve.
function sample(u, v, s, px){                        // u,v in -0.5..0.5, y down
  const Rsky = 0.322*s, Ri = 0.335*s, Ro = 0.455*s;
  const zero = (Ri + Ro)/2, halfW = (Ro - Ri)/2;
  const r = Math.hypot(u, v);
  const H = Math.atan2(u, -v)*R2D;                   // 0 at top, clockwise = afternoon
  const alt = altAt(H);

  if(r > Ro) return BG;

  if(r >= Ri){                                       // ---- the clock ring
    const rho = zero + (alt/TOP)*halfW;
    // radial half-width of the curve, widened where the curve runs steeply
    const slope = (altAt(H + 0.5) - altAt(H - 0.5))/(1.0*D2R)/TOP*halfW/Math.max(r, 1e-6);
    const w = Math.max(0.0075*s, 1.1*px)*Math.sqrt(1 + slope*slope);
    if(Math.abs(r - rho) < w) return GOLD;
    const dSun = Math.hypot(u - (zero + (altAt(H_SUN)/TOP)*halfW)*Math.sin(H_SUN*D2R),
                            v + (zero + (altAt(H_SUN)/TOP)*halfW)*Math.cos(H_SUN*D2R));
    if(dSun < Math.max(0.030*s, 2.2*px)) return GOLD;
    if(r >= zero) return skyOuter(alt);
    return mix(BRONZE0, BRONZE1, (r - Ri)/(zero - Ri));
  }

  if(r <= Rsky){                                     // ---- the sky map
    if(0.009*s > 1.4*px){                            // stars only where they'd read
      for(const [sx, sy] of STARS){
        if(Math.hypot(u - sx*s, v - sy*s) < 0.009*s) return [225,232,245];
      }
    }
    const t = r/Rsky;
    return mix(skyInner(35), skyOuter(35), t*t);     // a bright, high-sun disc
  }
  return BG;
}

function render(size, s){
  const SS = 4, buf = Buffer.alloc(size*size*3);
  for(let y=0;y<size;y++){
    for(let x=0;x<size;x++){
      let r=0, g=0, b=0;
      for(let j=0;j<SS;j++) for(let i=0;i<SS;i++){
        const u = (x + (i+0.5)/SS)/size - 0.5;
        const v = (y + (j+0.5)/SS)/size - 0.5;
        const c = sample(u, v, s, 1/size);
        r += c[0]; g += c[1]; b += c[2];
      }
      const n = SS*SS, o = (y*size + x)*3;
      buf[o]   = Math.round(r/n);
      buf[o+1] = Math.round(g/n);
      buf[o+2] = Math.round(b/n);
    }
  }
  return encodePNG(size, size, buf);
}

const dir = path.join(__dirname, '..', 'icons');
fs.mkdirSync(dir, {recursive: true});
for(const [name, size, s] of [['icon-32', 32, 1], ['icon-180', 180, 1], ['icon-192', 192, 1],
                              ['icon-512', 512, 1], ['icon-maskable-512', 512, 0.8]]){
  const file = path.join(dir, name + '.png');
  fs.writeFileSync(file, render(size, s));
  console.log(name.padEnd(20), size + 'x' + size, (fs.statSync(file).size/1024).toFixed(1) + ' KB');
}
