import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  Keyboard,
  ScanBarcode,
  Search,
} from 'lucide-react';
import {
  isNativeCapacitor,
  scanBarcode,
  startWebCameraSession,
  toggleNativeTorch,
  type WebCameraSession,
} from '../services/scannerService';

interface BarcodeScannerTabProps {
  onBarcodeDetected: (barcode: string) => void;
  isVerifying: boolean;
}

const SAMPLE_BARCODES = [
  { code: '3017620422003', label: '3017620422003 (Nutella)' },
  { code: '8999999000000', label: '8999999000000 (Uji Tidak Dikenal)' },
];

export function BarcodeScannerTab({
  onBarcodeDetected,
  isVerifying,
}: BarcodeScannerTabProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sessionRef = useRef<WebCameraSession | null>(null);
  const scanLoopRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchMessage, setTorchMessage] = useState<string | null>(null);
  const [nativeScanning, setNativeScanning] = useState(false);

  const isNative = isNativeCapacitor();

  const stopCamera = useCallback(() => {
    if (scanLoopRef.current !== null) {
      window.clearInterval(scanLoopRef.current);
      scanLoopRef.current = null;
    }
    if (sessionRef.current) {
      sessionRef.current.stop();
      sessionRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
  }, []);

  const startCamera = useCallback(async () => {
    if (isNative) return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    stopCamera();
    setCameraError(null);
    setTorchMessage(null);

    try {
      const session = await startWebCameraSession(videoEl);
      sessionRef.current = session;
      setCameraActive(true);

      scanLoopRef.current = window.setInterval(async () => {
        if (!videoRef.current || isVerifying) return;
        try {
          const hit = await scanBarcode(videoRef.current);
          if (hit?.barcode) {
            const now = Date.now();
            if (
              hit.barcode === lastScannedRef.current.code &&
              now - lastScannedRef.current.at < 3500
            ) {
              return;
            }
            lastScannedRef.current = { code: hit.barcode, at: now };
            setManualCode(hit.barcode);
            onBarcodeDetected(hit.barcode);
          }
        } catch {
          // Ignore single-frame detection errors
        }
      }, 450);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Kamera tidak tersedia. Gunakan input barcode manual.';
      setCameraError(msg);
      setCameraActive(false);
    }
  }, [isNative, isVerifying, onBarcodeDetected, stopCamera]);

  useEffect(() => {
    if (!isNative) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isNative, startCamera, stopCamera]);

  const handleNativeScan = async () => {
    setNativeScanning(true);
    setCameraError(null);
    try {
      const hit = await scanBarcode();
      if (hit?.barcode) {
        setManualCode(hit.barcode);
        onBarcodeDetected(hit.barcode);
      }
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Gagal memindai barcode di Android.'
      );
    } finally {
      setNativeScanning(false);
    }
  };

  const handleToggleTorch = async () => {
    setTorchMessage(null);
    if (isNative) {
      const next = await toggleNativeTorch();
      setTorchOn(next);
      return;
    }

    const session = sessionRef.current;
    if (!session) {
      setTorchMessage('Aktifkan kamera terlebih dahulu untuk menyalakan senter.');
      return;
    }
    if (!session.torchSupported) {
      setTorchMessage('Perangkat/browser ini tidak mendukung kontrol senter kamera.');
      return;
    }
    const next = !torchOn;
    const ok = await session.setTorch(next);
    if (ok) {
      setTorchOn(next);
    } else {
      setTorchMessage('Senter tidak dapat dikendalikan pada kamera aktif.');
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onBarcodeDetected(manualCode.trim());
  };

  return (
    <div className="space-y-4">
      {/* Live Camera Viewfinder */}
      <div className="bg-slate-900 rounded-2xl overflow-hidden relative aspect-[4/3] max-h-[320px] w-full border border-slate-200">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover ${
            cameraActive ? 'opacity-100' : 'opacity-0'
          } transition-opacity duration-200`}
        />

        {/* Top Viewfinder Overlay Controls */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
          <span className="text-xs font-medium text-white bg-black/55 backdrop-blur-sm px-3 py-1.5 rounded-lg">
            {isNative
              ? 'ML Kit Scanner Siap'
              : cameraActive
              ? 'Arahkan ke barcode EAN / UPC'
              : 'Mode Pratinjau Kamera'}
          </span>

          <button
            type="button"
            onClick={handleToggleTorch}
            aria-label={torchOn ? 'Matikan lampu senter' : 'Nyalakan lampu senter'}
            aria-pressed={torchOn}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl backdrop-blur-sm transition-colors ${
              torchOn
                ? 'bg-amber-500 text-slate-950'
                : 'bg-black/55 text-white hover:bg-black/75'
            }`}
          >
            {torchOn ? (
              <FlashlightOff className="w-5 h-5" />
            ) : (
              <Flashlight className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Scanning Reticle + Animated Laser Frame */}
        {cameraActive && !cameraError && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
            <div className="w-60 h-44 relative">
              <span className="absolute top-0 left-0 w-7 h-7 border-t-3 border-l-3 border-emerald-400 rounded-tl-xl" />
              <span className="absolute top-0 right-0 w-7 h-7 border-t-3 border-r-3 border-emerald-400 rounded-tr-xl" />
              <span className="absolute bottom-0 left-0 w-7 h-7 border-b-3 border-l-3 border-emerald-400 rounded-bl-xl" />
              <span className="absolute bottom-0 right-0 w-7 h-7 border-b-3 border-r-3 border-emerald-400 rounded-br-xl" />
              <div className="scan-laser absolute left-2 right-2 top-0 h-0.5 bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
            </div>
          </div>
        )}

        {/* Fallback Overlay when camera is inactive/denied or in Native mode */}
        {(!cameraActive || cameraError || isNative) && (
          <div className="absolute inset-0 bg-gradient-to-b from-slate-900/90 via-slate-900/85 to-slate-950/95 flex flex-col items-center justify-center p-5 text-center z-10">
            {isNative ? (
              <>
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-3">
                  <ScanBarcode className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-white mb-1">
                  Pemindai Kamera Android Siap
                </p>
                <p className="text-xs text-slate-300 max-w-xs mb-4">
                  Dioptimalkan untuk format retail EAN-13, EAN-8, UPC-A, UPC-E, dan QR Code.
                </p>
                <button
                  type="button"
                  onClick={handleNativeScan}
                  disabled={nativeScanning || isVerifying}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {nativeScanning ? 'Membuka Pemindai...' : 'Buka Kamera Scanner'}
                  </span>
                </button>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-slate-800 text-slate-300 flex items-center justify-center mb-3">
                  <CameraOff className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-white mb-1">
                  {cameraError ? 'Kamera Tidak Aktif' : 'Menginisialisasi Kamera...'}
                </p>
                <p className="text-xs text-slate-300 max-w-xs mb-4 leading-relaxed">
                  {cameraError ||
                    'Menyiapkan kamera belakang 1280×720 untuk pemindaian barcode otomatis.'}
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>Coba Aktifkan Kamera</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {torchMessage && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
          {torchMessage}
        </p>
      )}

      {/* Manual Barcode Input Card */}
      <form
        onSubmit={handleManualSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="manual-barcode-input"
            className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2"
          >
            <Keyboard className="w-4 h-4 text-emerald-600" />
            <span>Input Barcode Manual</span>
          </label>
          {!isNative && cameraActive && (
            <button
              type="button"
              onClick={stopCamera}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 min-h-[32px] px-2"
            >
              Jeda Kamera
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="manual-barcode-input"
            type="text"
            inputMode="numeric"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Ketik kode barcode (mis. 3017620422003)"
            className="flex-1 min-h-[48px] px-4 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm font-mono tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={isVerifying || !manualCode.trim()}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4" />
            <span>Cek Barcode</span>
          </button>
        </div>

        {/* Quick test barcodes for effortless testing without physical camera */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-slate-500">Uji cepat:</span>
          {SAMPLE_BARCODES.map((sample) => (
            <button
              key={sample.code}
              type="button"
              onClick={() => {
                setManualCode(sample.code);
                onBarcodeDetected(sample.code);
              }}
              disabled={isVerifying}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium font-mono tabular-nums transition-colors"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
