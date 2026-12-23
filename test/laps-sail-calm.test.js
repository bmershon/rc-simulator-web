import test from 'node:test';
import { laps } from '../tools/laps.js';

test('holding go is enough for a small child: sailboat, calm', () => laps('sail', { kid: true, weather: 'calm', limit: 220 }));
test('sailboat tacks round the course by wind alone, calm', () => laps('sail', { weather: 'calm', limit: 400 }));
