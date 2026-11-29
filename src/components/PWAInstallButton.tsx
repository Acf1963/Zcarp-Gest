import React, { useState } from 'react';
import { Download, Lock, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  canInstall?: boolean;
  pwaState?: ReturnType<typeof usePWAInstall>;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  canInstall = false,
  pwaState,
}) => {
  const internalState = usePWAInstall(canInstall);
  const { isInstallable, isInstalled, isIOS, install } = pwaState ?? internalState;
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!canInstall) {
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded border border-light-outline-variant/70 bg-white/60 text-light-on-surface-variant font-bold ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'w-full px-3 py-2 text-[11px]'
        }`}
      >
        <Lock className="w-3.5 h-3.5 shrink-0 text-light-outline" aria-hidden="true" />
        <span>Instalação PWA restrita ao Administrador</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded bg-light-primary text-light-on-primary font-bold hover:bg-light-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>Instalar App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-bold hover:bg-light-surface-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Smartphone className="w-4 h-4 text-light-primary" aria-hidden="true" />
        <span>{isIOS ? 'Instalar no iOS' : 'Instalar PWA'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-bright border border-light-outline-variant p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-light-outline-variant">
              <div>
                <h3 id="pwa-guide-title" className="font-headline text-lg font-bold text-light-on-surface">
                  Instalar Gestão de Serração (PWA)
                </h3>
                <p className="text-xs text-light-on-surface-variant mt-0.5">
                  Funciona 100% offline com base de dados local IndexedDB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar instruções"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-light-on-surface">
              {isIOS ? (
                <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-3">
                  <p className="font-bold text-light-primary mb-1">iPhone / iPad (Safari)</p>
                  <p className="text-xs text-light-on-surface-variant">
                    1. Toque no ícone <strong>Partilhar</strong> na barra do Safari.
                    <br />
                    2. Deslize e selecione <strong>Adicionar ao Ecrã Principal</strong>.
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-3">
                    <p className="font-bold text-light-primary mb-1">Windows / Linux / macOS (Chrome ou Edge)</p>
                    <p className="text-xs text-light-on-surface-variant">
                      Clique no ícone de instalação na barra de endereços ou abra o menu do navegador e selecione{' '}
                      <strong>Instalar Zcarp Gest</strong>.
                    </p>
                  </div>
                  <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-3">
                    <p className="font-bold text-light-primary mb-1">Android (Chrome)</p>
                    <p className="text-xs text-light-on-surface-variant">
                      Toque no menu <strong>⋮</strong> no canto superior direito e selecione{' '}
                      <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã principal</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
