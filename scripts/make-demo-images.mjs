import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

function crc32(buffer) {
  let c = ~0;
  for (const byte of buffer) {
    c ^= byte;
    for (let bit = 0; bit < 8; bit += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const name = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function png(width, height, paint) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y, width, height);
      const index = row + 1 + x * 3;
      raw[index] = r;
      raw[index + 1] = g;
      raw[index + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const files = {
  dripper: (x, y, w, h) => (y > h * 0.55 && Math.abs(x - w / 2) < w * 0.22 ? [216, 67, 26] : [232, 214, 190]),
  towels: (x, y, w) => (Math.floor(x / (w / 6)) % 2 === 0 ? [226, 210, 186] : [196, 168, 132]),
  lamp: (x, y, w, h) => (y < h * 0.45 && Math.abs(x - w / 2) < w * 0.28 ? [243, 236, 223] : [62, 83, 70]),
  bottle: (x, y, w, h) => (Math.abs(x - w / 2) < w * 0.16 && y > h * 0.12 && y < h * 0.9 ? [70, 92, 110] : [236, 228, 214]),
  tote: (x, y, w, h) => (y > h * 0.28 && y < h * 0.86 && x > w * 0.18 && x < w * 0.82 ? [214, 176, 122] : [243, 236, 223]),
  wool: (x, y, w, h) => {
    const balls = [[0.3, 0.55], [0.5, 0.62], [0.7, 0.54]];
    const hit = balls.some(([cx, cy]) => (x / w - cx) ** 2 + (y / h - cy) ** 2 < 0.03);
    return hit ? [120, 96, 78] : [243, 236, 223];
  },
  bell: (x, y, w, h) => (y > h * 0.35 && Math.abs(x - w / 2) < (h - y) * 0.35 ? [184, 138, 58] : [243, 236, 223]),
  mug: (x, y, w, h) => (y > h * 0.28 && Math.abs(x - w / 2) < w * 0.2 ? [90, 78, 70] : [232, 214, 190]),
};

mkdirSync("public/products", { recursive: true });
for (const [name, paint] of Object.entries(files)) {
  writeFileSync(`public/products/${name}.png`, png(800, 800, paint));
}
console.log("wrote demo product images");
