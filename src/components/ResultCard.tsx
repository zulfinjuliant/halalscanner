import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  HelpCircle,
  Languages,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  BarcodeLookupOutcome,
  HalalStatus,
  IngredientSafetyStatus,
  VerificationResult,
} from '../types/halal';
import { SUPPORTED_TARGET_LANGUAGES } from '../utils/languageUtils';

interface ResultCardProps {
  result: VerificationResult | null;
  lookupOutcome: BarcodeLookupOutcome | null;
  isLoading: boolean;
  loadingLabel?: string;
  targetLanguage: string;
  onTargetLanguageChange: (language: string) => void;
  onTranslateResult: (result: VerificationResult, targetLanguage: string) => Promise<void>;
  isTranslating?: boolean;
  translationError?: string | null;
  onForceRefresh?: (barcode: string) => void;
  onFallbackToPhoto: (barcode?: string) => void;
  onDismiss?: () => void;
}

const KNOWN_CODES = new Set(SUPPORTED_TARGET_LANGUAGES.map((l) => l.code));

const STATUS_THEMES: Record<
  HalalStatus,
  {
    bannerBg: string;
    label: string;
    sublabel: string;
    Icon: typeof CheckCircle2;
  }
> = {
  HALAL: {
    bannerBg: 'bg-emerald-600 text-white',
    label: 'HALAL',
    sublabel: 'Terindikasi aman & terverifikasi halal',
    Icon: CheckCircle2,
  },
  SYUBHAT: {
    bannerBg: 'bg-amber-600 text-white',
    label: 'SYUBHAT / PERLU CEK',
    sublabel: 'Mengandung titik kritis atau label belum lengkap',
    Icon: AlertTriangle,
  },
  HARAM: {
    bannerBg: 'bg-red-600 text-white',
    label: 'HARAM / NON-HALAL',
    sublabel: 'Terdeteksi bahan terlarang dalam komposisi',
    Icon: XCircle,
  },
};

const INGREDIENT_STATUS_STYLES: Record<
  IngredientSafetyStatus,
  {
    textClass: string;
    label: string;
    Icon: typeof CheckCircle2;
  }
> = {
  AMAN: {
    textClass: 'text-emerald-700',
    label: 'AMAN',
    Icon: CheckCircle2,
  },
  SYUBHAT: {
    textClass: 'text-amber-700',
    label: 'SYUBHAT',
    Icon: AlertTriangle,
  },
  HARAM: {
    textClass: 'text-red-700',
    label: 'HARAM',
    Icon: XCircle,
  },
};

function formatSourceLabel(source: VerificationResult['source']): string {
  switch (source) {
    case 'CACHE':
      return 'Cache Lokal';
    case 'OPEN_FOOD_FACTS':
      return 'Open Food Facts';
    case 'GEMINI_AI':
      return 'AI Foto Komposisi';
  }
}

