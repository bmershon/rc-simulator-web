// The drone in the shared sound: a soft hum that follows the throttle, plus the wash of the props.
import { Sound as Base } from '../shared/sound.js';
export class Sound extends Base {
  update(d, volume, on) {
    const v = Math.hypot(...d.v), n = d.n.reduce((a, x) => a + x, 0) / 4;
    super.update({ motor: { hz: 70 + 250 * n, load: 0.12 + 0.7 * n }, props: { level: 0.04 + 0.5 * n * n + d.washing * 0.12, tone: 420 + 900 * n }, wind: { level: Math.min(0.45, v * v / 1300), tone: 300 + v * 22 } }, on ? volume : 0);
  }
}
