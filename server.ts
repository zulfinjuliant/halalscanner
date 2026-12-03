import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 5 * 1024 * 1024;
const MAX_TRANSLATE_TEXT_LENGTH = 8000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    let raw = error.message;
    try {
      const parsed = JSON.parse(error.message) as {
        error?: { message?: string };
      };
      if (parsed?.error?.message) {
        raw = parsed.error.message;
      }
    } catch {
      // Keep raw error message
    }
    if (/high demand|503|UNAVAILABLE/i.test(raw)) {
      return 'Server AI sedang mengalami lonjakan permintaan sementara. Silakan coba lagi beberapa detik lagi.';
    }
    return raw;
  }
  return fallback;
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : '';
  return /503|429|UNAVAILABLE|high demand|RESOURCE_EXHAUSTED|overloaded/i.test(msg);
}

async function generateFastJson(
  ai: GoogleGenAI,
  contents: unknown,
  responseSchema: Record<string, unknown>
): Promise<string> {
  // Interleave models so any transient spike on one immediately fails over to the other
  const sequence: { model: string; thinkingLevel: ThinkingLevel; delayMs: number }[] = [
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 0 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 350 },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 700 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 1100 },
  ];

  let lastError: unknown = null;

  for (const step of sequence) {
    if (step.delayMs > 0) {
      await new Promise((r) => setTimeout(r, step.delayMs));
    }
    try {
      const response = await ai.models.generateContent({
        model: step.model,
        contents: contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
        config: {
          thinkingConfig: { thinkingLevel: step.thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: responseSchema as never,
        },
      });

      const text = (response.text ?? '').trim();
      if (text) {
        return text;
      }
    } catch (err) {
      lastError = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }

  if (lastError) {
    throw lastError;
  }
  throw new Error('Model AI tidak mengembalikan hasil analisis.');
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-ingredients', async (req, res) => {
    try {
      const { imageBase64, mimeType, barcode, targetLanguage } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({
          error: 'Gambar komposisi tidak ditemukan. Silakan unggah atau ambil foto ulang.',
        });
        return;
      }

      if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Format gambar harus JPEG, PNG, atau WebP.',
        });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
      if (cleanBase64.length > MAX_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
        res.status(400).json({
          error: 'Ukuran atau encoding gambar tidak valid.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Layanan analisis AI belum dikonfigurasi. Pastikan GEMINI_API_KEY tersedia pada Secrets.',
        });
        return;
      }

      const resolvedTargetLang =
        typeof targetLanguage === 'string' && targetLanguage.trim()
          ? targetLanguage.trim().slice(0, 60)
          : 'Bahasa Indonesia';

      const barcodeHint =
        typeof barcode === 'string' && barcode.trim()
          ? `Barcode: ${barcode.trim()}. `
          : '';

      const prompt = `${barcodeHint}Anda adalah ahli pembacaan label pangan dan skrining kehalalan multibahasa (mendukung SEMUA bahasa dan aksara dunia: Arab, Jepang, Korea, Mandarin, Thailand, Rusia/Sirilik, Prancis, Jerman, Spanyol, Turki, Inggris, Indonesia, Melayu, dll).

Tugas:
1. Baca teks kemasan & daftar komposisi (ingredients) dalam bahasa aslinya apa pun aksaranya, lalu tulis di originalIngredientsText.
2. Identifikasi bahasa asli kemasan di detectedLanguage (contoh: "Jepang (日本語)", "Arab (العربية)", "Inggris (English)").
3. Terjemahkan seluruh daftar komposisi secara akurat ke dalam bahasa target: "${resolvedTargetLang}" pada translatedIngredientsText.
4. Tulis productName, summary, dan setiap reason pada criticalIngredients dalam bahasa target: "${resolvedTargetLang}".
5. Cek logo Halal resmi (BPJPH, MUI, JAKIM, MUIS, Halal global) -> halalLogoDetected = true hanya jika logo terlihat jelas.
6. Klasifikasi kehalalan:
   - HARAM: babi/pork/lard/bacon/ham/porcine/豚肉/خنزير, alkohol/etanol/mirin/みりん/wine/rum/bir, E120 (karmin/cochineal).
   - SYUBHAT: gelatin/ゼラチン tanpa keterangan halal, gliserin/E422, E471, lesitin tanpa sumber nabati, rennet, whey, shortening, perisa tidak spesifik tanpa logo halal.
   - HALAL: bebas bahan haram/syubhat dan aman/berlogo halal.
   - Jika gambar buram/tidak terbaca, set confidence="RENDAH", status="SYUBHAT".`;

      const schema = {
        type: Type.OBJECT,
        properties: {
          productName: { type: Type.STRING },
          detectedLanguage: { type: Type.STRING },
          originalIngredientsText: { type: Type.STRING },
          translatedIngredientsText: { type: Type.STRING },
          status: { type: Type.STRING, enum: ['HALAL', 'SYUBHAT', 'HARAM'] },
          confidence: { type: Type.STRING, enum: ['TINGGI', 'SEDANG', 'RENDAH'] },
          summary: { type: Type.STRING },
          criticalIngredients: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                status: { type: Type.STRING, enum: ['AMAN', 'SYUBHAT', 'HARAM'] },
                reason: { type: Type.STRING },
              },
              required: ['name', 'status', 'reason'],
            },
          },
          halalLogoDetected: { type: Type.BOOLEAN },
        },
        required: [
          'productName',
          'detectedLanguage',
          'originalIngredientsText',
          'translatedIngredientsText',
          'status',
          'confidence',
          'summary',
          'criticalIngredients',
          'halalLogoDetected',
        ],
      };

      const rawText = await generateFastJson(
        ai,
        {
          parts: [
            { inlineData: { mimeType, data: cleanBase64 } },
            { text: prompt },
          ],
        },
        schema
      );

      res.json(JSON.parse(rawText));
    } catch (error) {
      console.error('Error in /api/analyze-ingredients:', error);
      const statusCode = isTransientGeminiError(error) ? 503 : 500;
      res.status(statusCode).json({
        error: formatGeminiError(error, 'Gagal menganalisis foto komposisi dengan AI.'),
      });
    }
  });

  app.post('/api/translate-product', async (req, res) => {
    try {
      const {
        productName,
        ingredientsText,
        summary,
        targetLanguage,
        criticalIngredients,
        halalLogoDetected,
        currentStatus,
      } = req.body ?? {};

      const resolvedTargetLang =
        typeof targetLanguage === 'string' && targetLanguage.trim()
          ? targetLanguage.trim().slice(0, 60)
          : 'Bahasa Indonesia';

      const cleanIngredients =
        typeof ingredientsText === 'string'
          ? ingredientsText.trim().slice(0, MAX_TRANSLATE_TEXT_LENGTH)
          : '';
      const cleanSummary =
        typeof summary === 'string' ? summary.trim().slice(0, 2000) : '';
      const cleanName =
        typeof productName === 'string' ? productName.trim().slice(0, 300) : 'Produk';

      if (!cleanIngredients && !cleanSummary) {
        res.status(400).json({
          error: 'Tidak ada teks komposisi atau ringkasan untuk diterjemahkan.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Layanan terjemahan AI belum dikonfigurasi. Pastikan GEMINI_API_KEY tersedia pada Secrets.',
        });
        return;
      }

      const existingFlags = Array.isArray(criticalIngredients)
        ? JSON.stringify(criticalIngredients).slice(0, 2000)
        : '[]';

      const logoFlag = Boolean(halalLogoDetected);
      const statusLabel = typeof currentStatus === 'string' ? currentStatus : 'SYUBHAT';

      const prompt = `Deteksi bahasa asli dari data produk ini dan terjemahkan ke bahasa target "${resolvedTargetLang}".
Aturan penting:
1. Terjemahkan nama produk, komposisi asli, ringkasan, dan seluruh item pada "Temuan awal" ke bahasa "${resolvedTargetLang}". JANGAN menghapus temuan yang sudah ada.
2. Evaluasi juga komposisi asli jika ada bahan haram (babi, lemak babi/lard, alkohol/mirin/wine, E120 karmin) atau syubhat (gelatin, gliserin/E422, E471, lesitin non-nabati, rennet, whey, shortening, perisa).
3. Logo Halal resmi terdeteksi: ${logoFlag ? 'YA' : 'TIDAK'}. Status awal: ${statusLabel}. Jika Logo Halal resmi TIDAK terdeteksi, status TIDAK BOLEH menjadi HALAL (minimal SYUBHAT atau HARAM).
Data Produk:
- Nama: ${cleanName}
- Komposisi asli: ${cleanIngredients || '(tidak tersedia)'}
- Ringkasan awal: ${cleanSummary}
- Temuan awal: ${existingFlags}`;

      const schema = {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          translatedProductName: { type: Type.STRING },
          translatedIngredientsText: { type: Type.STRING },
          translatedSummary: { type: Type.STRING },
          status: { type: Type.STRING, enum: ['HALAL', 'SYUBHAT', 'HARAM'] },
          criticalIngredients: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                status: { type: Type.STRING, enum: ['AMAN', 'SYUBHAT', 'HARAM'] },
                reason: { type: Type.STRING },
              },
              required: ['name', 'status', 'reason'],
            },
          },
        },
        required: [
          'detectedLanguage',
          'translatedProductName',
          'translatedIngredientsText',
          'translatedSummary',
          'criticalIngredients',
        ],
      };

      const rawText = await generateFastJson(ai, prompt, schema);
      res.json(JSON.parse(rawText));
    } catch (error) {
      console.error('Error in /api/translate-product:', error);
      const statusCode = isTransientGeminiError(error) ? 503 : 500;
      res.status(statusCode).json({
        error: formatGeminiError(error, 'Gagal menerjemahkan informasi produk.'),
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Halal Scanner server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
