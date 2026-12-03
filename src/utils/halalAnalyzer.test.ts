import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeHalalIngredients,
  filterAndSearchHistory,
  hasOfficialHalalLabel,
  isValidBarcode,
  normalizeBarcode,
} from './halalAnalyzer';
import type { VerificationResult } from '../types/halal';

test('normalizeBarcode & isValidBarcode validate retail barcodes cleanly', () => {
  assert.equal(normalizeBarcode(' 8999999000000 '), '8999999000000');
  assert.equal(isValidBarcode('3017620422003'), true);
  assert.equal(isValidBarcode('abc'), false);
  assert.equal(isValidBarcode('12345678'), true);
});

test('analyzeHalalIngredients returns HALAL when en:halal is present and zero flags exist', () => {
  const res = analyzeHalalIngredients({
    ingredientsText: 'Air, gula, ekstrak teh melati, asam sitrat',
    additivesTags: ['en:e330'],
    labelsTags: ['en:halal'],
  });
  assert.equal(res.status, 'HALAL');
  assert.equal(res.halalLogoDetected, true);
  assert.equal(res.criticalIngredients.length, 0);
});

test('analyzeHalalIngredients flags HARAM for pork, alcohol, and E120 carmine', () => {
  const porkRes = analyzeHalalIngredients({
    ingredientsText: 'Wheat flour, lard, salt',
    labelsTags: ['en:halal'],
  });
  assert.equal(porkRes.status, 'HARAM');
  assert.equal(porkRes.criticalIngredients[0]?.status, 'HARAM');

  const e120Res = analyzeHalalIngredients({
    ingredientsText: 'Sugar, glucose syrup',
    additivesTags: ['en:e120'],
    labelsTags: [],
  });
  assert.equal(e120Res.status, 'HARAM');
  assert.ok(
    e120Res.criticalIngredients.some((item) => item.name.includes('E120'))
  );

  const mirinRes = analyzeHalalIngredients({
    ingredientsText: 'Soy sauce, sugar, mirin, water',
  });
  assert.equal(mirinRes.status, 'HARAM');
});

test('analyzeHalalIngredients does not falsely flag alcohol-free products', () => {
  const res = analyzeHalalIngredients({
    ingredientsText: 'Air berkarbonasi, gula, ekstrak malt, non-alcoholic flavor',
    labelsTags: ['en:halal'],
  });
  assert.equal(res.criticalIngredients.some((c) => c.status === 'HARAM'), false);
});

test('analyzeHalalIngredients flags SYUBHAT when label is missing or doubtful ingredients exist', () => {
  const noLabel = analyzeHalalIngredients({
    ingredientsText: 'Tepung terigu, gula, minyak sawit',
    labelsTags: [],
  });
  assert.equal(noLabel.status, 'SYUBHAT');
  assert.equal(noLabel.halalLogoDetected, false);

  const e471 = analyzeHalalIngredients({
    ingredientsText: 'Gula, susu bubuk, whey, gelatin, perisa vanila',
    additivesTags: ['en:e471'],
    labelsTags: ['en:halal'],
  });
  assert.equal(e471.status, 'SYUBHAT');
  assert.ok(e471.criticalIngredients.length >= 4);
});

test('hasOfficialHalalLabel recognizes halal tags across locales', () => {
  assert.equal(hasOfficialHalalLabel(['en:gluten-free', 'en:halal']), true);
  assert.equal(hasOfficialHalalLabel(['id:halal']), true);
  assert.equal(hasOfficialHalalLabel(['en:vegan']), false);
});

test('filterAndSearchHistory filters by status and search text', () => {
  const sample: VerificationResult[] = [
    {
      id: '1',
      barcode: '8990001',
      productName: 'Teh Melati Botol',
      brands: 'Sosro',
      status: 'HALAL',
      confidence: 'TINGGI',
      summary: 'Aman dikonsumsi',
      criticalIngredients: [],
      halalLogoDetected: true,
      source: 'OPEN_FOOD_FACTS',
      isCached: false,
      checkedAt: 1000,
      found: true,
    },
    {
      id: '2',
      barcode: '3017620422003',
      productName: 'Cokelat Oles Hazelnut',
      brands: 'Ferrero',
      status: 'SYUBHAT',
      confidence: 'SEDANG',
      summary: 'Mengandung perisa dan lesitin',
      criticalIngredients: [],
      halalLogoDetected: false,
      source: 'OPEN_FOOD_FACTS',
      isCached: false,
      checkedAt: 2000,
      found: true,
    },
  ];

  assert.equal(filterAndSearchHistory(sample, 'ALL', '').length, 2);
  assert.equal(filterAndSearchHistory(sample, 'HALAL', '').length, 1);
  assert.equal(filterAndSearchHistory(sample, 'ALL', 'hazelnut')[0]?.id, '2');
  assert.equal(filterAndSearchHistory(sample, 'HARAM', '').length, 0);
});

