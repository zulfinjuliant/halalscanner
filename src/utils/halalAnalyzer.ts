import type {
  ConfidenceLevel,
  CriticalIngredient,
  HalalStatus,
  HistoryFilter,
  VerificationResult,
} from '../types/halal';

interface IngredientRule {
  id: string;
  label: string;
  pattern: RegExp;
  reason: string;
  ignoreContext?: RegExp;
}

const HARAM_RULES: IngredientRule[] = [
  {
    id: 'pork',
    label: 'Babi / Pork / Porcine',
    pattern: /(\b(pork|babi|porc|porcine|swine|schwein|schweinefleisch|cerdo|carne de cerdo|domuz|daging babi|lemak babi)\b|خنزير|لحم الخنزير|豚|豚肉|ポーク|돼지|돼지고기|猪|猪肉)/i,
    reason: 'Mengandung unsur babi yang haram dikonsumsi.',
  },
  {
    id: 'lard',
    label: 'Lard (Lemak Babi)',
    pattern: /(\b(lard|saindoux|schmalz|schweineschmalz|manteca de cerdo|reuzel|domuz yağı)\b|شحم الخنزير|ラード|豚脂|라드|猪油)/i,
    reason: 'Lard merupakan lemak babi yang termasuk bahan haram.',
  },
  {
    id: 'bacon_ham',
    label: 'Bacon / Ham',
    pattern: /(\b(bacon|prosciutto|pancetta|ham|jambon|speck|jamón)\b|لحم مقدد|ベーコン|ハム|베이컨|햄|培根|火腿)/i,
    ignoreContext: /\b(halal\s+ham|turkey\s+ham|beef\s+ham|chicken\s+ham|vegetarian\s+ham)\b/i,
    reason: 'Umumnya berasal dari daging babi olahan kecuali dinyatakan khusus dari daging halal.',
  },
  {
    id: 'alcohol',
    label: 'Etanol / Alkohol',
    pattern: /(\b(ethanol|éthanol|etanol|alcohol|alcool|alkohol|alkol|ethyl alcohol|酒精)\b|كحول|إيثانول|アルコール|エタノール|酒精|알코올|에탄올|주정)/i,
    ignoreContext: /\b(non-alcohol|non-alcoholic|alcohol-free|sans\s+alcool|alkoholfrei|bebas alkohol|0%\s*alkohol)\b/i,
    reason: 'Mengandung alkohol/etanol terdeteksi pada komposisi atau aditif.',
  },
  {
    id: 'liquor',
    label: 'Minuman Beralkohol (Wine / Rum / Beer / Mirin)',
    pattern: /(\b(wine|vin|wein|vino|rum|rhum|beer|bir|bière|bier|cerveza|mirin|sake|brandy|whisky|whiskey|vodka|bourbon|champagne|angciu|sherry)\b|نبيذ|خمر|بيرة|みりん|味醂|清酒|ワイン|ラム酒|미림|맛술|와인|맥주|料酒|黄酒|葡萄酒)/i,
    ignoreContext: /\b(root\s*beer|ginger\s*beer|non-alcoholic\s*beer|vinegar|vinaigre|wine\s*vinegar)\b/i,
    reason: 'Mengandung khamr atau turunan minuman keras (wine, rum, bir, mirin, sake).',
  },
  {
    id: 'e120',
    label: 'Pewarna E120 (Carmine / Cochineal)',
    pattern: /(\b(e\s*120|carmine|carmin|karmin|cochineal|cochenille|asam karminat|karminik)\b|كارمين|コチニール|カルミン|코치닐|카민|胭脂虫红)/i,
    reason: 'Pewarna merah E120 (karmin) berasal dari serangga cochineal.',
  },
];

