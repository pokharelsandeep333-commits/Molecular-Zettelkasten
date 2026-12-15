import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { GraduationCap, Network, X } from 'lucide-react';

const loading = () => <p role="status" className="p-6 text-muted">Opening…</p>;
const KnowledgeGraph = dynamic(() => import('./KnowledgeGraph'), { loading });
const StudyMode = dynamic(() => import('./StudyMode'), { loading });

export interface ReaderToolProps {
  note: { slug: string; title: string } | null;
  onOpen: (slug: string) => void;
}

export function ReaderTools({ note, uid, onOpen }: ReaderToolProps & { uid: string }) {
  const [tool, setTool] = useState<'graph' | 'study' | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!tool || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [tool]);

  function open(slug: string) {
    setTool(null);
    onOpen(slug);
  }

  return (
    <>
      <div className="flex items-center gap-1 text-sm text-muted">
        <button onClick={() => setTool('graph')} title="Knowledge graph" aria-label="Knowledge graph"
          className="flex items-center justify-center gap-2 min-h-11 min-w-11 sm:px-2 rounded-md hover:text-brass hover:bg-brass/10">
          <Network size={17} /><span className="hidden sm:inline">Graph</span>
        </button>
        <button onClick={() => setTool('study')} title="Study mode" aria-label="Study mode"
          className="flex items-center justify-center gap-2 min-h-11 min-w-11 sm:px-2 rounded-md hover:text-brass hover:bg-brass/10">
          <GraduationCap size={19} /><span className="hidden sm:inline">Study</span>
        </button>
      </div>
      {tool && (
        <dialog ref={ref} aria-modal="true" aria-labelledby="reader-tool-title"
          className={`m-auto max-w-none max-h-none bg-background text-paper sm:rounded-xl border border-rule backdrop:bg-black/65 open:flex flex-col overflow-hidden w-full h-dvh sm:w-[94vw] ${tool === 'graph' ? 'sm:max-w-6xl sm:h-[min(90dvh,50rem)]' : 'sm:max-w-2xl sm:h-fit sm:max-h-[90dvh]'}`}
          onCancel={e => { e.preventDefault(); setTool(null); }}>
          <div className="flex shrink-0 items-center gap-3 border-b border-rule py-2 pl-5 pr-3">
            {tool === 'graph' ? <Network className="text-brass" size={20} /> : <GraduationCap className="text-brass" size={23} />}
            <h2 className="display-title text-2xl flex-1" id="reader-tool-title">{tool === 'graph' ? 'Knowledge graph' : 'Study mode'}</h2>
            <button aria-label="Close" onClick={() => setTool(null)} className="grid place-items-center size-11 rounded-md text-muted hover:text-brass hover:bg-brass/10"><X size={20} /></button>
          </div>
          {tool === 'graph'
            ? <KnowledgeGraph note={note} onOpen={open} />
            : <StudyMode note={note} uid={uid} onOpen={open} />}
        </dialog>
      )}
    </>
  );
}
