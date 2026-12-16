import { useEffect, useRef } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { Scissors } from 'lucide-react';

interface ThumbnailSidebarProps {
  pdfProxy: PDFDocumentProxy | null;
  pageCount: number;
  currentPage: number;
  selectedPages: number[];
  onSelectPage: (pageNumber: number) => void;
  onTogglePageCheck: (pageNumber: number) => void;
  onExtractSelected?: () => void;
}

export function PageThumbCanvas({
  pdfProxy,
  pageNumber,
  scale = 0.24,
}: {
  pdfProxy: PDFDocumentProxy;
  pageNumber: number;
  scale?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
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
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      const task = page.render({ canvas, viewport });
      renderTaskRef.current = task;
      try {
        await task.promise;
      } catch {
        // Ignore cancelled render tasks
      }
    })();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [pdfProxy, pageNumber, scale]);

  return <canvas ref={canvasRef} className="block max-w-full h-auto" />;
}

export function ThumbnailSidebar({
  pdfProxy,
  pageCount,
  currentPage,
  selectedPages,
  onSelectPage,
  onTogglePageCheck,
  onExtractSelected,
}: ThumbnailSidebarProps) {
  if (!pdfProxy) return null;

  return (
    <aside className="w-44 border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#111318] overflow-y-auto p-3 space-y-2.5 shrink-0 transition-colors">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
          Pages ({pageCount})
        </span>
        {selectedPages.length > 0 && (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 tabular-nums">
            {selectedPages.length} sel
          </span>
        )}
      </div>

      {selectedPages.length > 0 && onExtractSelected && (
        <button
          type="button"
          onClick={onExtractSelected}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 text-[11px] font-medium hover:opacity-90 transition"
        >
          <Scissors className="w-3 h-3" />
          Extract {selectedPages.length} {selectedPages.length === 1 ? 'page' : 'pages'}
        </button>
      )}

      {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => {
        const active = pageNum === currentPage;
        const checked = selectedPages.includes(pageNum);
        return (
          <div
            key={pageNum}
            className={`group relative rounded-xl p-2 border transition cursor-pointer ${
              active
                ? 'border-[#1C1D20] dark:border-white bg-neutral-100/90 dark:bg-neutral-800/80 shadow-xs'
                : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] hover:border-neutral-300 dark:hover:border-neutral-700'
            }`}
            onClick={() => onSelectPage(pageNum)}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span
                className={`text-[11px] font-medium tabular-nums ${
                  active
                    ? 'text-neutral-900 dark:text-white'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                Page {pageNum}
              </span>
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => {
                  e.stopPropagation();
                  onTogglePageCheck(pageNum);
                }}
                onClick={(e) => e.stopPropagation()}
                title="Select page for split/extract"
                className="rounded border-neutral-300 dark:border-neutral-600 text-neutral-900 focus:ring-neutral-900"
              />
            </div>
            <div className="flex justify-center bg-white rounded-lg overflow-hidden border border-neutral-100 dark:border-neutral-700/60">
              <PageThumbCanvas pdfProxy={pdfProxy} pageNumber={pageNum} />
            </div>
          </div>
        );
      })}
    </aside>
  );
}
