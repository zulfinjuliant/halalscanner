export interface LanguageOption {
  code: string;
  label: string;
  nativeName: string;
}

export const SUPPORTED_TARGET_LANGUAGES: LanguageOption[] = [
  { code: 'id', label: 'Bahasa Indonesia', nativeName: 'Bahasa Indonesia' },
  { code: 'en', label: 'English (Inggris)', nativeName: 'English' },
  { code: 'ar', label: 'Arab (العربية)', nativeName: 'العربية' },
  { code: 'ms', label: 'Melayu', nativeName: 'Bahasa Melayu' },
  { code: 'ja', label: 'Jepang (日本語)', nativeName: '日本語' },
  { code: 'ko', label: 'Korea (한국어)', nativeName: '한국어' },
  { code: 'zh', label: 'Mandarin (中文)', nativeName: '中文' },
  { code: 'fr', label: 'Prancis (Français)', nativeName: 'Français' },
  { code: 'de', label: 'Jerman (Deutsch)', nativeName: 'Deutsch' },
  { code: 'es', label: 'Spanyol (Español)', nativeName: 'Español' },
  { code: 'tr', label: 'Turki (Türkçe)', nativeName: 'Türkçe' },
  { code: 'th', label: 'Thailand (ภาษาไทย)', nativeName: 'ภาษาไทย' },
  { code: 'ru', label: 'Rusia (Русский)', nativeName: 'Русский' },
];

const ISO3_TO_NAME: Record<string, string> = {
  ind: 'Bahasa Indonesia',
  zlm: 'Bahasa Melayu',
  msa: 'Bahasa Melayu',
  eng: 'Inggris (English)',
  arb: 'Arab (العربية)',
  ara: 'Arab (العربية)',
  jpn: 'Jepang (日本語)',
  kor: 'Korea (한국어)',
  cmn: 'Mandarin (中文)',
  zho: 'Mandarin (中文)',
  fra: 'Prancis (Français)',
  deu: 'Jerman (Deutsch)',
  spa: 'Spanyol (Español)',
  ita: 'Italia (Italiano)',
  por: 'Portugis (Português)',
  nld: 'Belanda (Nederlands)',
  tur: 'Turki (Türkçe)',
  tha: 'Thailand (ภาษาไทย)',
  vie: 'Vietnam (Tiếng Việt)',
  rus: 'Rusia (Русский)',
  hin: 'Hindi (हिन्दी)',
  ben: 'Bengali (বাংলা)',
  urd: 'Urdu (اردو)',
  fas: 'Persia (فارسی)',
  pol: 'Polandia (Polski)',
  ukr: 'Ukraina (Українська)',
  ell: 'Yunani (Ελληνικά)',
  heb: 'Ibrani (עברית)',
};

export function mapIso639ToLabel(code: string): string {
  const clean = code.trim().toLowerCase();
  return ISO3_TO_NAME[clean] || (clean === 'und' ? 'Multi-bahasa' : clean.toUpperCase());
}

/**
 * Fast 0ms Unicode script & token heuristic fallback when offline or for short ingredient strings.
 */
export function detectScriptLanguageFallback(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return 'Tidak diketahui';

  if (/[\u0600-\u06FF\u0750-\u077F]/.test(trimmed)) return 'Arab / Jawi (العربية)';
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(trimmed)) return 'Jepang (日本語)';
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(trimmed)) return 'Korea (한국어)';
  if (/[\u4E00-\u9FFF]/.test(trimmed)) return 'Mandarin (中文)';
  if (/[\u0E00-\u0E7F]/.test(trimmed)) return 'Thailand (ภาษาไทย)';
  if (/[\u0400-\u04FF]/.test(trimmed)) return 'Sirilik / Rusia';
  if (/[\u0900-\u097F]/.test(trimmed)) return 'Hindi / Devanagari';

  if (/\b(gula|garam|tepung|air|minyak|perisa|pengemulsi|komposisi|mengandung)\b/i.test(trimmed)) {
    return 'Bahasa Indonesia';
  }
  if (/\b(sucre|huile|lait|farine|sel|arôme|émulsifiant|ingrédients)\b/i.test(trimmed)) {
    return 'Prancis (Français)';
  }
  if (/\b(zucker|zutaten|milch|salz|öl|weizenmehl|aroma)\b/i.test(trimmed)) {
    return 'Jerman (Deutsch)';
  }
  if (/\b(azúcar|aceite|leche|harina|sal|ingredientes)\b/i.test(trimmed)) {
    return 'Spanyol (Español)';
  }
  if (/\b(sugar|ingredients|milk|flour|salt|palm oil|water|contains)\b/i.test(trimmed)) {
    return 'Inggris (English)';
  }

  return 'Latin / Internasional';
}

export function resolveTargetLanguageName(codeOrCustom: string): string {
  const clean = codeOrCustom.trim();
  if (!clean) return 'Bahasa Indonesia';
  const match = SUPPORTED_TARGET_LANGUAGES.find(
    (item) => item.code.toLowerCase() === clean.toLowerCase()
  );
  return match ? match.nativeName : clean;
}
