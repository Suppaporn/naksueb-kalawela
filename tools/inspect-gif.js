const fs = require('fs');

for (const file of process.argv.slice(2)) {
  const data = fs.readFileSync(file);
  if (data.toString('ascii', 0, 3) !== 'GIF') throw new Error(`${file}: not a GIF`);
  const width = data.readUInt16LE(6);
  const height = data.readUInt16LE(8);
  const globalTable = data[10] & 0x80 ? 3 * (2 ** ((data[10] & 7) + 1)) : 0;
  let offset = 13 + globalTable;
  let delay = 0;
  let disposal = 0;
  const frames = [];
  while (offset < data.length) {
    const marker = data[offset++];
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      const label = data[offset++];
      if (label === 0xf9) {
        if (data[offset++] !== 4) throw new Error('unexpected graphics control block');
        disposal = (data[offset] >> 2) & 7;
        delay = data.readUInt16LE(offset + 1);
        offset += 5;
      } else {
        while (true) {
          const size = data[offset++];
          if (!size) break;
          offset += size;
        }
      }
      continue;
    }
    if (marker !== 0x2c) throw new Error(`unexpected marker ${marker.toString(16)} at ${offset - 1}`);
    const x = data.readUInt16LE(offset);
    const y = data.readUInt16LE(offset + 2);
    const w = data.readUInt16LE(offset + 4);
    const h = data.readUInt16LE(offset + 6);
    const packed = data[offset + 8];
    offset += 9;
    if (packed & 0x80) offset += 3 * (2 ** ((packed & 7) + 1));
    offset++;
    while (true) {
      const size = data[offset++];
      if (!size) break;
      offset += size;
    }
    frames.push({ x, y, w, h, delay, disposal });
    delay = 0;
    disposal = 0;
  }
  const full = frames.filter((frame) => frame.x === 0 && frame.y === 0 && frame.w === width && frame.h === height).length;
  const extents = [...new Set(frames.map((frame) => `${frame.x},${frame.y},${frame.w},${frame.h}`))];
  const delays = [...new Set(frames.map((frame) => frame.delay))];
  const disposals = [...new Set(frames.map((frame) => frame.disposal))];
  console.log(JSON.stringify({ file, width, height, frames: frames.length, full, extents: extents.slice(0, 8), delays, disposals, bytes: data.length }));
}
