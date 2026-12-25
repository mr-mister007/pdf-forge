import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Crop,
  Highlighter,
  ImagePlus,
  Loader2,
  MousePointer,
  PenTool,
  PlusSquare,
  RotateCcw,
  ShieldAlert,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AnnotationItem, EditorTool, RedactArea, TextEditOp, TextRunDto } from '../types/pdf';
import { TextEditor } from './TextEditor';

interface PendingStamp {
  dataUrl: string;
  aspectRatio: number;
  label: string;
}

interface PdfViewerProps {
  pdfProxy: PDFDocumentProxy | null;
  previewLoading: boolean;
  previewError: string | null;
  pageNumber: number;
  pageCount: number;
  scale: number;
  onScaleChange: (scale: number) => void;
  tool: EditorTool;
  onToolChange: (tool: EditorTool) => void;
  onOpenSignatureModal: () => void;
  onPickImageClick: () => void;
  pendingStamp: PendingStamp | null;
  onClearStamp: () => void;
  searchQuery: string;
  textRuns: TextRunDto[];
  draftEdits: Record<string, string>;
  onPageChange: (page: number) => void;
  onUpdateDraft: (run: TextRunDto, value: string) => void;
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

export function PdfViewer({
  pdfProxy,
  previewLoading,
  previewError,
  pageNumber,
  pageCount,
  scale,
  onScaleChange,
  tool,
  onToolChange,
  onOpenSignatureModal,
  onPickImageClick,
  pendingStamp,
  onClearStamp,
  searchQuery,
  textRuns,
  draftEdits,
  onPageChange,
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
}: PdfViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    if (!pdfProxy) return;
    let cancelled = false;

    (async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          try {
            await renderTaskRef.current.promise;
          } catch {
            // Expected on cancel
          }
          renderTaskRef.current = null;
        }

        const page = await pdfProxy.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;

        const viewport = page.getViewport({ scale });
        const outputScale = window.devicePixelRatio || 1;
        const canvas = canvasRef.current;

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        setDimensions({
          width: Math.floor(viewport.width),
          height: Math.floor(viewport.height),
        });
        setPageError(null);

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

        const task = page.render({ canvas, viewport, transform });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        if (!cancelled && err instanceof Error && err.name !== 'RenderingCancelledException') {
          setPageError(err.message);
        }
      }
    })();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [pdfProxy, pageNumber, scale]);

  const modeBtn = (active: boolean) =>
    `inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition whitespace-nowrap ${
      active
        ? 'bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 shadow-xs'
        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800/70'
    }`;

  const footerHint = () => {
    if (tool === 'edit-text') {
      return `Click any highlighted text block to edit in place (${textRuns.length} blocks on page ${pageNumber})`;
    }
    if (tool === 'add-text') return 'Click anywhere on the page to place new text';
    if (tool === 'highlight') return 'Drag over text or an area to add a highlight';
    if (tool === 'redact') return 'Drag a box over sensitive info to permanently black it out';
    if (tool === 'crop') return 'Drag a box to crop the visible area of the page';
    if (tool === 'sign' || tool === 'add-image') {
      return pendingStamp
        ? `Click to place your ${pendingStamp.label}, drag it to reposition or resize, then click Stamp`
        : 'Draw a signature or upload an image to stamp onto the page';
    }
    return 'View mode — pick a tool above to edit text, highlight, sign, or redact';
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-neutral-100/80 dark:bg-[#0D0F13] transition-colors">
      {/* Editor sub-toolbar */}
      <div className="min-h-12 py-1.5 bg-white dark:bg-[#14161B] border-b border-neutral-200 dark:border-neutral-800 px-3 flex flex-wrap items-center justify-between gap-2 shrink-0 transition-colors">
        <div className="flex flex-wrap items-center gap-0.5 bg-neutral-100/90 dark:bg-[#0F1115] p-1 rounded-xl border border-neutral-200/70 dark:border-neutral-800">
          <button
            type="button"
            title="View & pan PDF without editing"
            onClick={() => onToolChange('view')}
            className={modeBtn(tool === 'view')}
          >
            <MousePointer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">View</span>
          </button>

          <span className="h-4 w-px bg-neutral-200 dark:bg-neutral-800 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            title="Click existing text to edit it"
            onClick={() => onToolChange('edit-text')}
            className={modeBtn(tool === 'edit-text')}
          >
            <Type className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Edit</span>
          </button>
          <button
            type="button"
            title="Insert new text anywhere on the page"
            onClick={() => onToolChange('add-text')}
            className={modeBtn(tool === 'add-text')}
          >
            <PlusSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Text</span>
          </button>

          <span className="h-4 w-px bg-neutral-200 dark:bg-neutral-800 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            title="Drag to highlight sections"
            onClick={() => onToolChange('highlight')}
            className={modeBtn(tool === 'highlight')}
          >
            <Highlighter className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Highlight</span>
          </button>
          <button
            type="button"
            title="Draw or upload a signature to place and drag"
            onClick={() => {
              onToolChange('sign');
              onOpenSignatureModal();
            }}
            className={modeBtn(tool === 'sign')}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign</span>
          </button>
          <button
            type="button"
            title="Insert a PNG or JPEG image"
            onClick={() => {
              onToolChange('add-image');
              onPickImageClick();
            }}
            className={modeBtn(tool === 'add-image')}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Image</span>
          </button>

          <span className="h-4 w-px bg-neutral-200 dark:bg-neutral-800 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            title="Permanently black out sensitive content"
            onClick={() => onToolChange('redact')}
            className={modeBtn(tool === 'redact')}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Redact</span>
          </button>
          <button
            type="button"
            title="Trim page margins by dragging a crop box"
            onClick={() => onToolChange('crop')}
            className={modeBtn(tool === 'crop')}
          >
            <Crop className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Crop</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 shrink-0">
          <div className="flex items-center gap-1 bg-neutral-100/80 dark:bg-[#0F1115] rounded-lg px-1.5 py-0.5 border border-neutral-200/70 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => onScaleChange(Math.max(0.5, Number((scale - 0.15).toFixed(2))))}
              className="p-1 rounded hover:bg-white dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onScaleChange(1.15)}
              title="Reset zoom"
              className="font-mono text-[11px] text-neutral-800 dark:text-neutral-200 w-11 text-center tabular-nums hover:underline"
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => onScaleChange(Math.min(2.5, Number((scale + 0.15).toFixed(2))))}
              className="p-1 rounded hover:bg-white dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {scale !== 1.15 && (
              <button
                type="button"
                onClick={() => onScaleChange(1.15)}
                className="p-1 rounded hover:bg-white dark:hover:bg-neutral-800 text-neutral-500"
                title="Reset to 115%"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 bg-neutral-100/80 dark:bg-[#0F1115] rounded-lg px-1.5 py-0.5 border border-neutral-200/70 dark:border-neutral-800">
            <button
              type="button"
              disabled={pageNumber <= 1}
              onClick={() => onPageChange(pageNumber - 1)}
              className="p-1 rounded hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-30 text-neutral-700 dark:text-neutral-300"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] text-neutral-800 dark:text-neutral-200 px-1.5 tabular-nums">
              {pageNumber} / {pageCount}
            </span>
            <button
              type="button"
              disabled={pageNumber >= pageCount}
              onClick={() => onPageChange(pageNumber + 1)}
              className="p-1 rounded hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-30 text-neutral-700 dark:text-neutral-300"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* PDF Canvas stage */}
      <div className="flex-1 overflow-auto flex justify-center p-6">
        {previewError || pageError ? (
          <div className="self-center max-w-md bg-white dark:bg-[#16181D] border border-rose-200 dark:border-rose-900/60 rounded-2xl p-6 text-center shadow-sm space-y-2">
            <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
            <div className="text-sm font-semibold text-neutral-900 dark:text-white">
              Unable to render PDF preview
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {previewError || pageError}
            </p>
          </div>
        ) : previewLoading || !pdfProxy ? (
          <div className="self-center flex items-center gap-2.5 bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 rounded-2xl px-5 py-3 shadow-xs text-xs text-neutral-600 dark:text-neutral-300">
            <Loader2 className="w-4 h-4 animate-spin text-neutral-900 dark:text-white" />
            Rendering PDF preview...
          </div>
        ) : (
          <div
            className="relative bg-white shadow-[0_10px_35px_rgba(0,0,0,0.12)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.55)] ring-1 ring-neutral-200/90 dark:ring-neutral-700/80 rounded-xs self-start"
            style={{ width: dimensions.width || undefined, height: dimensions.height || undefined }}
          >
            <canvas ref={canvasRef} className="block" />
            <TextEditor
              tool={tool}
              pageNumber={pageNumber}
              scale={scale}
              searchQuery={searchQuery}
              textRuns={textRuns}
              draftEdits={draftEdits}
              pendingStamp={pendingStamp}
              onClearStamp={onClearStamp}
              onUpdateDraft={onUpdateDraft}
              onCommitEdits={onCommitEdits}
              onDiscardEdits={onDiscardEdits}
              onAddText={onAddText}
              onCommitAnnotations={onCommitAnnotations}
              onCommitRedactions={onCommitRedactions}
              onSearchRedact={onSearchRedact}
              onCommitCrop={onCommitCrop}
              onStampImage={onStampImage}
              busy={busy}
            />
          </div>
        )}
      </div>

      <div className="h-9 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14161B] px-4 flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0 transition-colors">
        <span>{footerHint()}</span>
        <span className="font-mono text-neutral-400 dark:text-neutral-500 hidden sm:inline">
          Ctrl/Cmd+Z undo • ←/→ pages
        </span>
      </div>
    </div>
  );
}
