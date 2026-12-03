import type {
  CompressedImagePayload,
  GeminiIngredientsAnalysis,
  ProductTranslationResponse,
  VerificationResult,
} from '../types/halal';
import { resolveTargetLanguageName } from '../utils/languageUtils';
import { saveResultToHistory, setCachedProduct } from './halalService';

const TRANSLATION_CACHE_KEY = 'cekhalal_translations_v2';
const MAX_TRANSLATION_CACHE_ENTRIES = 80;

const STATUS_SEVERITY: Record<VerificationResult['status'], number> = {
  HALAL: 1,
  SYUBHAT: 2,
  HARAM: 3,
};

export function resolveSafeTranslatedStatus(
  originalStatus: VerificationResult['status'],
  halalLogoDetected: boolean,
  candidateStatus?: VerificationResult['status']
): VerificationResult['status'] {
  const minFloor: VerificationResult['status'] = halalLogoDetected ? originalStatus : (
    STATUS_SEVERITY[originalStatus] >= STATUS_SEVERITY.SYUBHAT ? originalStatus : 'SYUBHAT'
  );
  if (!candidateStatus) return minFloor;
  return STATUS_SEVERITY[candidateStatus] >= STATUS_SEVERITY[minFloor]
    ? candidateStatus
    : minFloor;
}

interface CachedTranslationEntry {
  detectedLanguage: string;
  translatedProductName: string;
  translatedIngredientsText: string;
  translatedSummary: string;
  status?: VerificationResult['status'];
  criticalIngredients: VerificationResult['criticalIngredients'];
  cachedAt: number;
}

function getApiBaseUrl(): string {
  const envUrl = import.meta.env?.VITE_API_BASE_URL;
  return typeof envUrl === 'string' ? envUrl.replace(/\/$/, '') : '';
}

export function buildTranslationCacheKey(
  result: Pick<VerificationResult, 'id' | 'barcode' | 'ingredientsText' | 'status' | 'halalLogoDetected'>,
  targetLanguageName: string
): string {
  const baseId = result.barcode || result.id;
  const textSig = (result.ingredientsText || '').slice(0, 48).toLowerCase();
  const statusSig = `${result.status ?? 'SYUBHAT'}-${result.halalLogoDetected ? '1' : '0'}`;
  return `${baseId}::${targetLanguageName.trim().toLowerCase()}::${statusSig}::${textSig}`;
}

function readTranslationCache(key: string): CachedTranslationEntry | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TRANSLATION_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, CachedTranslationEntry>;
    return map[key] ?? null;
  } catch {
    return null;
  }
}

function writeTranslationCache(key: string, entry: CachedTranslationEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(TRANSLATION_CACHE_KEY);
    const map: Record<string, CachedTranslationEntry> = raw ? JSON.parse(raw) : {};
    map[key] = entry;

    const entries = Object.entries(map);
    if (entries.length > MAX_TRANSLATION_CACHE_ENTRIES) {
      entries.sort((a, b) => (b[1]?.cachedAt ?? 0) - (a[1]?.cachedAt ?? 0));
      const trimmed = Object.fromEntries(entries.slice(0, MAX_TRANSLATION_CACHE_ENTRIES));
      window.localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }

    window.localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota errors gracefully
  }
}

export async function analyzeIngredientsPhoto(
  image: CompressedImagePayload,
  options?: { barcode?: string; targetLanguage?: string }
): Promise<VerificationResult> {
  const startedAt = performance.now();
  const endpoint = `${getApiBaseUrl()}/api/analyze-ingredients`;
  const resolvedTargetLang = resolveTargetLanguageName(
    options?.targetLanguage || 'Bahasa Indonesia'
  );

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        imageBase64: image.base64,
        mimeType: image.mimeType,
        barcode: options?.barcode,
        targetLanguage: resolvedTargetLang,
      }),
    });
  } catch {
    throw new Error(
      'Tidak dapat terhubung ke server AI. Pastikan koneksi internet Anda aktif.'
    );
  }

  const data = (await response.json().catch(() => ({}))) as Partial<
    GeminiIngredientsAnalysis & { error?: string }
  >;

  if (!response.ok) {
    throw new Error(
      data.error || `Gagal menganalisis komposisi (kode ${response.status}).`
    );
  }

  if (!data.status || !data.summary || !data.productName) {
    throw new Error('Respons AI tidak lengkap. Silakan coba foto ulang label komposisi.');
  }

  const result: VerificationResult = {
    id: `ai-${Date.now()}`,
    barcode: options?.barcode?.trim() || undefined,
    productName: data.productName,
    imageUrl: image.dataUrl,
    status: data.status,
    confidence: data.confidence ?? 'SEDANG',
    summary: data.summary,
    ingredientsText: data.originalIngredientsText?.trim() || undefined,
    translatedIngredientsText: data.translatedIngredientsText?.trim() || undefined,
    detectedLanguage: data.detectedLanguage?.trim() || undefined,
    targetLanguage: resolvedTargetLang,
    analysisDurationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    criticalIngredients: Array.isArray(data.criticalIngredients)
      ? data.criticalIngredients
      : [],
    halalLogoDetected: Boolean(data.halalLogoDetected),
    source: 'GEMINI_AI',
    isCached: false,
    checkedAt: Date.now(),
    found: true,
  };

  if (result.barcode) {
    setCachedProduct(result);
  }
  saveResultToHistory(result);

  return result;
}

