import { Capacitor } from '@capacitor/core';
import {
  BarcodeFormat,
  BarcodeScanner,
  GoogleBarcodeScannerModuleInstallState,
} from '@capacitor-mlkit/barcode-scanning';
import {
  BarcodeDetector as PonyfillBarcodeDetector,
  prepareZXingModule,
  ZXING_WASM_VERSION,
  type BarcodeFormat as WebBarcodeFormat,
} from 'barcode-detector/ponyfill';

let wasmConfigured = false;

export function prewarmScanner(): void {
  if (isNativeCapacitor() || wasmConfigured) {
    return;
  }
  wasmConfigured = true;
  try {
    prepareZXingModule({
      overrides: {
        locateFile: (filePath: string, prefix: string) => {
          const match = filePath.match(/_(.+?)\.wasm$/);
          return match
            ? `https://cdn.jsdelivr.net/npm/zxing-wasm@${ZXING_WASM_VERSION}/dist/${match[1]}/${filePath}`
            : prefix + filePath;
        },
      },
      fireImmediately: true,
    }).catch(() => {
      // Allow lazy retry on scan if CDN is offline
    });
  } catch {
    // Ignore prewarm errors gracefully
  }
}

const NATIVE_RETAIL_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.Ean13,
  BarcodeFormat.Ean8,
  BarcodeFormat.UpcA,
  BarcodeFormat.UpcE,
  BarcodeFormat.QrCode,
];

const WEB_RETAIL_FORMATS: WebBarcodeFormat[] = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'qr_code',
];

export interface ScanBarcodeResult {
  barcode: string;
  format?: string;
  platform: 'capacitor-android' | 'web';
}

export interface WebCameraSession {
  stream: MediaStream;
  torchSupported: boolean;
  stop: () => void;
  setTorch: (enabled: boolean) => Promise<boolean>;
}

export function isNativeCapacitor(): boolean {
  return Capacitor.isNativePlatform();
}

async function ensureAndroidGoogleScannerModule(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') {
    return;
  }

  const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
  if (available) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(
          new Error(
            'Waktu unduh modul Google Barcode Scanner habis. Periksa koneksi internet Anda.'
          )
        );
      }
    }, 30000);

    BarcodeScanner.addListener(
      'googleBarcodeScannerModuleInstallProgress',
      (event) => {
        if (settled) return;
        if (event.state === GoogleBarcodeScannerModuleInstallState.COMPLETED) {
          settled = true;
          window.clearTimeout(timeoutId);
          resolve();
        } else if (
          event.state === GoogleBarcodeScannerModuleInstallState.FAILED ||
          event.state === GoogleBarcodeScannerModuleInstallState.CANCELED
        ) {
          settled = true;
          window.clearTimeout(timeoutId);
          reject(
            new Error('Gagal memasang modul Google Barcode Scanner di Android.')
          );
        }
      }
    ).then((handle) => {
      BarcodeScanner.installGoogleBarcodeScannerModule().catch((err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeoutId);
          handle.remove().catch(() => {});
          reject(err);
        }
      });
    });
  });
}

/**
 * Unified scanBarcode() entry point.
 * - On native Capacitor Android: uses ML Kit Google Barcode Scanner strictly for retail formats.
 * - On web browser: scans a single frame from an active video element via BarcodeDetector / WASM ponyfill.
 */
