import { useEffect, useRef, useState } from 'react';
import { Check, Crop, Search, ShieldAlert, X } from 'lucide-react';
import type { AnnotationItem, EditorTool, RedactArea, TextEditOp, TextRunDto } from '../types/pdf';

interface PendingStamp {
  dataUrl: string;
  aspectRatio: number;
  label: string;
}

interface TextEditorProps {
  tool: EditorTool;
  pageNumber: number;
  scale: number;
  searchQuery: string;
  textRuns: TextRunDto[];
  draftEdits: Record<string, string>;
  pendingStamp: PendingStamp | null;
  onClearStamp: () => void;
  onUpdateDraft: (run: TextRunDto, newValue: string) => void;
  onCommitEdits: (ops: TextEditOp[]) => Promise<void>;
  onDiscardEdits: () => void;
  onAddText: (payload: {
    pageNumber: number;
    text: string;
    x: number;
    y: number;
    fontSize: number;
    colorHex: string;
    fontFamily: string;
  }) => Promise<void>;
  onCommitAnnotations: (items: AnnotationItem[]) => Promise<void>;
  onCommitRedactions: (areas: RedactArea[], stripMetadata: boolean) => Promise<void>;
  onSearchRedact: (payload: {
    query: string;
    regex: boolean;
    caseSensitive: boolean;
    stripMetadata: boolean;
  }) => Promise<void>;
  onCommitCrop: (payload: {
    pageNumber: number;
    applyToAll: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
  }) => Promise<void>;
  onStampImage: (payload: {
    pageNumber: number;
    dataUrl: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }) => Promise<void>;
  busy: boolean;
}