const SYUBHAT_RULES: IngredientRule[] = [
  {
    id: 'gelatin',
    label: 'Gelatin',
    pattern: /(\b(gelatin|gelatine|gélatine|gelatina|jelatin)\b|جيلاتين|ゼラチン|젤라틴|明胶)/i,
    reason: 'Sumber gelatin tidak dijelaskan (bisa berasal dari tulang/kulit sapi atau babi).',
  },
  {
    id: 'glycerin',
    label: 'Gliserin / Gliserol (E422)',
    pattern: /(\b(glycerin|glycerine|glycérine|glycerol|glycérol|gliserin|gliserol|glicerina|e\s*422)\b|جليسرين|جليسرول|グリセリン|글리세린|甘油)/i,
    reason: 'Gliserin dapat berasal dari lemak hewani maupun minyak nabati.',
  },
  {
    id: 'e471',
    label: 'Mono & Digliserida (E471)',
    pattern: /(\b(e\s*471|mono-?\s*and\s*di-?glycerides|mono\s*dan\s*digliserida|monoglyceride|diglyceride|乳化剤)\b|أحادي وثنائي الجليسريد|グリセリン脂肪酸エステル|모노글리세리드|单双甘油脂肪酸酯)/i,
    reason: 'Pengemulsi E471 berisiko berasal dari asam lemak hewani jika tanpa sertifikasi halal.',
  },
  {
    id: 'lecithin',
    label: 'Lesitin / Lecithin (E322)',
    pattern: /(\b(lecithin|lecithins|lécithine|lécithines|lesitin|lecitina|e\s*322)\b|ليسيثين|レシチン|레시틴|卵磷脂)/i,
    ignoreContext: /\b(soy\s*lecithin|soya\s*lecithin|lesitin\s*kedelai|sunflower\s*lecithin|大豆レシチン|대두레시틴)\b/i,
    reason: 'Lesitin tanpa keterangan sumber nabati berpotensi berasal dari kuning telur atau aditif campuran.',
  },
  {
    id: 'rennet',
    label: 'Rennet / Enzim Penggumpal',
    pattern: /(\b(rennet|présure|chymosin|lab)\b|منفحة|レンネット|렌넷|凝乳酶)/i,
    ignoreContext: /\b(microbial\s*rennet|vegetarian\s*rennet|rennet\s*nabati)\b/i,
    reason: 'Rennet pada keju/produk susu bisa berasal dari lambung hewan.',
  },
  {
    id: 'whey',
    label: 'Whey / Bubuk Whey',
    pattern: /(\b(whey|lactosérum|molke|suero)\b|مصل اللبن|ホエイ|乳清|유청)/i,
    reason: 'Whey merupakan produk sampingan pembuatan keju yang perlu dipastikan sumber enzimnya.',
  },
  {
    id: 'shortening',
    label: 'Shortening / Lemak Reroti',
    pattern: /(\b(shortening|lemak\s*reroti)\b|سمن نباتي|ショートニング|쇼트닝|起酥油)/i,
    reason: 'Shortening dapat menggunakan campuran lemak hewani atau minyak nabati.',
  },
  {
    id: 'flavoring',
    label: 'Perisa / Flavoring Tidak Spesifik',
    pattern: /(\b(perisa(\s+(sintetik|alami|identik\s+alami|makanan))?|flavouring|flavoring|flavour|flavor|aroma|arôme|arômes)\b|نكهة|香料|향료|香精)/i,
    reason: 'Perisa sering menggunakan pelarut atau bahan pembawa yang perlu verifikasi kehalalan.',
  },
];

const HALAL_LABEL_TAGS = new Set([
  'en:halal',
  'id:halal',
  'ms:halal',
  'ar:halal',
  'fr:halal',
  'halal',
]);

export function normalizeBarcode(raw: string): string {
  return raw.replace(/\s+/g, '').trim();
}

export function isValidBarcode(code: string): boolean {
  const normalized = normalizeBarcode(code);
  return /^[0-9A-Za-z\-_.]{4,32}$/.test(normalized);
}

export function hasOfficialHalalLabel(labelsTags?: string[]): boolean {
  if (!Array.isArray(labelsTags)) {
    return false;
  }
  return labelsTags.some((tag) => {
    const clean = tag.trim().toLowerCase();
    return HALAL_LABEL_TAGS.has(clean) || clean.endsWith(':halal');
  });
}