function formatDurationMs(ms?: number): string | null {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return null;
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} dtk`;
}

export function ResultCard({
  result,
  lookupOutcome,
  isLoading,
  loadingLabel,
  targetLanguage,
  onTargetLanguageChange,
  onTranslateResult,
  isTranslating = false,
  translationError,
  onForceRefresh,
  onFallbackToPhoto,
  onDismiss,
}: ResultCardProps) {
  const [imgError, setImgError] = useState(false);
  const [showRawIngredients, setShowRawIngredients] = useState(false);

  const isPreset = KNOWN_CODES.has(targetLanguage);
  const [customMode, setCustomMode] = useState(!isPreset);
  const [customInput, setCustomInput] = useState(!isPreset ? targetLanguage : '');

  useEffect(() => {
    setImgError(false);
    setShowRawIngredients(false);
  }, [result?.id]);

  useEffect(() => {
    if (KNOWN_CODES.has(targetLanguage)) {
      setCustomMode(false);
    } else if (targetLanguage.trim()) {
      setCustomMode(true);
      setCustomInput(targetLanguage);
    }
  }, [targetLanguage]);

  if (isLoading) {
    return (
      <div
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
            <RefreshCw className="w-5 h-5 text-emerald-600 animate-spin" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {loadingLabel || 'Memverifikasi produk...'}
            </p>
            <p className="text-xs text-slate-500">
              Memeriksa cache lokal, deteksi bahasa &amp; basis data bahan pangan
            </p>
          </div>
        </div>
        <div className="space-y-3 animate-pulse">
          <div className="h-14 bg-slate-100 rounded-xl" />
          <div className="h-4 bg-slate-100 rounded w-3/4" />
          <div className="h-4 bg-slate-100 rounded w-1/2" />
        </div>
      </div>
    );
  }

  if (lookupOutcome && !lookupOutcome.found) {
    const isNetwork = Boolean(lookupOutcome.networkError);
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
      >
        <div className="bg-slate-800 text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {isNetwork ? (
              <WifiOff className="w-6 h-6 text-amber-300 shrink-0" />
            ) : (
              <HelpCircle className="w-6 h-6 text-amber-300 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight">
                {isNetwork ? 'Koneksi Jaringan Terganggu' : 'Produk Tidak Ditemukan'}
              </p>
              {lookupOutcome.barcode && (
                <p className="text-xs text-slate-300 font-mono tabular-nums truncate">
                  Barcode: {lookupOutcome.barcode}
                </p>
              )}
            </div>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup hasil pencarian"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">
            {lookupOutcome.errorMessage ||
              'Barcode ini belum terdaftar di Open Food Facts (umum terjadi pada produk UMKM lokal atau produk baru).'}
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => onFallbackToPhoto(lookupOutcome.barcode)}
              className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Lanjut Foto Komposisi</span>
            </button>

            {isNetwork && lookupOutcome.barcode && onForceRefresh && (
              <button
                type="button"
                onClick={() => onForceRefresh(lookupOutcome.barcode)}
                className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                <span>Coba Lagi</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  if (!result) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="text-base font-semibold text-slate-900 mb-1">
          Siap Memeriksa Kehalalan Produk
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Arahkan kamera ke barcode kemasan, masukkan nomor barcode secara manual, atau foto daftar komposisi berbagai bahasa untuk analisis &amp; terjemahan AI.
        </p>
      </div>
    );
  }

  const theme = STATUS_THEMES[result.status];
  const StatusIcon = theme.Icon;
  const formattedTime = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(result.checkedAt));
  const durationLabel = formatDurationMs(result.analysisDurationMs);
  const effectiveLang = customMode ? customInput.trim() : targetLanguage;

  return (
    <motion.section
      key={result.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      aria-label={`Hasil verifikasi ${result.productName}`}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
    >
      {/* High-contrast semantic status banner */}
      <div className={`${theme.bannerBg} px-5 py-4 flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          <StatusIcon className="w-7 h-7 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight leading-tight">
              {theme.label}
            </h2>
            <p className="text-xs text-white/90 truncate">{theme.sublabel}</p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Tutup hasil produk"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/85 hover:text-white hover:bg-white/15 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Product Identity & Clean Unboxed Metadata */}
      <div className="p-5 space-y-5">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
            {result.imageUrl && !imgError ? (
              <img
                src={result.imageUrl}
                alt={result.productName}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Package className="w-7 h-7 text-slate-400" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-slate-900 leading-snug">
              {result.productName}
            </h3>
            {result.brands && (
              <p className="text-sm font-medium text-slate-600 mt-0.5">
                {result.brands}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-1.5">
              {result.barcode && (
                <>
                  <span className="font-mono tabular-nums text-slate-700">
                    {result.barcode}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{formatSourceLabel(result.source)}</span>
              {result.isCached && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <Database className="w-3.5 h-3.5" />
                    Tersimpan Offline
                  </span>
                </>
              )}
              {result.detectedLanguage && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700 font-medium">
                    Bahasa: {result.detectedLanguage}
                  </span>
                </>
              )}
              {durationLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-emerald-700 font-semibold">
                    {durationLabel}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Keyakinan {result.confidence.toLowerCase()}</span>
            </div>
          </div>
        </div>

        {/* Summary & Halal Logo Check */}
        <div className="border-t border-slate-100 pt-4 space-y-2.5">
          <p className="text-sm text-slate-700 leading-relaxed">{result.summary}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium">
              {result.halalLogoDetected ? (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-emerald-800">
                    Logo / Label Halal resmi terdeteksi
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="text-amber-800">
                    Logo Halal resmi belum terdeteksi
                  </span>
                </>
              )}
            </span>
            <span className="text-slate-400 tabular-nums">{formattedTime}</span>
          </div>
        </div>

        {/* Multilingual Translation Output & On-Demand Translator */}
        {(result.ingredientsText || result.translatedIngredientsText || result.summary) && (
          <div className="border-t border-slate-100 pt-4 space-y-3">
            {result.translatedIngredientsText && (
              <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-emerald-900 inline-flex items-center gap-1.5">
                    <Languages className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>
                      Terjemahan Komposisi ({result.targetLanguage || 'Bahasa Indonesia'})
                    </span>
                  </p>
                </div>
                <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                  {result.translatedIngredientsText}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 min-w-0">
                  <label htmlFor="result-target-language" className="sr-only">
                    Pilih bahasa terjemahan
                  </label>
                  <select
                    id="result-target-language"
                    value={customMode ? '__custom__' : targetLanguage}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setCustomMode(true);
                        if (customInput.trim()) {
                          onTargetLanguageChange(customInput.trim());
                        }
                      } else {
                        setCustomMode(false);
                        onTargetLanguageChange(val);
                      }
                    }}
                    disabled={isTranslating}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  >
                    {SUPPORTED_TARGET_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                    <option value="__custom__">Bahasa Lainnya (Tulis Sendiri)...</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => onTranslateResult(result, effectiveLang)}
                  disabled={isTranslating || !effectiveLang}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-emerald-600 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 font-semibold text-sm inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Languages className="w-4 h-4 shrink-0" />
                  <span>{isTranslating ? 'Menerjemahkan...' : 'Terjemahkan'}</span>
                </button>
              </div>

              {customMode && (
                <div>
                  <label htmlFor="result-custom-language" className="sr-only">
                    Tulis nama bahasa terjemahan
                  </label>
                  <input
                    id="result-custom-language"
                    type="text"
                    value={customInput}
                    onChange={(e) => {
                      setCustomInput(e.target.value);
                      if (e.target.value.trim()) {
                        onTargetLanguageChange(e.target.value.trim());
                      }
                    }}
                    placeholder="Ketik bahasa apa pun (mis. Jawa, Sunda, Urdu, Hindi)..."
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              )}

              {translationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{translationError}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Critical Ingredients Breakdown (Titik Kritis Bahan) */}
        <div className="border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h4 className="text-sm font-semibold text-slate-900">
              Titik Kritis Bahan
            </h4>
            <span className="text-xs text-slate-500 tabular-nums">
              {result.criticalIngredients.length} temuan
            </span>
          </div>

          {result.criticalIngredients.length === 0 ? (
            <p className="text-sm text-slate-600 bg-slate-50 rounded-xl px-4 py-3">
              Tidak ditemukan bahan haram atau titik kritis syubhat pada komposisi yang terbaca.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {result.criticalIngredients.map((item, idx) => {
                const style = INGREDIENT_STATUS_STYLES[item.status] ?? INGREDIENT_STATUS_STYLES.SYUBHAT;
                const ItemIcon = style.Icon;
                return (
                  <li key={`${item.name}-${idx}`} className="px-4 py-3 bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {item.name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold shrink-0 ${style.textClass}`}
                      >
                        <ItemIcon className="w-3.5 h-3.5" />
                        {style.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {item.reason}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Raw Ingredients Toggle */}
        {result.ingredientsText && (
          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setShowRawIngredients((prev) => !prev)}
              aria-expanded={showRawIngredients}
              className="w-full min-h-[44px] flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900 py-1"
            >
              <span>
                Teks Komposisi Asli
                {result.detectedLanguage ? ` (${result.detectedLanguage})` : ''}
              </span>
              {showRawIngredients ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>
            {showRawIngredients && (
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-xl p-3 mt-1">
                {result.ingredientsText}
              </p>
            )}
          </div>
        )}

        {/* Action Row: Force Refresh or AI Photo Check */}
        <div className="flex flex-wrap gap-2.5 pt-1">
          {result.barcode && onForceRefresh && (
            <button
              type="button"
              onClick={() => onForceRefresh(result.barcode!)}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Perbarui Data</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onFallbackToPhoto(result.barcode)}
            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>Verifikasi Foto Komposisi</span>
          </button>
        </div>

        {/* Disclaimer Footer */}
        <p className="text-xs text-slate-500 leading-relaxed border-t border-slate-100 pt-3">
          Catatan: Hasil analisis AI dan database bersifat skrining awal. Selalu pastikan logo Halal resmi BPJPH/MUI tercantum pada kemasan produk sebelum dikonsumsi.
        </p>
      </div>
    </motion.section>
  );
}
