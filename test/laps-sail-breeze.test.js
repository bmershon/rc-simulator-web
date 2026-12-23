import test from 'node:test';
import { laps } from '../tools/laps.js';

test('holding go is enough for a small child: sailboat, breeze', () => laps('sail', { kid: true, weather: 'breeze', limit: 220 }));
test('sailboat tacks round the course by wind alone, breeze', () => laps('sail', { weather: 'breeze', limit: 400 }));
