import { useEffect, useMemo, useRef, useState } from 'react';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, LocateFixed, Minus, Plus, Search } from 'lucide-react';
import { authFetchJson } from '@/lib/authFetch';
import type { GraphNote } from '@/lib/noteGraph';
import type { ReaderToolProps } from './ReaderTools';

function indexNotes(notes: GraphNote[]) {
  const bySlug = new Map(notes.map(n => [n.slug, { ...n, neighbors: new Set(n.links) }]));
  for (const n of notes) for (const slug of n.links) bySlug.get(slug)?.neighbors.add(n.slug);
  const ranked = [...bySlug.values()].sort((a, b) => b.neighbors.size - a.neighbors.size || a.title.localeCompare(b.title));
  return { bySlug, ranked };
}
type Index = ReturnType<typeof indexNotes>;
type Node = Index['ranked'][number];

const limit = 180;
function layout(source: Node[], focus?: Node) {
  // Bound the force simulation. Every note remains reachable through search.
  const nodes = source.slice(0, limit).map((note, i) => ({
    note, x: Math.cos(i * 2.4) * Math.sqrt(i) * 26, y: Math.sin(i * 2.4) * Math.sqrt(i) * 21,
    r: 5 + Math.min(8, Math.sqrt(note.neighbors.size) * 1.6),
    fx: note === focus ? 0 : null, fy: note === focus ? 0 : null,
  }));
  const visible = new Map(nodes.map(n => [n.note.slug, n]));
  const edges = nodes.flatMap(a => Array.from(a.note.neighbors).flatMap(slug => {
    const b = visible.get(slug);
    return b && a.note.slug < slug ? [{ source: a, target: b }] : [];
  }));
  forceSimulation(nodes).stop()
    .force('repulsion', forceManyBody().strength(-480))
    .force('links', forceLink(edges).distance(nodes.length < 18 ? 146 : 80))
    .force('collision', forceCollide(23))
    .force('x', forceX().strength(0.055))
    .force('y', forceY().strength(0.1))
    .tick(90);
  const width = Math.max(185, ...nodes.map(n => Math.abs(n.x))) * 2 + 180;
  const height = Math.max(135, ...nodes.map(n => Math.abs(n.y))) * 2 + 90;
  return { nodes, edges, width, height };
}

const initialView = { x: 0, y: 0, zoom: 1 };
function MapView({ notes, focus, select }: { notes: Node[]; focus?: Node; select: (n: Node) => void }) {
  const { nodes, edges, width, height } = useMemo(() => layout(notes, focus), [notes, focus]);
  const [view, setView] = useState(initialView);
  const [hover, setHover] = useState<Node>();
  const drag = useRef<{ x: number; y: number } | null>(null);
  const zoom = (k: number) => setView(v => ({ ...v, zoom: Math.max(0.5, Math.min(6, v.zoom * k)) }));
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 720, height: 560 });
  useEffect(() => {
    if (!svg.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width && contentRect.height) setSize(contentRect);
    });
    observer.observe(svg.current);
    return () => observer.disconnect();
  }, []);
  const labels: { x: number; y: number }[] = [];
  const scale = Math.max(width / size.width, height / size.height) / view.zoom;
  const highlighted = hover ?? focus;
  const visibleLabels = [...nodes].sort((a, b) => Number(b.note === highlighted) - Number(a.note === highlighted))
    .flatMap(({ note, x, y, r }) => {
      const labelY = y + r + scale * 16;
      if (note !== highlighted && (
        labels.some(p => Math.abs(p.x - x) < scale * 140 && Math.abs(p.y - labelY) < scale * 20) ||
        nodes.some(p => p.note !== note && Math.abs(p.x - x) < scale * 68 && Math.abs(p.y - labelY) < p.r + scale * 11)
      )) return [];
      labels.push({ x, y: labelY });
      const side = size.width * scale / 2 - 72 * scale;
      const labelX = view.zoom === 1 ? Math.max(-side, Math.min(side, x)) : x;
      return <text key={note.slug} x={labelX} y={labelY} textAnchor="middle" fontSize={scale * 13}
        stroke="var(--background)" strokeWidth={scale * 5} paintOrder="stroke" className={note === highlighted ? 'fill-brass' : 'fill-paper'}>
        {note.title.length > 18 ? note.title.slice(0, 17) + '…' : note.title}
      </text>;
    });

  return (
    <div className="relative min-h-0 min-w-0 overflow-hidden bg-background border-rule border-b md:border-b-0 md:border-r">
      <svg ref={svg} role="group" aria-label="Linked notes" className="w-full h-[calc(100%-3.25rem)] touch-none select-none cursor-grab active:cursor-grabbing"
        viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
        onWheel={e => zoom(e.deltaY > 0 ? 0.88 : 1.14)}
        onPointerDown={e => {
          if (e.target !== e.currentTarget) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerMove={e => {
          if (!drag.current) return;
          const ratio = Math.max(width / e.currentTarget.clientWidth, height / e.currentTarget.clientHeight);
          const dx = (e.clientX - drag.current.x) * ratio;
          const dy = (e.clientY - drag.current.y) * ratio;
          drag.current = { x: e.clientX, y: e.clientY };
          setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }));
        }}>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {edges.map(({ source, target }, i) =>
            <line key={i} x1={source.x} x2={target.x} y1={source.y} y2={target.y} vectorEffect="non-scaling-stroke"
              className={`pointer-events-none ${source.note === highlighted || target.note === highlighted ? 'stroke-brass/70' : 'stroke-muted/35'}`} />)}
          {nodes.map(({ note, x, y, r }) => (
            <g key={note.slug} role="button" tabIndex={0} aria-label={`Focus ${note.title}`} transform={`translate(${x} ${y})`}
              className="cursor-pointer" onClick={() => select(note)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(note); } }}
              onPointerEnter={() => setHover(note)} onPointerLeave={() => setHover(undefined)}
              onFocus={() => setHover(note)} onBlur={() => setHover(undefined)}>
              <title>{note.slug}</title>
              <circle r={Math.max(Math.min(18 * scale, 23), r + 7)} fill="transparent" />
              {(note === focus || note === hover) && <circle r={r + 6} fill="none" className="stroke-brass" />}
              <circle r={r} className={note === highlighted ? 'fill-brass' : !highlighted || highlighted.neighbors.has(note.slug) ? 'fill-paper' : 'fill-muted/55'} />
            </g>
          ))}
          <g pointerEvents="none">{visibleLabels}</g>
        </g>
      </svg>
      <div className="absolute bottom-2 left-3 flex bg-panel border border-rule rounded-md text-muted">
        <button aria-label="Zoom out" className="p-3 hover:text-brass" onClick={() => zoom(0.8)}><Minus size={17} /></button>
        <button aria-label="Reset view" className="p-3 hover:text-brass" onClick={() => setView(initialView)}><LocateFixed size={17} /></button>
        <button aria-label="Zoom in" className="p-3 hover:text-brass" onClick={() => zoom(1.25)}><Plus size={17} /></button>
      </div>
    </div>
  );
}

