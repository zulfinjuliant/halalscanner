export type HalalStatus = 'HALAL' | 'SYUBHAT' | 'HARAM';

export type ConfidenceLevel = 'TINGGI' | 'SEDANG' | 'RENDAH';

export type IngredientSafetyStatus = 'AMAN' | 'SYUBHAT' | 'HARAM';

export type VerificationSource = 'CACHE' | 'OPEN_FOOD_FACTS' | 'GEMINI_AI';

export type TabKey = 'scan' | 'photo' | 'history';

export type HistoryFilter = 'ALL' | HalalStatus;

export interface CriticalIngredient {
  name: string;
  status: IngredientSafetyStatus;
  reason: string;
}

export interface VerificationResult {
  id: string;
  barcode?: string;
  productName: string;
  brands?: string;
  imageUrl?: string;
  status: HalalStatus;
  confidence: ConfidenceLevel;
  summary: string;
  ingredientsText?: string;
  translatedIngredientsText?: string;
  detectedLanguage?: string;
  targetLanguage?: string;
  analysisDurationMs?: number;
  criticalIngredients: CriticalIngredient[];
  halalLogoDetected: boolean;
  source: VerificationSource;
  isCached: boolean;
  checkedAt: number;
  found: boolean;
}

export interface BarcodeLookupOutcome {
  found: boolean;
  barcode: string;
  result?: VerificationResult;
  errorMessage?: string;
  networkError?: boolean;
}

export interface GeminiIngredientsAnalysis {
  productName: string;
  status: HalalStatus;
  confidence: ConfidenceLevel;
  summary: string;
  detectedLanguage?: string;
  originalIngredientsText?: string;
  translatedIngredientsText?: string;
  criticalIngredients: CriticalIngredient[];
  halalLogoDetected: boolean;
}

export interface ProductTranslationResponse {
  detectedLanguage: string;
  translatedProductName: string;
  translatedIngredientsText: string;
  translatedSummary: string;
  status?: HalalStatus;
  criticalIngredients: CriticalIngredient[];
}

export interface CompressedImagePayload {
  base64: string;
  mimeType: 'image/jpeg';
  dataUrl: string;
  width: number;
  height: number;
  sizeKB: number;
}
