import crypto from 'crypto';
export function totp(secret, t = Date.now()) {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret.replace(/=+$/,'').toUpperCase()) bits += alpha.indexOf(ch).toString(2).padStart(5,'0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b,2)));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(t/1000/30)));
  const h = crypto.createHmac('sha1', key).update(ctr).digest(); const o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6,'0');
}
