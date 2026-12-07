// A button that goes on while it is held, faster the longer it is held (the arrows of a counter, as the keys of a phone do): a tap acts once;
// after a short wait the action repeats, the pauses shrink and, held longer, each repeat takes a bigger step.
import { useEffect, useRef } from "react";

const FIRST_WAIT = 420;
const START_PAUSE = 300;
const LEAST_PAUSE = 45;

// `act(times)` does the action `times` times over (1, then more as the hold goes on); `enabled` is false when it can go no further.
export function useHoldRepeat(act: (times: number) => void, enabled: boolean): { onPressIn: () => void; onPressOut: () => void; onPress: () => void } {
  const action = useRef(act);
  action.current = act;
  const allowed = useRef(enabled);
  allowed.current = enabled;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const repeated = useRef(false);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
  };
  useEffect(() => stop, []);
  return {
    onPressIn: () => {
      stop();
      repeated.current = false;
      let pause = START_PAUSE;
      let ticks = 0;
      const tick = () => {
        if (!allowed.current) return stop();
        repeated.current = true;
        ticks += 1;
        action.current(ticks < 12 ? 1 : ticks < 28 ? 5 : 20);
        pause = Math.max(LEAST_PAUSE, pause * 0.86);
        timer.current = setTimeout(tick, pause);
      };
      timer.current = setTimeout(tick, FIRST_WAIT);
    },
    onPressOut: stop,
    onPress: () => {
      if (!repeated.current) action.current(1);
    },
  };
}
