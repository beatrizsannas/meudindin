import React, { useEffect, useId, useRef } from 'react';

interface Props {
  titulo: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Modal baseado em <dialog>: prende o foco, fecha com Esc e devolve o foco ao sair. */
const ApostinhaModal: React.FC<Props> = ({ titulo, onClose, children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const tituloId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const anterior = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      dialog?.close();
      anterior?.focus?.();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={tituloId}
      onCancel={e => { e.preventDefault(); onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] p-0 rounded-3xl bg-background-light dark:bg-[#1c2e24] text-gray-900 dark:text-white shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex flex-col max-h-[90dvh]">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-white/10 shrink-0">
          <h2 id={tituloId} className="text-xl font-bold break-words min-w-0">{titulo}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="size-10 shrink-0 flex items-center justify-center rounded-full hover:bg-gray-200 dark:hover:bg-gray-800"
          >
            <span aria-hidden="true" className="material-symbols-outlined">close</span>
          </button>
        </div>
        {/* scroll-pb: o campo em foco não fica escondido atrás de um rodapé fixo */}
        <div className="overflow-y-auto scroll-pb-40 px-6 py-4">{children}</div>
      </div>
    </dialog>
  );
};

export default ApostinhaModal;
