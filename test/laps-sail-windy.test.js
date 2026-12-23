import test from 'node:test';
import { laps } from '../tools/laps.js';

test('holding go is enough for a small child: sailboat, windy', () => laps('sail', { kid: true, weather: 'windy', limit: 220 }));
test('sailboat tacks round the course by wind alone, windy', () => laps('sail', { weather: 'windy', limit: 400 }));
