import React, { useMemo, useState } from 'react';
import { Calculator, FileSpreadsheet, FileText, Plus, Trees, X } from 'lucide-react';
import type { LogIntake, ProductionBatch, WoodSpeciesRecord } from '../../types/sawmill';
import {
  WOOD_SPECIES_CATALOG,
  calcLogVolumeM3,
  calcSawnVolumeM3,
  calcWasteM3,
  calcYieldPct,
  convertAoaToUsd,
  formatAoa,
  formatDatePt,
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

interface IntakeProductionViewProps {
  sawmillName: string;
  activeSubTab: 'intake' | 'production';
  onSwitchSubTab: (tab: 'intake' | 'production') => void;
  searchQuery: string;
  exchangeRate: number;
  logIntakes: LogIntake[];
  productions: ProductionBatch[];
  woodSpecies: WoodSpeciesRecord[];
  onAddLogIntake: (item: LogIntake) => Promise<void>;
  onAddProduction: (item: ProductionBatch, addToStock: boolean) => Promise<void>;
  onAddWoodSpecies: (species: WoodSpeciesRecord) => Promise<void>;
}

export const IntakeProductionView: React.FC<IntakeProductionViewProps> = ({
  sawmillName,
  activeSubTab,
  onSwitchSubTab,
  searchQuery,
  exchangeRate,
  logIntakes,
  productions,
  woodSpecies,
  onAddLogIntake,
  onAddProduction,
  onAddWoodSpecies,
}) => {
  // Log Intake Form State
  const [especie, setEspecie] = useState('Mussivi');
  const [fornecedor, setFornecedor] = useState('Madeiras do Maiombe Lda');
  const [comprimentoM, setComprimentoM] = useState('4.80');
  const [diametroCm, setDiametroCm] = useState('68');
  const [quantidade, setQuantidade] = useState('12');
  const [custoUnitAoa, setCustoUnitAoa] = useState('135000');
  const [savingLog, setSavingLog] = useState(false);

  // Production / Cutting Form State
  const [prodSpecies, setProdSpecies] = useState('Mussivi');
  const [sourceLogLoteCode, setSourceLogLoteCode] = useState('');
  const [produto, setProduto] = useState('Tábuas 50mm');
  const [espessuraMm, setEspessuraMm] = useState('50');
  const [larguraMm, setLarguraMm] = useState('250');
  const [comprimentoMm, setComprimentoMm] = useState('4000');
  const [pecas, setPecas] = useState('320');
  const [volumeTorosEntradaM3, setVolumeTorosEntradaM3] = useState('24.40');
  const [serraLinha, setSerraLinha] = useState('Serra Principal');
  const [addToStock, setAddToStock] = useState(true);
  const [savingProd, setSavingProd] = useState(false);

  // Inline New Wood Species Registration Form
  const [showNewSpeciesForm, setShowNewSpeciesForm] = useState(false);
  const [newSpNome, setNewSpNome] = useState('');
  const [newSpCientifico, setNewSpCientifico] = useState('');
  const [newSpCost, setNewSpCost] = useState('125000');
  const [newSpPrice, setNewSpPrice] = useState('230000');
  const [newSpYield, setNewSpYield] = useState('65.0');
  const [speciesError, setSpeciesError] = useState<string | null>(null);
  const [savingSpecies, setSavingSpecies] = useState(false);

  const speciesCatalog = useMemo(() => {
    if (woodSpecies.length > 0) {
      return woodSpecies.map((sp) => ({
        name: sp.nome,
        defaultLogCostAoaPerM3: sp.defaultLogCostAoaPerM3,
        defaultSawnPriceAoaPerM3: sp.defaultSawnPriceAoaPerM3,
        targetYieldPct: sp.targetYieldPct,
      }));
    }
    return WOOD_SPECIES_CATALOG;
  }, [woodSpecies]);

  const nextLogCode = useMemo(() => {
    const nextNum = 85 + logIntakes.length;
    return `#TR-2026-${String(nextNum).padStart(3, '0')}`;
  }, [logIntakes.length]);

  const nextProdCode = useMemo(() => {
    const nextNum = 52 + productions.length;
    return `#PR-2026-${String(nextNum).padStart(3, '0')}`;
  }, [productions.length]);

  // Live Log Calculation
  const calcVolM3 = calcLogVolumeM3(
    parseFloat(comprimentoM) || 0,
    parseFloat(diametroCm) || 0,
    parseFloat(quantidade) || 0
  );
  const calcTotalAoa = roundTo(calcVolM3 * (parseFloat(custoUnitAoa) || 0), 2);
  const calcTotalUsd = convertAoaToUsd(calcTotalAoa, exchangeRate);

  // Live Production Calculation
  const prodInM3 = parseFloat(volumeTorosEntradaM3) || 0;
  const prodOutM3 = calcSawnVolumeM3(
    parseFloat(espessuraMm) || 0,
    parseFloat(larguraMm) || 0,
    parseFloat(comprimentoMm) || 0,
    parseFloat(pecas) || 0
  );
  const prodYieldPct = calcYieldPct(prodOutM3, prodInM3);
  const prodWasteM3 = calcWasteM3(prodInM3, prodOutM3);
  const prodUnitPrice =
    speciesCatalog.find((s) => s.name.toLowerCase() === prodSpecies.toLowerCase())
      ?.defaultSawnPriceAoaPerM3 ?? 220000;
  const prodEstimatedAoa = roundTo(prodOutM3 * prodUnitPrice, 2);

  const handleLogSpeciesChange = (sp: string) => {
    setEspecie(sp);
    const catalog = speciesCatalog.find((c) => c.name.toLowerCase() === sp.toLowerCase());
    if (catalog) setCustoUnitAoa(String(catalog.defaultLogCostAoaPerM3));
  };

  const handleRegisterNewSpecies = async (e: React.FormEvent) => {
    e.preventDefault();
    setSpeciesError(null);
    const cleanName = newSpNome.trim();
    if (cleanName.length < 2) {
      setSpeciesError('Indique o nome da espécie florestal.');
      return;
    }
    if (speciesCatalog.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
      setSpeciesError('Esta espécie já está cadastrada no catálogo.');
      return;
    }

    const logCost = roundTo(parseFloat(newSpCost) || 120000, 2);
    const sawnPrice = roundTo(parseFloat(newSpPrice) || 220000, 2);
    const targetYield = roundTo(Math.min(100, Math.max(10, parseFloat(newSpYield) || 65)), 1);

    setSavingSpecies(true);
    try {
      const nowIso = new Date().toISOString();
      await onAddWoodSpecies({
        id: generateFirestoreSafeId('sp'),
        nome: cleanName,
        nomeCientifico: newSpCientifico.trim(),
        defaultLogCostAoaPerM3: logCost,
        defaultSawnPriceAoaPerM3: sawnPrice,
        targetYieldPct: targetYield,
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
      setEspecie(cleanName);
      setProdSpecies(cleanName);
      setCustoUnitAoa(String(logCost));
      setNewSpNome('');
      setNewSpCientifico('');
      setShowNewSpeciesForm(false);
    } finally {
      setSavingSpecies(false);
    }
  };

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (calcVolM3 <= 0) return;
    setSavingLog(true);
    try {
      const nowIso = new Date().toISOString();
      await onAddLogIntake({
        id: generateFirestoreSafeId('log'),
        loteCode: nextLogCode,
        dataEntrada: todayIsoDate(),
        especie,
        fornecedor: fornecedor.trim() || 'Concessão Florestal',
        comprimentoM: roundTo(parseFloat(comprimentoM) || 0, 2),
        diametroCm: roundTo(parseFloat(diametroCm) || 0, 1),
        quantidade: Math.max(1, Math.round(parseFloat(quantidade) || 1)),
        volumeM3: calcVolM3,
        custoUnitarioAoa: roundTo(parseFloat(custoUnitAoa) || 0, 2),
        custoTotalAoa: calcTotalAoa,
        estado: 'Recebido',
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
    } finally {
      setSavingLog(false);
    }
  };

  const handleProdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prodInM3 <= 0 || prodOutM3 <= 0) return;
    setSavingProd(true);
    try {
      const nowIso = new Date().toISOString();
      await onAddProduction(
        {
          id: generateFirestoreSafeId('prod'),
          loteCode: nextProdCode,
          sourceLogLoteCode: sourceLogLoteCode.trim(),
          dataProducao: todayIsoDate(),
          especie: prodSpecies,
          produto: produto.trim() || 'Madeira Serrada',
          espessuraMm: Math.max(1, Math.round(parseFloat(espessuraMm) || 50)),
          larguraMm: Math.max(1, Math.round(parseFloat(larguraMm) || 200)),
          comprimentoMm: Math.max(1, Math.round(parseFloat(comprimentoMm) || 4000)),
          pecas: Math.max(1, Math.round(parseFloat(pecas) || 1)),
          volumeTorosEntradaM3: roundTo(prodInM3, 2),
          volumeSerradoM3: prodOutM3,
          desperdicioSerrimM3: prodWasteM3,
          rendimentoPct: prodYieldPct,
          serraLinha,
          valorEstimadoAoa: prodEstimatedAoa,
          estado: 'Concluído',
          syncStatus: 'pending',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        },
        addToStock
      );
    } finally {
      setSavingProd(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredLogs = logIntakes.filter((l) =>
    !q ? true : `${l.loteCode} ${l.especie} ${l.fornecedor}`.toLowerCase().includes(q)
  );
  const filteredProds = productions.filter((p) =>
    !q ? true : `${p.loteCode} ${p.especie} ${p.produto} ${p.serraLinha}`.toLowerCase().includes(q)
  );

  const handleExportCurrentTabXlsx = () => {
    if (activeSubTab === 'intake') {
      exportSingleSheetXlsx({
        sawmillName,
        exchangeRate,
        sheetName: 'Entrada_Toros',
        rows: filteredLogs.map((l) => ({
          Lote: l.loteCode,
          Data: l.dataEntrada,
          Especie: l.especie,
          Fornecedor: l.fornecedor,
          'Comprimento (m)': l.comprimentoM,
          'Diametro (cm)': l.diametroCm,
          Quantidade: l.quantidade,
          'Cubagem (m3)': l.volumeM3,
          'Custo Unitario (AOA/m3)': l.custoUnitarioAoa,
          'Custo Total (AOA)': l.custoTotalAoa,
          'Contravalor (USD)': convertAoaToUsd(l.custoTotalAoa, exchangeRate),
          Estado: l.estado,
        })),
        fileName: `Mapa_Entrada_Toros_${todayIsoDate()}.xlsx`,
      });
      return;
    }

    exportSingleSheetXlsx({
      sawmillName,
      exchangeRate,
      sheetName: 'Producao_Corte',
      rows: filteredProds.map((p) => ({
        Lote: p.loteCode,
        LoteToro: p.sourceLogLoteCode || 'Manual',
        Data: p.dataProducao,
        Especie: p.especie,
        Produto: p.produto,
        'Bitola (mm)': `${p.espessuraMm}x${p.larguraMm}x${p.comprimentoMm}`,
        Pecas: p.pecas,
        'Toros Entrada (m3)': p.volumeTorosEntradaM3,
        'Serrado Saida (m3)': p.volumeSerradoM3,
        'Serrim (m3)': p.desperdicioSerrimM3,
        'Rendimento (%)': p.rendimentoPct,
        LinhaSerra: p.serraLinha,
        'Valor Estimado (AOA)': p.valorEstimadoAoa,
        'Contravalor (USD)': convertAoaToUsd(p.valorEstimadoAoa, exchangeRate),
        Estado: p.estado,
      })),
      fileName: `Mapa_Producao_Corte_${todayIsoDate()}.xlsx`,
    });
  };

  const handleExportCurrentTabPdf = () => {
    if (activeSubTab === 'intake') {
      const totalM3 = roundTo(filteredLogs.reduce((a, b) => a + b.volumeM3, 0), 2);
      const totalAoa = roundTo(filteredLogs.reduce((a, b) => a + b.custoTotalAoa, 0), 2);
      void exportStructuredPdf({
        sawmillName,
        title: 'Mapa de Entrada de Toros & Cubagem (m³)',
        subtitle: `${filteredLogs.length} lote(s) • Cubagem apurada: ${formatM3(totalM3)}`,
        exchangeRate,
        kpis: [
          { label: 'Lotes Filtrados', value: String(filteredLogs.length) },
          { label: 'Volume Total Toros', value: formatM3(totalM3) },
          {
            label: 'Custo Total (AOA / USD)',
            value: formatAoa(totalAoa),
            subvalue: `${formatUsdPlain(convertAoaToUsd(totalAoa, exchangeRate))} USD`,
          },
        ],
        head: ['Lote', 'Data', 'Espécie', 'Fornecedor', 'Dimensões', 'Cubagem (m³)', 'Custo (AOA)', 'Valor (USD)'],
        body: filteredLogs.map((l) => [
          l.loteCode,
          formatDatePt(l.dataEntrada),
          l.especie,
          l.fornecedor,
          `${l.comprimentoM}m × ${l.diametroCm}cm × ${l.quantidade}`,
          formatM3(l.volumeM3),
          formatAoa(l.custoTotalAoa),
          formatUsdPlain(convertAoaToUsd(l.custoTotalAoa, exchangeRate)),
        ]),
        filename: `Mapa_Entrada_Toros_${todayIsoDate()}.pdf`,
      });
      return;
    }

    const totalIn = roundTo(filteredProds.reduce((a, b) => a + b.volumeTorosEntradaM3, 0), 2);
    const totalOut = roundTo(filteredProds.reduce((a, b) => a + b.volumeSerradoM3, 0), 2);
    const avgYield = totalIn > 0 ? roundTo((totalOut / totalIn) * 100, 1) : 0;
    void exportStructuredPdf({
      sawmillName,
      title: 'Mapa de Produção, Corte & Rendimento (m³)',
      subtitle: `${filteredProds.length} lote(s) • Serrado: ${formatM3(totalOut)} • Rendimento médio: ${formatPct(avgYield)}`,
      exchangeRate,
      kpis: [
        { label: 'Toros Processados', value: formatM3(totalIn) },
        { label: 'Madeira Serrada', value: formatM3(totalOut) },
        { label: 'Rendimento Médio', value: formatPct(avgYield) },
      ],
      head: ['Lote', 'Data', 'Espécie', 'Bitola & Peças', 'Toros (m³)', 'Serrado (m³)', 'Serrim (m³)', 'Rend. (%)'],
      body: filteredProds.map((p) => [
        p.loteCode,
        formatDatePt(p.dataProducao),
        p.especie,
        `${p.espessuraMm}×${p.larguraMm}×${p.comprimentoMm}mm (${p.pecas} pçs)`,
        formatM3(p.volumeTorosEntradaM3),
        formatM3(p.volumeSerradoM3),
        formatM3(p.desperdicioSerrimM3),
        formatPct(p.rendimentoPct),
      ]),
      filename: `Mapa_Producao_Corte_${todayIsoDate()}.pdf`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Mode Tabs */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            Entrada de Toros &amp; Produção
          </h1>
          <p className="text-sm text-light-on-surface-variant mt-0.5">
            Cálculo automático de cubagem (m³) por dimensões, desperdício de serrim e rendimento de corte.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg glass-subtle p-1 border border-light-outline-variant/80 shrink-0">
            <button
              type="button"
              onClick={() => onSwitchSubTab('intake')}
              className={`px-4 py-1.5 rounded text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeSubTab === 'intake'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Entrada de Toros
            </button>
            <button
              type="button"
              onClick={() => onSwitchSubTab('production')}
              className={`px-4 py-1.5 rounded text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeSubTab === 'production'
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Produção / Corte
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowNewSpeciesForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-light-secondary text-light-on-secondary text-xs font-bold hover:opacity-90 cursor-pointer"
          >
            <Trees className="w-3.5 h-3.5" aria-hidden="true" />
            <span>+ Nova Espécie</span>
          </button>

          <button
            type="button"
            onClick={handleExportCurrentTabXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar XLSX</span>
          </button>

          <button
            type="button"
            onClick={handleExportCurrentTabPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-secondary hover:bg-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </section>

      {/* Inline New Wood Species Registration Drawer */}
      {showNewSpeciesForm && (
        <form
          onSubmit={handleRegisterNewSpecies}
          className="glass-surface border border-light-primary/40 rounded-xl p-5 shadow-md flex flex-col gap-4"
        >
          <div className="flex items-center justify-between border-b border-light-outline-variant/70 pb-3">
            <div>
              <h2 className="font-headline text-lg font-bold text-light-on-surface flex items-center gap-2">
                <Trees className="w-4 h-4 text-light-secondary" aria-hidden="true" />
                <span>Cadastrar Nova Espécie Florestal</span>
              </h2>
              <p className="text-xs text-light-on-surface-variant">
                Fica imediatamente disponível nos formulários de toros, produção, filtros de stock e mapas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewSpeciesForm(false)}
              aria-label="Fechar cadastro de espécie"
              className="p-1.5 rounded text-light-on-surface-variant hover:bg-white/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {speciesError && (
            <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2 text-xs font-bold">
              {speciesError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Nome da Espécie *</span>
              <input
                type="text"
                required
                placeholder="Ex: Pau-Rosa"
                value={newSpNome}
                onChange={(e) => setNewSpNome(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Nome Científico</span>
              <input
                type="text"
                placeholder="Ex: Swartzia fistuloides"
                value={newSpCientifico}
                onChange={(e) => setNewSpCientifico(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm italic text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Custo Toro (Kz/m³)</span>
              <input
                type="number"
                min="0"
                step="1000"
                value={newSpCost}
                onChange={(e) => setNewSpCost(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Preço Serrado (Kz/m³)</span>
              <input
                type="number"
                min="0"
                step="1000"
                value={newSpPrice}
                onChange={(e) => setNewSpPrice(e.target.value)}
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
                  value={newSpYield}
                  onChange={(e) => setNewSpYield(e.target.value)}
                  className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums w-full"
                />
              </label>
              <button
                type="submit"
                disabled={savingSpecies}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer h-[38px] shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{savingSpecies ? 'A guardar...' : 'Guardar'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {activeSubTab === 'intake' ? (
        <>
          {/* Panel 1: Log Intake Form + Live m3 & Cost Calculator */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <form
              onSubmit={handleLogSubmit}
              className="lg:col-span-2 glass-surface border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col gap-4"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant pb-3">
                <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                  Registar Lote de Toros
                </h2>
                <span className="font-mono text-xs text-light-on-surface-variant">
                  Próximo Lote: {nextLogCode}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="intake-species-select" className="text-xs font-bold text-light-on-surface">
                      Espécie Florestal
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewSpeciesForm(true)}
                      className="text-[11px] font-bold text-light-primary hover:underline cursor-pointer"
                    >
                      + Cadastrar espécie
                    </button>
                  </div>
                  <select
                    id="intake-species-select"
                    value={especie}
                    onChange={(e) => handleLogSpeciesChange(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                  >
                    {speciesCatalog.map((sp) => (
                      <option key={sp.name} value={sp.name}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">
                    Fornecedor / Concessão
                  </span>
                  <input
                    type="text"
                    required
                    value={fornecedor}
                    onChange={(e) => setFornecedor(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">
                    Comprimento Médio (m)
                  </span>
                  <input
                    type="number"
                    step="0.10"
                    min="0.1"
                    value={comprimentoM}
                    onChange={(e) => setComprimentoM(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Diâmetro Médio (cm)</span>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={diametroCm}
                    onChange={(e) => setDiametroCm(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">
                    Quantidade de Toros
                  </span>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={quantidade}
                    onChange={(e) => setQuantidade(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">
                    Custo Unitário (Kz / m³)
                  </span>
                  <input
                    type="number"
                    step="1000"
                    min="0"
                    value={custoUnitAoa}
                    onChange={(e) => setCustoUnitAoa(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => {
                    setComprimentoM('4.80');
                    setDiametroCm('68');
                    setQuantidade('12');
                  }}
                  className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-sm font-bold text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                >
                  Repor
                </button>
                <button
                  type="submit"
                  disabled={savingLog}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
                >
                  {savingLog ? 'A registar...' : 'Registar Lote'}
                </button>
              </div>
            </form>

            {/* Live Calculation Summary Card */}
            <aside className="glass-card border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                  Resumo Calculado
                </h2>
                <Calculator className="w-5 h-5 text-light-primary" aria-hidden="true" />
              </div>
              <div className="glass-subtle rounded-lg p-4 border border-light-outline-variant/80 flex flex-col gap-1">
                <span className="text-xs font-bold text-light-on-surface-variant">
                  Volume Total Apurado
                </span>
                <span className="font-mono text-3xl font-bold text-light-primary tabular-nums">
                  {formatM3(calcVolM3)}
                </span>
                <span className="text-xs text-light-on-surface-variant">
                  Fórmula cilíndrica: π × (D/2)² × C × Qtd
                </span>
              </div>
              <div className="flex flex-col gap-1 pt-3 border-t border-light-outline-variant/70">
                <span className="text-xs font-bold text-light-on-surface-variant">
                  Custo Total do Lote
                </span>
                <span className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
                  {formatAoa(calcTotalAoa)}
                </span>
                <span className="font-mono text-sm font-semibold text-light-secondary tabular-nums">
                  {formatUsd(calcTotalUsd)}
                </span>
              </div>
            </aside>
          </section>

          {/* Log Intake History Table */}
          <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                Histórico de Entradas de Toros
              </h2>
              <span className="font-mono text-xs text-light-on-surface-variant">
                {filteredLogs.length} lote(s) registado(s)
              </span>
            </div>

            <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead className="glass-subtle border-b border-light-outline-variant/80">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                      Lote / Espécie
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                      Dimensões (C × Ø × Qtd)
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                      Cubagem (m³)
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                      Custo Unit. (Kz/m³)
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                      Total (AOA / USD)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-3">
                        <div className="font-mono text-sm font-bold text-light-on-surface">
                          {l.loteCode} • {l.especie}
                        </div>
                        <div className="text-xs text-light-on-surface-variant">
                          {l.fornecedor} • {formatDatePt(l.dataEntrada)}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-light-on-surface tabular-nums">
                        {l.comprimentoM.toFixed(2).replace('.', ',')}m × {l.diametroCm}cm × {l.quantidade} un.
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {formatM3(l.volumeM3)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-light-on-surface-variant tabular-nums">
                        {formatAoa(l.custoUnitarioAoa)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                          {formatAoa(l.custoTotalAoa)}
                        </div>
                        <div className="font-mono text-xs text-light-secondary tabular-nums">
                          {formatUsd(convertAoaToUsd(l.custoTotalAoa, exchangeRate))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <>
          {/* Panel 2: Sawing & Yield Form + Live Yield Metrics */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <form
              onSubmit={handleProdSubmit}
              className="lg:col-span-2 glass-surface border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col gap-4"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant pb-3">
                <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                  Registar Produção &amp; Rendimento de Corte
                </h2>
                <span className="font-mono text-xs text-light-on-surface-variant">
                  Próximo Lote: {nextProdCode}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="prod-species-select" className="text-xs font-bold text-light-on-surface">
                      Espécie
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewSpeciesForm(true)}
                      className="text-[11px] font-bold text-light-primary hover:underline cursor-pointer"
                    >
                      + Cadastrar espécie
                    </button>
                  </div>
                  <select
                    id="prod-species-select"
                    value={prodSpecies}
                    onChange={(e) => setProdSpecies(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                  >
                    {speciesCatalog.map((sp) => (
                      <option key={sp.name} value={sp.name}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Lote de Toro Origem</span>
                  <select
                    value={sourceLogLoteCode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSourceLogLoteCode(val);
                      const found = logIntakes.find((l) => l.loteCode === val);
                      if (found) {
                        setProdSpecies(found.especie);
                        setVolumeTorosEntradaM3(String(found.volumeM3));
                      }
                    }}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                  >
                    <option value="">Entrada manual</option>
                    {logIntakes.map((l) => (
                      <option key={l.id} value={l.loteCode}>
                        {l.loteCode} ({l.especie} • {formatM3(l.volumeM3)})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Linha de Serra</span>
                  <select
                    value={serraLinha}
                    onChange={(e) => setSerraLinha(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                  >
                    <option>Serra Principal</option>
                    <option>Serra Fita 02</option>
                    <option>Esquadrejadora 01</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Produto / Designação</span>
                  <input
                    type="text"
                    value={produto}
                    onChange={(e) => setProduto(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">
                    Volume Bruto em Toros (m³)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    value={volumeTorosEntradaM3}
                    onChange={(e) => setVolumeTorosEntradaM3(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Espessura (mm)</span>
                  <input
                    type="number"
                    min="1"
                    value={espessuraMm}
                    onChange={(e) => setEspessuraMm(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Largura (mm)</span>
                  <input
                    type="number"
                    min="1"
                    value={larguraMm}
                    onChange={(e) => setLarguraMm(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Comp. (mm)</span>
                  <input
                    type="number"
                    min="1"
                    value={comprimentoMm}
                    onChange={(e) => setComprimentoMm(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-light-on-surface">Peças Serradas</span>
                  <input
                    type="number"
                    min="1"
                    value={pecas}
                    onChange={(e) => setPecas(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-light-outline-variant">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-light-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addToStock}
                    onChange={(e) => setAddToStock(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary"
                  />
                  <span>Adicionar automaticamente madeira serrada ao Stock</span>
                </label>
                <button
                  type="submit"
                  disabled={savingProd}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
                >
                  {savingProd ? 'A registar...' : 'Registar Produção'}
                </button>
              </div>
            </form>

            {/* Live Yield & Waste Card */}
            <aside className="glass-card border border-light-outline-variant/80 rounded-xl p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                  Rendimento Apurado
                </h2>
                <Calculator className="w-5 h-5 text-light-primary" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="glass-subtle rounded-lg p-3 border border-light-outline-variant/80">
                  <div className="text-xs font-bold text-light-on-surface-variant">Serrado (Saída)</div>
                  <div className="font-mono text-lg font-bold text-light-primary tabular-nums mt-0.5">
                    {formatM3(prodOutM3)}
                  </div>
                </div>
                <div className="glass-subtle rounded-lg p-3 border border-light-outline-variant/80">
                  <div className="text-xs font-bold text-light-on-surface-variant">Serrim / Quebra</div>
                  <div className="font-mono text-lg font-bold text-light-secondary tabular-nums mt-0.5">
                    {formatM3(prodWasteM3)}
                  </div>
                </div>
              </div>

              <div className="bg-success-container text-on-success-container rounded-lg p-4">
                <div className="text-xs font-bold">Taxa de Aproveitamento</div>
                <div className="font-mono text-3xl font-bold tabular-nums mt-0.5">
                  {formatPct(prodYieldPct)}
                </div>
              </div>

              <div className="flex flex-col gap-1 pt-2 border-t border-light-outline-variant/70">
                <span className="text-xs font-bold text-light-on-surface-variant">
                  Valorização Estimada
                </span>
                <span className="font-mono text-lg font-bold text-light-on-surface tabular-nums">
                  {formatAoa(prodEstimatedAoa)}
                </span>
                <span className="font-mono text-xs font-semibold text-light-secondary tabular-nums">
                  {formatUsd(convertAoaToUsd(prodEstimatedAoa, exchangeRate))}
                </span>
              </div>
            </aside>
          </section>

          {/* Production History Table */}
          <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                Lotes de Produção / Corte
              </h2>
              <span className="font-mono text-xs text-light-on-surface-variant">
                {filteredProds.length} lote(s)
              </span>
            </div>

            <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead className="glass-subtle border-b border-light-outline-variant/80">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                      Lote / Espécie
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                      Bitola &amp; Peças
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                      Toros (m³)
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                      Serrado (m³)
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                      Serrim (m³)
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                      Rend. (%)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredProds.map((p) => (
                    <tr key={p.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-3">
                        <div className="font-mono text-sm font-bold text-light-on-surface">
                          {p.loteCode} • {p.especie}
                        </div>
                        <div className="text-xs text-light-on-surface-variant">
                          {p.serraLinha} • {formatDatePt(p.dataProducao)}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-light-on-surface-variant">
                        {p.espessuraMm}×{p.larguraMm}×{p.comprimentoMm}mm • {p.pecas} pçs
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm text-light-on-surface tabular-nums">
                        {formatM3(p.volumeTorosEntradaM3)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-bold text-light-primary tabular-nums">
                        {formatM3(p.volumeSerradoM3)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-light-secondary tabular-nums">
                        {formatM3(p.desperdicioSerrimM3)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-bold text-success tabular-nums">
                        {formatPct(p.rendimentoPct)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
