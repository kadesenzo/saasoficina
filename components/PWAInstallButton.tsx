import React from 'react';
import { Download, Share, PlusSquare, Smartphone, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../src/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = ''
}) => {
  const {
    isInstalled,
    isIOS,
    canDirectInstall,
    showIOSGuide,
    setShowIOSGuide,
    promptInstall
  } = usePWAInstall();

  if (isInstalled) {
    if (compact) return null;
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
        <CheckCircle2 size={14} />
        <span>App PWA Instalado</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={promptInstall}
        className={
          className ||
          (compact
            ? 'flex items-center gap-1.5 px-3 py-2 bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 rounded-full text-zinc-200 hover:text-white text-[10px] font-bold uppercase tracking-wider cursor-pointer shrink-0 transition-all'
            : 'flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold cursor-pointer transition-all')
        }
        title="Instalar AUREVON AI na Tela Inicial do celular"
      >
        <Download size={compact ? 12 : 14} className="text-[#FF2D55]" />
        <span>
          {compact
            ? 'Instalar App'
            : canDirectInstall
              ? 'Instalar App no Aparelho (PWA)'
              : isIOS
                ? 'Instalar no iPhone (Tela Inicial)'
                : 'Como Instalar no Celular'}
        </span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-[320] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-[#0D0D10] border border-white/15 rounded-3xl p-6 space-y-4 text-left shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="absolute top-5 right-5 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Fechar"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#FF2D55]/15 border border-[#FF2D55]/30 flex items-center justify-center text-[#FF2D55]">
                <Smartphone size={20} />
              </div>
              <div>
                <h3 className="text-sm font-black text-white">Instalar AUREVON AI no Celular</h3>
                <p className="text-[11px] text-zinc-400">
                  Necessário no iPhone (iOS 16.4+) e recomendado no Android para Push em segundo plano.
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-zinc-300">
              <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-1.5">
                <p className="font-bold text-white flex items-center gap-2">
                  <Share size={14} className="text-sky-400" /> iPhone / iPad (Safari · iOS 16.4+)
                </p>
                <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                  <li>Abra este endereço no <strong>Safari</strong>.</li>
                  <li>Toque no botão <strong>Compartilhar</strong> (ícone de seta para cima).</li>
                  <li>
                    Selecione <strong className="text-white inline-flex items-center gap-1"><PlusSquare size={12} /> Adicionar à Tela de Início</strong>.
                  </li>
                  <li>Abra o ícone <strong>AUREVON AI</strong> na tela inicial e toque em <strong>Ativar Push Real</strong>.</li>
                </ol>
              </div>

              <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-1.5">
                <p className="font-bold text-white flex items-center gap-2">
                  <Smartphone size={14} className="text-emerald-400" /> Android (Google Chrome)
                </p>
                <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                  <li>Toque no menu <strong>⋮</strong> do Chrome no canto superior direito.</li>
                  <li>Toque em <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
                  <li>Confirme a instalação e permita notificações quando solicitado.</li>
                </ol>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] text-white text-xs font-bold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default PWAInstallButton;
