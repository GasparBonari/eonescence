import { Component, type ReactNode } from 'react';
import { useAppStore } from '../state/store';
import { deleteSave } from '../storage/saves';

/** Whether this browser can draw the 3D village at all. */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

async function discardSaveAndReload(): Promise<void> {
  await deleteSave();
  window.location.reload();
}

/** Shown when the simulation or the page failed. Says what happened and offers a way back. */
export function FatalScreen({ message }: { message: string }) {
  return (
    <div className="status-screen" role="alertdialog" aria-modal="true" aria-labelledby="fatal-title">
      <div className="panel">
        <h2 id="fatal-title">Riverbend stopped</h2>
        <p>
          Something went wrong and the simulation can&apos;t continue. Reloading resumes from the last autosave. If the
          problem comes back, start again without it.
        </p>
        <p className="error-detail">Error: {message}</p>
        <div className="end-actions">
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            Reload
          </button>
          <button type="button" className="link" onClick={() => void discardSaveAndReload()}>
            Discard the save and start again
          </button>
        </div>
      </div>
    </div>
  );
}

export function NoWebGL() {
  return (
    <div className="status-screen" role="alert">
      <div className="panel">
        <h2>Riverbend needs WebGL</h2>
        <p>
          This browser can&apos;t draw 3D graphics, so the village can&apos;t be shown. WebGL may be turned off, blocked
          by an extension, or unsupported by this device.
        </p>
        <p className="muted">
          Try a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is enabled in
          the browser&apos;s settings.
        </p>
      </div>
    </div>
  );
}

/** Covers the canvas until the worker has built the first world. */
export function Loading() {
  const world = useAppStore((s) => s.world);
  if (world) return null;
  return (
    <div className="loading-screen" role="status">
      <span className="spinner" aria-hidden="true" />
      Preparing Riverbend…
    </div>
  );
}

/** Catches render errors anywhere in the app and shows the restart screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  override state = { message: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override render() {
    if (this.state.message !== null) return <FatalScreen message={this.state.message} />;
    return this.props.children;
  }
}
