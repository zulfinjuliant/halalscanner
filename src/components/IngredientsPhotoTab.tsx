import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Camera,
  ImagePlus,
  Languages,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type { CompressedImagePayload } from '../types/halal';
import { compressImageForUpload } from '../utils/imageCompressor';
import { SUPPORTED_TARGET_LANGUAGES } from '../utils/languageUtils';

interface IngredientsPhotoTabProps {
  linkedBarcode?: string;
  targetLanguage: string;
  onTargetLanguageChange: (language: string) => void;
  onClearLinkedBarcode: () => void;
  onAnalyzePhoto: (
    image: CompressedImagePayload,
    barcode?: string,
    targetLanguage?: string
  ) => Promise<void>;
  isAnalyzing: boolean;
}

const KNOWN_CODES = new Set(SUPPORTED_TARGET_LANGUAGES.map((l) => l.code));

export function IngredientsPhotoTab({
  linkedBarcode,
  targetLanguage,
  onTargetLanguageChange,
  onClearLinkedBarcode,
  onAnalyzePhoto,
  isAnalyzing,
}: IngredientsPhotoTabProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<CompressedImagePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);

  const isPreset = KNOWN_CODES.has(targetLanguage);
  const [customMode, setCustomMode] = useState(!isPreset);
  const [customInput, setCustomInput] = useState(!isPreset ? targetLanguage : '');

  useEffect(() => {
    if (KNOWN_CODES.has(targetLanguage)) {
      setCustomMode(false);
    } else if (targetLanguage.trim()) {
      setCustomMode(true);
      setCustomInput(targetLanguage);
    }
  }, [targetLanguage]);

  const effectiveTargetLang = customMode
    ? customInput.trim() || 'Bahasa Indonesia'
    : targetLanguage;

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setIsCompressing(true);
    try {
      const compressed = await compressImageForUpload(file);
      setPreview(compressed);
      setIsCompressing(false);
      await onAnalyzePhoto(compressed, linkedBarcode, effectiveTargetLang);
    } catch (err) {
      setIsCompressing(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto komposisi. Silakan coba foto ulang.'
      );
    }
  };

  const handleReanalyze = async () => {
    if (!preview) return;
    setError(null);
    try {
      await onAnalyzePhoto(preview, linkedBarcode, effectiveTargetLang);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menganalisis foto komposisi.'
      );
    }
  };

  return (
    <div className="space-y-4">
      {linkedBarcode && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-900">
              Melengkapi produk barcode
            </p>
            <p className="text-xs font-mono tabular-nums text-emerald-700 truncate">
              {linkedBarcode}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearLinkedBarcode}
            aria-label="Lepas tautan barcode"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-emerald-700 hover:bg-emerald-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hidden native inputs for camera & gallery */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="sr-only"
        aria-label="Ambil foto label komposisi dengan kamera"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="sr-only"
        aria-label="Unggah foto label komposisi dari galeri"
      />

      {/* Capture / Upload Surface */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Foto Komposisi &amp; Terjemahan AI
          </h2>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">
            Baca daftar komposisi dari berbagai bahasa dunia (Arab, Jepang, Korea, Mandarin, Eropa, dll.), terjemahkan otomatis, dan periksa titik kritis halal.
          </p>
        </div>

        {/* Target Language Selector */}
        <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
          <label
            htmlFor="photo-target-language"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
          >
            <Languages className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Bahasa Terjemahan Hasil</span>
          </label>
          <select
            id="photo-target-language"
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
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          >
            {SUPPORTED_TARGET_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
            <option value="__custom__">Bahasa Lainnya (Tulis Sendiri)...</option>
          </select>

          {customMode && (
            <div className="pt-1">
              <label htmlFor="photo-custom-language" className="sr-only">
                Ketik nama bahasa target
              </label>
              <input
                id="photo-custom-language"
                type="text"
                value={customInput}
                onChange={(e) => {
                  setCustomInput(e.target.value);
                  if (e.target.value.trim()) {
                    onTargetLanguageChange(e.target.value.trim());
                  }
                }}
                placeholder="Contoh: Jawa, Sunda, Tagalog, Italia..."
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
          )}
        </div>

        {preview ? (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 max-h-64 flex items-center justify-center">
              <img
                src={preview.dataUrl}
                alt="Pratinjau foto komposisi produk"
                className="max-h-64 w-full object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="tabular-nums">
                Terkompresi: {preview.width}×{preview.height} px · {preview.sizeKB} KB (JPEG)
              </span>
              <button
                type="button"
                onClick={handleReanalyze}
                disabled={isAnalyzing || isCompressing}
                className="font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 min-h-[36px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Analisis Ulang</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="border border-dashed border-slate-300 rounded-2xl bg-slate-50 px-5 py-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              Unggah atau Ambil Foto Label Komposisi
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">
              Otomatis dikompresi maksimal 896px sebelum dikirim agar analisis dan terjemahan AI jauh lebih cepat.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={isAnalyzing || isCompressing}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>
              {isCompressing
                ? 'Mengompresi...'
                : isAnalyzing
                ? 'Menganalisis...'
                : 'Ambil Foto Kamera'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            disabled={isAnalyzing || isCompressing}
            className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4 shrink-0" />
            <span>Pilih dari Galeri</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}