export async function translateProductResult(
  result: VerificationResult,
  targetLanguage: string
): Promise<VerificationResult> {
  const startedAt = performance.now();
  const resolvedTargetLang = resolveTargetLanguageName(targetLanguage);
  const cacheKey = buildTranslationCacheKey(result, resolvedTargetLang);

  const cached = readTranslationCache(cacheKey);
  if (cached) {
    const safeStatus = resolveSafeTranslatedStatus(
      result.status,
      result.halalLogoDetected,
      cached.status
    );
    const mergedCached: VerificationResult = {
      ...result,
      productName: cached.translatedProductName || result.productName,
      detectedLanguage: cached.detectedLanguage || result.detectedLanguage,
      translatedIngredientsText: cached.translatedIngredientsText || undefined,
      summary: cached.translatedSummary || result.summary,
      status: safeStatus,
      criticalIngredients:
        Array.isArray(cached.criticalIngredients) && cached.criticalIngredients.length > 0
          ? cached.criticalIngredients
          : result.criticalIngredients,
      targetLanguage: resolvedTargetLang,
      analysisDurationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
    if (mergedCached.barcode) {
      setCachedProduct(mergedCached);
    }
    saveResultToHistory(mergedCached);
    return mergedCached;
  }

  const endpoint = `${getApiBaseUrl()}/api/translate-product`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        productName: result.productName,
        ingredientsText: result.ingredientsText,
        summary: result.summary,
        targetLanguage: resolvedTargetLang,
        criticalIngredients: result.criticalIngredients,
        halalLogoDetected: result.halalLogoDetected,
        currentStatus: result.status,
      }),
    });
  } catch {
    throw new Error(
      'Tidak dapat terhubung ke server terjemahan. Periksa koneksi internet Anda.'
    );
  }

  const data = (await response.json().catch(() => ({}))) as Partial<
    ProductTranslationResponse & { error?: string }
  >;

  if (!response.ok) {
    throw new Error(
      data.error || `Gagal menerjemahkan informasi produk (kode ${response.status}).`
    );
  }

  const safeStatus = resolveSafeTranslatedStatus(
    result.status,
    result.halalLogoDetected,
    data.status
  );

  const nextCritical =
    Array.isArray(data.criticalIngredients) && data.criticalIngredients.length > 0
      ? data.criticalIngredients
      : result.criticalIngredients;

  const entry: CachedTranslationEntry = {
    detectedLanguage: data.detectedLanguage?.trim() || result.detectedLanguage || 'Multi-bahasa',
    translatedProductName: data.translatedProductName?.trim() || result.productName,
    translatedIngredientsText: data.translatedIngredientsText?.trim() || '',
    translatedSummary: data.translatedSummary?.trim() || result.summary,
    status: safeStatus,
    criticalIngredients: nextCritical,
    cachedAt: Date.now(),
  };

  writeTranslationCache(cacheKey, entry);

  const updated: VerificationResult = {
    ...result,
    productName: entry.translatedProductName,
    detectedLanguage: entry.detectedLanguage,
    translatedIngredientsText: entry.translatedIngredientsText || undefined,
    summary: entry.translatedSummary,
    status: safeStatus,
    criticalIngredients: entry.criticalIngredients,
    targetLanguage: resolvedTargetLang,
    analysisDurationMs: Math.max(1, Math.round(performance.now() - startedAt)),
  };

  if (updated.barcode) {
    setCachedProduct(updated);
  }
  saveResultToHistory(updated);

  return updated;
}
