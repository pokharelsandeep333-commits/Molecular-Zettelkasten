import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Loader2, X } from 'lucide-react';
import { authFetchJson } from '@/lib/authFetch';
import { CHAT_MODELS, CHAT_MODEL_LABELS, DEFAULT_CHAT_MODEL, isChatModel, type ChatModel } from '@/lib/chatModels';
import { readJson, readStorage, writeStorage } from '@/lib/storage';
import { librarySchema, optionsFor, schedule, type Deck, type Question } from '@/lib/study';
import type { ReaderToolProps } from './ReaderTools';

const now = () => Date.now();
const secondary = 'min-h-11 border border-rule rounded-md px-4 py-2 hover:border-brass hover:text-brass text-sm font-medium';
const primary = 'min-h-11 rounded-md px-4 py-2 bg-brass text-background hover:bg-paper text-sm font-medium disabled:opacity-60';
const nextDue = (deck: Deck) => new Date(Math.min(...deck.cards.map(c => c.due)))
  .toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type Round = {
  quiz: boolean;
  queue: { index: number; options: string[] }[];
  position: number;
  score: number;
};

export default function StudyMode({ note, uid, onOpen }: ReaderToolProps & { uid: string }) {
  const key = `mz_study:${uid}`;
  const [decks, setDecks] = useState(() => librarySchema.safeParse(readJson(key, [])).data ?? []);
  const [slug, setSlug] = useState(note?.slug);
  const deck = decks.find(d => d.slug === slug);
  const [round, setRound] = useState<Round>();
  const [choice, setChoice] = useState<string>();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(true);
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(now);
  const [model, setModel] = useState<ChatModel>(() => {
    const selected = readStorage('mz_chat_model');
    return isChatModel(selected) ? selected : DEFAULT_CHAT_MODEL;
  });
  const request = useRef<AbortController | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setInterval(() => setTime(now()), 30000);
    return () => { clearInterval(timer); request.current?.abort(); };
  }, []);

  function persist(next: Deck[]) {
    setDecks(next);
    setSaved(writeStorage(key, JSON.stringify(next)));
  }

  async function generate() {
    if (!note || busy) return;
    if (deck && !window.confirm('Replace this deck and reset its review dates?')) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await authFetchJson<{ questions: Question[]; model: ChatModel; truncated: boolean }>('/api/chat', {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'study', noteSlug: note.slug, model }),
      });
      if (controller.signal.aborted) return;
      const next: Deck = { ...note, model: result.model, truncated: result.truncated,
        cards: result.questions.map(q => ({ ...q, level: 0, due: 0 })) };
      persist([next, ...decks.filter(d => d.slug !== note.slug)]);
      setSlug(note.slug);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not generate a deck.');
    } finally {
      setBusy(false);
    }
  }

  function start(quiz: boolean, dueOnly = false) {
    if (!deck) return;
    const queue = deck.cards.map((c, index) => ({ index, options: optionsFor(c) }))
      .filter(item => !dueOnly || deck.cards[item.index].due <= time);
    setRound({ quiz, queue, position: 0, score: 0 });
    setChoice(undefined);
    setError('');
    scroll.current?.scrollTo?.({ top: 0 });
  }

  const item = round?.queue[round.position];
  const card = item && deck?.cards[item.index];
  function advance(remembered: boolean) {
    if (!round || !deck || !item) return;
    const stamp = now();
    setTime(stamp);
    const cards = deck.cards.map((c, i) => i === item.index ? schedule(c, remembered, stamp) : c);
    persist(decks.map(d => d === deck ? { ...d, cards } : d));
    setRound({ ...round, position: round.position + 1, score: round.score + Number(remembered) });
    setChoice(undefined);
    scroll.current?.scrollTo?.({ top: 0 });
  }

  const due = deck?.cards.filter(c => c.due <= time).length ?? 0;
  const otherDecks = decks.filter(d => d !== deck);
  return (
    <div ref={scroll} className="overflow-y-auto overscroll-contain custom-scrollbar px-5 py-6 sm:p-8 text-paper [overflow-wrap:anywhere]">
      {!saved && <p role="alert" className="mb-4 text-sm text-red-300">Browser storage is full or blocked. Changes will be lost when you close Study mode.</p>}
      {round && deck ? (
        <>
          <div className="flex justify-between items-center text-sm gap-3 mb-5">
            <button className="text-muted hover:text-brass flex gap-2 items-center min-h-10" onClick={() => setRound(undefined)}><ArrowLeft size={16} /> Deck</button>
            <span className="truncate">{deck.title}</span>
            <span className="shrink-0 text-brass tabular-nums">{round.quiz ? 'Quiz' : 'Card'} {Math.min(round.position + 1, round.queue.length)} / {round.queue.length}</span>
          </div>
          <div className="flex gap-1 mb-6" aria-hidden="true">
            {round.queue.map((q, i) => <span key={q.index} className={`h-1 flex-1 rounded-full ${i < round.position ? 'bg-brass' : i === round.position ? 'bg-brass/50' : 'bg-rule'}`} />)}
          </div>
          <div aria-live="polite">
            {card && item ? (
              <>
                <h3 className="display-title text-[1.75rem] sm:text-3xl leading-snug mb-6">{card.prompt}</h3>
                {round.quiz && (
                  <div className="grid gap-2">
                    {item.options.map((option, i) => {
                      const answer = choice && option === card.answer;
                      const wrong = option === choice && !answer;
                      return (
                        <button key={option} disabled={!!choice} onClick={() => setChoice(option)}
                          className={`flex items-center gap-3 text-left py-3 px-4 border rounded-md text-[15px] ${answer ? 'border-brass bg-brass/10 text-brass' : wrong ? 'border-red-300/60 text-red-300' : 'border-rule enabled:hover:border-brass enabled:hover:bg-panel'}`}>
                          <span className="text-sm text-muted">{'ABCD'[i]}</span><span className="flex-1">{option}</span>
                          {answer ? <Check size={18} /> : wrong ? <X size={18} /> : null}
                        </button>
                      );
                    })}
                  </div>
                )}
                {!round.quiz && !choice && <button className={primary} onClick={() => setChoice(card.answer)}>Reveal answer</button>}
                {choice && (
                  <div className="mt-5">
                    <p className="text-brass font-medium">{round.quiz ? (choice === card.answer ? 'Correct' : 'Incorrect') : card.answer}</p>
                    <p className="text-muted leading-relaxed mt-2 mb-5">{card.explanation}</p>
                    {round.quiz
                      ? <button className={primary} onClick={() => advance(choice === card.answer)}>{round.position + 1 === round.queue.length ? 'See results' : 'Next question'}</button>
                      : <div className="flex gap-3">
                          <button className={secondary} onClick={() => advance(false)}>Review again</button>
                          <button className={primary} onClick={() => advance(true)}>Got it</button>
                        </div>}
                  </div>
                )}
              </>
            ) : (
              <>
                <h3 className="display-title text-3xl">{round.score} of {round.queue.length} {round.quiz ? 'correct' : 'remembered'}</h3>
                <p className="mt-3 text-muted">{due ? `${due} still due in this deck.` : `Next review on ${nextDue(deck)}.`}</p>
                <div className="flex gap-3 mt-6">
                  <button className={secondary} onClick={() => start(round.quiz)}>Practice again</button>
                  <button className={primary} onClick={() => setRound(undefined)}>Finish</button>
                </div>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {deck ? (
            <>
              <h3 className="display-title text-3xl">{deck.title}</h3>
              <button onClick={() => onOpen(deck.slug)} className="text-sm text-brass inline-flex gap-1 items-center mt-2 hover:underline">Open source <ArrowUpRight size={15} /></button>
              <p className="mt-5">{deck.cards.length} {deck.cards.length === 1 ? 'card' : 'cards'} · {due ? `${due} due now` : `Next review on ${nextDue(deck)}`}</p>
              <p className="mt-1 text-sm text-muted">{CHAT_MODEL_LABELS[deck.model]}{deck.truncated && ' · First 24,000 characters only'}</p>
              <div className="flex flex-wrap gap-3 my-5">
                {due > 0 && due < deck.cards.length && <button disabled={busy} className={primary} onClick={() => start(false, true)}>Review due</button>}
                <button disabled={busy} className={due && due < deck.cards.length ? secondary : primary} onClick={() => start(false)}>Flashcards</button>
                <button disabled={busy} className={secondary} onClick={() => start(true)}>Take quiz</button>
              </div>
              <p className="text-sm text-muted">Missed cards return in 10 minutes. Correct answers increase the interval up to 30 days. Early practice keeps your review dates.</p>
            </>
          ) : note ? (
            <>
              <h3 className="display-title text-3xl">{note.title}</h3>
              <p className="mt-3 text-muted">Turn this note into up to six flashcards and a multiple-choice quiz. Review missed questions again in 10 minutes.</p>
            </>
          ) : (
            <p className="text-muted">Open a Markdown note to create flashcards and a quiz.</p>
          )}
          {note && slug === note.slug && (
            <div className="mt-6">
              <label className="flex flex-wrap gap-2 items-center text-sm text-muted">Model
                <select className="bg-inset border border-rule text-paper text-base md:text-sm p-2 rounded-md" value={model} disabled={busy}
                  onChange={e => { if (isChatModel(e.target.value)) setModel(e.target.value); }}>
                  {CHAT_MODELS.map(m => <option key={m} value={m}>{CHAT_MODEL_LABELS[m]}</option>)}
                </select>
              </label>
              <p className="text-xs text-muted my-3">Generation sends up to 24,000 characters from this note to Gemini.</p>
              <button className={deck ? secondary : primary} onClick={generate} disabled={busy}>
                {busy ? <span role="status" className="flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Creating deck…</span> : deck ? 'Regenerate deck' : 'Create deck'}
              </button>
              {error && <p role="alert" className="mt-3 text-red-300 text-sm">{error}</p>}
            </div>
          )}
          {note && slug !== note.slug && <button className="mt-5 text-sm text-brass hover:underline" onClick={() => setSlug(note.slug)}>Back to {note.title}</button>}
          {otherDecks.length > 0 && (
            <section className="mt-7">
              <h3 className="text-sm text-muted mb-2">Saved decks</h3>
              {otherDecks.map(d => (
                <button key={d.slug} disabled={busy} onClick={() => { setSlug(d.slug); setError(''); scroll.current?.scrollTo?.({ top: 0 }); }}
                  className="border-t border-rule py-3 w-full flex items-center text-left gap-2 hover:text-brass">
                  <span className="flex-1 truncate" title={d.slug}>{d.title}</span>
                  <span className="text-sm text-muted">{d.cards.filter(c => c.due <= time).length} due</span><ChevronRight size={16} />
                </button>
              ))}
            </section>
          )}
          <p className="mt-6 text-xs text-muted">Decks and review dates stay in this browser until you sign out.</p>
        </>
      )}
    </div>
  );
}
