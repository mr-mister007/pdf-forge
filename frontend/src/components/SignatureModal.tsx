import { useRef, useState } from 'react';
import { Eraser, PenTool, Type, Upload, X } from 'lucide-react';

interface SignatureModalProps {
  onClose: () => void;
  onConfirm: (dataUrl: string, aspectRatio: number) => void;
}

export function SignatureModal({ onClose, onConfirm }: SignatureModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState('#111827');
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [typedName, setTypedName] = useState('');
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedRatio, setUploadedRatio] = useState(2.5);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCoords(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setDrawing(true);
    setHasStroke(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCoords(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endDraw = () => setDrawing(false);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleUseSignature = () => {
    if (tab === 'draw') {
      if (!canvasRef.current || !hasStroke) return;
      onConfirm(canvasRef.current.toDataURL('image/png'), 480 / 160);
    } else if (tab === 'type') {
      if (!typedName.trim()) return;
      const off = document.createElement('canvas');
      off.width = 480;
      off.height = 140;
      const ctx = off.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = inkColor;
      ctx.font = 'italic 56px Georgia, "Times New Roman", serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedName.trim(), 20, 72);
      onConfirm(off.toDataURL('image/png'), 480 / 140);
    } else if (tab === 'upload' && uploadedUrl) {
      onConfirm(uploadedUrl, uploadedRatio);
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        setUploadedRatio(img.width / Math.max(1, img.height));
        setUploadedUrl(dataUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-neutral-900 dark:text-white" />
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
              Create Signature
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-neutral-100 dark:bg-[#0F1115] p-1 rounded-xl border border-neutral-200/70 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setTab('draw')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === 'draw'
                  ? 'bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              Draw
            </button>
            <button
              type="button"
              onClick={() => setTab('type')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === 'type'
                  ? 'bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              Type
            </button>
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === 'upload'
                  ? 'bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Upload
            </button>
          </div>

          {tab !== 'upload' && (
            <div className="flex items-center gap-1.5">
              {['#111827', '#1e3a8a', '#0f766e'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setInkColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-5 h-5 rounded-full border-2 ${
                    inkColor === c
                      ? 'border-indigo-500 scale-110'
                      : 'border-neutral-300 dark:border-neutral-600'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {tab === 'draw' && (
          <div className="space-y-2">
            <div className="relative rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white overflow-hidden">
              <canvas
                ref={canvasRef}
                width={480}
                height={160}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="w-full h-40 touch-none cursor-crosshair block"
              />
              {!hasStroke && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-neutral-400">
                  Draw your signature here
                </span>
              )}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>
        )}

        {tab === 'type' && (
          <div className="space-y-3">
            <input
              autoFocus
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder="Type your full name..."
              className="w-full rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none"
            />
            <div className="h-28 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white flex items-center px-5 overflow-hidden">
              <span
                style={{ color: inkColor, fontFamily: 'Georgia, "Times New Roman", serif' }}
                className="text-4xl italic truncate"
              >
                {typedName || 'Your Signature'}
              </span>
            </div>
          </div>
        )}

        {tab === 'upload' && (
          <div className="space-y-3">
            <label className="block rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 p-6 text-center cursor-pointer hover:border-neutral-900 dark:hover:border-white transition">
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
              {uploadedUrl ? (
                <img src={uploadedUrl} alt="Signature preview" className="max-h-28 mx-auto object-contain" />
              ) : (
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  Click to upload transparent PNG or JPEG signature
                </span>
              )}
            </label>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              (tab === 'draw' && !hasStroke) ||
              (tab === 'type' && !typedName.trim()) ||
              (tab === 'upload' && !uploadedUrl)
            }
            onClick={handleUseSignature}
            className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
          >
            Place on PDF
          </button>
        </div>
      </div>
    </div>
  );
}
