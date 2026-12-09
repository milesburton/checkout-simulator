import { Store } from './sim/Store';
import { Season } from './sim/types';
import { UI } from './ui/UI';
import { fillStatusBar } from './ui/statusBar';

/** Longest real-time gap simulated in one frame, so a background tab does not jump ahead. */
const MAX_FRAME_SECONDS = 0.1;

/** Opens as it would be today. Both can be changed on the page. */
const isDecember = new Date().getMonth() === 11;
const store = new Store({ season: isDecember ? Season.Christmas : Season.Normal });
const ui = new UI(store);
fillStatusBar(document.body);

let previous = performance.now();

function frame(now: number): void {
  const elapsed = Math.min(Math.max(0, now - previous) / 1000, MAX_FRAME_SECONDS);
  previous = now;
  if (!ui.paused) store.advance(elapsed * ui.speed);
  ui.render(elapsed);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
