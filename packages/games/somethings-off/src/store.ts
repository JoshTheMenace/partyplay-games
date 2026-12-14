import { useEffect } from 'react';
import type { SceneMetrics } from '../../../party-3d/src/index';
import type { Secret, View } from './model';

/** The room harness reads only what the current screen actually received. */
declare global {
  interface Window {
    __so?: { role: string; view: View | null; secret: Secret | null };
    __soMetrics?: SceneMetrics;
  }
}
export function useScreen(role: string, view: View | null, secret: Secret | null) {
  useEffect(() => {
    const shown = { role, view, secret };
    window.__so = shown;
    return () => { if (window.__so === shown) delete window.__so; };
  }, [role, view, secret]);
}
