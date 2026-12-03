import {
  detectScriptLanguageFallback,
  mapIso639ToLabel,
} from '../utils/languageUtils';

interface FrancModule {
  franc: (value: string, options?: { minLength?: number }) => string;
}

const JSDELIVR_FRANC_URL = 'https://cdn.jsdelivr.net/npm/franc-min@6.2.0/+esm';

let francModulePromise: Promise<FrancModule | null> | null = null;

export function loadFrancFromJsDelivr(): Promise<FrancModule | null> {
  if (typeof window === 'undefined') {
    return Promise.resolve(null);
  }
  if (!francModulePromise) {
    francModulePromise = import(/* @vite-ignore */ JSDELIVR_FRANC_URL)
      .then((mod) => mod as FrancModule)
      .catch(() => null);
  }
  return francModulePromise;
}

export async function detectLanguageFast(text: string): Promise<string> {
  const clean = text.trim();
  if (!clean) {
    return 'Tidak diketahui';
  }

  // Non-Latin scripts are detected synchronously in <0.1ms
  if (/[\u0600-\u06FF\u3040-\u30FF\uAC00-\uD7AF\u4E00-\u9FFF\u0E00-\u0E7F\u0400-\u04FF\u0900-\u097F]/.test(clean)) {
    return detectScriptLanguageFallback(clean);
  }

  const francMod = await loadFrancFromJsDelivr();
  if (francMod && clean.length >= 12) {
    try {
      const isoCode = francMod.franc(clean, { minLength: 10 });
      if (isoCode && isoCode !== 'und') {
        return mapIso639ToLabel(isoCode);
      }
    } catch {
      // Fall back to deterministic local detector
    }
  }

  return detectScriptLanguageFallback(clean);
}