function Explorer({ index, note, onOpen }: ReaderToolProps & { index: Index }) {
  const [focus, setFocus] = useState<Node | undefined>(() => note ? index.bySlug.get(note.slug) : undefined);
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(50);
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term) return index.ranked.filter(n => (n.title + ' ' + n.slug).toLowerCase().includes(term));
    return focus ? index.ranked.filter(n => focus.neighbors.has(n.slug)) : index.ranked;
  }, [index, focus, query]);
  const mapNotes = useMemo(() => focus ? [focus, ...matches] : matches, [focus, matches]);
  function select(n?: Node) {
    setFocus(n);
    setQuery('');
    setCount(50);
  }

  return (
    <div className="flex-1 min-h-0 grid grid-rows-[43%_minmax(0,1fr)] md:grid-rows-1 md:grid-cols-[1fr_19rem]">
      <MapView key={focus?.slug ?? ''} notes={mapNotes} focus={focus} select={select} />
      <div className="flex flex-col min-h-0 min-w-0 bg-panel overflow-y-auto custom-scrollbar">
        <div className="p-4 border-b border-rule">
          <label className="flex items-center gap-2 bg-inset rounded-md px-3 border border-rule focus-within:border-brass">
            <Search size={17} className="text-muted" />
            <input type="search" aria-label="Find a note" placeholder="Find a note" value={query}
              onChange={e => { setQuery(e.target.value); setFocus(undefined); setCount(50); }}
              className="w-full min-w-0 py-2 text-base md:text-sm outline-none" />
          </label>
          {focus && (
            <div className="mt-4">
              <h3 className="display-title text-2xl truncate" title={focus.title}>{focus.title}</h3>
              <p className="text-xs text-muted font-mono truncate mt-1" title={focus.slug}>{focus.slug}</p>
              <div className="flex items-center gap-5 mt-3 text-sm">
                <button onClick={() => onOpen(focus.slug)} className="flex gap-2 items-center px-3 py-2 bg-brass text-background font-medium rounded-md">Open note <ArrowUpRight size={16} /></button>
                <button className="text-muted hover:text-paper py-2" onClick={() => select()}>All notes</button>
              </div>
            </div>
          )}
        </div>
        <div className="custom-scrollbar overflow-y-auto overscroll-contain flex-1 min-h-28 px-4" key={focus?.slug ?? query}>
          <p className="text-sm text-muted py-3" role="status">
            {focus ? `Connected notes (${matches.length})` : `${matches.length} notes · Most linked first`}
            {mapNotes.length > limit && <span className="block mt-1 text-xs">Showing the first {limit} nodes on the map.</span>}
          </p>
          {!matches.length && <p className="text-sm text-muted">{focus ? 'No links to or from this note.' : 'No matching notes.'}</p>}
          {matches.slice(0, count).map(n => {
            const out = focus?.links.includes(n.slug);
            const back = n.links.includes(focus?.slug ?? '');
            const Icon = out && back ? ArrowLeftRight : out ? ArrowUpRight : ArrowDownLeft;
            return (
              <button key={n.slug} onClick={() => select(n)} className="flex w-full gap-3 items-center border-t border-rule py-3 text-left hover:text-brass text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{n.title}</span>
                  <span className="block truncate mt-0.5 text-xs text-muted" title={n.slug}>{n.slug}</span>
                </span>
                {focus ? <Icon size={17} className="text-brass" aria-label={out && back ? 'Mutual link' : out ? 'Outgoing link' : 'Backlink'} />
                  : <span className="font-mono text-xs text-brass">{n.neighbors.size}</span>}
              </button>
            );
          })}
          {matches.length > count && <button onClick={() => setCount(count + 50)} className="text-brass text-sm py-3">Show more</button>}
        </div>
      </div>
    </div>
  );
}

export default function KnowledgeGraph(props: ReaderToolProps) {
  const [index, setIndex] = useState<Index>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    authFetchJson<{ notes: GraphNote[] }>('/api/graph', { signal: controller.signal })
      .then(data => setIndex(indexNotes(data.notes)))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  if (error) return <p className="p-6" role="alert">Couldn’t load the graph. <button className="text-brass" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Retry</button></p>;
  if (!index?.ranked.length) return <p className="p-6 text-muted" role="status">{index ? 'No Markdown notes found.' : 'Mapping note links…'}</p>;
  return <Explorer {...props} index={index} />;
}
