import test from 'node:test';
import { laps, WINDS } from '../tools/laps.js';

test('holding go is enough for a small child: car', () => laps('car', { kid: true, limit: 90 }));
test('car laps at full power', () => laps('car', { laps: 2, limit: 100 }));
for (const weather of WINDS) test(`holding go is enough for a small child: speedboat, ${weather}`, () => laps('power', { kid: true, weather, limit: 90 }));
test('speedboat laps at full power in a breeze', () => laps('power', { laps: 2, weather: 'breeze', limit: 80 }));
