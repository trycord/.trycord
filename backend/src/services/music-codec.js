// A deliberately small allowlist. Names and client Content-Type are never
// format evidence. WAV must be uncompressed PCM, and MP3 has two real frames.
const MAX_MUSIC_BYTES = 2 * 1024 * 1024;

function wav(buf) {
  if (buf.length < 44 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') return false;
  const end = buf.readUInt32LE(4) + 8;
  if (end !== buf.length) return false;
  let format = false;
  for (let at = 12; at + 8 <= end;) {
    const tag = buf.toString('latin1', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    const data = at + 8;
    if (size > end - data) return false;
    if (tag === 'fmt ' && size >= 16) {
      const channels = buf.readUInt16LE(data + 2);
      const rate = buf.readUInt32LE(data + 4);
      const bits = buf.readUInt16LE(data + 14);
      format = buf.readUInt16LE(data) === 1 && channels >= 1 && channels <= 2 &&
        rate >= 8000 && rate <= 96000 && [8, 16, 24, 32].includes(bits) &&
        buf.readUInt16LE(data + 12) === channels * bits / 8;
    }
    if (tag === 'data') return format && size > 0;
    at = data + size + size % 2;
  }
  return false;
}

function frameLength(buf, at) {
  if (at + 4 > buf.length || buf[at] !== 255 || (buf[at + 1] & 224) !== 224) return 0;
  const version = (buf[at + 1] >> 3) & 3;
  const layer = (buf[at + 1] >> 1) & 3;
  const index = buf[at + 2] >> 4;
  const rateIndex = (buf[at + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || index === 0 || index === 15 || rateIndex === 3) return 0;
  const bitrates = version === 3 ? [32,40,48,56,64,80,96,112,128,160,192,224,256,320]
    : [8,16,24,32,40,48,56,64,80,96,112,128,144,160];
  const rate = [44100,48000,32000][rateIndex] / (version === 3 ? 1 : version === 2 ? 2 : 4);
  return Math.floor((version === 3 ? 144000 : 72000) * bitrates[index - 1] / rate) + ((buf[at + 2] >> 1) & 1);
}
function mp3(buf) {
  let at = 0;
  if (buf.length >= 10 && buf.toString('latin1', 0, 3) === 'ID3') {
    const sizes = [...buf.subarray(6, 10)];
    if (sizes.some(byte => byte >= 128)) return false;
    at = 10 + sizes.reduce((n, octet) => (n << 7) + octet, 0) + (buf[3] === 4 && (buf[5] & 16) ? 10 : 0);
  }
  const first = frameLength(buf, at);
  const second = first && frameLength(buf, at + first);
  return !!second && at + first + second <= buf.length;
}

function detectMusic(buf) {
  if (!Buffer.isBuffer(buf) || buf.length > MAX_MUSIC_BYTES) return null;
  if (wav(buf)) return 'audio/wav';
  if (mp3(buf)) return 'audio/mpeg';
  return null;
}

module.exports = { MAX_MUSIC_BYTES, detectMusic };
