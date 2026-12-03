import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  History,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { HalalStatus, HistoryFilter, VerificationResult } from '../types/halal';
import { filterAndSearchHistory } from '../utils/halalAnalyzer';

interface HistoryTabProps {
  items: VerificationResult[];
  selectedId?: string;
  onSelectItem: (item: VerificationResult) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

const FILTERS: { key: HistoryFilter; label: string }[] = [
  { key: 'ALL', label: 'Semua' },
  { key: 'HALAL', label: 'Halal' },
  { key: 'SYUBHAT', label: 'Syubhat' },
  { key: 'HARAM', label: 'Haram' },
];

const STATUS_META: Record<
  HalalStatus,
  { label: string; colorClass: string; Icon: typeof CheckCircle2 }
> = {
  HALAL: {
    label: 'HALAL',
    colorClass: 'text-emerald-700',
    Icon: CheckCircle2,
  },
  SYUBHAT: {
    label: 'SYUBHAT',
    colorClass: 'text-amber-700',
    Icon: AlertTriangle,
  },
  HARAM: {
    label: 'HARAM',
    colorClass: 'text-red-700',
    Icon: XCircle,
  },
};

export function HistoryTab({
  items,
  selectedId,
  onSelectItem,
  onDeleteItem,
  onClearAll,
}: HistoryTabProps) {
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = filterAndSearchHistory(items, filter, query);

  const counts: Record<HistoryFilter, number> = {
    ALL: items.length,
    HALAL: items.filter((i) => i.status === 'HALAL').length,
    SYUBHAT: items.filter((i) => i.status === 'SYUBHAT').length,
    HARAM: items.filter((i) => i.status === 'HARAM').length,
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Riwayat Pemindaian</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {items.length} produk tersimpan di perangkat
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Ya, Hapus Semua
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4" />
                <span>Hapus Riwayat</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          aria-label="Cari riwayat pemindaian"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama produk, merek, atau kode barcode..."
          className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
        />
      </div>

      {/* Interactive Filter Segmented Control */}
      <div
        role="group"
        aria-label="Filter status kehalalan"
        className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl"
      >
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={active}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                active
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}{' '}
              <span className="tabular-nums text-slate-400 font-normal">
                ({counts[f.key]})
              </span>
            </button>
          );
        })}
      </div>

      {/* History List */}
      {filtered.length === 0 ? (
        <div className="py-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <History className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-900">
            {items.length === 0
              ? 'Belum Ada Riwayat Pemindaian'
              : 'Tidak Ada Produk yang Cocok'}
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">
            {items.length === 0
              ? 'Produk yang Anda pindai via barcode atau foto komposisi akan otomatis tersimpan di sini.'
              : 'Coba ubah kata kunci pencarian atau pilih filter status lainnya.'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {filtered.map((item) => {
            const meta = STATUS_META[item.status];
            const Icon = meta.Icon;
            const isSelected = selectedId === item.id;
            const formattedDate = new Intl.DateTimeFormat('id-ID', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            }).format(new Date(item.checkedAt));

            return (
              <li
                key={item.id}
                className={`flex items-center gap-2 transition-colors ${
                  isSelected ? 'bg-emerald-50/70' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectItem(item)}
                  className="flex-1 min-w-0 min-h-[64px] px-4 py-3 text-left flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold shrink-0 ${meta.colorClass}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {meta.label}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums truncate">
                        {formattedDate}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                      {item.productName}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {item.brands ? `${item.brands} · ` : ''}
                      {item.barcode ? (
                        <span className="font-mono tabular-nums">{item.barcode}</span>
                      ) : (
                        'Foto Komposisi AI'
                      )}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  aria-label={`Hapus ${item.productName} dari riwayat`}
                  className="min-h-[44px] min-w-[44px] mr-1.5 flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
