// Builds icons/icon-maskable-512.png from icons/icon-512.png.
//
//   node tools/make-maskable.js
//
// A maskable icon gets cropped to whatever shape the launcher wants — circle, squircle,
// rounded square — and only the central 80% (by diameter) is guaranteed to survive.
//
// Rather than scale the artwork down to 80%, this grows the canvas to 1/0.8 of it and pastes
// the pixels through untouched, on a flat background sampled from the artwork's own corners.
// Resampling a dial full of 1px grid lines by a fractional ratio aliases badly — neighbouring
// lines land on different numbers of source pixels and end up different weights. Copying
// avoids the question entirely: 512 / 0.8 = 640, exactly.
//
// No dependencies: PNG decode and encode are done here with the built-in zlib.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SAFE = 0.8;

// ---------------------------------------------------------------- png decode
function decodePNG(buf){
  if(buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a png');
  let pos = 8, w = 0, h = 0, depth = 0, color = 0, interlace = 0;
  const idat = [];
  while(pos < buf.length){
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos+4, pos+8);
    const data = buf.subarray(pos+8, pos+8+len);
    if(type === 'IHDR'){
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; color = data[9]; interlace = data[12];
    } else if(type === 'IDAT') idat.push(data);
    else if(type === 'IEND') break;
    pos += 12 + len;
  }
  if(depth !== 8) throw new Error('need 8-bit channels, got ' + depth);
  if(interlace) throw new Error('interlaced pngs not supported');
  const ch = color === 6 ? 4 : color === 2 ? 3 : 0;
  if(!ch) throw new Error('need RGB or RGBA, got colour type ' + color);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w*ch;
  const out = Buffer.alloc(h*stride);
  const paeth = (a,b,c) => {
    const p = a+b-c, pa = Math.abs(p-a), pb = Math.abs(p-b), pc = Math.abs(p-c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  for(let y=0;y<h;y++){
    const ft = raw[y*(stride+1)];
    const line = raw.subarray(y*(stride+1)+1, (y+1)*(stride+1));
    for(let i=0;i<stride;i++){
      const a = i >= ch ? out[y*stride + i - ch] : 0;
      const b = y > 0 ? out[(y-1)*stride + i] : 0;
      const c = (i >= ch && y > 0) ? out[(y-1)*stride + i - ch] : 0;
      let v = line[i];
      if(ft === 1) v += a;
      else if(ft === 2) v += b;
      else if(ft === 3) v += (a + b) >> 1;
      else if(ft === 4) v += paeth(a,b,c);
      out[y*stride + i] = v & 0xff;
    }
  }
  return {w, h, ch, data: out};
}

// ---------------------------------------------------------------- png encode
const CRC = (() => {
  const t = new Int32Array(256);
  for(let n=0;n<256;n++){
    let c = n;
    for(let k=0;k<8;k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(b){ let c = ~0; for(let i=0;i<b.length;i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return ~c >>> 0; }
function chunk(type, data){
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type,'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePNG(w, h, rgb){
  const raw = Buffer.alloc((w*3+1)*h);
  for(let y=0;y<h;y++){
    raw[y*(w*3+1)] = 0;
    rgb.copy(raw, y*(w*3+1)+1, y*w*3, (y+1)*w*3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w,0); ihdr.writeUInt32BE(h,4);
  ihdr[8]=8; ihdr[9]=2;
  return Buffer.concat([
    Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, {level:9})),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// ---------------------------------------------------------------- compose
const src = decodePNG(fs.readFileSync(path.join(__dirname, '..', 'icons', 'icon-512.png')));
const M = Math.max(src.w, src.h);                 // artwork, used at its native size
const N = Math.round(M/SAFE);                     // canvas grown around it
const off = Math.round((N - M)/2);
if(Math.abs(M/N - SAFE) > 0.002) console.warn(`note: safe zone is ${(M/N*100).toFixed(1)}%, not ${SAFE*100}%`);

// Background: the mean of the four corners, which are flat page background in this artwork.
const corner = (x0, y0) => {
  let r=0,g=0,b=0,n=0;
  for(let y=y0;y<y0+12;y++) for(let x=x0;x<x0+12;x++){
    const o = (y*src.w + x)*src.ch;
    r += src.data[o]; g += src.data[o+1]; b += src.data[o+2]; n++;
  }
  return [r/n, g/n, b/n];
};
const corners = [corner(0,0), corner(src.w-12,0), corner(0,src.h-12), corner(src.w-12,src.h-12)];
const BG = [0,1,2].map(i => Math.round(corners.reduce((a,c)=>a+c[i],0)/corners.length));

// Straight pixel copy — no filtering — compositing any transparency onto BG.
const out = Buffer.alloc(N*N*3);
for(let i=0;i<N*N;i++){ out[i*3]=BG[0]; out[i*3+1]=BG[1]; out[i*3+2]=BG[2]; }
let touched = 0;
for(let y=0;y<src.h;y++){
  for(let x=0;x<src.w;x++){
    const s = (y*src.w + x)*src.ch;
    const a = src.ch === 4 ? src.data[s+3]/255 : 1;
    if(a < 1) touched++;
    const o = ((y+off)*N + (x+off))*3;
    out[o]   = Math.round(src.data[s]*a   + BG[0]*(1-a));
    out[o+1] = Math.round(src.data[s+1]*a + BG[1]*(1-a));
    out[o+2] = Math.round(src.data[s+2]*a + BG[2]*(1-a));
  }
}

const dest = path.join(__dirname, '..', 'icons', `icon-maskable-${N}.png`);
fs.writeFileSync(dest, encodePNG(N, N, out));
console.log(`source      ${src.w}x${src.h}, ${src.ch === 4 ? 'RGBA' : 'RGB'}, ${touched} translucent px`);
console.log(`canvas      ${N}x${N}, artwork copied 1:1 at +${off} (${(M/N*100).toFixed(1)}% safe zone)`);
console.log(`background  rgb(${BG.join(',')})`);
console.log(`wrote       ${path.relative(process.cwd(), dest)}  ${(fs.statSync(dest).size/1024).toFixed(1)} KB`);
