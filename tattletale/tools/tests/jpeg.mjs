// Builds JPEGs with EXIF time and GPS for tests: a hand-written APP1 segment, no library.
// The image part is whatever JPEG you pass in (the flow test makes one in Chromium); with none, a stub that only EXIF readers open.
const STUB = Buffer.from([0xFF, 0xD8, 0xFF, 0xD9]);
const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const rat = (n, d) => Buffer.concat([u32(n), u32(d)]);
const entry = (tag, type, count, val) => Buffer.concat([u16(tag), u16(type), u32(count), val]);
const dms = deg => { const a = Math.abs(deg), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60 * 10000); return Buffer.concat([rat(d, 1), rat(m, 1), rat(s, 10000)]); };

// opts: { when: '2026-11-29T08:15:00' (shown as the camera clock), lat, lon, acc (m), offset: '-05:00' }
export function exifJpeg(opts = {}, jpeg = STUB) {
  const hasGps = opts.lat != null && opts.lon != null, hasAcc = hasGps && opts.acc != null;
  const when = Buffer.from(String(opts.when || '').replace(/-/g, ':').replace('T', ' ') + '\0', 'latin1');
  const ifd0Len = 2 + 12 * 2 + 4, exifAt = 8 + ifd0Len, exifLen = 2 + 12 * (opts.offset ? 2 : 1) + 4;
  const whenAt = exifAt + exifLen, offAt = whenAt + 20, gpsAt = offAt + (opts.offset ? 8 : 0);
  const nGps = hasGps ? (hasAcc ? 5 : 4) : 0, gpsLen = hasGps ? 2 + 12 * nGps + 4 : 0, ratAt = gpsAt + gpsLen;
  const ifd0 = Buffer.concat([u16(hasGps ? 2 : 1), entry(0x8769, 4, 1, u32(exifAt)), hasGps ? entry(0x8825, 4, 1, u32(gpsAt)) : Buffer.alloc(12), u32(0)]);
  const exif = Buffer.concat([u16(opts.offset ? 2 : 1), entry(0x9003, 2, 20, u32(whenAt)), ...(opts.offset ? [entry(0x9011, 2, 7, u32(offAt))] : []), u32(0)]);
  const parts = [Buffer.from('II*\0'), u32(8), ifd0, exif, when];
  if (opts.offset) parts.push(Buffer.concat([Buffer.from(opts.offset + '\0', 'latin1'), Buffer.alloc(1)]));
  if (hasGps) {
    const gps = Buffer.concat([u16(nGps),
      entry(1, 2, 2, Buffer.from(opts.lat >= 0 ? 'N\0\0\0' : 'S\0\0\0', 'latin1')), entry(2, 5, 3, u32(ratAt)),
      entry(3, 2, 2, Buffer.from(opts.lon >= 0 ? 'E\0\0\0' : 'W\0\0\0', 'latin1')), entry(4, 5, 3, u32(ratAt + 24)),
      ...(hasAcc ? [entry(0x1F, 5, 1, u32(ratAt + 48))] : []), u32(0)]);
    parts.push(gps, dms(opts.lat), dms(opts.lon), ...(hasAcc ? [rat(Math.round(opts.acc * 100), 100)] : []));
  }
  const tiff = Buffer.concat(parts), head = Buffer.from('Exif\0\0', 'latin1');
  const seg = Buffer.concat([Buffer.from([0xFF, 0xE1]), Buffer.from([(2 + head.length + tiff.length) >> 8, (2 + head.length + tiff.length) & 255]), head, tiff]);
  return Buffer.concat([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]);
}
