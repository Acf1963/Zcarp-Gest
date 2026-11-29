import React, { useState } from 'react';
import { Plus, Trees, X } from 'lucide-react';
import type { WoodSpeciesRecord } from '../types/sawmill';
import { generateFirestoreSafeId, roundTo } from '../utils/calculations';

interface NewSpeciesModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingSpecies: WoodSpeciesRecord[];
  onAddWoodSpecies: (species: WoodSpeciesRecord) => Promise<void>;
  onCreated?: (species: WoodSpeciesRecord) => void;
}

export const NewSpeciesModal: React.FC<NewSpeciesModalProps> = ({
  isOpen,
  onClose,
  existingSpecies,
  onAddWoodSpecies,
  onCreated,
}) => {
  const [nome, setNome] = useState('');
  const [nomeCientifico, setNomeCientifico] = useState('');
  const [logCost, setLogCost] = useState('125000');
  const [sawnPrice, setSawnPrice] = useState('230000');
  const [targetYield, setTargetYield] = useState('65.0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanName = nome.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Indique o nome da espécie de madeira (mínimo 2 caracteres).');
      return;
    }
    if (existingSpecies.some((s) => s.nome.trim().toLowerCase() === cleanName.toLowerCase())) {
      setErrorMsg(`A espécie "${cleanName}" já se encontra cadastrada.`);
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const record: WoodSpeciesRecord = {
        id: generateFirestoreSafeId('sp'),
        nome: cleanName,
        nomeCientifico: nomeCientifico.trim(),
        defaultLogCostAoaPerM3: roundTo(Math.max(0, parseFloat(logCost) || 120000), 2),
        defaultSawnPriceAoaPerM3: roundTo(Math.max(0, parseFloat(sawnPrice) || 220000), 2),
        targetYieldPct: roundTo(Math.min(100, Math.max(10, parseFloat(targetYield) || 65)), 1),
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };
      await onAddWoodSpecies(record);
      onCreated?.(record);
      setNome('');
      setNomeCientifico('');
      setLogCost('125000');
      setSawnPrice('230000');
      setTargetYield('65.0');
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
      aria-labelledby="new-species-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="glass-surface text-light-on-surface border border-white/60 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col my-auto"
      >
        <header className="flex items-start justify-between gap-4 px-6 py-4 border-b border-light-outline-variant/80 glass-card">
          <div>
            <h2
              id="new-species-modal-title"
              className="font-headline text-xl font-bold text-light-on-surface flex items-center gap-2"
            >
              <Trees className="w-5 h-5 text-light-secondary" aria-hidden="true" />
              <span>Cadastrar Nova Espécie de Madeira</span>
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Fica imediatamente disponível na entrada de toros, produção, stock e mapas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded text-light-on-surface-variant hover:bg-white/60 cursor-pointer"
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
              <span className="text-xs font-bold text-light-on-surface">Nome Comum da Espécie *</span>
              <input
                type="text"
                required
                autoFocus
                placeholder="Ex: Pau-Rosa, Kalungi, Cambala"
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Rendimento Alvo (%)</span>
              <input
                type="number"
                min="10"
                max="100"
                step="0.5"
                value={targetYield}
                onChange={(e) => setTargetYield(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface tabular-nums"
              />
            </label>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 px-6 py-4 border-t border-light-outline-variant/80 glass-subtle">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-on-surface hover:bg-white cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'A guardar...' : 'Cadastrar Espécie'}</span>
          </button>
        </footer>
      </form>
    </div>
  );
};
