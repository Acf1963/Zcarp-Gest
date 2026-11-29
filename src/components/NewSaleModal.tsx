import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ClientRecord, SaleOrder, SaleStatus, StockItem } from '../types/sawmill';
import {
  convertAoaToUsd,
  formatAoa,
  formatM3,
  formatUsd,
  generateFirestoreSafeId,
  roundTo,
  todayIsoDate,
} from '../utils/calculations';

interface NewSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  stockItems: StockItem[];
  clients: ClientRecord[];
  preselectedStockId?: string | null;
  exchangeRate: number;
  nextInvoiceCode: string;
  onCreateSale: (sale: SaleOrder, deductStockId: string, deductM3: number, deductPecas: number) => Promise<void>;
}

export const NewSaleModal: React.FC<NewSaleModalProps> = ({
  isOpen,
  onClose,
  stockItems,
  clients,
  preselectedStockId,
  exchangeRate,
  nextInvoiceCode,
  onCreateSale,
}) => {
  const [selectedStockId, setSelectedStockId] = useState<string>('');
  const [selectedClientId, setSelectedClientId] = useState<string>('manual');
  const [clienteNome, setClienteNome] = useState('');
  const [clienteNif, setClienteNif] = useState('');
  const [clienteCidade, setClienteCidade] = useState('Luanda');
  const [volumeM3, setVolumeM3] = useState('5.00');
  const [pecas, setPecas] = useState('25');
  const [precoUnitarioAoa, setPrecoUnitarioAoa] = useState('250000');
  const [estado, setEstado] = useState<SaleStatus>('Expedido');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const defaultItem =
      stockItems.find((s) => s.id === preselectedStockId) ||
      stockItems.find((s) => s.volumeM3 > 0) ||
      stockItems[0];
    if (defaultItem) {
      setSelectedStockId(defaultItem.id);
      setPrecoUnitarioAoa(String(defaultItem.precoUnitarioAoa));
    }
    setSelectedClientId('manual');
    setErrorMsg(null);
  }, [isOpen, preselectedStockId, stockItems]);

  if (!isOpen) return null;

  const selectedStock = stockItems.find((s) => s.id === selectedStockId);
  const volNum = parseFloat(volumeM3) || 0;
  const pecasNum = Math.max(0, Math.round(parseFloat(pecas) || 0));
  const priceNum = parseFloat(precoUnitarioAoa) || 0;
  const totalAoa = roundTo(volNum * priceNum, 2);
  const totalUsd = convertAoaToUsd(totalAoa, exchangeRate);

  const handleStockChange = (id: string) => {
    setSelectedStockId(id);
    const found = stockItems.find((s) => s.id === id);
    if (found) {
      setPrecoUnitarioAoa(String(found.precoUnitarioAoa));
    }
  };

  const handleClientSelect = (clientId: string) => {
    setSelectedClientId(clientId);
    if (clientId === 'manual') return;
    const found = clients.find((c) => c.id === clientId);
    if (found) {
      setClienteNome(found.nome);
      setClienteNif(found.nif);
      setClienteCidade(found.cidade || 'Luanda');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteNome.trim()) {
      setErrorMsg('Indique o nome do cliente.');
      return;
    }
    if (volNum <= 0) {
      setErrorMsg('O volume (m³) deve ser superior a zero.');
      return;
    }
    if (selectedStock && volNum > selectedStock.volumeM3 + 0.001) {
      setErrorMsg(
        `Volume pedido (${formatM3(volNum)}) excede o stock disponível (${formatM3(selectedStock.volumeM3)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const especie = selectedStock?.especie || 'Mussivi';
      const materialDesc = selectedStock
        ? `${selectedStock.especie} (${selectedStock.produto} ${selectedStock.bitolaLabel})`
        : `${especie} (Madeira Serrada)`;

      const newSale: SaleOrder = {
        id: generateFirestoreSafeId('sale'),
        faturaCode: nextInvoiceCode,
        dataVenda: todayIsoDate(),
        clienteNome: clienteNome.trim(),
        clienteNif: clienteNif.trim() || '5000000000',
        clienteCidade: clienteCidade.trim() || 'Luanda',
        stockItemId: selectedStock?.id || '',
        especie,
        materialDesc,
        volumeM3: roundTo(volNum, 2),
        pecas: pecasNum,
        precoUnitarioAoa: roundTo(priceNum, 2),
        totalAoa,
        estado,
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      await onCreateSale(newSale, selectedStock?.id || '', volNum, pecasNum);
      setClienteNome('');
      setClienteNif('');
      setSelectedClientId('manual');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-sale-title"
    >
      <form
        onSubmit={handleSubmit}
        className="glass-surface text-light-on-surface border border-white/60 rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col my-auto"
      >
        <header className="flex items-start justify-between gap-4 px-6 py-4 border-b border-light-outline-variant/80 glass-card">
          <div>
            <h2 id="new-sale-title" className="font-headline text-xl font-bold text-light-on-surface">
              Nova Venda &amp; Guia de Remessa
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Fatura {nextInvoiceCode} • Deduz automaticamente do stock disponível em m³.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="p-6 flex flex-col gap-4">
          {errorMsg && (
            <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Lote em Stock</span>
              <select
                value={selectedStockId}
                onChange={(e) => handleStockChange(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
              >
                {stockItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.especie} — {item.produto} ({item.bitolaLabel}) • Disp.: {formatM3(item.volumeM3)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Selecionar Cliente Cadastrado</span>
              <select
                value={selectedClientId}
                onChange={(e) => handleClientSelect(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
              >
                <option value="manual">— Preenchimento manual / Novo cliente —</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.nome} ({client.nif}) • {client.cidade}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs font-bold text-light-on-surface">Cliente</span>
              <input
                type="text"
                required
                placeholder="Ex: Construtora Bengo Lda"
                value={clienteNome}
                onChange={(e) => {
                  setClienteNome(e.target.value);
                  setSelectedClientId('manual');
                }}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">NIF</span>
              <input
                type="text"
                placeholder="5417029381"
                value={clienteNif}
                onChange={(e) => setClienteNif(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Cidade</span>
              <input
                type="text"
                value={clienteCidade}
                onChange={(e) => setClienteCidade(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Volume (m³)</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={volumeM3}
                onChange={(e) => setVolumeM3(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Peças</span>
              <input
                type="number"
                step="1"
                min="0"
                value={pecas}
                onChange={(e) => setPecas(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Preço (Kz / m³)</span>
              <input
                type="number"
                step="1000"
                min="0"
                value={precoUnitarioAoa}
                onChange={(e) => setPrecoUnitarioAoa(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Estado da Guia</span>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value as SaleStatus)}
                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
              >
                <option value="Aguarda Carga">Aguarda Carga</option>
                <option value="Expedido">Expedido</option>
                <option value="Pago">Pago</option>
              </select>
            </label>

            <div className="rounded-xl glass-card border border-light-outline-variant/80 px-4 py-3 text-right">
              <div className="text-xs font-bold text-light-on-surface-variant">Total da Fatura</div>
              <div className="font-mono text-lg font-bold text-light-on-surface tabular-nums">
                {formatAoa(totalAoa)}
              </div>
              <div className="font-mono text-xs font-semibold text-light-secondary tabular-nums">
                {formatUsd(totalUsd)}
              </div>
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 px-6 py-4 border-t border-light-outline-variant/80 glass-subtle">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-sm font-bold text-light-on-surface hover:bg-light-surface-container cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'A guardar...' : 'Registar Venda'}
          </button>
        </footer>
      </form>
    </div>
  );
};
