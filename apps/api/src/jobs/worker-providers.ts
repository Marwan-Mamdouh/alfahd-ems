import type { Provider } from '@nestjs/common';
import type { WorkerHost } from '@nestjs/bullmq';
import type { Worker } from 'bullmq';

export function isWorkerRegistrationEnabled(nodeEnv = process.env.NODE_ENV): boolean {
  return nodeEnv !== 'test';
}

export function workerProviders(...providers: Provider[]): Provider[] {
  return isWorkerRegistrationEnabled() ? providers : [];
}

export async function closeWorkerSafely(host: WorkerHost): Promise<void> {
  let worker: Worker | undefined;
  try {
    worker = host.worker;
  } catch {
    // @nestjs/bullmq v12 throws from the worker getter when _worker was never
    // initialized (e.g., before onModuleInit or under manualRegistration).
    return;
  }

  if (worker) {
    await worker.close(true);
  }
}
