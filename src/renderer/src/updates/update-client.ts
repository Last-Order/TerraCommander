import { createStore } from 'zustand/vanilla';
import type { ReleaseHistory, UpdateEvent, UpdateSnapshot } from '@shared/updates';
import { resultOf } from '../storage/storage-client';

export interface UpdateViewState {
  snapshot: UpdateSnapshot | null;
  history: ReleaseHistory | null;
}

function ignoreFailure(): void {
  // Update status and errors flow back through snapshots.
}

/** Renderer view store and command bridge backed by the main-process UpdateService. */
export class UpdateClient {
  readonly store = createStore<UpdateViewState>()(() => ({
    snapshot: null,
    history: null,
  }));

  connect(onOpenAbout?: () => void): () => void {
    const api = window.desktop.updates;
    let settled = false;
    let liveSnapshotSeen = false;
    let liveHistorySeen = false;

    const unsubscribe = api.onEvent((event: UpdateEvent) => {
      if (settled) return;
      switch (event.type) {
        case 'snapshot':
          liveSnapshotSeen = true;
          this.store.setState({ snapshot: event.snapshot });
          return;
        case 'release-history':
          liveHistorySeen = true;
          this.store.setState({ history: event.history });
          return;
        case 'open-about':
          onOpenAbout?.();
          return;
      }
    });

    void resultOf(api.getSnapshot())
      .then((snapshot) => {
        if (!settled && !liveSnapshotSeen) this.store.setState({ snapshot });
      })
      .catch(ignoreFailure);

    void resultOf(api.getReleaseHistory())
      .then((history) => {
        if (!settled && !liveHistorySeen) this.store.setState({ history });
      })
      .catch(ignoreFailure);

    return () => {
      settled = true;
      unsubscribe();
    };
  }

  async checkForUpdates(): Promise<UpdateSnapshot | null> {
    try {
      const snapshot = await resultOf(window.desktop.updates.checkForUpdates());
      this.store.setState({ snapshot });
      return snapshot;
    } catch {
      return null;
    }
  }

  async downloadUpdate(): Promise<UpdateSnapshot | null> {
    try {
      const snapshot = await resultOf(window.desktop.updates.downloadUpdate());
      this.store.setState({ snapshot });
      return snapshot;
    } catch {
      return null;
    }
  }

  restartAndInstall(): Promise<void> {
    return resultOf(window.desktop.updates.restartAndInstall());
  }

  async dismissUpdateNotice(version: string): Promise<void> {
    try {
      const snapshot = await resultOf(window.desktop.updates.dismissUpdateNotice(version));
      this.store.setState({ snapshot });
    } catch {
      ignoreFailure();
    }
  }

  openReleasePage(tag?: string): Promise<void> {
    return resultOf(window.desktop.updates.openReleasePage(tag));
  }
}
