import { useEffect } from 'react';
import { useAppStore } from '../state/store';
import { CHALLENGE_TEXT } from './challenges';

/** The opening nudge: one suggestion, dismissable, no tutorial. */
export function OpeningPrompt() {
  const dismissed = useAppStore((s) => s.promptDismissed);
  const selectedId = useAppStore((s) => s.selectedId);
  const dismiss = useAppStore((s) => s.dismissPrompt);
  const challenge = useAppStore((s) => s.challenge?.kind ?? null);
  const over = useAppStore((s) => s.challenge !== null && s.challenge.status !== 'playing');
  const ready = useAppStore((s) => s.world !== null);
  const nobodyLeft = useAppStore((s) => s.stats?.alive === 0);
  if (dismissed || over || nobodyLeft || selectedId !== null) return null;
  return (
    <div className="opening-prompt panel" role="status">
      <p>
        {challenge ? CHALLENGE_TEXT[challenge].prompt : 'Try a drought.'}{' '}
        <strong>Can the village still find food?</strong>
      </p>
      {!challenge && (
        <button
          type="button"
          className="primary small"
          disabled={!ready}
          onClick={() => {
            useAppStore.getState().setWeather('drought');
            dismiss();
          }}
        >
          Start a drought
        </button>
      )}
      <button
        type="button"
        className={challenge ? 'primary small' : 'secondary small'}
        disabled={!ready}
        onClick={() => useAppStore.getState().meetVillager()}
      >
        Meet a villager
      </button>
      <button type="button" className="link" onClick={dismiss}>
        Dismiss
      </button>
    </div>
  );
}

/** How long a message stays, in milliseconds of a page that keeps drawing. */
const TOAST_MS = 2600;
/** A frame that took longer than this counts as this much. */
const LONGEST_FRAME_MS = 100;

export function Toast() {
  const toast = useAppStore((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    // Counted in frames: while a slow device is still loading the scene nobody can read a message, or see it at all.
    let left = TOAST_MS;
    let last = performance.now();
    let frame = requestAnimationFrame(function count(now) {
      left -= Math.min(Math.max(0, now - last), LONGEST_FRAME_MS);
      last = now;
      if (left > 0) frame = requestAnimationFrame(count);
      else if (useAppStore.getState().toast?.id === toast.id) useAppStore.setState({ toast: null });
    });
    return () => cancelAnimationFrame(frame);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className="toast" role="alert">
      {toast.text}
    </div>
  );
}
