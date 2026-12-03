import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Camera, History, ScanBarcode, ShieldCheck } from 'lucide-react';
import { BarcodeScannerTab } from './components/BarcodeScannerTab';
import { ResultCard } from './components/ResultCard';

const HistoryTab = lazy(() =>
  import('./components/HistoryTab').then((m) => ({ default: m.HistoryTab }))
);
const IngredientsPhotoTab = lazy(() =>
  import('./components/IngredientsPhotoTab').then((m) => ({
    default: m.IngredientsPhotoTab,
  }))
);
import { analyzeIngredientsPhoto, translateProductResult } from './services/geminiService';
import {
  clearScanHistory,
  deleteHistoryItem,
  getScanHistory,
  verifyBarcode,
} from './services/halalService';
import { loadFrancFromJsDelivr } from './services/jsdelivrService';
import { prewarmScanner } from './services/scannerService';
import type {
  BarcodeLookupOutcome,
  CompressedImagePayload,
  TabKey,
  VerificationResult,
} from './types/halal';
import { resolveTargetLanguageName } from './utils/languageUtils';

const NAV_TABS: { key: TabKey; label: string; Icon: typeof ScanBarcode }[] = [
  { key: 'scan', label: 'Scan Barcode', Icon: ScanBarcode },
  { key: 'photo', label: 'Foto Komposisi', Icon: Camera },
  { key: 'history', label: 'Riwayat', Icon: History },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('scan');
  const [history, setHistory] = useState<VerificationResult[]>([]);
  const [currentResult, setCurrentResult] = useState<VerificationResult | null>(null);
  const [lookupOutcome, setLookupOutcome] = useState<BarcodeLookupOutcome | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState<string | undefined>(undefined);
  const [linkedBarcode, setLinkedBarcode] = useState<string | undefined>(undefined);
  const [mobileResultOpen, setMobileResultOpen] = useState(false);

  const [targetLanguage, setTargetLanguage] = useState<string>('id');
  const [isTranslating, setIsTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);

  const activeResultIdRef = useRef<string | null>(null);
  activeResultIdRef.current = currentResult?.id ?? null;

  useEffect(() => {
    setHistory(getScanHistory());
    prewarmScanner();
    void loadFrancFromJsDelivr();
  }, []);

  const handleTranslateResult = useCallback(
    async (resultToTranslate: VerificationResult, lang: string, silent = false) => {
      setIsTranslating(true);
      if (!silent) {
        setTranslationError(null);
      }

      try {
        const translated = await translateProductResult(resultToTranslate, lang);
        if (activeResultIdRef.current === resultToTranslate.id) {
          setCurrentResult(translated);
        }
        setHistory(getScanHistory());
      } catch (err) {
        if (!silent) {
          setTranslationError(
            err instanceof Error
              ? err.message
              : 'Gagal menerjemahkan informasi produk.'
          );
        }
      } finally {
        setIsTranslating(false);
      }
    },
    []
  );

  const handleVerifyBarcode = useCallback(
    async (barcode: string, forceRefresh = false) => {
      setIsVerifying(true);
      setTranslationError(null);
      setLoadingLabel(
        forceRefresh
          ? `Memperbarui data ${barcode}...`
          : `Memeriksa barcode ${barcode}...`
      );
      setLookupOutcome(null);
      setMobileResultOpen(true);

      const outcome = await verifyBarcode(barcode, { forceRefresh });
      setLookupOutcome(outcome);

      if (outcome.found && outcome.result) {
        setCurrentResult(outcome.result);
        setHistory(getScanHistory());
        setIsVerifying(false);
        setLoadingLabel(undefined);

        // Background auto-translate when Open Food Facts ingredients are in a different language
        const resolvedTarget = resolveTargetLanguageName(targetLanguage);
        const detected = outcome.result.detectedLanguage?.toLowerCase() ?? '';
        const needsTranslation =
          Boolean(outcome.result.ingredientsText) &&
          !outcome.result.translatedIngredientsText &&
          (!detected || !detected.includes(resolvedTarget.toLowerCase()));

        if (needsTranslation) {
          void handleTranslateResult(outcome.result, targetLanguage, true);
        }
      } else {
        setCurrentResult(null);
        setIsVerifying(false);
        setLoadingLabel(undefined);
      }
    },
    [handleTranslateResult, targetLanguage]
  );

  const handleAnalyzePhoto = useCallback(
    async (image: CompressedImagePayload, barcode?: string, langOverride?: string) => {
      setIsVerifying(true);
      setTranslationError(null);
      setLoadingLabel('Membaca & menerjemahkan komposisi dengan AI...');
      setLookupOutcome(null);
      setMobileResultOpen(true);

      try {
        const result = await analyzeIngredientsPhoto(image, {
          barcode,
          targetLanguage: langOverride || targetLanguage,
        });
        setCurrentResult(result);
        setHistory(getScanHistory());
        setLinkedBarcode(undefined);
      } finally {
        setIsVerifying(false);
        setLoadingLabel(undefined);
      }
    },
    [targetLanguage]
  );

  const handleFallbackToPhoto = useCallback((barcode?: string) => {
    setLinkedBarcode(barcode);
    setMobileResultOpen(false);
    setActiveTab('photo');
  }, []);

  const handleSelectHistoryItem = useCallback((item: VerificationResult) => {
    setLookupOutcome(null);
    setTranslationError(null);
    setCurrentResult(item);
    setMobileResultOpen(true);
  }, []);

  const handleDeleteHistoryItem = useCallback(
    (id: string) => {
      const updated = deleteHistoryItem(id);
      setHistory(updated);
      if (currentResult?.id === id) {
        setCurrentResult(null);
        setMobileResultOpen(false);
      }
    },
    [currentResult?.id]
  );

  const handleClearHistory = useCallback(() => {
    clearScanHistory();
    setHistory([]);
    setCurrentResult(null);
    setLookupOutcome(null);
    setTranslationError(null);
    setMobileResultOpen(false);
  }, []);

  const handleResetScan = useCallback(() => {
    setActiveTab('scan');
    setCurrentResult(null);
    setLookupOutcome(null);
    setTranslationError(null);
    setMobileResultOpen(false);
  }, []);

  const hasResultToDisplay = Boolean(
    isVerifying || currentResult || (lookupOutcome && !lookupOutcome.found)
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 pt-[env(safe-area-inset-top)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-12 lg:h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleResetScan();
            }}
            className="inline-flex items-center gap-2 text-base lg:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <span>Halal Scanner</span>
          </a>

          <nav
            aria-label="Navigasi utama desktop"
            className="hidden lg:flex items-center gap-6"
          >
            {NAV_TABS.map(({ key, label }) => {
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`h-14 px-1 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                  {key === 'history' && history.length > 0 ? ` (${history.length})` : ''}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center shrink-0">
            <button
              type="button"
              onClick={handleResetScan}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Pindai Produk
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="top"
        className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 pb-24 lg:py-6"
      >
        <div className="flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:gap-6 lg:items-start">
          {/* Result Panel: top on mobile when active, sticky right column on desktop */}
          <aside
            aria-label="Panel hasil verifikasi"
            className={`order-1 lg:order-2 lg:col-span-6 lg:sticky lg:top-20 ${
              mobileResultOpen && hasResultToDisplay ? 'block' : 'hidden lg:block'
            }`}
          >
            <ResultCard
              result={currentResult}
              lookupOutcome={lookupOutcome}
              isLoading={isVerifying}
              loadingLabel={loadingLabel}
              targetLanguage={targetLanguage}
              onTargetLanguageChange={setTargetLanguage}
              onTranslateResult={(res, lang) => handleTranslateResult(res, lang, false)}
              isTranslating={isTranslating}
              translationError={translationError}
              onForceRefresh={(code) => handleVerifyBarcode(code, true)}
              onFallbackToPhoto={handleFallbackToPhoto}
              onDismiss={() => setMobileResultOpen(false)}
            />
          </aside>

          {/* Primary Interactive Pane */}
          <div className="order-2 lg:order-1 lg:col-span-6 space-y-4">
            {activeTab === 'scan' && (
              <BarcodeScannerTab
                onBarcodeDetected={(code) => handleVerifyBarcode(code, false)}
                isVerifying={isVerifying}
              />
            )}

            {activeTab === 'photo' && (
              <Suspense
                fallback={
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
                    Memuat pemindai foto komposisi...
                  </div>
                }
              >
                <IngredientsPhotoTab
                  linkedBarcode={linkedBarcode}
                  targetLanguage={targetLanguage}
                  onTargetLanguageChange={setTargetLanguage}
                  onClearLinkedBarcode={() => setLinkedBarcode(undefined)}
                  onAnalyzePhoto={handleAnalyzePhoto}
                  isAnalyzing={isVerifying}
                />
              </Suspense>
            )}

            {activeTab === 'history' && (
              <Suspense
                fallback={
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
                    Memuat riwayat pemindaian...
                  </div>
                }
              >
                <HistoryTab
                  items={history}
                  selectedId={currentResult?.id}
                  onSelectItem={handleSelectHistoryItem}
                  onDeleteItem={handleDeleteHistoryItem}
                  onClearAll={handleClearHistory}
                />
              </Suspense>
            )}
          </div>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigasi bawah seluler"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3 h-16 max-w-lg mx-auto">
          {NAV_TABS.map(({ key, label, Icon }) => {
            const isActive = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveTab(key);
                  if (key !== 'history') {
                    setMobileResultOpen(false);
                  }
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 px-2 transition-colors ${
                  isActive
                    ? 'text-emerald-600'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.4 : 2} />
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
