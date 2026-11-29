import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  Package,
  Plus,
  ShoppingCart,
} from 'lucide-react';
import type { SaleOrder, StockItem, WoodSpeciesRecord } from '../../types/sawmill';
import {
  WOOD_SPECIES_CATALOG,
  convertAoaToUsd,
  formatAoa,
  formatM3,
  formatUsd,
  formatUsdPlain,
  roundTo,
  todayIsoDate,
} from '../../utils/calculations';
import { exportSingleSheetXlsx } from '../../utils/xlsxService';
import { exportDeliveryNotePdf, exportStructuredPdf } from '../../utils/pdfService';

interface StockViewProps {
  searchQuery: string;
  exchangeRate: number;
  sawmillName: string;
  stockItems: StockItem[];
  sales: SaleOrder[];
  woodSpecies: WoodSpeciesRecord[];
  onOpenNewSale: (stockItemId?: string) => void;
  onOpenNewSpecies: () => void;
}

const CRITICAL_LIMIT_STORAGE_KEY = 'zcarp_critical_stock_m3';
const DEFAULT_CRITICAL_LIMIT_M3 = 2;

function readSavedCriticalLimit(): number {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_CRITICAL_LIMIT_M3;
    const raw = localStorage.getItem(CRITICAL_LIMIT_STORAGE_KEY);
    if (!raw) return DEFAULT_CRITICAL_LIMIT_M3;
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_CRITICAL_LIMIT_M3;
  } catch {
    return DEFAULT_CRITICAL_LIMIT_M3;
  }
}

