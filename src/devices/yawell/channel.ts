/**
 * Serial request/response channel over the Yawell UART (V1) and big-data (V2) characteristics.
 * Pure TS: the transport is injected as two write functions; notifications are pushed in.
 */
import { BigDataAssembler, isValidPacket, type BigFrame, type Collector } from '@/protocol';

export class TimeoutError extends Error {
  constructor(what: string) {
    super(`timeout: ${what}`);
    this.name = 'TimeoutError';
  }
}

export interface ChannelIO {
  writeV1(packet: Uint8Array): Promise<void>;
  writeV2(frame: Uint8Array): Promise<void>;
}

type Waiter = { onV1?: (p: Uint8Array) => void; onV2?: (f: BigFrame) => void };

export type LogFn = (dir: 'tx' | 'rx', channel: 'v1' | 'v2', bytes: Uint8Array) => void;

/** Opcodes the band sends on its own (events), delivered to `onUnsolicited`. */
const UNSOLICITED = new Set([0x02, 0x2f, 0x73]);

export class YawellChannel {
  private queue: Promise<unknown> = Promise.resolve();
  private waiter: Waiter | null = null;
  private readonly assembler = new BigDataAssembler();
  private closed = false;

  constructor(
    private readonly io: ChannelIO,
    private readonly onUnsolicited: (p: Uint8Array) => void = () => {},
    private readonly log: LogFn = () => {},
  ) {}

  /** Feed bytes from the V1 notify characteristic. */
  handleV1(p: Uint8Array): void {
    this.log('rx', 'v1', p);
    if (!isValidPacket(p)) return;
    if (UNSOLICITED.has(p[0])) this.onUnsolicited(p);
    this.waiter?.onV1?.(p);
  }

  /** Feed bytes from the V2 notify characteristic (may be fragments). */
  handleV2(chunk: Uint8Array): void {
    this.log('rx', 'v2', chunk);
    for (const f of this.assembler.feed(chunk)) this.waiter?.onV2?.(f);
  }

  close(): void {
    this.closed = true;
    this.waiter = null;
  }

  /** Run `fn` exclusively: one request in flight at a time. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(() => {
      if (this.closed) throw new Error('channel closed');
      return fn();
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async send(p: Uint8Array) {
    this.log('tx', 'v1', p);
    await this.io.writeV1(p);
  }

  /** Fire-and-forget command (still serialized). */
  command(p: Uint8Array): Promise<void> {
    return this.exclusive(() => this.send(p));
  }

  /** Send and resolve with the first packet with the same opcode (or its 0x80 error variant). */
  request(p: Uint8Array, timeoutMs = 5000): Promise<Uint8Array> {
    const op = p[0];
    return this.exclusive(
      () =>
        new Promise<Uint8Array>((resolve, reject) => {
          const timer = setTimeout(() => {
            this.waiter = null;
            reject(new TimeoutError(`op 0x${op.toString(16)}`));
          }, timeoutMs);
          this.waiter = {
            onV1: (r) => {
              if (r[0] !== op && r[0] !== (op | 0x80)) return;
              clearTimeout(timer);
              this.waiter = null;
              resolve(r);
            },
          };
          this.send(p).catch((e) => {
            clearTimeout(timer);
            this.waiter = null;
            reject(e);
          });
        }),
    );
  }

  /**
   * Send a history request and feed packets to `collector` until it is done.
   * Fails if no packet arrives for `idleMs`, or the whole thing exceeds `totalMs`.
   */
  collect<T>(p: Uint8Array, collector: Collector<T>, idleMs = 8000, totalMs = 30000): Promise<T> {
    return this.exclusive(
      () =>
        new Promise<T>((resolve, reject) => {
          let idle: ReturnType<typeof setTimeout>;
          const finish = (err?: Error) => {
            clearTimeout(idle);
            clearTimeout(total);
            this.waiter = null;
            if (err) reject(err);
            else resolve(collector.result());
          };
          const arm = () => {
            clearTimeout(idle);
            idle = setTimeout(() => finish(new TimeoutError(`collect 0x${p[0].toString(16)} idle`)), idleMs);
          };
          const total = setTimeout(() => finish(new TimeoutError(`collect 0x${p[0].toString(16)} total`)), totalMs);
          this.waiter = {
            onV1: (r) => {
              if (!collector.feed(r)) return;
              if (collector.done) finish();
              else arm();
            },
          };
          arm();
          this.send(p).catch((e) => finish(e as Error));
        }),
    );
  }

  /** Send a V2 frame and resolve with the reassembled response frame of the same kind. */
  requestBig(frame: Uint8Array, timeoutMs = 20000): Promise<BigFrame> {
    const kind = frame[1];
    return this.exclusive(
      () =>
        new Promise<BigFrame>((resolve, reject) => {
          const timer = setTimeout(() => {
            this.waiter = null;
            reject(new TimeoutError(`big 0x${kind.toString(16)}`));
          }, timeoutMs);
          this.waiter = {
            onV2: (f) => {
              if (f.kind !== kind) return;
              clearTimeout(timer);
              this.waiter = null;
              resolve(f);
            },
          };
          this.log('tx', 'v2', frame);
          this.io.writeV2(frame).catch((e) => {
            clearTimeout(timer);
            this.waiter = null;
            reject(e);
          });
        }),
    );
  }

  /**
   * Stream V1 packets matching `match` to `onPacket` until the returned stop() is called.
   * Holds the channel exclusively (other requests wait), which is what a live measurement needs.
   */
  stream(start: Uint8Array, match: (p: Uint8Array) => boolean, onPacket: (p: Uint8Array) => void, stopPacket: Uint8Array) {
    let release!: () => void;
    const released = new Promise<void>((r) => (release = r));
    const running = this.exclusive(async () => {
      this.waiter = { onV1: (p) => match(p) && onPacket(p) };
      await this.send(start);
      await released;
      this.waiter = null;
      await this.send(stopPacket);
    });
    return {
      done: running,
      stop: () => {
        release();
        return running;
      },
    };
  }
}