import {
  detectScriptLanguageFallback,
  mapIso639ToLabel,
  resolveTargetLanguageName,
} from './languageUtils';

test('analyzeHalalIngredients handles multilingual Open Food Facts labels', () => {
  const frenchSyubhat = analyzeHalalIngredients({
    ingredientsText: 'Sucre, huile de palme, lécithines, arôme vanille',
    labelsTags: ['en:vegetarian'],
  });
  assert.equal(frenchSyubhat.status, 'SYUBHAT');
  assert.ok(frenchSyubhat.criticalIngredients.length >= 2);

  const frenchHaram = analyzeHalalIngredients({
    ingredientsText: 'Viande de porc, sel, épices',
    labelsTags: [],
  });
  assert.equal(frenchHaram.status, 'HARAM');
});

test('analyzeHalalIngredients detects Haram and Syubhat across Arabic, Japanese, Korean, and Chinese scripts', () => {
  const japaneseHaram = analyzeHalalIngredients({
    ingredientsText: '醤油、砂糖、みりん、豚肉エキス',
  });
  assert.equal(japaneseHaram.status, 'HARAM');
  assert.ok(japaneseHaram.criticalIngredients.length >= 2);

  const koreanSyubhat = analyzeHalalIngredients({
    ingredientsText: '설탕, 정제수, 젤라틴, 향료',
  });
  assert.equal(koreanSyubhat.status, 'SYUBHAT');
  assert.ok(koreanSyubhat.criticalIngredients.some((i) => i.name === 'Gelatin'));

  const arabicHaram = analyzeHalalIngredients({
    ingredientsText: 'سكر، ماء، جيلاتين، شحم الخنزير',
  });
  assert.equal(arabicHaram.status, 'HARAM');

  const chineseSyubhat = analyzeHalalIngredients({
    ingredientsText: '白砂糖，水，明胶，食用香料',
  });
  assert.equal(chineseSyubhat.status, 'SYUBHAT');
});

test('languageUtils detects scripts and resolves ISO codes cleanly', () => {
  assert.equal(detectScriptLanguageFallback('砂糖、みりん'), 'Jepang (日本語)');
  assert.equal(detectScriptLanguageFallback('سكر وماء'), 'Arab / Jawi (العربية)');
  assert.equal(detectScriptLanguageFallback('설탕, 물'), 'Korea (한국어)');
  assert.equal(mapIso639ToLabel('jpn'), 'Jepang (日本語)');
  assert.equal(resolveTargetLanguageName('id'), 'Bahasa Indonesia');
  assert.equal(resolveTargetLanguageName('Bahasa Jawa'), 'Bahasa Jawa');
});

import {
  buildTranslationCacheKey,
  resolveSafeTranslatedStatus,
} from '../services/geminiService';

test('buildTranslationCacheKey generates deterministic keys per product and target language', () => {
  const k1 = buildTranslationCacheKey(
    {
      id: '1',
      barcode: '3017620422003',
      ingredientsText: 'Sugar, Palm Oil',
      status: 'SYUBHAT',
      halalLogoDetected: false,
    },
    'Bahasa Indonesia'
  );
  const k2 = buildTranslationCacheKey(
    {
      id: '2',
      barcode: '3017620422003',
      ingredientsText: 'Sugar, Palm Oil',
      status: 'SYUBHAT',
      halalLogoDetected: false,
    },
    'bahasa indonesia'
  );
  const k3 = buildTranslationCacheKey(
    {
      id: '1',
      barcode: '3017620422003',
      ingredientsText: 'Sugar, Palm Oil',
      status: 'SYUBHAT',
      halalLogoDetected: false,
    },
    'English'
  );
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});

test('resolveSafeTranslatedStatus never downgrades uncertified products to HALAL', () => {
  assert.equal(resolveSafeTranslatedStatus('SYUBHAT', false, 'HALAL'), 'SYUBHAT');
  assert.equal(resolveSafeTranslatedStatus('HARAM', false, 'SYUBHAT'), 'HARAM');
  assert.equal(resolveSafeTranslatedStatus('SYUBHAT', false, 'HARAM'), 'HARAM');
  assert.equal(resolveSafeTranslatedStatus('HALAL', true, 'HALAL'), 'HALAL');
});