export const StockView: React.FC<StockViewProps> = ({
  searchQuery,
  exchangeRate,
  sawmillName,
  stockItems,
  sales,
  woodSpecies,
  onOpenNewSale,
  onOpenNewSpecies,
}) => {
  const [activeSpecies, setActiveSpecies] = useState<string>('all');

  const speciesFilterList = useMemo(() => {
    const names = new Set<string>(
      woodSpecies.length > 0
        ? woodSpecies.map((s) => s.nome)
        : WOOD_SPECIES_CATALOG.map((s) => s.name)
    );
    stockItems.forEach((s) => names.add(s.especie));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [woodSpecies, stockItems]);
  const [criticalLimitM3, setCriticalLimitM3] = useState<number>(() => readSavedCriticalLimit());
  const [criticalLimitInput, setCriticalLimitInput] = useState<string>(() =>
    readSavedCriticalLimit().toFixed(2)
  );
  const [onlyCritical, setOnlyCritical] = useState(false);

  const handleCriticalLimitChange = (raw: string) => {
    setCriticalLimitInput(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      setCriticalLimitM3(parsed);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CRITICAL_LIMIT_STORAGE_KEY, String(parsed));
      }
    }
  };

  const criticalItems = useMemo(
    () => stockItems.filter((item) => item.volumeM3 < criticalLimitM3),
    [stockItems, criticalLimitM3]
  );

  const filteredStock = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stockItems.filter((item) => {
      if (activeSpecies !== 'all' && item.especie.toLowerCase() !== activeSpecies.toLowerCase()) {
        return false;
      }
      if (onlyCritical && item.volumeM3 >= criticalLimitM3) {
        return false;
      }
      if (q) {
        const hay = `${item.sku} ${item.especie} ${item.produto} ${item.bitolaLabel} ${item.localizacao}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stockItems, activeSpecies, onlyCritical, criticalLimitM3, searchQuery]);

  const totalFilteredM3 = roundTo(filteredStock.reduce((s, i) => s + i.volumeM3, 0), 2);

  const totalFilteredAoa = roundTo(filteredStock.reduce((s, i) => s + i.valorStockAoa, 0), 2);

  const handleExportStockXlsx = () => {
    exportSingleSheetXlsx({
      sawmillName,
      exchangeRate,
      sheetName: 'Mapa_Stock',
      rows: filteredStock.map((item) => ({
        SKU: item.sku,
        Especie: item.especie,
        Produto: item.produto,
        'Bitola (mm)': item.bitolaLabel,
        Pecas: item.pecas,
        'Volume (m3)': item.volumeM3,
        'Preco Unitario (AOA/m3)': item.precoUnitarioAoa,
        'Valor Stock (AOA)': item.valorStockAoa,
        'Contravalor (USD)': convertAoaToUsd(item.valorStockAoa, exchangeRate),
        Localizacao: item.localizacao,
        Alerta_Stock: item.volumeM3 < criticalLimitM3 ? `Critico (< ${criticalLimitM3} m3)` : 'Normal',
      })),
      fileName: `Mapa_Stock_${todayIsoDate()}.xlsx`,
    });
  };

  const handleExportStockPdf = () => {
    void exportStructuredPdf({
      sawmillName,
      title: 'Mapa de Stock de Madeira Serrada (m³)',
      subtitle: `${filteredStock.length} lote(s) • Total: ${formatM3(totalFilteredM3)} • Limite crítico: < ${formatM3(criticalLimitM3)}`,
      exchangeRate,
      kpis: [
        { label: 'Volume em Stock', value: formatM3(totalFilteredM3) },
        {
          label: 'Valorização (AOA)',
          value: formatAoa(totalFilteredAoa),
          subvalue: `${formatUsdPlain(convertAoaToUsd(totalFilteredAoa, exchangeRate))} USD`,
        },
        {
          label: 'Lotes em Alerta Crítico',
          value: String(criticalItems.length),
          subvalue: `< ${formatM3(criticalLimitM3)}`,
        },
      ],
      head: ['SKU', 'Espécie', 'Produto & Bitola', 'Peças', 'Volume (m³)', 'Valor (AOA)', 'Valor (USD)', 'Estado'],
      body: filteredStock.map((item) => [
        item.sku,
        item.especie,
        `${item.produto} (${item.bitolaLabel})`,
        item.pecas,
        formatM3(item.volumeM3),
        formatAoa(item.valorStockAoa),
        formatUsdPlain(convertAoaToUsd(item.valorStockAoa, exchangeRate)),
        item.volumeM3 < criticalLimitM3 ? 'CRÍTICO' : 'Normal',
      ]),
      filename: `Mapa_Stock_${todayIsoDate()}.pdf`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header, Critical Threshold & Species Filter Chips */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-headline text-2xl font-bold text-light-on-surface">
              Stock de Madeira &amp; Vendas
            </h1>
            <p className="text-sm text-light-on-surface-variant mt-0.5">
              Inventário disponível em m³ e peças, com alerta automático para lotes abaixo do limite crítico.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Configurable Critical Stock Limit */}
            <label className="flex items-center gap-2 bg-white/85 border border-light-outline-variant rounded-lg px-3 py-1.5 shadow-sm">
              <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-light-on-surface-variant whitespace-nowrap">
                Limite Crítico:
              </span>
              <input
                type="number"
                step="0.5"
                min="0.1"
                value={criticalLimitInput}
                onChange={(e) => handleCriticalLimitChange(e.target.value)}
                aria-label="Limite crítico de stock em m³"
                className="w-16 border-0 border-b border-light-outline-variant bg-transparent p-0 text-right font-mono text-sm font-bold text-light-on-surface focus:border-orange-500 focus:outline-none tabular-nums"
              />
              <span className="font-mono text-xs text-light-on-surface-variant">m³</span>
            </label>

            <button
              type="button"
              onClick={handleExportStockXlsx}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportar XLSX</span>
            </button>

            <button
              type="button"
              onClick={handleExportStockPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-secondary hover:bg-white cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportar PDF</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenNewSale()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" aria-hidden="true" />
              <span>Nova Venda</span>
            </button>
          </div>
        </div>

        {/* Interactive Species & Critical Status Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveSpecies('all')}
              className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                activeSpecies === 'all'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-white/80 border border-light-outline-variant text-light-on-surface hover:bg-white'
              }`}
            >
              Todas
            </button>
            {speciesFilterList.map((spName) => (
              <button
                key={spName}
                type="button"
                onClick={() => setActiveSpecies(spName)}
                className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                  activeSpecies === spName
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-white/80 border border-light-outline-variant text-light-on-surface hover:bg-white'
                }`}
              >
                {spName}
              </button>
            ))}

            <button
              type="button"
              onClick={onOpenNewSpecies}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-light-secondary text-light-on-secondary hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Nova Espécie</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setOnlyCritical((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              onlyCritical
                ? 'bg-orange-500 text-white shadow-sm'
                : criticalItems.length > 0
                  ? 'bg-orange-100/90 border border-orange-400 text-orange-900 hover:bg-orange-200/90'
                  : 'bg-white/80 border border-light-outline-variant text-light-on-surface-variant hover:bg-white'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Stock Crítico ({criticalItems.length})
            </span>
          </button>
        </div>
      </section>

      {/* Automatic Critical Stock Alert Banner */}
      {criticalItems.length > 0 && (
        <section
          role="alert"
          className="glass-card border-2 border-orange-500 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-orange-50/75"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-orange-500 text-white shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-orange-950">
                Alerta de Stock Crítico ({criticalItems.length}{' '}
                {criticalItems.length === 1 ? 'item abaixo' : 'itens abaixo'} de{' '}
                <span className="font-mono tabular-nums">{formatM3(criticalLimitM3)}</span>)
              </h2>
              <p className="text-xs text-orange-900 mt-0.5">
                {criticalItems
                  .map((c) => `${c.especie} (${c.sku}: ${formatM3(c.volumeM3)})`)
                  .join(' • ')}
              </p>
            </div>
          </div>
          {!onlyCritical && (
            <button
              type="button"
              onClick={() => setOnlyCritical(true)}
              className="px-3 py-1.5 rounded-lg bg-orange-500 text-white text-xs font-bold hover:bg-orange-600 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver Apenas Críticos
            </button>
          )}
        </section>
      )}

      {/* Stock Cards Grid with Automatic Orange Critical Outline */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
            <Package className="w-5 h-5 text-light-primary" aria-hidden="true" />
            <span>Cartões de Stock por Lote</span>
          </h2>
          <span className="font-mono text-xs font-bold text-light-on-surface-variant tabular-nums">
            {filteredStock.length} lote(s) • {formatM3(totalFilteredM3)}
          </span>
        </div>

        {filteredStock.length === 0 ? (
          <div className="glass-card border border-light-outline-variant/80 rounded-xl p-8 text-center text-sm text-light-on-surface-variant">
            Sem artigos em stock para os critérios selecionados.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
            {filteredStock.map((item) => {
              const isCritical = item.volumeM3 < criticalLimitM3;
              return (
                <article
                  key={item.id}
                  data-critical-stock={isCritical ? 'true' : 'false'}
                  className={`glass-card rounded-xl p-4 shadow-sm flex flex-col justify-between gap-3 transition-all ${
                    isCritical
                      ? 'border-2 border-orange-500 ring-2 ring-orange-400/35'
                      : 'border border-light-outline-variant/80'
                  }`}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-light-on-surface leading-snug">
                          {item.especie} — {item.produto}
                        </h3>
                        <p className="font-mono text-xs text-light-on-surface-variant mt-0.5">
                          {item.sku} • {item.localizacao}
                        </p>
                      </div>
                      {isCritical && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 border border-orange-400 text-orange-900 text-[10px] font-bold whitespace-nowrap shrink-0">
                          <AlertTriangle className="w-3 h-3 text-orange-600" aria-hidden="true" />
                          <span>Crítico</span>
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-mono text-light-on-surface-variant">
                      Bitola: {item.bitolaLabel} mm
                    </div>
                  </div>

                  <div className="glass-subtle rounded-lg p-3 border border-light-outline-variant/70 flex items-end justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold text-light-on-surface-variant uppercase">
                        Disponível
                      </div>
                      <div
                        className={`font-mono text-lg font-bold tabular-nums ${
                          isCritical ? 'text-orange-700' : 'text-light-primary'
                        }`}
                      >
                        {formatM3(item.volumeM3)}
                      </div>
                      <div className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                        {item.pecas} peças
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-mono text-xs font-bold text-light-on-surface tabular-nums">
                        {formatAoa(item.valorStockAoa)}
                      </div>
                      <div className="font-mono text-[11px] font-semibold text-light-secondary tabular-nums">
                        {formatUsd(convertAoaToUsd(item.valorStockAoa, exchangeRate))}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenNewSale(item.id)}
                    className={`w-full py-1.5 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      isCritical
                        ? 'bg-orange-500 text-white hover:bg-orange-600'
                        : 'border border-light-outline-variant bg-white/85 text-light-primary hover:bg-white'
                    }`}
                  >
                    Vender Lote
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Inventory Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-xl font-semibold text-light-on-surface">
            Inventário de Madeira Serrada
          </h2>
          <span className="font-mono text-xs font-bold text-light-on-surface-variant tabular-nums">
            Total: {formatM3(totalFilteredM3)}
          </span>
        </div>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Espécie &amp; Produto
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Bitola (mm)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Peças
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Volume (m³)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Valor em Stock
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filteredStock.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-light-on-surface-variant">
                    Sem artigos em stock para os critérios selecionados.
                  </td>
                </tr>
              ) : (
                filteredStock.map((item) => {
                  const isCritical = item.volumeM3 < criticalLimitM3;
                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isCritical
                          ? 'bg-orange-50/70 hover:bg-orange-100/70'
                          : 'hover:bg-white/50'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="text-sm font-bold text-light-on-surface flex items-center gap-2">
                          <span>
                            {item.especie} — {item.produto}
                          </span>
                          {isCritical && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 border border-orange-400 text-orange-900 text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3 text-orange-600" aria-hidden="true" />
                              Stock Crítico
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-xs text-light-on-surface-variant">
                          {item.sku} • {item.localizacao}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-light-on-surface-variant">
                        {item.bitolaLabel}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {item.pecas}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-sm font-bold tabular-nums ${
                          isCritical ? 'text-orange-700' : 'text-light-on-surface'
                        }`}
                      >
                        {formatM3(item.volumeM3)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                          {formatAoa(item.valorStockAoa)}
                        </div>
                        <div className="font-mono text-xs text-light-secondary tabular-nums">
                          {formatUsd(convertAoaToUsd(item.valorStockAoa, exchangeRate))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenNewSale(item.id)}
                          className="px-3 py-1.5 rounded border border-light-outline-variant bg-white/85 text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
                        >
                          Vender
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Dispatches Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-xl font-semibold text-light-on-surface">
            Vendas &amp; Guias de Remessa Recentes
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant">
            {sales.length} encomenda(s)
          </span>
        </div>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Fatura / Cliente
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Volume (m³)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Total (AOA / USD)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-center">
                  Estado
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Documento
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {sales.slice(0, 5).map((sale) => (
                <tr key={sale.id} className="hover:bg-light-surface-container-low">
                  <td className="px-4 py-3">
                    <div className="font-mono text-sm font-bold text-light-on-surface">
                      {sale.faturaCode} • {sale.clienteNome}
                    </div>
                    <div className="text-xs text-light-on-surface-variant">
                      NIF: {sale.clienteNif} • {sale.clienteCidade}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                    {formatM3(sale.volumeM3)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                      {formatAoa(sale.totalAoa)}
                    </div>
                    <div className="font-mono text-xs text-light-secondary tabular-nums">
                      {formatUsd(convertAoaToUsd(sale.totalAoa, exchangeRate))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        sale.estado === 'Aguarda Carga'
                          ? 'bg-warning-container text-on-warning-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {sale.estado}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => exportDeliveryNotePdf(sale, exchangeRate, sawmillName)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-on-surface hover:bg-light-surface-container cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-light-secondary" aria-hidden="true" />
                      <span>Guia PDF</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