interface DragBox {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export function TextEditor({
  tool,
  pageNumber,
  scale,
  searchQuery,
  textRuns,
  draftEdits,
  pendingStamp,
  onClearStamp,
  onUpdateDraft,
  onCommitEdits,
  onDiscardEdits,
  onAddText,
  onCommitAnnotations,
  onCommitRedactions,
  onSearchRedact,
  onCommitCrop,
  onStampImage,
  busy,
}: TextEditorProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [editingRunId, setEditingRunId] = useState<string | null>(null);
  const [pendingPlace, setPendingPlace] = useState<{ x: number; y: number } | null>(null);
  const [newTextValue, setNewTextValue] = useState('');
  const [fontSize, setFontSize] = useState(14);
  const [colorHex, setColorHex] = useState('#171717');
  const [fontFamily, setFontFamily] = useState('helvetica');

  // Highlight / Redact / Crop drag boxes (in PDF points)
  const [dragBox, setDragBox] = useState<DragBox | null>(null);
  const [highlightColor, setHighlightColor] = useState('#fde047');
  const [queuedHighlights, setQueuedHighlights] = useState<AnnotationItem[]>([]);
  const [queuedRedactions, setQueuedRedactions] = useState<RedactArea[]>([]);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [redactSearchQuery, setRedactSearchQuery] = useState('');
  const [redactSearchRegex, setRedactSearchRegex] = useState(false);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [cropApplyAll, setCropApplyAll] = useState(false);

  // Signature / Image placement preview (in PDF points)
  const [stampPos, setStampPos] = useState<{ x: number; y: number; width: number } | null>(null);
  const [stampDrag, setStampDrag] = useState<
    | { mode: 'move'; offsetX: number; offsetY: number }
    | { mode: 'resize'; startClientX: number; startWidth: number }
    | null
  >(null);
  const suppressCanvasClickRef = useRef(false);

  const dirtyEntries = textRuns.filter(
    (r) => draftEdits[r.id] !== undefined && draftEdits[r.id] !== r.text
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const toPdfPt = (clientX: number, clientY: number) => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, (clientX - rect.left) / scale),
      y: Math.max(0, (clientY - rect.top) / scale),
    };
  };

  const getPageSizePt = () => {
    const rect = overlayRef.current?.getBoundingClientRect();
    return {
      width: rect && rect.width > 0 ? rect.width / scale : 612,
      height: rect && rect.height > 0 ? rect.height / scale : 792,
    };
  };

  const clampStamp = (x: number, y: number, width: number, aspectRatio: number) => {
    const page = getPageSizePt();
    const safeWidth = Math.min(Math.max(50, width), Math.min(360, page.width));
    const safeHeight = safeWidth / Math.max(0.2, aspectRatio);
    return {
      x: Math.min(Math.max(0, x), Math.max(0, page.width - safeWidth)),
      y: Math.min(Math.max(0, y), Math.max(0, page.height - safeHeight)),
      width: safeWidth,
    };
  };

  const handleApplyAll = async () => {
    const ops: TextEditOp[] = dirtyEntries.map((r) => ({
      pageNumber,
      originalText: r.text,
      newText: draftEdits[r.id],
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      fontSizePt: r.fontSizePt,
      colorHex: r.colorHex,
    }));
    await onCommitEdits(ops);
    setEditingRunId(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-ui-popover="true"]')) return;
    if (tool === 'highlight' || tool === 'redact' || tool === 'crop') {
      const pt = toPdfPt(e.clientX, e.clientY);
      setDragBox({ startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragBox) return;
    const pt = toPdfPt(e.clientX, e.clientY);
    setDragBox((prev) => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
  };

  const handlePointerUp = () => {
    if (!dragBox) return;
    const x = Math.min(dragBox.startX, dragBox.endX);
    const y = Math.min(dragBox.startY, dragBox.endY);
    const width = Math.abs(dragBox.endX - dragBox.startX);
    const height = Math.abs(dragBox.endY - dragBox.startY);
    setDragBox(null);

    if (width < 6 || height < 6) return;
    if (tool === 'highlight') {
      setQueuedHighlights((prev) => [
        ...prev,
        {
          kind: 'highlight',
          pageNumber,
          x,
          y,
          width,
          height,
          colorHex: highlightColor,
          opacity: 0.38,
        },
      ]);
    } else if (tool === 'redact') {
      setQueuedRedactions((prev) => [...prev, { pageNumber, x, y, width, height }]);
    } else if (tool === 'crop') {
      setCropRect({ x, y, width, height });
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressCanvasClickRef.current) {
      suppressCanvasClickRef.current = false;
      return;
    }
    if ((e.target as HTMLElement).closest('[data-ui-popover="true"]')) return;
    if (tool === 'add-text') {
      const pt = toPdfPt(e.clientX, e.clientY);
      setPendingPlace(pt);
      setNewTextValue('');
    } else if ((tool === 'sign' || tool === 'add-image') && pendingStamp) {
      const pt = toPdfPt(e.clientX, e.clientY);
      const defaultW = tool === 'sign' ? 140 : 180;
      setStampPos((prev) => {
        const width = prev?.width ?? defaultW;
        const height = width / Math.max(0.2, pendingStamp.aspectRatio);
        return clampStamp(pt.x - width / 2, pt.y - height / 2, width, pendingStamp.aspectRatio);
      });
    }
  };

  useEffect(() => {
    if (!stampDrag || !pendingStamp) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!overlayRef.current) return;
      const rect = overlayRef.current.getBoundingClientRect();
      const pageW = rect.width > 0 ? rect.width / scale : 612;
      const pageH = rect.height > 0 ? rect.height / scale : 792;
      const aspectRatio = Math.max(0.2, pendingStamp.aspectRatio);

      setStampPos((prev) => {
        if (!prev) return null;
        if (stampDrag.mode === 'move') {
          const ptrX = (e.clientX - rect.left) / scale;
          const ptrY = (e.clientY - rect.top) / scale;
          const h = prev.width / aspectRatio;
          return {
            x: Math.min(Math.max(0, ptrX - stampDrag.offsetX), Math.max(0, pageW - prev.width)),
            y: Math.min(Math.max(0, ptrY - stampDrag.offsetY), Math.max(0, pageH - h)),
            width: prev.width,
          };
        }
        const deltaPt = (e.clientX - stampDrag.startClientX) / scale;
        const maxWidthOnPage = Math.min(360, Math.max(50, pageW - prev.x));
        const nextWidth = Math.min(Math.max(50, stampDrag.startWidth + deltaPt), maxWidthOnPage);
        const nextHeight = nextWidth / aspectRatio;
        return {
          x: Math.min(prev.x, Math.max(0, pageW - nextWidth)),
          y: Math.min(prev.y, Math.max(0, pageH - nextHeight)),
          width: nextWidth,
        };
      });
    };

    const handleWindowPointerUp = () => {
      setStampDrag(null);
      window.requestAnimationFrame(() => {
        suppressCanvasClickRef.current = false;
      });
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [stampDrag, pendingStamp, scale]);

  const handleStampPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stampPos || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-stamp-control="true"]')) return;
    e.stopPropagation();
    e.preventDefault();
    suppressCanvasClickRef.current = true;
    const pt = toPdfPt(e.clientX, e.clientY);
    setStampDrag({
      mode: 'move',
      offsetX: pt.x - stampPos.x,
      offsetY: pt.y - stampPos.y,
    });
  };

  const handleStampResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!stampPos || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    suppressCanvasClickRef.current = true;
    setStampDrag({
      mode: 'resize',
      startClientX: e.clientX,
      startWidth: stampPos.width,
    });
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPlace || !newTextValue.trim()) return;
    await onAddText({
      pageNumber,
      text: newTextValue.trim(),
      x: pendingPlace.x,
      y: pendingPlace.y,
      fontSize,
      colorHex,
      fontFamily,
    });
    setPendingPlace(null);
    setNewTextValue('');
  };

  const handleStampCommit = async () => {
    if (!pendingStamp || !stampPos) return;
    const height = stampPos.width / Math.max(0.2, pendingStamp.aspectRatio);
    await onStampImage({
      pageNumber,
      dataUrl: pendingStamp.dataUrl,
      x: stampPos.x,
      y: stampPos.y,
      width: stampPos.width,
      height,
    });
    setStampDrag(null);
    setStampPos(null);
    onClearStamp();
  };

  const interactiveCursor =
    tool === 'add-text' ||
    tool === 'highlight' ||
    tool === 'redact' ||
    tool === 'crop' ||
    ((tool === 'sign' || tool === 'add-image') && pendingStamp)
      ? 'cursor-crosshair'
      : 'pointer-events-none';

  return (
    <div
      ref={overlayRef}
      className={`absolute inset-0 select-none ${interactiveCursor}`}
      onClick={handleCanvasClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {/* Edit Text mode */}
      {tool === 'edit-text' && (
        <>
          {textRuns.map((run) => {
            const currentVal = draftEdits[run.id] ?? run.text;
            const isDirty = currentVal !== run.text;
            const isEditing = editingRunId === run.id;
            const matchesSearch =
              normalizedSearch.length > 0 && run.text.toLowerCase().includes(normalizedSearch);
            const overflowLikely =
              isDirty && currentVal.length > Math.max(run.text.length * 1.25, run.text.length + 3);

            return (
              <div
                key={run.id}
                style={{
                  left: `${run.x * scale}px`,
                  top: `${run.y * scale}px`,
                  minWidth: `${Math.max(run.width * scale, 24)}px`,
                  height: `${Math.max(run.height * scale, 16)}px`,
                }}
                className={`pointer-events-auto absolute rounded-xs transition ${
                  isEditing
                    ? 'z-20 ring-2 ring-indigo-600 bg-white shadow-md'
                    : isDirty
                    ? 'z-10 ring-2 ring-amber-500 bg-amber-50/95'
                    : matchesSearch
                    ? 'z-10 ring-2 ring-amber-400 bg-amber-300/35 cursor-text'
                    : 'border border-dashed border-indigo-400/40 hover:border-solid hover:border-indigo-600 hover:bg-indigo-500/10 cursor-text'
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingRunId(run.id);
                }}
                title={`${run.fontName} • ${run.fontSizePt.toFixed(1)}pt (click to edit)`}
              >
                {isEditing || isDirty ? (
                  <input
                    autoFocus={isEditing}
                    value={currentVal}
                    onChange={(e) => onUpdateDraft(run, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        void handleApplyAll();
                      } else if (e.key === 'Enter') {
                        setEditingRunId(null);
                      } else if (e.key === 'Escape') {
                        onUpdateDraft(run, run.text);
                        setEditingRunId(null);
                      }
                    }}
                    style={{
                      fontSize: `${Math.max(10, run.fontSizePt * scale)}px`,
                      lineHeight: 1.1,
                      color: run.colorHex || '#171717',
                    }}
                    className="w-full h-full bg-transparent px-0.5 outline-none font-sans"
                  />
                ) : null}
                {overflowLikely && (
                  <span className="absolute -top-5 left-0 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-medium whitespace-nowrap shadow-xs">
                    Wider than original box (no reflow)
                  </span>
                )}
              </div>
            );
          })}

          {dirtyEntries.length > 0 && (
            <div
              data-ui-popover="true"
              className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 rounded-full px-4 py-2 shadow-2xl border border-neutral-800 dark:border-neutral-200"
            >
              <span className="text-xs font-medium">
                {dirtyEntries.length} pending {dirtyEntries.length === 1 ? 'edit' : 'edits'}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplyAll()}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white dark:bg-[#1C1D20] text-neutral-900 dark:text-white hover:opacity-90 text-xs font-medium disabled:opacity-50 transition"
              >
                <Check className="w-3.5 h-3.5" />
                Apply to PDF
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onDiscardEdits();
                  setEditingRunId(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-800 dark:bg-neutral-200 hover:opacity-90 text-xs text-neutral-200 dark:text-neutral-700 transition"
              >
                <X className="w-3.5 h-3.5" />
                Discard
              </button>
            </div>
          )}
        </>
      )}

      {/* Add Text popover */}
      {tool === 'add-text' && pendingPlace && (
        <form
          data-ui-popover="true"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => void handleAddSubmit(e)}
          style={{
            left: `${pendingPlace.x * scale}px`,
            top: `${pendingPlace.y * scale}px`,
          }}
          className="pointer-events-auto absolute z-30 w-72 bg-white dark:bg-[#1A1C22] border border-neutral-200 dark:border-neutral-700 rounded-2xl p-3.5 shadow-xl space-y-2.5"
        >
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Insert Text at ({Math.round(pendingPlace.x)}, {Math.round(pendingPlace.y)} pt)
          </div>
          <input
            autoFocus
            type="text"
            placeholder="Type text..."
            value={newTextValue}
            onChange={(e) => setNewTextValue(e.target.value)}
            className="w-full rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white outline-none"
          />
          <div className="flex items-center gap-2">
            <select
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
              className="flex-1 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-200 dark:border-neutral-700 px-2 py-1 text-xs text-neutral-700 dark:text-neutral-200"
            >
              <option value="helvetica">Helvetica</option>
              <option value="helvetica-bold">Helvetica Bold</option>
              <option value="times">Times Roman</option>
              <option value="courier">Courier</option>
            </select>
            <input
              type="number"
              min={6}
              max={72}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="w-14 rounded-xl bg-neutral-50 dark:bg-[#111318] border border-neutral-200 dark:border-neutral-700 px-2 py-1 text-xs text-neutral-900 dark:text-white"
            />
            <input
              type="color"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              className="w-7 h-7 rounded-lg bg-transparent border border-neutral-200 dark:border-neutral-700 cursor-pointer"
            />
          </div>
          <div className="flex justify-end gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setPendingPlace(null)}
              className="px-3 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:opacity-90 text-xs text-neutral-700 dark:text-neutral-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !newTextValue.trim()}
              className="px-3 py-1 rounded-lg bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
            >
              Place
            </button>
          </div>
        </form>
      )}

      {/* Active drag box preview */}
      {dragBox && (
        <div
          style={{
            left: `${Math.min(dragBox.startX, dragBox.endX) * scale}px`,
            top: `${Math.min(dragBox.startY, dragBox.endY) * scale}px`,
            width: `${Math.abs(dragBox.endX - dragBox.startX) * scale}px`,
            height: `${Math.abs(dragBox.endY - dragBox.startY) * scale}px`,
            backgroundColor:
              tool === 'redact'
                ? 'rgba(0,0,0,0.75)'
                : tool === 'crop'
                ? 'rgba(79,70,229,0.12)'
                : highlightColor,
            opacity: tool === 'redact' || tool === 'crop' ? 1 : 0.4,
          }}
          className={`pointer-events-none absolute ${
            tool === 'crop' ? 'border-2 border-dashed border-indigo-600' : 'border border-neutral-900/60'
          }`}
        />
      )}

      {/* Crop area selection & apply dock */}
      {tool === 'crop' && cropRect && (
        <>
          <div
            style={{
              left: `${cropRect.x * scale}px`,
              top: `${cropRect.y * scale}px`,
              width: `${cropRect.width * scale}px`,
              height: `${cropRect.height * scale}px`,
            }}
            className="pointer-events-none absolute border-2 border-indigo-600 bg-indigo-500/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]"
          />
          <div
            data-ui-popover="true"
            className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 rounded-full px-4 py-2 shadow-2xl border border-neutral-800 dark:border-neutral-200"
          >
            <Crop className="w-4 h-4 shrink-0" />
            <span className="text-xs font-mono">
              {Math.round(cropRect.width)}×{Math.round(cropRect.height)}pt
            </span>
            <label className="flex items-center gap-1.5 text-[11px] opacity-90 cursor-pointer">
              <input
                type="checkbox"
                checked={cropApplyAll}
                onChange={(e) => setCropApplyAll(e.target.checked)}
              />
              All pages
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await onCommitCrop({
                  pageNumber,
                  applyToAll: cropApplyAll,
                  ...cropRect,
                });
                setCropRect(null);
              }}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white dark:bg-[#1C1D20] text-neutral-900 dark:text-white text-xs font-medium"
            >
              <Check className="w-3.5 h-3.5" />
              Apply Crop
            </button>
            <button
              type="button"
              onClick={() => setCropRect(null)}
              className="px-2 py-1 rounded-full text-xs opacity-80 hover:opacity-100"
            >
              Cancel
            </button>
          </div>
        </>
      )}

      {/* Queued highlights */}
      {tool === 'highlight' && (
        <>
          {queuedHighlights
            .filter((h) => h.pageNumber === pageNumber)
            .map((h, i) => (
              <div
                key={i}
                style={{
                  left: `${h.x * scale}px`,
                  top: `${h.y * scale}px`,
                  width: `${h.width * scale}px`,
                  height: `${h.height * scale}px`,
                  backgroundColor: h.colorHex,
                  opacity: h.opacity,
                }}
                className="pointer-events-none absolute rounded-xs ring-1 ring-amber-500/70"
              />
            ))}

          <div
            data-ui-popover="true"
            className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 rounded-full px-4 py-2 shadow-2xl border border-neutral-800 dark:border-neutral-200"
          >
            <span className="text-xs font-medium">Highlight color:</span>
            {['#fde047', '#86efac', '#93c5fd', '#f9a8d4'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setHighlightColor(c)}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 rounded-full border ${
                  highlightColor === c ? 'ring-2 ring-indigo-400 scale-110' : 'border-neutral-400'
                }`}
              />
            ))}
            {queuedHighlights.length > 0 && (
              <>
                <span className="text-xs opacity-70 ml-1">({queuedHighlights.length})</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onCommitAnnotations(queuedHighlights);
                    setQueuedHighlights([]);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white dark:bg-[#1C1D20] text-neutral-900 dark:text-white text-xs font-medium"
                >
                  <Check className="w-3.5 h-3.5" />
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => setQueuedHighlights([])}
                  className="px-2 py-1 rounded-full text-xs opacity-80 hover:opacity-100"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Queued redactions & Search-and-Redact dock */}
      {tool === 'redact' && (
        <>
          {queuedRedactions
            .filter((r) => r.pageNumber === pageNumber)
            .map((r, i) => (
              <div
                key={i}
                style={{
                  left: `${r.x * scale}px`,
                  top: `${r.y * scale}px`,
                  width: `${r.width * scale}px`,
                  height: `${r.height * scale}px`,
                }}
                className="pointer-events-none absolute bg-black/80 ring-2 ring-rose-500"
              />
            ))}

          <div
            data-ui-popover="true"
            className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-2.5 bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 rounded-2xl sm:rounded-full px-4 py-2 shadow-2xl border border-rose-500/40 max-w-[95vw]"
          >
            <ShieldAlert className="w-4 h-4 text-rose-400 dark:text-rose-600 shrink-0" />
            <div className="flex items-center gap-1.5 bg-neutral-800/80 dark:bg-neutral-100 rounded-full px-2.5 py-1">
              <Search className="w-3 h-3 opacity-60 shrink-0" />
              <input
                type="text"
                value={redactSearchQuery}
                onChange={(e) => setRedactSearchQuery(e.target.value)}
                placeholder="Find & redact all..."
                className="bg-transparent text-[11px] outline-none w-32 placeholder:opacity-60"
              />
              <label className="flex items-center gap-1 text-[10px] opacity-80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={redactSearchRegex}
                  onChange={(e) => setRedactSearchRegex(e.target.checked)}
                />
                Regex
              </label>
              <button
                type="button"
                disabled={busy || !redactSearchQuery.trim()}
                onClick={async () => {
                  await onSearchRedact({
                    query: redactSearchQuery.trim(),
                    regex: redactSearchRegex,
                    caseSensitive: false,
                    stripMetadata,
                  });
                  setRedactSearchQuery('');
                }}
                className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-medium disabled:opacity-40"
              >
                Redact All
              </button>
            </div>

            <label className="flex items-center gap-1.5 text-[11px] opacity-90 cursor-pointer">
              <input
                type="checkbox"
                checked={stripMetadata}
                onChange={(e) => setStripMetadata(e.target.checked)}
              />
              Strip metadata
            </label>

            {queuedRedactions.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onCommitRedactions(queuedRedactions, stripMetadata);
                    setQueuedRedactions([]);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-600 text-white hover:bg-rose-500 text-xs font-medium"
                >
                  <Check className="w-3.5 h-3.5" />
                  Redact ({queuedRedactions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQueuedRedactions([])}
                  className="px-2 py-1 rounded-full text-xs opacity-80 hover:opacity-100"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Signature / Image stamp placement preview */}
      {(tool === 'sign' || tool === 'add-image') && pendingStamp && stampPos && (
        <div
          data-ui-popover="true"
          data-stamp-preview="true"
          aria-label={`Draggable ${pendingStamp.label} placement`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={handleStampPointerDown}
          style={{
            left: `${stampPos.x * scale}px`,
            top: `${stampPos.y * scale}px`,
            width: `${stampPos.width * scale}px`,
          }}
          className={`pointer-events-auto absolute z-30 ring-2 ring-indigo-600 bg-white/80 rounded-md p-1 shadow-lg select-none touch-none ${
            stampDrag?.mode === 'move' ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div className="relative">
            <img
              src={pendingStamp.dataUrl}
              alt={pendingStamp.label}
              draggable={false}
              className="w-full h-auto block pointer-events-none select-none"
            />
            <button
              type="button"
              data-stamp-control="true"
              aria-label={`Resize ${pendingStamp.label}`}
              onPointerDown={handleStampResizePointerDown}
              title="Drag to resize"
              className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white shadow cursor-nwse-resize hover:scale-110 transition-transform"
            />
          </div>
          <div
            data-stamp-control="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="mt-2 flex items-center gap-2 bg-white dark:bg-[#1A1C22] border border-neutral-200 dark:border-neutral-700 rounded-xl px-2.5 py-1.5 shadow-md cursor-default"
          >
            <input
              type="range"
              min={50}
              max={360}
              value={Math.round(stampPos.width)}
              onChange={(e) =>
                setStampPos((prev) =>
                  prev
                    ? clampStamp(prev.x, prev.y, Number(e.target.value), pendingStamp.aspectRatio)
                    : null
                )
              }
              className="w-20"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStampCommit()}
              className="px-2.5 py-1 rounded-lg bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 text-[11px] font-medium"
            >
              Stamp
            </button>
            <button
              type="button"
              onClick={() => {
                setStampDrag(null);
                setStampPos(null);
                onClearStamp();
              }}
              className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
