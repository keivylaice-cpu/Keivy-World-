import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (isInstalled) return null;

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const directSiteUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const copyDirectLink = async () => {
    if (!directSiteUrl) return;
    try {
      await navigator.clipboard.writeText(directSiteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2.5 text-sm min-h-[44px]'
        }`}
      >
        {isIOS ? <Smartphone className="w-4 h-4 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
        <span>{compact ? 'Baixar App' : 'Baixar / Instalar App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <Download className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-white">Baixar App KEIVY WORLD</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isInIframe && directSiteUrl && (
              <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-3.5 space-y-2.5">
                <p className="text-xs text-blue-200 leading-relaxed">
                  Estás na pré-visualização. Abre primeiro o link direto do site no navegador para descarregar e instalar no telemóvel ou PC:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={directSiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir Site Direto</span>
                  </a>
                  <button
                    type="button"
                    onClick={copyDirectLink}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#05060A] border border-white/15 hover:bg-white/5 text-xs text-slate-200 flex items-center gap-1.5"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Copiado!' : 'Copiar Link'}</span>
                  </button>
                </div>
              </div>
            )}

            {isIOS ? (
              <p className="text-sm text-slate-300 leading-relaxed">
                1. Abre o site no <strong>Safari</strong>.<br />
                2. Toca no botão <strong>Partilhar</strong> na barra inferior.<br />
                3. Escolhe <strong>Adicionar ao Ecrã Principal</strong>.
              </p>
            ) : (
              <div className="space-y-2 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong>Android (Chrome / Edge):</strong> toca no menu <strong>⋮</strong> do navegador e escolhe{' '}
                  <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã inicial</strong>.
                </p>
                <p className="text-xs text-slate-400">
                  <strong>Computador (Chrome / Edge):</strong> clica no ícone de instalação na barra de endereço para instalar como app nativo.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </>
  );
};
