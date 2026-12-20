import { useEffect } from 'react';
import { useAppStore } from '../state/store';

/** The opening nudge: one suggestion, dismissable, no tutorial. */
export function OpeningPrompt() {
  const dismissed = useAppStore((s) => s.promptDismissed);
  const selectedId = useAppStore((s) => s.selectedId);
  const dismiss = useAppStore((s) => s.dismissPrompt);
  const challenge = useAppStore((s) => s.challenge !== null);
  const over = useAppStore((s) => s.challenge !== null && s.challenge.status !== 'playing');
  const ready = useAppStore((s) => s.world !== null);
  if (dismissed || over || selectedId !== null) return null;
  return (
    <div className="opening-prompt panel" role="status">
      <p>
        {challenge ? 'The drought comes on day 6.' : 'Try a drought.'} <strong>Can the village still find food?</strong>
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

export function Toast() {
  const toast = useAppStore((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      if (useAppStore.getState().toast?.id === toast.id) useAppStore.setState({ toast: null });
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className="toast" role="alert">
      {toast.text}
    </div>
  );
}
