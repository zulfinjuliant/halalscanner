import type {
  BarcodeLookupOutcome,
  VerificationResult,
} from '../types/halal';
import {
  analyzeHalalIngredients,
  isValidBarcode,
  normalizeBarcode,
} from '../utils/halalAnalyzer';

import { detectScriptLanguageFallback } from '../utils/languageUtils';
import { detectLanguageFast } from './jsdelivrService';

const CACHE_STORAGE_KEY = 'cekhalal_cache_v1';
const HISTORY_STORAGE_KEY = 'cekhalal_history_v1';
const MAX_HISTORY_ITEMS = 60;

interface OpenFoodFactsProduct {
  product_name?: string;
  product_name_id?: string;
  product_name_en?: string;
  brands?: string;
  image_front_small_url?: string;
  image_url?: string;
  labels_tags?: string[];
  ingredients_text?: string;
  ingredients_text_id?: string;
  ingredients_text_en?: string;
  additives_tags?: string[];
}

interface OpenFoodFactsResponse {
  status?: number;
  product?: OpenFoodFactsProduct;
}

function safeReadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota exceeded errors gracefully
  }
}

export function getCachedProduct(barcode: string): VerificationResult | null {
  const normalized = normalizeBarcode(barcode);
  const cache = safeReadStorage<Record<string, VerificationResult>>(
    CACHE_STORAGE_KEY,
    {}
  );
  const hit = cache[normalized];
  if (!hit) return null;
  return {
    ...hit,
    isCached: true,
    source: 'CACHE',
  };
}

export function setCachedProduct(result: VerificationResult): void {
  if (!result.barcode || !result.found) return;
  const normalized = normalizeBarcode(result.barcode);
  const cache = safeReadStorage<Record<string, VerificationResult>>(
    CACHE_STORAGE_KEY,
    {}
  );
  cache[normalized] = {
    ...result,
    barcode: normalized,
  };
  safeWriteStorage(CACHE_STORAGE_KEY, cache);
}

export function getScanHistory(): VerificationResult[] {
  const list = safeReadStorage<VerificationResult[]>(HISTORY_STORAGE_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.sort((a, b) => b.checkedAt - a.checkedAt);
}

export function saveResultToHistory(result: VerificationResult): VerificationResult[] {
  if (!result.found) {
    return getScanHistory();
  }

  const existing = getScanHistory();
  const deduped = existing.filter((item) => {
    if (result.barcode && item.barcode) {
      return item.barcode !== result.barcode;
    }
    return item.id !== result.id;
  });

  const next = [result, ...deduped].slice(0, MAX_HISTORY_ITEMS);
  safeWriteStorage(HISTORY_STORAGE_KEY, next);
  return next;
}

export function deleteHistoryItem(id: string): VerificationResult[] {
  const next = getScanHistory().filter((item) => item.id !== id);
  safeWriteStorage(HISTORY_STORAGE_KEY, next);
  return next;
}

export function clearScanHistory(): void {
  safeWriteStorage(HISTORY_STORAGE_KEY, []);
}

export interface VerifyBarcodeOptions {
  forceRefresh?: boolean;
}

/**
 * 3-Layer Halal Verification Pipeline (Tier 1 Cache + Tier 2 Open Food Facts).
 * Tier 3 (Gemini AI Photo Komposisi) is invoked when barcode is unknown or user chooses Foto Komposisi.
 */
export async function verifyBarcode(
  rawBarcode: string,
  options: VerifyBarcodeOptions = {}
): Promise<BarcodeLookupOutcome> {
  const startedAt = performance.now();
  const barcode = normalizeBarcode(rawBarcode);

  if (!isValidBarcode(barcode)) {
    return {
      found: false,
      barcode,
      errorMessage:
        'Format kode barcode tidak valid. Masukkan minimal 4 karakter angka/huruf (contoh: 3017620422003).',
    };
  }

  // Tier 1: Instant Local Cache (0ms)
  if (!options.forceRefresh) {
    const cached = getCachedProduct(barcode);
    if (cached) {
      const updated: VerificationResult = {
        ...cached,
        checkedAt: Date.now(),
        analysisDurationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        isCached: true,
        source: 'CACHE',
      };
      saveResultToHistory(updated);
      return {
        found: true,
        barcode,
        result: updated,
      };
    }
  }

  // Tier 2: Open Food Facts API v2 Lookup
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 9000);

  try {
    const fields = [
      'product_name',
      'product_name_id',
      'product_name_en',
      'brands',
      'image_front_small_url',
      'image_url',
      'labels_tags',
      'ingredients_text',
      'ingredients_text_id',
      'ingredients_text_en',
      'additives_tags',
    ].join(',');

    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
      barcode
    )}.json?fields=${fields}`;

    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (response.status === 404) {
      return {
        found: false,
        barcode,
        errorMessage:
          'Produk belum terdaftar di database Open Food Facts. Lanjutkan dengan Foto Komposisi AI.',
      };
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as OpenFoodFactsResponse;

    if (data.status !== 1 || !data.product) {
      return {
        found: false,
        barcode,
        errorMessage:
          'Produk dengan barcode ini tidak ditemukan di Open Food Facts. Coba foto label komposisi kemasan.',
      };
    }

    const product = data.product;
    const productName =
      product.product_name_id?.trim() ||
      product.product_name?.trim() ||
      product.product_name_en?.trim() ||
      `Produk ${barcode}`;

    const ingredientsText =
      product.ingredients_text_id?.trim() ||
      product.ingredients_text?.trim() ||
      product.ingredients_text_en?.trim() ||
      '';

    const analysis = analyzeHalalIngredients({
      ingredientsText,
      additivesTags: product.additives_tags,
      labelsTags: product.labels_tags,
    });

    const sampleForLanguage = ingredientsText || productName;
    const detectedLanguage = await Promise.race([
      detectLanguageFast(sampleForLanguage),
      new Promise<string>((resolve) =>
        window.setTimeout(
          () => resolve(detectScriptLanguageFallback(sampleForLanguage)),
          500
        )
      ),
    ]);

    const result: VerificationResult = {
      id: `off-${barcode}-${Date.now()}`,
      barcode,
      productName,
      brands: product.brands?.trim() || undefined,
      imageUrl: product.image_front_small_url || product.image_url || undefined,
      status: analysis.status,
      confidence: analysis.confidence,
      summary: analysis.summary,
      ingredientsText: ingredientsText || undefined,
      detectedLanguage,
      analysisDurationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      criticalIngredients: analysis.criticalIngredients,
      halalLogoDetected: analysis.halalLogoDetected,
      source: 'OPEN_FOOD_FACTS',
      isCached: false,
      checkedAt: Date.now(),
      found: true,
    };

    setCachedProduct(result);
    saveResultToHistory(result);

    return {
      found: true,
      barcode,
      result,
    };
  } catch (error) {
    const isAbort = error instanceof DOMException && error.name === 'AbortError';
    return {
      found: false,
      barcode,
      networkError: true,
      errorMessage: isAbort
        ? 'Koneksi ke Open Food Facts timeout. Periksa jaringan internet atau gunakan Foto Komposisi.'
        : 'Gagal menghubungi server Open Food Facts (offline/jaringan terganggu). Anda dapat mencoba lagi atau memfoto komposisi.',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