function normalizeTextForRule(text: string): string {
  return text.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function matchesRule(combinedText: string, rule: IngredientRule): boolean {
  const matched = rule.pattern.test(combinedText);
  if (!matched) {
    return false;
  }
  if (rule.ignoreContext && rule.ignoreContext.test(combinedText)) {
    return false;
  }
  return true;
}

export interface IngredientAnalysisInput {
  ingredientsText?: string;
  additivesTags?: string[];
  labelsTags?: string[];
}

export interface IngredientAnalysisOutput {
  status: 'HALAL' | 'SYUBHAT' | 'HARAM';
  confidence: ConfidenceLevel;
  summary: string;
  criticalIngredients: CriticalIngredient[];
  halalLogoDetected: boolean;
}

export function analyzeHalalIngredients(
  input: IngredientAnalysisInput
): IngredientAnalysisOutput {
  const ingredientsText = (input.ingredientsText ?? '').trim();
  const additivesTags = Array.isArray(input.additivesTags) ? input.additivesTags : [];
  const halalLabelPresent = hasOfficialHalalLabel(input.labelsTags);

  const normalizedAdditives = additivesTags
    .map((tag) => tag.replace(/^[a-z]{2}:/i, '').trim())
    .join(' ');

  const combinedText = normalizeTextForRule(`${ingredientsText} ${normalizedAdditives}`);

  const criticalIngredients: CriticalIngredient[] = [];
  let hasHaram = false;
  let hasSyubhat = false;

  for (const rule of HARAM_RULES) {
    if (matchesRule(combinedText, rule)) {
      hasHaram = true;
      criticalIngredients.push({
        name: rule.label,
        status: 'HARAM',
        reason: rule.reason,
      });
    }
  }

  for (const rule of SYUBHAT_RULES) {
    if (matchesRule(combinedText, rule)) {
      hasSyubhat = true;
      criticalIngredients.push({
        name: rule.label,
        status: 'SYUBHAT',
        reason: rule.reason,
      });
    }
  }

  let status: HalalStatus = 'SYUBHAT';
  let confidence: ConfidenceLevel = 'SEDANG';
  let summary = '';

  if (hasHaram) {
    status = 'HARAM';
    confidence = 'TINGGI';
    summary =
      'Terdeteksi bahan atau aditif kritis yang bersifat haram/non-halal pada daftar komposisi.';
  } else if (hasSyubhat) {
    status = 'SYUBHAT';
    confidence = ingredientsText ? 'SEDANG' : 'RENDAH';
    summary = halalLabelPresent
      ? 'Produk bertanda halal di database, namun mengandung titik kritis bahan yang perlu dicocokkan dengan logo halal kemasan.'
      : 'Mengandung bahan titik kritis (syubhat) dan belum memiliki label halal resmi di database.';
  } else if (halalLabelPresent) {
    status = 'HALAL';
    confidence = ingredientsText ? 'TINGGI' : 'SEDANG';
    summary =
      'Tercatat memiliki label Halal di Open Food Facts dan tidak ditemukan bahan kritis haram atau syubhat.';
  } else {
    status = 'SYUBHAT';
    confidence = ingredientsText ? 'SEDANG' : 'RENDAH';
    summary = ingredientsText
      ? 'Tidak ditemukan bahan haram langsung, namun label Halal resmi belum tercantum di database Open Food Facts.'
      : 'Data komposisi dan label Halal belum lengkap di database. Periksa logo BPJPH/MUI pada kemasan fisik.';
  }

  return {
    status,
    confidence,
    summary,
    criticalIngredients,
    halalLogoDetected: halalLabelPresent,
  };
}

export function filterAndSearchHistory(
  items: VerificationResult[],
  filter: HistoryFilter,
  query: string
): VerificationResult[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter !== 'ALL' && item.status !== filter) {
      return false;
    }
    if (!q) {
      return true;
    }
    const haystack = [
      item.productName,
      item.brands ?? '',
      item.barcode ?? '',
      item.summary,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
