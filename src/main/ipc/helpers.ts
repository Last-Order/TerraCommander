import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import type { BrowserResult } from '@shared/storage-browser';
import { AccountError } from '../accounts/core/errors';
import { CredentialProfileError } from '../credentials';
import { DecisionError } from '../decisions';
import { isTrustedRenderer } from '../security';
import { DownloadPreferenceError } from '../services/preferences/download-preferences';
import { normalizeStorageError } from '../storage/core/errors';

export interface TrustedIpc {
  handle<A extends unknown[], T>(
    channel: string,
    schema: z.ZodType<A>,
    run: (window: BrowserWindow, ...args: A) => T | Promise<T>,
  ): void;
  observeRendererSession(window: BrowserWindow, onReset: (owner: number) => void): void;
  bindService<S extends object>(
    getService: () => Promise<S>,
    attach: (service: S, window: BrowserWindow) => (() => void) | void,
  ): (window: BrowserWindow) => Promise<S>;
  send(window: BrowserWindow, channel: string, payload: unknown): void;
}

export function createTrustedIpc(
  getWindow: () => BrowserWindow | null,
  entryUrl: string,
): TrustedIpc {
  const observed = new Map<number, Set<(owner: number) => void>>();

  function assertTrusted(event: IpcMainInvokeEvent): BrowserWindow {
    const window = getWindow();
    if (
      !window ||
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      !isTrustedRenderer(event.senderFrame.url, entryUrl)
    ) {
      throw new Error('Untrusted IPC sender');
    }
    return window;
  }

  function handle<A extends unknown[], T>(
    channel: string,
    schema: z.ZodType<A>,
    run: (window: BrowserWindow, ...args: A) => T | Promise<T>,
  ): void {
    ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<BrowserResult<T>> => {
      const window = assertTrusted(event);
      const parsed = schema.safeParse(args);
      if (!parsed.success) return { ok: false, code: 'InvalidArgument' };
      try {
        return { ok: true, value: await run(window, ...parsed.data) };
      } catch (error) {
        return {
          ok: false,
          code:
            error instanceof AccountError ||
            error instanceof CredentialProfileError ||
            error instanceof DecisionError ||
            error instanceof DownloadPreferenceError
              ? error.code
              : normalizeStorageError(error).code,
        };
      }
    });
  }

  function observeRendererSession(window: BrowserWindow, onReset: (owner: number) => void): void {
    if (
      window.webContents.isDestroyed() ||
      !isTrustedRenderer(window.webContents.mainFrame.url, entryUrl)
    ) {
      throw new Error('Renderer session closed');
    }
    const owner = window.webContents.id;
    let listeners = observed.get(owner);
    if (!listeners) {
      listeners = new Set();
      observed.set(owner, listeners);
      const reset = () => {
        for (const callback of [...(observed.get(owner) ?? [])]) callback(owner);
      };
      window.webContents.on('render-process-gone', reset);
      window.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
        if (isMainFrame) reset();
      });
      window.webContents.once('destroyed', () => {
        reset();
        observed.delete(owner);
      });
    }
    listeners.add(onReset);
  }

  function bindService<S extends object>(
    getService: () => Promise<S>,
    attach: (service: S, window: BrowserWindow) => (() => void) | void,
  ): (window: BrowserWindow) => Promise<S> {
    const observedServices = new WeakMap<S, Set<number>>();
    return async (window: BrowserWindow): Promise<S> => {
      const service = await getService();
      if (
        window.webContents.isDestroyed() ||
        !isTrustedRenderer(window.webContents.mainFrame.url, entryUrl)
      ) {
        throw new Error('Renderer session closed');
      }
      let owners = observedServices.get(service);
      if (!owners) {
        owners = new Set();
        observedServices.set(service, owners);
      }
      const owner = window.webContents.id;
      if (!owners.has(owner)) {
        owners.add(owner);
        const cleanup = attach(service, window);
        window.webContents.once('destroyed', () => {
          cleanup?.();
          owners.delete(owner);
        });
      }
      return service;
    };
  }

  function send(window: BrowserWindow, channel: string, payload: unknown): void {
    try {
      if (
        !window.webContents.isDestroyed() &&
        isTrustedRenderer(window.webContents.mainFrame.url, entryUrl)
      ) {
        window.webContents.send(channel, payload);
      }
    } catch {
      // Renderer frame may close while a main-process event is emitting.
    }
  }

  return { handle, observeRendererSession, bindService, send };
}
