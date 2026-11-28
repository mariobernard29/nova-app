/**
 * Yawell/Colmi framing. Pure TS: no React Native imports (see docs/PLAN.md §2.2).
 * V1: 16-byte packets [op][14 payload][checksum]. V2 ("big data"): BC kind lenLE crcLE payload.
 */

export const PACKET_LENGTH = 16;
export const BIG_MAGIC = 0xbc;

export function checksum(bytes: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < 15; i++) sum += bytes[i] ?? 0;
  return sum & 0xff;
}

export function makePacket(op: number, payload: ArrayLike<number> = []): Uint8Array {
  if (payload.length > 14) throw new RangeError(`payload too long: ${payload.length} > 14`);
  const p = new Uint8Array(PACKET_LENGTH);
  p[0] = op & 0xff;
  for (let i = 0; i < payload.length; i++) p[i + 1] = payload[i] & 0xff;
  p[15] = checksum(p);
  return p;
}

export function isValidPacket(p: ArrayLike<number>): boolean {
  return p.length === PACKET_LENGTH && checksum(p) === p[15];
}

/** Error responses set the high bit of the opcode (e.g. 0x1E -> 0x9E on the Y25). */
export function isErrorResponse(p: ArrayLike<number>, requestOp: number): boolean {
  return p[0] === (requestOp | 0x80);
}

export function crc16Modbus(data: ArrayLike<number>): number {
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let b = 0; b < 8; b++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

export function makeBigPacket(kind: number, payload: ArrayLike<number>): Uint8Array {
  const n = payload.length;
  const crc = crc16Modbus(payload);
  const out = new Uint8Array(6 + n);
  out.set([BIG_MAGIC, kind, n & 0xff, n >> 8, crc & 0xff, crc >> 8]);
  out.set(Array.from(payload), 6);
  return out;
}

export interface BigFrame {
  kind: number;
  payload: Uint8Array;
  crcOk: boolean;
}

/** Reassembles V2 frames that arrive split across several notifications. */
export class BigDataAssembler {
  private buf: number[] = [];

  feed(chunk: ArrayLike<number>): BigFrame[] {
    for (let i = 0; i < chunk.length; i++) this.buf.push(chunk[i]);
    const frames: BigFrame[] = [];
    for (;;) {
      const start = this.buf.indexOf(BIG_MAGIC);
      if (start === -1) {
        this.buf = [];
        break;
      }
      if (start > 0) this.buf.splice(0, start);
      if (this.buf.length < 6) break;
      const n = this.buf[2] | (this.buf[3] << 8);
      if (this.buf.length < n + 6) break;
      const crc = this.buf[4] | (this.buf[5] << 8);
      const payload = Uint8Array.from(this.buf.slice(6, 6 + n));
      frames.push({ kind: this.buf[1], payload, crcOk: crc16Modbus(payload) === crc });
      this.buf.splice(0, 6 + n);
    }
    return frames;
  }

  reset(): void {
    this.buf = [];
  }
}

// ---------------------------------------------------------------- byte helpers

export const toBcd = (v: number): number => {
  if (!Number.isInteger(v) || v < 0 || v > 99) throw new RangeError(`BCD out of range: ${v}`);
  return ((v / 10) << 4) | (v % 10);
};
export const fromBcd = (b: number): number => (b >> 4) * 10 + (b & 0x0f);
export const u16le = (b: ArrayLike<number>, i: number) => b[i] | (b[i + 1] << 8);
export const u24le = (b: ArrayLike<number>, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
export const u24be = (b: ArrayLike<number>, i: number) => (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
export const u32le = (b: ArrayLike<number>, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
export const le32 = (v: number): number[] => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

export const toHex = (b: ArrayLike<number>): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (hex: string): Uint8Array =>
  Uint8Array.from(hex.replace(/\s+/g, '').match(/.{2}/g) ?? [], (h) => parseInt(h, 16));
