import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { ReleaseHistory, UpdateSnapshot } from '@shared/updates';
import type { UpdateClient } from './update-client';

export interface UpdateContextValue {
  client: UpdateClient;
  requestRestart: () => void;
  openAbout: () => void;
}

export const UpdateContext = createContext<UpdateContextValue | null>(null);

export function useUpdateContext(): UpdateContextValue {
  const value = useContext(UpdateContext);
  if (!value) throw new Error('UpdateContext is missing');
  return value;
}

export function useUpdateSnapshot(): UpdateSnapshot | null {
  const { client } = useUpdateContext();
  return useStore(client.store, (state) => state.snapshot);
}

export function useReleaseHistory(): ReleaseHistory | null {
  const { client } = useUpdateContext();
  return useStore(client.store, (state) => state.history);
}
