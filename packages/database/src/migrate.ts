import { applySchema } from './apply-schema.js';
import { loadConfig } from '@openbot/config';

loadConfig();
await applySchema();
console.log('OpenBot schema applied.');
