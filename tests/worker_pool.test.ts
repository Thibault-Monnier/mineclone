import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkerPool } from '../src/worker/WorkerPool';

class TestWorker {
  static instances: TestWorker[] = [];

  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();

  constructor() {
    TestWorker.instances.push(this);
  }

  fail(): void {
    this.onerror?.call(this as unknown as Worker, {
      message: 'worker crashed',
      preventDefault: vi.fn(),
    } as unknown as ErrorEvent);
  }
}

describe('WorkerPool', () => {
  afterEach(() => {
    TestWorker.instances = [];
    vi.unstubAllGlobals();
  });

  it('rejects jobs assigned to a worker that errors', async () => {
    vi.stubGlobal('Worker', TestWorker);
    const pool = new WorkerPool(1);
    const result = pool.generateChunk(0, 0, 'seed', 'default', 'overworld').then(
      () => 'resolved',
      () => 'rejected'
    );

    TestWorker.instances[0].fail();

    await expect(Promise.race([result, Promise.resolve().then(() => 'pending')])).resolves.toBe(
      'rejected'
    );
    expect(pool.inFlightCount).toBe(0);
    expect(TestWorker.instances).toHaveLength(2);
    pool.dispose();
  });

  it('rejects pending jobs when disposed', async () => {
    vi.stubGlobal('Worker', TestWorker);
    const pool = new WorkerPool(1);
    const result = pool.generateChunk(0, 0, 'seed', 'default', 'overworld').then(
      () => 'resolved',
      () => 'rejected'
    );

    pool.dispose();

    await expect(Promise.race([result, Promise.resolve().then(() => 'pending')])).resolves.toBe(
      'rejected'
    );
    expect(pool.inFlightCount).toBe(0);
  });

  it('uses a safe worker count when navigator is unavailable', () => {
    vi.stubGlobal('Worker', TestWorker);
    vi.stubGlobal('navigator', undefined);

    const pool = new WorkerPool();

    expect(TestWorker.instances).toHaveLength(3);
    pool.dispose();
  });
});