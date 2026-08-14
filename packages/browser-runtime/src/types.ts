import { z } from 'zod';

export const BrowserActionSchema = z.object({
  action: z.enum([
    'open',
    'navigate',
    'back',
    'forward',
    'reload',
    'click',
    'type',
    'select',
    'scroll',
    'wait',
    'snapshot',
    'screenshot',
    'close',
  ]),
  params: z.record(z.unknown()).default({}),
});
export type BrowserAction = z.infer<typeof BrowserActionSchema>;

export interface BrowserObservation {
  url: string;
  title: string;
  viewport: { width: number; height: number };
  visibleText: string;
  elements: { ref: string; role: string; name: string }[];
  screenshotArtifactId?: string;
}
