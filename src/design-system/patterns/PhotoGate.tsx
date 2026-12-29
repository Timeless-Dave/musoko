'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * Holds back photographs that are not near the screen yet. A shelf on a phone
 * shows one card and a half; the rest would otherwise download on first load.
 * Outside a gate every photograph loads as usual (lazily, by the browser).
 */
const PhotoGateContext = createContext(true);

export function PhotoGate({ open, children }: { open: boolean; children: ReactNode }) {
  return <PhotoGateContext.Provider value={open}>{children}</PhotoGateContext.Provider>;
}

export function usePhotoGate(): boolean {
  return useContext(PhotoGateContext);
}
