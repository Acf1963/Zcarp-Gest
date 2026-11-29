import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Leaf,
  Package,
  Plus,
  Trash2,
  Trees,
  TrendingUp,
} from 'lucide-react';
import type {
  LogIntake,
  ProductionBatch,
  StockItem,
  WoodSpeciesRecord,
} from '../../types/sawmill';
import {
  convertAoaToUsd,
  formatAoa,
  formatM3,
  formatPct,
  formatUsd,
  formatUsdPlain,
  generateFirestoreSafeId,
  roundTo,
  todayIsoDate,
} from '../../utils/calculations';
import { exportSingleSheetXlsx } from '../../utils/xlsxService';
import { exportStructuredPdf } from '../../utils/pdfService';

interface SpeciesViewProps {
  sawmillName: string;
  searchQuery: string;
  exchangeRate: number;
  woodSpecies: WoodSpeciesRecord[];
  logIntakes: LogIntake[];
  productions: ProductionBatch[];
  stockItems: StockItem[];
  onAddWoodSpecies: (species: WoodSpeciesRecord) => Promise<void>;
  onDeleteWoodSpecies: (speciesId: string) => Promise<void>;
}

export const SpeciesView: React.FC<SpeciesViewProps> = ({
  sawmillName,
  searchQuery,
  exchangeRate,
  woodSpecies,
  logIntakes,
  productions,
  stockItems,
  onAddWoodSpecies,
  onDeleteWoodSpecies,
}) => {
  const [nome, setNome] = useState('');
  const [nomeCientifico, setNomeCientifico] = useState('');
  const [logCost, setLogCost] = useState('125000');
  const [sawnPrice, setSawnPrice] = useState('230000');
  const [targetYield, setTargetYield] = useState('65.0');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredSpecies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return woodSpecies;
    return woodSpecies.filter((sp) =>
      `${sp.nome} ${sp.nomeCientifico}`.toLowerCase().includes(q)
    );
  }, [woodSpecies, searchQuery]);

  const speciesMetrics = useMemo(() => {
    const map = new Map<string, { intakeM3: number; stockM3: number; prodCount: number }>();
    for (const l of logIntakes) {
      const k = l.especie.trim().toLowerCase();
      const cur = map.get(k) || { intakeM3: 0, stockM3: 0, prodCount: 0 };
      cur.intakeM3 = roundTo(cur.intakeM3 + l.volumeM3, 2);
      map.set(k, cur);
    }
    for (const s of stockItems) {
      const k = s.especie.trim().toLowerCase();
      const cur = map.get(k) || { intakeM3: 0, stockM3: 0, prodCount: 0 };
      cur.stockM3 = roundTo(cur.stockM3 + s.volumeM3, 2);
      map.set(k, cur);
    }
    for (const p of productions) {
      const k = p.especie.trim().toLowerCase();
      const cur = map.get(k) || { intakeM3: 0, stockM3: 0, prodCount: 0 };
      cur.prodCount += 1;
      map.set(k, cur);
    }
    return map;
  }, [logIntakes, stockItems, productions]);

  const avgSawnPriceAoa = useMemo(() => {
    if (woodSpecies.length === 0) return 0;
    return roundTo(
      woodSpecies.reduce((sum, s) => sum + s.defaultSawnPriceAoaPerM3, 0) / woodSpecies.length,
      2
    );
  }, [woodSpecies]);

  const avgTargetYield = useMemo(() => {
    if (woodSpecies.length === 0) return 0;
    return roundTo(
      woodSpecies.reduce((sum, s) => sum + s.targetYieldPct, 0) / woodSpecies.length,
      1
    );
  }, [woodSpecies]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanName = nome.trim();
    if (cleanName.length < 2) {
      setFormError('Indique o nome da espécie de madeira (mínimo 2 caracteres).');
      return;
    }
    if (woodSpecies.some((s) => s.nome.trim().toLowerCase() === cleanName.toLowerCase())) {
      setFormError(`A espécie "${cleanName}" já está cadastrada.`);
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      await onAddWoodSpecies({
        id: generateFirestoreSafeId('sp'),
        nome: cleanName,
        nomeCientifico: nomeCientifico.trim(),
        defaultLogCostAoaPerM3: roundTo(Math.max(0, parseFloat(logCost) || 120000), 2),
        defaultSawnPriceAoaPerM3: roundTo(Math.max(0, parseFloat(sawnPrice) || 220000), 2),
        targetYieldPct: roundTo(Math.min(100, Math.max(10, parseFloat(targetYield) || 65)), 1),
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
      setNome('');
      setNomeCientifico('');
      setLogCost('125000');
      setSawnPrice('230000');
      setTargetYield('65.0');
      setFormSuccess(`Espécie "${cleanName}" cadastrada com sucesso.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportXlsx = () => {
    exportSingleSheetXlsx({
      sawmillName,
      exchangeRate,
      sheetName: 'Especies_Madeira',
      rows: filteredSpecies.map((sp) => {
        const m = speciesMetrics.get(sp.nome.trim().toLowerCase()) || {
          intakeM3: 0,
          stockM3: 0,
          prodCount: 0,
        };
        return {
          Especie: sp.nome,
          NomeCientifico: sp.nomeCientifico,
          'Custo Toro (AOA/m3)': sp.defaultLogCostAoaPerM3,
          'Custo Toro (USD/m3)': convertAoaToUsd(sp.defaultLogCostAoaPerM3, exchangeRate),
          'Preco Serrado (AOA/m3)': sp.defaultSawnPriceAoaPerM3,
          'Preco Serrado (USD/m3)': convertAoaToUsd(sp.defaultSawnPriceAoaPerM3, exchangeRate),
          'Rendimento Alvo (%)': sp.targetYieldPct,
          'Toros Recebidos (m3)': m.intakeM3,
          'Stock Atual (m3)': m.stockM3,
        };
      }),
      fileName: `Mapa_Especies_Madeira_${todayIsoDate()}.xlsx`,
    });
  };

  const handleExportPdf = () => {
    void exportStructuredPdf({
      sawmillName,
      title: 'Catálogo de Espécies de Madeira & Preçário Base',
      subtitle: `${filteredSpecies.length} espécie(s) cadastrada(s) • Preço médio serrado: ${formatAoa(avgSawnPriceAoa)}/m³`,
      exchangeRate,
      kpis: [
        { label: 'Espécies Ativas', value: String(filteredSpecies.length) },
        {
          label: 'Preço Médio Serrado',
          value: formatAoa(avgSawnPriceAoa),
          subvalue: `${formatUsdPlain(convertAoaToUsd(avgSawnPriceAoa, exchangeRate))} USD/m³`,
        },
        { label: 'Rendimento Alvo Médio', value: formatPct(avgTargetYield) },
      ],
      head: ['Espécie', 'Nome Científico', 'Custo Toro (Kz/m³)', 'Preço Serrado (Kz/m³)', 'Alvo (%)', 'Stock (m³)'],
      body: filteredSpecies.map((sp) => {
        const m = speciesMetrics.get(sp.nome.trim().toLowerCase()) || {
          intakeM3: 0,
          stockM3: 0,
          prodCount: 0,
        };
        return [
          sp.nome,
          sp.nomeCientifico || '—',
          formatAoa(sp.defaultLogCostAoaPerM3),
          formatAoa(sp.defaultSawnPriceAoaPerM3),
          formatPct(sp.targetYieldPct),
          formatM3(m.stockM3),
        ];
      }),
      filename: `Mapa_Especies_Madeira_${todayIsoDate()}.pdf`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            Espécies de Madeira
          </h1>
          <p className="text-sm text-light-on-surface-variant mt-0.5">
            Cadastre novas essências florestais, preçários base por m³ e metas de rendimento para toda a serração.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar XLSX</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-secondary hover:bg-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </section>

      {/* 3 KPIs */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Espécies Cadastradas
            </h2>
            <Trees className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-2xl font-bold text-light-on-surface tabular-nums">
              {woodSpecies.length}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              Disponíveis nos lotes de toros, corte e stock
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Preço Médio Serrado
            </h2>
            <Package className="w-5 h-5 text-light-secondary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-base font-bold text-light-on-surface tabular-nums">
              {formatAoa(avgSawnPriceAoa)} / m³
            </p>
            <p className="font-mono text-xs font-semibold text-light-secondary tabular-nums mt-0.5">
              {formatUsd(convertAoaToUsd(avgSawnPriceAoa, exchangeRate))} / m³
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Rendimento Alvo Médio
            </h2>
            <TrendingUp className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-2xl font-bold text-light-primary tabular-nums">
              {formatPct(avgTargetYield)}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              Referência de aproveitamento toro → serrado
            </p>
          </div>
        </article>
      </section>

      {/* Dedicated New Wood Species Registration Form */}
      <form
        onSubmit={handleSubmit}
        className="glass-surface border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col gap-4"
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant/70 pb-3">
          <div>
            <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
              <Leaf className="w-5 h-5 text-light-secondary" aria-hidden="true" />
              <span>Cadastrar Nova Espécie de Madeira</span>
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Ao cadastrar uma nova espécie, ela fica imediatamente disponível em todas as páginas da serração.
            </p>
          </div>
        </div>

        {formError && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2 text-xs font-bold">
            {formError}
          </div>
        )}
        {formSuccess && (
          <div className="rounded-lg bg-success-container text-on-success-container px-4 py-2 text-xs font-bold">
            {formSuccess}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Nome da Espécie *</span>
            <input
              type="text"
              required
              placeholder="Ex: Pau-Rosa, Kalungi"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Nome Científico</span>
            <input
              type="text"
              placeholder="Ex: Swartzia fistuloides"
              value={nomeCientifico}
              onChange={(e) => setNomeCientifico(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm italic text-light-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Custo Toro (Kz/m³)</span>
            <input
              type="number"
              min="0"
              step="1000"
              value={logCost}
              onChange={(e) => setLogCost(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold text-light-on-surface">Preço Serrado (Kz/m³)</span>
            <input
              type="number"
              min="0"
              step="1000"
              value={sawnPrice}
              onChange={(e) => setSawnPrice(e.target.value)}
              className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
            />
          </label>
          <div className="flex gap-2">
            <label className="flex flex-col gap-1 flex-1">
              <span className="text-xs font-bold text-light-on-surface">Alvo (%)</span>
              <input
                type="number"
                min="10"
                max="100"
                step="0.5"
                value={targetYield}
                onChange={(e) => setTargetYield(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums w-full"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer h-[38px] shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'A guardar...' : 'Cadastrar'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Catalog Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-xl font-semibold text-light-on-surface">
            Catálogo de Espécies Ativas
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant">
            {filteredSpecies.length} espécie(s)
          </span>
        </div>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Espécie &amp; Nome Científico
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Custo Toro Base
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Preço Serrado Base
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Rendimento Alvo
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Stock Atual (m³)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {filteredSpecies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-light-on-surface-variant">
                    Nenhuma espécie encontrada para a pesquisa atual.
                  </td>
                </tr>
              ) : (
                filteredSpecies.map((sp) => {
                  const m = speciesMetrics.get(sp.nome.trim().toLowerCase()) || {
                    intakeM3: 0,
                    stockM3: 0,
                    prodCount: 0,
                  };
                  return (
                    <tr key={sp.id} className="hover:bg-white/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="text-sm font-bold text-light-on-surface">{sp.nome}</div>
                        <div className="text-xs italic text-light-on-surface-variant">
                          {sp.nomeCientifico || 'Sem designação científica'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                        {formatAoa(sp.defaultLogCostAoaPerM3)} / m³
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-mono text-xs font-bold text-light-primary tabular-nums">
                          {formatAoa(sp.defaultSawnPriceAoaPerM3)} / m³
                        </div>
                        <div className="font-mono text-[11px] text-light-secondary tabular-nums">
                          {formatUsd(convertAoaToUsd(sp.defaultSawnPriceAoaPerM3, exchangeRate))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-bold text-success tabular-nums">
                        {formatPct(sp.targetYieldPct)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {formatM3(m.stockM3)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={woodSpecies.length <= 1}
                          onClick={() => onDeleteWoodSpecies(sp.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-white/85 text-xs font-bold text-light-error hover:bg-light-error-container disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remover</span>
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
    </div>
  );
};
