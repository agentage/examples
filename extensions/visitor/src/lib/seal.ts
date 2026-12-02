import { z } from 'zod';
import { outcome } from './report.js';

export const SealSchema = z.object({ sqlite: z.string() });

export type Seal = z.infer<typeof SealSchema>;

// A sealed child runs without node:sqlite; the cli process is not sealed and loads it.
export const seal = async (): Promise<Seal> => ({
  sqlite: await outcome(() => import('node:sqlite')),
});