export async function scanBarcode(
  videoElement?: HTMLVideoElement | null
): Promise<ScanBarcodeResult | null> {
  if (isNativeCapacitor()) {
    await ensureAndroidGoogleScannerModule();

    const perm = await BarcodeScanner.checkPermissions();
    if (perm.camera !== 'granted' && perm.camera !== 'limited') {
      const requested = await BarcodeScanner.requestPermissions();
      if (requested.camera !== 'granted' && requested.camera !== 'limited') {
        throw new Error(
          'Izin kamera ditolak. Aktifkan izin kamera pada pengaturan aplikasi Android Anda.'
        );
      }
    }

    const { barcodes } = await BarcodeScanner.scan({
      formats: NATIVE_RETAIL_FORMATS,
    });

    const first = barcodes.find((item) => Boolean(item.rawValue || item.displayValue));
    if (!first) {
      return null;
    }

    return {
      barcode: (first.rawValue || first.displayValue).trim(),
      format: first.format,
      platform: 'capacitor-android',
    };
  }

  if (!videoElement || videoElement.readyState < 2) {
    return null;
  }

  const detector = await createWebBarcodeDetector();
  const detected = await detector.detect(videoElement);
  const first = detected.find((item) => Boolean(item.rawValue));
  if (!first) {
    return null;
  }

  return {
    barcode: first.rawValue.trim(),
    format: first.format,
    platform: 'web',
  };
}

let cachedDetectorPromise: Promise<PonyfillBarcodeDetector> | null = null;

async function createWebBarcodeDetector(): Promise<PonyfillBarcodeDetector> {
  if (!cachedDetectorPromise) {
    cachedDetectorPromise = (async () => {
      const NativeDetector = (
        window as unknown as {
          BarcodeDetector?: typeof PonyfillBarcodeDetector;
        }
      ).BarcodeDetector;

      if (NativeDetector) {
        try {
          const supported = await NativeDetector.getSupportedFormats();
          const hasRetail = WEB_RETAIL_FORMATS.every((fmt) =>
            supported.includes(fmt)
          );
          if (hasRetail) {
            return new NativeDetector({ formats: WEB_RETAIL_FORMATS });
          }
        } catch {
          // Fall back to WebAssembly ponyfill below
        }
      }

      return new PonyfillBarcodeDetector({ formats: WEB_RETAIL_FORMATS });
    })();
  }
  return cachedDetectorPromise;
}

export async function startWebCameraSession(
  videoElement: HTMLVideoElement
): Promise<WebCameraSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'Browser ini tidak mendukung akses kamera langsung. Gunakan input barcode manual di bawah.'
    );
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (err) {
    const domErr = err as DOMException | undefined;
    if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
      throw new Error(
        'Izin kamera ditolak oleh browser. Izinkan akses kamera atau ketik kode barcode secara manual.'
      );
    }
    if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
      throw new Error(
        'Kamera belakang tidak ditemukan pada perangkat ini. Gunakan input barcode manual di bawah.'
      );
    }
    throw new Error(
      'Kamera tidak dapat dibuka di pratinjau ini. Anda tetap bisa memasukkan kode barcode secara manual.'
    );
  }

  videoElement.srcObject = stream;
  await videoElement.play().catch(() => {});

  const track = stream.getVideoTracks()[0];
  let torchSupported = false;
  if (track && typeof track.getCapabilities === 'function') {
    const caps = track.getCapabilities() as MediaTrackCapabilities & {
      torch?: boolean;
    };
    torchSupported = Boolean(caps?.torch);
  }

  return {
    stream,
    torchSupported,
    stop: () => {
      for (const t of stream.getTracks()) {
        t.stop();
      }
      if (videoElement.srcObject === stream) {
        videoElement.srcObject = null;
      }
    },
    setTorch: async (enabled: boolean) => {
      if (!track || !torchSupported) {
        return false;
      }
      try {
        await track.applyConstraints({
          advanced: [{ torch: enabled } as MediaTrackConstraintSet],
        });
        return true;
      } catch {
        return false;
      }
    },
  };
}

export async function toggleNativeTorch(): Promise<boolean> {
  if (!isNativeCapacitor()) {
    return false;
  }
  try {
    const { available } = await BarcodeScanner.isTorchAvailable();
    if (!available) return false;
    await BarcodeScanner.toggleTorch();
    const { enabled } = await BarcodeScanner.isTorchEnabled();
    return enabled;
  } catch {
    return false;
  }
}
