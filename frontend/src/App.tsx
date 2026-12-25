import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileImage,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Hash,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Minimize2,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  ScanText,
  Scissors,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Stamp,
  Trash2,
  Undo2,
  Unlock,
  UploadCloud,
  X,
} from 'lucide-react';
import { PdfViewer } from './components/PdfViewer';
import { Sidebar, type NavSection } from './components/Sidebar';
import { SignatureModal } from './components/SignatureModal';
import { PageThumbCanvas, ThumbnailSidebar } from './components/ThumbnailSidebar';
import {
  getActiveWorkspace,
  setActiveWorkspace,
  usePdfEngine,
} from './hooks/usePdfEngine';
import type {
  AnnotationItem,
  DigitalSignatureInfo,
  DocumentDiffResponse,
  DocumentInfo,
  EditorTool,
  FormFieldDto,
  ImageObjectDto,
  JobInfo,
  OrganizePageItem,
  PipelineStepRequest,
  RedactArea,
  TextEditOp,
  TextRunDto,
} from './types/pdf';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

function getInitialDarkMode(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = localStorage.getItem('pdfstudio-theme');
  if (saved === 'dark') return true;
  if (saved === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function App() {
  const engine = usePdfEngine();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const imagesToPdfInputRef = useRef<HTMLInputElement | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(getInitialDarkMode);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('pdfstudio-sidebar-collapsed') === 'true';
  });
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [pendingStamp, setPendingStamp] = useState<{
    dataUrl: string;
    aspectRatio: number;
    label: string;
  } | null>(null);
  const [section, setSection] = useState<NavSection>('workspace');
  const [searchQuery, setSearchQuery] = useState('');
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [activeDoc, setActiveDoc] = useState<DocumentInfo | null>(null);

  const [pdfProxy, setPdfProxy] = useState<PDFDocumentProxy | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.15);
  const [tool, setTool] = useState<EditorTool>('view');

  const [textRuns, setTextRuns] = useState<TextRunDto[]>([]);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [splitRangeInput, setSplitRangeInput] = useState('');

  const [formFields, setFormFields] = useState<FormFieldDto[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [flattenForm, setFlattenForm] = useState(false);

  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSelection, setMergeSelection] = useState<string[]>([]);
  const [mergeFilename, setMergeFilename] = useState('merged.pdf');

  const [ocrLanguage, setOcrLanguage] = useState('eng');
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.22);
  const [wmAngle, setWmAngle] = useState(45);
  const [wmColor, setWmColor] = useState('#64748b');

  const [batesPrefix, setBatesPrefix] = useState('DOC-');
  const [batesStart, setBatesStart] = useState(1);
  const [batesPos, setBatesPos] = useState('bottom-right');

  const [exportFormat, setExportFormat] = useState<'png' | 'jpg'>('png');
  const [exportDpi, setExportDpi] = useState(150);

  const [organizerDraft, setOrganizerDraft] = useState<OrganizePageItem[]>([]);
  const [activeJob, setActiveJob] = useState<JobInfo | null>(null);
  const [convertOpen, setConvertOpen] = useState(false);
  const [convertFilename, setConvertFilename] = useState('document.pdf');
  const [convertFormat, setConvertFormat] = useState<'html' | 'markdown' | 'text'>('markdown');
  const [convertContent, setConvertContent] = useState('# Project Summary\n\nGenerated directly inside PDF Studio.');

  const [workspacesEnabled, setWorkspacesEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('pdfstudio-workspaces-enabled') === 'true';
  });
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [workspaceUser, setWorkspaceUser] = useState<string>(() => {
    if (typeof window === 'undefined') return 'default';
    return localStorage.getItem('pdfstudio-workspaces-enabled') === 'true'
      ? getActiveWorkspace()
      : 'default';
  });
  const [secUserPw, setSecUserPw] = useState('');
  const [secOwnerPw, setSecOwnerPw] = useState('');
  const [secAllowPrint, setSecAllowPrint] = useState(true);
  const [secAllowCopy, setSecAllowCopy] = useState(true);
  const [secAllowModify, setSecAllowModify] = useState(false);
  const [unlockPw, setUnlockPw] = useState('');

  const [embeddedImagesState, setEmbeddedImagesState] = useState<{
    docKey: string;
    images: ImageObjectDto[];
  }>({ docKey: '', images: [] });
  const [swapTarget, setSwapTarget] = useState<{ pageNumber: number; resourceName: string } | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);

  const [extractedFormat, setExtractedFormat] = useState<'text' | 'markdown'>('markdown');
  const [extractedResult, setExtractedResult] = useState<{
    docKey: string;
    content: string;
  } | null>(null);

  const officeInputRef = useRef<HTMLInputElement | null>(null);
  const p12InputRef = useRef<HTMLInputElement | null>(null);
  const [certSignerName, setCertSignerName] = useState('PDF Forge Workspace');
  const [certReason, setCertReason] = useState('Approval & Integrity Verification');
  const [certLocation, setCertLocation] = useState('Self-Hosted');
  const [certP12Base64, setCertP12Base64] = useState('');
  const [certP12Name, setCertP12Name] = useState('');
  const [certPassword, setCertPassword] = useState('');
  const [signaturesState, setSignaturesState] = useState<{
    docKey: string;
    items: DigitalSignatureInfo[];
  }>({ docKey: '', items: [] });

  const [diffCompareVer, setDiffCompareVer] = useState(1);
  const [diffOtherId, setDiffOtherId] = useState('');
  const [diffState, setDiffState] = useState<{
    docKey: string;
    data: DocumentDiffResponse;
  } | null>(null);

  const [pipeRedactEnabled, setPipeRedactEnabled] = useState(false);
  const [pipeRedactQuery, setPipeRedactQuery] = useState('');
  const [pipeRedactRegex, setPipeRedactRegex] = useState(false);
  const [pipeWatermarkEnabled, setPipeWatermarkEnabled] = useState(true);
  const [pipeWatermarkText, setPipeWatermarkText] = useState('CONFIDENTIAL');
  const [pipeBatesEnabled, setPipeBatesEnabled] = useState(true);
  const [pipeBatesPrefix, setPipeBatesPrefix] = useState('DOC-');
  const [pipeOcrEnabled, setPipeOcrEnabled] = useState(false);
  const [pipeCompressEnabled, setPipeCompressEnabled] = useState(true);
  const [pipeProtectEnabled, setPipeProtectEnabled] = useState(false);
  const [pipeProtectPassword, setPipeProtectPassword] = useState('');

  const [toolCategory, setToolCategory] = useState<'all' | 'convert' | 'protect' | 'optimize' | 'batch'>('all');
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitModalRange, setSplitModalRange] = useState('1');

  const [notice, setNotice] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const activeDocId = activeDoc?.id;
  const activeDocVersion = activeDoc?.version;
  const activeDocPageCount = activeDoc?.pageCount;
  const activeDocEncrypted = activeDoc?.encrypted;
  const currentDocKey =
    activeDocId && activeDocVersion !== undefined ? `${activeDocId}:${activeDocVersion}` : '';
  const embeddedImages =
    section === 'tools' &&
    currentDocKey &&
    !activeDocEncrypted &&
    embeddedImagesState.docKey === currentDocKey
      ? embeddedImagesState.images
      : [];
  const extractedContent =
    currentDocKey && extractedResult && extractedResult.docKey === currentDocKey
      ? extractedResult.content
      : null;
  const digitalSignatures =
    section === 'tools' &&
    currentDocKey &&
    !activeDocEncrypted &&
    signaturesState.docKey === currentDocKey
      ? signaturesState.items
      : [];
  const diffResult =
    section === 'tools' && currentDocKey && diffState && diffState.docKey === currentDocKey
      ? diffState.data
      : null;
  const {
    listDocuments,
    fetchPdfBytes,
    getTextRuns,
    getFormFields,
    undo,
    getJob,
    listEmbeddedImages,
    getSignatures,
  } = engine;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('pdfstudio-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem('pdfstudio-sidebar-collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    localStorage.setItem('pdfstudio-workspaces-enabled', String(workspacesEnabled));
    if (!workspacesEnabled) {
      setActiveWorkspace('default');
    }
  }, [workspacesEnabled]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Poll active background job until completion
  useEffect(() => {
    if (!activeJob || activeJob.status === 'SUCCEEDED' || activeJob.status === 'FAILED') {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const updated = await getJob(activeJob.id);
        setActiveJob(updated);
        if (updated.status === 'SUCCEEDED') {
          setNotice(updated.message || `${updated.jobType} job finished`);
          const docs = await listDocuments();
          setDocuments(docs);
          const refreshed = docs.find((d) => d.id === updated.documentId);
          if (refreshed) setActiveDoc(refreshed);
        } else if (updated.status === 'FAILED') {
          setWarnings((prev) => [...prev, updated.message || 'Background job failed']);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeJob, getJob, listDocuments]);

  const refreshDocList = useCallback(async () => {
    try {
      const list = await listDocuments();
      setDocuments(list);
    } catch {
      // Surfacing via hook error if triggered by user
    }
  }, [listDocuments]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await listDocuments();
        if (!cancelled) setDocuments(list);
      } catch {
        // Backend might still be booting
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listDocuments]);

  // Load PDF.js document whenever activeDoc id or version changes
  useEffect(() => {
    if (
      !activeDocId ||
      activeDocVersion === undefined ||
      activeDocPageCount === undefined ||
      activeDocEncrypted
    ) {
      return;
    }
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    (async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const bytes = await fetchPdfBytes(activeDocId, activeDocVersion);
        if (cancelled) return;
        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(bytes),
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
          wasmUrl: '/pdfjs/wasm/',
        });
        const loadedProxy = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setPdfProxy((prev) => {
          void prev?.cleanup();
          return loadedProxy;
        });
        setCurrentPage((prev) => Math.min(Math.max(1, prev), activeDocPageCount));
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to load PDF preview';
          setPreviewError(msg);
        }
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      void loadingTask?.destroy();
    };
  }, [activeDocId, activeDocVersion, activeDocPageCount, activeDocEncrypted, fetchPdfBytes]);

  // Load embedded images & digital signatures when opening Tools & Convert
  useEffect(() => {
    if (section !== 'tools' || !activeDocId || activeDocVersion === undefined || activeDocEncrypted) {
      return;
    }
    const key = `${activeDocId}:${activeDocVersion}`;
    let cancelled = false;
    (async () => {
      try {
        const [imgs, sigs] = await Promise.all([
          listEmbeddedImages(activeDocId),
          getSignatures(activeDocId),
        ]);
        if (!cancelled) {
          setEmbeddedImagesState({ docKey: key, images: imgs });
          setSignaturesState({ docKey: key, items: sigs });
        }
      } catch {
        if (!cancelled) {
          setEmbeddedImagesState({ docKey: key, images: [] });
          setSignaturesState({ docKey: key, items: [] });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [section, activeDocId, activeDocVersion, activeDocEncrypted, listEmbeddedImages, getSignatures]);

  // Load text runs when in edit-text mode
  useEffect(() => {
    if (!activeDocId || tool !== 'edit-text' || section !== 'editor') {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const runs = await getTextRuns(activeDocId, currentPage);
        if (!cancelled) {
          setTextRuns(runs);
          setDraftEdits({});
        }
      } catch {
        // Error surfaced by hook
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDocId, activeDocVersion, currentPage, tool, section, getTextRuns]);

  // Load AcroForm fields when in forms section
  useEffect(() => {
    if (!activeDocId || section !== 'forms') return;
    let cancelled = false;
    (async () => {
      try {
        const fields = await getFormFields(activeDocId);
        if (cancelled) return;
        setFormFields(fields);
        const init: Record<string, string> = {};
        for (const f of fields) {
          init[f.name] = f.value ?? '';
        }
        setFormValues(init);
      } catch {
        // Error surfaced by hook
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDocId, activeDocVersion, section, getFormFields]);

  const handleUndo = useCallback(async () => {
    if (!activeDoc || !activeDoc.canUndo) return;
    const prev = await undo(activeDoc.id);
    setActiveDoc(prev);
    setOrganizerDraft(prev.pages.map((p) => ({ pageNumber: p.pageNumber, rotateDelta: 0 })));
    setWarnings([]);
    setNotice(`Reverted ${prev.filename} to v${prev.version}`);
    await refreshDocList();
  }, [activeDoc, undo, refreshDocList]);

  // Keyboard shortcuts: Ctrl/Cmd+Z undo, Left/Right page navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (inInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((c) => !c);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && activeDoc?.canUndo) {
        e.preventDefault();
        void handleUndo();
      } else if (section === 'editor' && activeDoc) {
        if (e.key === 'ArrowLeft' && currentPage > 1) {
          setCurrentPage((p) => p - 1);
        } else if (e.key === 'ArrowRight' && currentPage < activeDoc.pageCount) {
          setCurrentPage((p) => p + 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc, currentPage, section, handleUndo]);

  const openDocument = (doc: DocumentInfo) => {
    setActiveDoc(doc);
    setCurrentPage(1);
    setSelectedPages([]);
    setOrganizerDraft(doc.pages.map((p) => ({ pageNumber: p.pageNumber, rotateDelta: 0 })));
    setWarnings([]);
    setSection('editor');
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setWarnings([]);
    const list = Array.from(files);
    const pdfFiles: File[] = [];
    const officeFiles: File[] = [];
    const imageFiles: File[] = [];

    for (const file of list) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        pdfFiles.push(file);
      } else if (
        /\.(png|jpe?g)$/i.test(lower) ||
        file.type === 'image/png' ||
        file.type === 'image/jpeg'
      ) {
        imageFiles.push(file);
      } else if (/\.(docx|xlsx|pptx|odt|ods|odp|rtf|csv|html?|md|txt)$/i.test(lower)) {
        officeFiles.push(file);
      } else {
        pdfFiles.push(file);
      }
    }

    let latest: DocumentInfo | null = null;
    for (const file of pdfFiles) {
      latest = await engine.uploadPdf(file);
    }
    for (const file of officeFiles) {
      latest = await engine.uploadOfficeFile(file);
    }
    if (imageFiles.length > 0) {
      const dataUrls = await Promise.all(
        imageFiles.map(
          (file) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
              reader.readAsDataURL(file);
            })
        )
      );
      latest = await engine.imagesToPdf(
        imageFiles.length === 1 ? `${imageFiles[0].name.replace(/\.[^.]+$/, '')}.pdf` : 'images-combined.pdf',
        dataUrls
      );
    }

    if (latest) {
      openDocument(latest);
      setNotice(`Loaded ${latest.filename} (${latest.pageCount} page${latest.pageCount === 1 ? '' : 's'})`);
    }
    await refreshDocList();
  };

  const handleCreateSamplePdf = async () => {
    const sampleMarkdown = [
      '# Welcome to PDF Studio',
      '',
      'Use this 2-page sample guide to try every tool in PDF Studio without hunting for a file.',
      '',
      '## 1. Edit & Annotate in Place',
      '- Edit Text: Click any line of text in the PDF Editor to update wording or fix typos.',
      '- Add Text: Switch to Text mode and click anywhere on a blank spot to type.',
      '- Highlight: Drag across important sentences to add color highlights.',
      '- Redact: Drag across sensitive details to permanently black them out.',
      '',
      '## 2. Sign & Place Images',
      '- Click Sign to draw, type, or upload your signature.',
      '- Click anywhere on the page to drop it, drag the box to move it, or pull the corner dot to resize.',
      '- Click Stamp to save the signature onto the page cleanly.',
      '',
      '## 3. Organize, Split & Merge',
      '- Open Split & Merge from the left sidebar to reorder, rotate, or remove pages.',
      '- Use Extract in the top header to pull specific pages into a separate PDF.',
      '- Use Merge to combine multiple documents in any order you choose.',
      '',
      '## 4. Protect & Convert',
      '- Use Tools & Convert to lock any PDF with a password, compress large files, run OCR on scans,',
      '  add watermarks or page numbers, compare changes, or turn Word/Markdown/images into PDFs.',
      '',
      '## Quick Checklist Before Sharing',
      '1. Review every page using the left page thumbnails or arrow keys.',
      '2. Verify sensitive text is permanently redacted rather than covered with shapes.',
      '3. Add page numbers or a watermark stamp for drafts and external copies.',
      '4. Compress oversized scanned documents for fast email attachments.',
      '5. Add a password or digital signature certificate when sending confidential agreements.',
      '6. Use Undo (Ctrl/Cmd+Z) at any time if you want to step back to the previous version.',
      '',
      '## Page 2 — Multi-Page Practice Area',
      '',
      'This second page makes it easy to test multi-page features right away:',
      '- Click page thumbnails on the left (or use Left/Right arrow keys) to jump between pages.',
      '- Click Extract in the header and choose "Second half (2-2)" to save just Page 2.',
      '- Open Split & Merge to rotate Page 2 or move it ahead of Page 1.',
      '- Try adding a signature or highlight here on Page 2, then press Ctrl/Cmd+Z to undo.',
      '',
      'Sample Reference Notes:',
      '- Workspace folders keep separate document sets isolated (for example: work, personal, drafts).',
      '- Dark and Light appearance can be switched anytime from the bottom of the left sidebar.',
      '- All document processing runs locally inside your self-hosted PDF Studio stack.',
    ].join('\n');
    const created = await engine.convertToPdf('welcome-guide.pdf', sampleMarkdown, 'markdown');
    openDocument(created);
    setNotice(`Created sample PDF (${created.pageCount} pages) — ready to edit!`);
    await refreshDocList();
  };

  const handleCommitEdits = async (ops: TextEditOp[]) => {
    if (!activeDoc) return;
    const res = await engine.editText(activeDoc.id, ops);
    setActiveDoc(res.document);
    setDraftEdits({});
    setWarnings(res.warnings);
    setNotice(
      `Saved ${ops.length} text ${ops.length === 1 ? 'edit' : 'edits'}${
        res.overlayFallbacks > 0 ? ` (${res.overlayFallbacks} via overlay)` : ''
      }`
    );
    await refreshDocList();
  };

  const handleAddText = async (payload: {
    pageNumber: number;
    text: string;
    x: number;
    y: number;
    fontSize: number;
    colorHex: string;
    fontFamily: string;
  }) => {
    if (!activeDoc) return;
    const updated = await engine.addText(activeDoc.id, payload);
    setActiveDoc(updated);
    setNotice(`Added text on page ${payload.pageNumber}`);
    await refreshDocList();
  };

  const handleCommitAnnotations = async (items: AnnotationItem[]) => {
    if (!activeDoc) return;
    const updated = await engine.annotate(activeDoc.id, items);
    setActiveDoc(updated);
    setNotice(`Applied ${items.length} highlight(s)`);
    await refreshDocList();
  };

  const handleCommitRedactions = async (areas: RedactArea[], stripMeta: boolean) => {
    if (!activeDoc) return;
    const res = await engine.redact(activeDoc.id, areas, stripMeta);
    setActiveDoc(res.document);
    setNotice(
      `Redacted ${res.redactedGlyphs} character(s)${
        res.metadataStripped ? ' & stripped metadata' : ''
      }`
    );
    await refreshDocList();
  };

  const handleSearchRedact = async (payload: {
    query: string;
    regex: boolean;
    caseSensitive: boolean;
    stripMetadata: boolean;
  }) => {
    if (!activeDoc) return;
    const res = await engine.searchRedact(activeDoc.id, payload);
    setActiveDoc(res.document);
    setNotice(
      `Redacted ${res.matchesFound} match(es) across ${res.pagesAffected} page(s)${
        res.metadataStripped ? ' & stripped metadata' : ''
      }`
    );
    await refreshDocList();
  };

  const handleConvertToPdf = async () => {
    if (!convertContent.trim()) return;
    const created = await engine.convertToPdf(convertFilename, convertContent, convertFormat);
    setConvertOpen(false);
    openDocument(created);
    setNotice(`Created ${created.filename} (${created.pageCount} pages)`);
    await refreshDocList();
  };

  const handleEnqueueOcr = async () => {
    if (!activeDoc) return;
    const job = await engine.enqueueOcrJob(activeDoc.id, ocrLanguage || 'eng');
    setActiveJob(job);
    setNotice('Queued background OCR job');
  };

  const handleEnqueueCompress = async () => {
    if (!activeDoc) return;
    const job = await engine.enqueueCompressJob(activeDoc.id);
    setActiveJob(job);
    setNotice('Queued background compression job');
  };

  const handleCommitCrop = async (payload: {
    pageNumber: number;
    applyToAll: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
  }) => {
    if (!activeDoc) return;
    const updated = await engine.cropPdf(activeDoc.id, payload);
    setActiveDoc(updated);
    setTool('view');
    setNotice(payload.applyToAll ? 'Cropped all pages' : `Cropped page ${payload.pageNumber}`);
    await refreshDocList();
  };

  const handleOrganizeApply = async () => {
    if (!activeDoc || organizerDraft.length === 0) return;
    const updated = await engine.organizePages(activeDoc.id, organizerDraft);
    setActiveDoc(updated);
    setOrganizerDraft(updated.pages.map((p) => ({ pageNumber: p.pageNumber, rotateDelta: 0 })));
    setCurrentPage(1);
    setSelectedPages([]);
    setNotice(`Updated page layout (${updated.pageCount} pages)`);
    await refreshDocList();
  };

  const handleWatermark = async () => {
    if (!activeDoc || !wmText.trim()) return;
    const updated = await engine.watermarkPdf(activeDoc.id, {
      text: wmText.trim(),
      opacity: wmOpacity,
      fontSize: 46,
      rotationDeg: wmAngle,
      colorHex: wmColor,
    });
    setActiveDoc(updated);
    setNotice(`Applied watermark "${wmText.trim()}"`);
    await refreshDocList();
  };

  const handleBates = async () => {
    if (!activeDoc) return;
    const updated = await engine.batesPdf(activeDoc.id, {
      prefix: batesPrefix,
      startNumber: batesStart,
      digits: 4,
      position: batesPos,
      fontSize: 10,
      colorHex: '#334155',
    });
    setActiveDoc(updated);
    setNotice('Applied Bates / page numbering');
    await refreshDocList();
  };

  const handleImagesToPdf = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const dataUrls = await Promise.all(
      Array.from(files).map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
            reader.readAsDataURL(file);
          })
      )
    );
    const created = await engine.imagesToPdf('images-combined.pdf', dataUrls);
    openDocument(created);
    setNotice(`Created ${created.filename} from ${dataUrls.length} image(s)`);
    await refreshDocList();
  };

  const handleStampImage = async (payload: {
    pageNumber: number;
    dataUrl: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }) => {
    if (!activeDoc) return;
    const updated = await engine.addImage(activeDoc.id, payload);
    setActiveDoc(updated);
    setTool('view');
    setNotice(`Stamped image on page ${payload.pageNumber}`);
    await refreshDocList();
  };

  const handlePickImageFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        setPendingStamp({
          dataUrl,
          aspectRatio: img.width / Math.max(1, img.height),
          label: file.name,
        });
        setNotice(`Click anywhere on page ${currentPage} to place ${file.name}`);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSplit = async () => {
    if (!activeDoc) return;
    let payload: { ranges?: string; pages?: number[] };
    if (selectedPages.length > 0) {
      payload = { pages: [...selectedPages].sort((a, b) => a - b) };
    } else if (splitRangeInput.trim()) {
      payload = { ranges: splitRangeInput.trim() };
    } else {
      setSplitModalRange(`${currentPage}`);
      setSplitModalOpen(true);
      return;
    }
    const splitDoc = await engine.splitPdf(activeDoc.id, payload);
    openDocument(splitDoc);
    setSplitRangeInput('');
    setNotice(`Extracted ${splitDoc.filename} (${splitDoc.pageCount} pages)`);
    await refreshDocList();
  };

  const handleConfirmSplitModal = async () => {
    if (!activeDoc || !splitModalRange.trim()) return;
    const splitDoc = await engine.splitPdf(activeDoc.id, { ranges: splitModalRange.trim() });
    setSplitModalOpen(false);
    openDocument(splitDoc);
    setNotice(`Extracted ${splitDoc.filename} (${splitDoc.pageCount} pages)`);
    await refreshDocList();
  };

  const handleMergeSubmit = async () => {
    if (mergeSelection.length < 2) return;
    const merged = await engine.mergePdfs(mergeSelection, mergeFilename);
    setMergeOpen(false);
    setMergeSelection([]);
    openDocument(merged);
    setNotice(`Merged ${mergeSelection.length} documents into ${merged.filename}`);
    await refreshDocList();
  };

  const handleCompress = async () => {
    if (!activeDoc) return;
    const before = activeDoc.sizeBytes;
    const compressed = await engine.compressPdf(activeDoc.id);
    setActiveDoc(compressed);
    setNotice(
      `Compressed: ${(before / 1024).toFixed(1)} KB → ${(compressed.sizeBytes / 1024).toFixed(1)} KB`
    );
    await refreshDocList();
  };

  const handleOcr = async () => {
    if (!activeDoc) return;
    const res = await engine.runOcr(activeDoc.id, ocrLanguage || 'eng');
    setActiveDoc(res.document);
    setNotice(
      `OCR complete: ${res.pagesProcessed} page(s), ${res.wordsRecognized} searchable words added.`
    );
    await refreshDocList();
  };

  const handleFillForm = async () => {
    if (!activeDoc) return;
    const updated = await engine.fillForm(activeDoc.id, formValues, flattenForm);
    setActiveDoc(updated);
    setNotice(flattenForm ? 'Form fields filled and flattened' : 'Form fields updated');
    await refreshDocList();
  };

  const handleDeleteDoc = async (id: string) => {
    await engine.deleteDocument(id);
    if (activeDoc?.id === id) {
      setActiveDoc(null);
      setPdfProxy(null);
      setSection('workspace');
    }
    setNotice('Removed document');
    await refreshDocList();
  };

  const handleChangeWorkspaceUser = (next: string) => {
    setWorkspaceUser(next);
    setActiveWorkspace(next);
    setActiveDoc(null);
    setPdfProxy(null);
    setSection('workspace');
    void refreshDocList();
  };

  const handleToggleWorkspacesEnabled = () => {
    setWorkspacesEnabled((prev) => {
      const next = !prev;
      if (!next) {
        setWorkspaceUser('default');
        setActiveWorkspace('default');
        setActiveDoc(null);
        setPdfProxy(null);
        setSection('workspace');
        void refreshDocList();
        setNotice('Switched to single default document list');
      } else {
        setNotice('Multi-folder workspaces enabled in sidebar');
      }
      return next;
    });
  };

  const handleProtectPdf = async () => {
    if (!activeDoc || (!secUserPw && !secOwnerPw)) return;
    const updated = await engine.protectPdf(activeDoc.id, {
      userPassword: secUserPw,
      ownerPassword: secOwnerPw || secUserPw,
      allowPrint: secAllowPrint,
      allowCopy: secAllowCopy,
      allowModify: secAllowModify,
    });
    setActiveDoc(updated);
    setSecUserPw('');
    setSecOwnerPw('');
    setNotice('Applied AES-256 password encryption');
    await refreshDocList();
  };

  const handleUnlockPdf = async () => {
    if (!activeDoc || !unlockPw) return;
    const updated = await engine.unlockPdf(activeDoc.id, unlockPw);
    setActiveDoc(updated);
    setUnlockPw('');
    setNotice('Removed password protection');
    await refreshDocList();
  };

  const handlePickReplacementImage = (file?: File) => {
    if (!file || !activeDoc || !swapTarget) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:image/')) return;
      const updated = await engine.replaceEmbeddedImage(
        activeDoc.id,
        swapTarget.pageNumber,
        swapTarget.resourceName,
        dataUrl
      );
      setActiveDoc(updated);
      setSwapTarget(null);
      setNotice(`Replaced image ${swapTarget.resourceName} on page ${swapTarget.pageNumber}`);
      await refreshDocList();
    };
    reader.readAsDataURL(file);
  };

  const handleExtractText = async (fmt: 'text' | 'markdown' = extractedFormat) => {
    if (!activeDoc) return;
    const key = `${activeDoc.id}:${activeDoc.version}`;
    const res = await engine.extractText(activeDoc.id, fmt);
    setExtractedResult({ docKey: key, content: res.content });
    setNotice(`Extracted ${fmt === 'markdown' ? 'Markdown' : 'plain text'} from ${activeDoc.filename}`);
  };

  const handleDownloadExtractedText = () => {
    if (!activeDoc || extractedContent === null) return;
    const ext = extractedFormat === 'markdown' ? '.md' : '.txt';
    const blob = new Blob([extractedContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeDoc.filename.replace(/\.pdf$/i, '') + ext;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadOffice = async (file?: File) => {
    if (!file) return;
    const created = await engine.uploadOfficeFile(file);
    await refreshDocList();
    openDocument(created);
    setNotice(`Converted ${file.name} to ${created.filename} (${created.pageCount} pages)`);
  };

  const handlePickP12File = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCertP12Base64(String(reader.result || ''));
      setCertP12Name(file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleCertifyPdf = async () => {
    if (!activeDoc) return;
    const updated = await engine.certifyPdf(activeDoc.id, {
      p12Base64: certP12Base64 || undefined,
      password: certPassword || undefined,
      signerName: certSignerName || 'PDF Forge Workspace',
      reason: certReason || 'Approval & Integrity Verification',
      location: certLocation || 'Self-Hosted',
    });
    setActiveDoc(updated);
    setNotice(`Cryptographically signed ${updated.filename} (v${updated.version})`);
    await refreshDocList();
  };

  const handleRunDiff = async () => {
    if (!activeDoc) return;
    const key = `${activeDoc.id}:${activeDoc.version}`;
    const data = await engine.diffDocument(
      activeDoc.id,
      diffOtherId ? undefined : diffCompareVer,
      diffOtherId || undefined
    );
    setDiffState({ docKey: key, data });
    setNotice(
      diffOtherId
        ? `Compared ${activeDoc.filename} against selected PDF (${data.totalPages} pages)`
        : `Compared v${data.leftVersion} → v${data.rightVersion} (${data.totalPages} pages)`
    );
  };

  const handleRunPipeline = async () => {
    if (!activeDoc) return;
    const steps: PipelineStepRequest[] = [];
    if (pipeRedactEnabled && pipeRedactQuery.trim()) {
      steps.push({ type: 'search-redact', query: pipeRedactQuery.trim(), regex: pipeRedactRegex });
    }
    if (pipeWatermarkEnabled) {
      steps.push({ type: 'watermark', text: pipeWatermarkText.trim() || 'CONFIDENTIAL' });
    }
    if (pipeBatesEnabled) {
      steps.push({ type: 'bates', prefix: pipeBatesPrefix });
    }
    if (pipeOcrEnabled) {
      steps.push({ type: 'ocr', language: ocrLanguage || 'eng' });
    }
    if (pipeCompressEnabled) {
      steps.push({ type: 'compress' });
    }
    if (pipeProtectEnabled && pipeProtectPassword) {
      steps.push({ type: 'protect', userPassword: pipeProtectPassword });
    }
    if (steps.length === 0) return;
    const res = await engine.runPipeline(activeDoc.id, steps);
    setActiveDoc(res.document);
    setNotice(`Pipeline complete: ${res.executedSteps.join(' → ')}`);
    await refreshDocList();
  };

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((d) => d.filename.toLowerCase().includes(q));
  }, [documents, searchQuery]);

  const columns = useMemo(() => {
    const fresh = filteredDocs.filter(
      (d) => d.version === 1 && !d.filename.includes('-split') && !d.filename.includes('merged')
    );
    const edited = filteredDocs.filter((d) => d.version > 1);
    const derived = filteredDocs.filter(
      (d) => d.version === 1 && (d.filename.includes('-split') || d.filename.includes('merged'))
    );
    return [
      { title: 'Uploaded', docs: fresh },
      { title: 'Edited & Processed', docs: edited },
      { title: 'Split & Merged', docs: derived },
    ];
  }, [filteredDocs]);

  return (
    <div className="h-screen w-screen flex bg-white dark:bg-[#0F1115] text-neutral-900 dark:text-neutral-100 overflow-hidden transition-colors">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.rtf,.csv,.html,.htm,.md,.txt,.png,.jpg,.jpeg,application/pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleUploadFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => {
          handlePickImageFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={imagesToPdfInputRef}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleImagesToPdf(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceImageInputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => {
          handlePickReplacementImage(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={officeInputRef}
        type="file"
        accept=".docx,.xlsx,.pptx,.odt,.ods,.odp,.rtf,.csv,.html,.htm,.md,.txt"
        className="hidden"
        onChange={(e) => {
          void handleUploadOffice(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={p12InputRef}
        type="file"
        accept=".p12,.pfx"
        className="hidden"
        onChange={(e) => {
          handlePickP12File(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <Sidebar
        activeSection={section}
        onSelectSection={setSection}
        documents={documents}
        activeDoc={activeDoc}
        onSelectDocument={openDocument}
        onUploadClick={() => fileInputRef.current?.click()}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((c) => !c)}
        workspacesEnabled={workspacesEnabled}
        onOpenPreferences={() => setPreferencesOpen(true)}
        workspaceUser={workspaceUser}
        onChangeWorkspaceUser={handleChangeWorkspaceUser}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header Bar */}
        <header className="h-16 bg-white dark:bg-[#14161B] border-b border-neutral-200/80 dark:border-neutral-800/90 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 transition-colors">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[160px] max-w-xs">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  section === 'editor' && tool === 'edit-text'
                    ? 'Find & highlight text on this page...'
                    : 'Search PDFs...'
                }
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-transparent focus:border-neutral-200 dark:focus:border-neutral-700 focus:bg-white dark:focus:bg-[#1A1C22] text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {activeDoc && (
              <div
                data-testid="active-doc-pill"
                title={`${activeDoc.filename} — Version ${activeDoc.version}, ${activeDoc.pageCount} page(s)`}
                className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200/70 dark:border-neutral-800 text-xs min-w-0 max-w-[230px] shrink"
              >
                <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
                  {activeDoc.filename}
                </span>
                <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                  v{activeDoc.version} · {activeDoc.pageCount}p
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeDoc && (
              <>
                <button
                  type="button"
                  disabled={engine.busy || !activeDoc.canUndo}
                  onClick={() => void handleUndo()}
                  title="Undo last change (Ctrl/Cmd+Z)"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-35 transition"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Undo</span>
                </button>
                <button
                  type="button"
                  disabled={engine.busy}
                  onClick={() => void handleSplit()}
                  title="Extract specific pages into a new PDF"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-35 transition"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Extract</span>
                </button>
                <button
                  type="button"
                  disabled={engine.busy}
                  onClick={() => {
                    setMergeSelection(activeDoc ? [activeDoc.id] : []);
                    setMergeOpen(true);
                  }}
                  title="Combine multiple PDFs"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-35 transition"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Merge</span>
                </button>
                <a
                  href={`/api/documents/${activeDoc.id}/file?v=${activeDoc.version}&workspace=${encodeURIComponent(workspaceUser || 'default')}`}
                  download={activeDoc.filename}
                  title="Download current PDF"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Download</span>
                </a>
              </>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Upload PDF, Word, Excel, PowerPoint, Markdown, or images"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 shadow-xs transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Upload
            </button>
          </div>
        </header>

        {/* Inline alert strip for active processing, background jobs, locked docs, errors, or layout warnings */}
        {(engine.busy ||
          (activeJob && (activeJob.status === 'PENDING' || activeJob.status === 'RUNNING')) ||
          (activeDoc?.encrypted && section !== 'tools') ||
          engine.error ||
          warnings.length > 0) && (
          <div className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#14161B] px-6 py-2 flex flex-wrap items-center gap-4 text-xs shrink-0">
            {engine.busy && (
              <span className="inline-flex items-center gap-1.5 text-neutral-800 dark:text-neutral-100 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Working on your PDF...
              </span>
            )}
            {activeDoc?.encrypted && section !== 'tools' && (
              <span className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-300 font-medium">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                This PDF is password-protected.
                <button
                  type="button"
                  onClick={() => {
                    setToolCategory('protect');
                    setSection('tools');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500 text-white text-[11px] font-medium hover:bg-amber-600 transition"
                >
                  <Unlock className="w-3 h-3" />
                  Unlock PDF
                </button>
              </span>
            )}
            {activeJob && (activeJob.status === 'PENDING' || activeJob.status === 'RUNNING') && (
              <span className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Background {activeJob.jobType}: {activeJob.status}
              </span>
            )}
            {engine.error && (
              <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {engine.error}
                <button onClick={engine.clearError} className="underline ml-1">
                  dismiss
                </button>
              </span>
            )}
            {warnings.map((w, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {w}
                <button
                  type="button"
                  onClick={() => setWarnings((prev) => prev.filter((_, i) => i !== idx))}
                  className="underline ml-1 opacity-80 hover:opacity-100"
                >
                  dismiss
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Section Content */}
        {section === 'editor' && activeDoc ? (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <ThumbnailSidebar
              pdfProxy={activeDoc.encrypted ? null : pdfProxy}
              pageCount={activeDoc.pageCount}
              currentPage={currentPage}
              selectedPages={selectedPages}
              onSelectPage={setCurrentPage}
              onTogglePageCheck={(p) =>
                setSelectedPages((prev) =>
                  prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]
                )
              }
              onExtractSelected={() => void handleSplit()}
            />
            <PdfViewer
              pdfProxy={activeDoc.encrypted ? null : pdfProxy}
              previewLoading={activeDoc.encrypted ? false : previewLoading}
              previewError={
                activeDoc.encrypted
                  ? 'PDF is password-protected (AES-256). Unlock it under Tools & Convert → PDF Security to preview or edit.'
                  : previewError
              }
              pageNumber={currentPage}
              pageCount={activeDoc.pageCount}
              scale={scale}
              onScaleChange={setScale}
              tool={tool}
              onToolChange={setTool}
              onOpenSignatureModal={() => setSignatureModalOpen(true)}
              onPickImageClick={() => imageInputRef.current?.click()}
              pendingStamp={pendingStamp}
              onClearStamp={() => setPendingStamp(null)}
              searchQuery={searchQuery}
              textRuns={textRuns}
              draftEdits={draftEdits}
              onPageChange={setCurrentPage}
              onUpdateDraft={(run, val) =>
                setDraftEdits((prev) => ({ ...prev, [run.id]: val }))
              }
              onCommitEdits={handleCommitEdits}
              onDiscardEdits={() => setDraftEdits({})}
              onAddText={handleAddText}
              onCommitAnnotations={handleCommitAnnotations}
              onCommitRedactions={handleCommitRedactions}
              onSearchRedact={handleSearchRedact}
              onCommitCrop={handleCommitCrop}
              onStampImage={handleStampImage}
              busy={engine.busy}
            />
          </div>
        ) : section === 'organizer' && activeDoc ? (
          <main className="flex-1 overflow-y-auto p-6 bg-neutral-50/40 dark:bg-[#0F1115]">
            <div className="max-w-5xl mx-auto space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-lg font-semibold text-neutral-900 dark:text-white">
                    Organize, Split & Merge
                  </h1>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Reorder, rotate, delete, or select pages from{' '}
                    <span className="font-medium text-neutral-800 dark:text-neutral-200">
                      {activeDoc.filename}
                    </span>{' '}
                    to extract into a new PDF.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(organizerDraft.length !== activeDoc.pageCount ||
                    organizerDraft.some((item, idx) => item.pageNumber !== idx + 1 || item.rotateDelta !== 0)) && (
                    <>
                      <button
                        type="button"
                        disabled={engine.busy}
                        onClick={() => void handleOrganizeApply()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-40"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Save Page Changes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOrganizerDraft(
                            activeDoc.pages.map((p) => ({ pageNumber: p.pageNumber, rotateDelta: 0 }))
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-300"
                      >
                        Reset
                      </button>
                    </>
                  )}
                  <input
                    type="text"
                    value={splitRangeInput}
                    onChange={(e) => setSplitRangeInput(e.target.value)}
                    placeholder={`Pages (e.g. 1-${activeDoc.pageCount})`}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 text-xs w-44 outline-none focus:border-neutral-900 dark:focus:border-white"
                  />
                  <button
                    type="button"
                    disabled={engine.busy}
                    onClick={() => void handleSplit()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 text-xs font-medium hover:opacity-90 disabled:opacity-40"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Extract {selectedPages.length > 0 ? `(${selectedPages.length})` : 'Split PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMergeSelection([activeDoc.id]);
                      setMergeOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Merge PDFs
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {(organizerDraft.length > 0
                  ? organizerDraft
                  : activeDoc.pages.map((p) => ({ pageNumber: p.pageNumber, rotateDelta: 0 }))
                ).map((item, idx, arr) => {
                  const p = activeDoc.pages.find((pg) => pg.pageNumber === item.pageNumber) ?? activeDoc.pages[0];
                  const checked = selectedPages.includes(item.pageNumber);
                  return (
                    <div
                      key={`${item.pageNumber}-${idx}`}
                      onClick={() =>
                        setSelectedPages((prev) =>
                          checked
                            ? prev.filter((x) => x !== item.pageNumber)
                            : [...prev, item.pageNumber]
                        )
                      }
                      className={`text-left rounded-2xl p-3 border transition cursor-pointer ${
                        checked
                          ? 'bg-[#1C1D20] dark:bg-[#232732] text-white border-[#1C1D20] dark:border-white shadow-md'
                          : 'bg-white dark:bg-[#16181D] text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold">
                          Page {item.pageNumber}
                          {item.rotateDelta !== 0 && (
                            <span className="ml-1 text-[10px] font-mono text-indigo-400">
                              ({item.rotateDelta}°)
                            </span>
                          )}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full ${
                            checked
                              ? 'bg-white/15 text-white'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                      </div>
                      <div
                        className="bg-white rounded-lg overflow-hidden border border-neutral-100 dark:border-neutral-800 flex justify-center mb-2"
                        style={{
                          transform: item.rotateDelta ? `rotate(${item.rotateDelta}deg)` : undefined,
                        }}
                      >
                        {!activeDoc.encrypted && pdfProxy ? (
                          <PageThumbCanvas pdfProxy={pdfProxy} pageNumber={item.pageNumber} scale={0.28} />
                        ) : (
                          <div className="h-32 flex items-center justify-center text-[11px] text-neutral-400">
                            {activeDoc.encrypted ? 'Locked' : 'Loading...'}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1 pt-1">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOrganizerDraft((prev) => {
                                const next = [...prev];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                return next;
                              });
                            }}
                            title="Move left"
                            className="p-1 rounded hover:bg-neutral-200/60 dark:hover:bg-neutral-700/60 disabled:opacity-25"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === arr.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOrganizerDraft((prev) => {
                                const next = [...prev];
                                [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                return next;
                              });
                            }}
                            title="Move right"
                            className="p-1 rounded hover:bg-neutral-200/60 dark:hover:bg-neutral-700/60 disabled:opacity-25"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOrganizerDraft((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, rotateDelta: (it.rotateDelta - 90 + 360) % 360 } : it
                                )
                              );
                            }}
                            title="Rotate -90°"
                            className="p-1 rounded hover:bg-neutral-200/60 dark:hover:bg-neutral-700/60"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOrganizerDraft((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, rotateDelta: (it.rotateDelta + 90) % 360 } : it
                                )
                              );
                            }}
                            title="Rotate +90°"
                            className="p-1 rounded hover:bg-neutral-200/60 dark:hover:bg-neutral-700/60"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={arr.length <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOrganizerDraft((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          title="Delete page"
                          className="p-1 rounded hover:bg-rose-500/20 text-rose-500 disabled:opacity-25"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {p && (
                        <div
                          className={`text-[10px] font-mono mt-1 ${
                            checked ? 'text-neutral-300' : 'text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          {Math.round(p.widthPt)} × {Math.round(p.heightPt)} pt
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </main>
        ) : section === 'forms' && activeDoc ? (
          <main className="flex-1 overflow-y-auto p-6 bg-neutral-50/40 dark:bg-[#0F1115]">
            <div className="max-w-2xl mx-auto space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-lg font-semibold text-neutral-900 dark:text-white">
                    Fill Form Fields
                  </h1>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Fill out interactive form fields in {activeDoc.filename} and save a clean copy.
                  </p>
                </div>
                <FileSpreadsheet className="w-5 h-5 text-neutral-400" />
              </div>
              {formFields.length === 0 ? (
                <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-8 text-center text-xs text-neutral-500 dark:text-neutral-400 space-y-2">
                  <div>No fillable form fields found in this PDF.</div>
                  <div className="text-[11px] text-neutral-400">
                    Tip: You can still type anywhere on the page using Add Text in the PDF Editor.
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-5 space-y-4">
                  {formFields.map((field) => (
                    <div key={field.name} className="space-y-1">
                      <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        {field.name}{' '}
                        <span className="text-[11px] font-mono text-neutral-400">
                          ({field.fieldType})
                        </span>
                      </label>
                      <input
                        type="text"
                        disabled={field.readOnly}
                        value={formValues[field.name] ?? ''}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.name]: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white focus:border-neutral-900 dark:focus:border-white outline-none disabled:opacity-50"
                      />
                    </div>
                  ))}
                  <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 pt-1">
                    <input
                      type="checkbox"
                      checked={flattenForm}
                      onChange={(e) => setFlattenForm(e.target.checked)}
                    />
                    Flatten form fields into static page content on save
                  </label>
                  <button
                    type="button"
                    disabled={engine.busy}
                    onClick={() => void handleFillForm()}
                    className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950"
                  >
                    Save Form Values
                  </button>
                </div>
              )}
            </div>
          </main>
        ) : section === 'tools' ? (
          <main className="flex-1 overflow-y-auto p-6 bg-neutral-50/40 dark:bg-[#0F1115]">
            <div className="max-w-5xl mx-auto space-y-5">
              {/* Tools & Convert Header + Category Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-neutral-900 dark:text-white">
                    Tools &amp; Convert
                  </h1>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {activeDoc
                      ? `Working on ${activeDoc.filename} (${activeDoc.pageCount} page${activeDoc.pageCount === 1 ? '' : 's'})`
                      : 'Create a PDF from text, Office docs, or images — or open a PDF to optimize & protect it'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1 bg-white dark:bg-[#14161B] p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
                  {(
                    [
                      { id: 'all', label: 'All Tools' },
                      { id: 'convert', label: 'Create & Export' },
                      { id: 'optimize', label: 'Optimize & Stamp' },
                      { id: 'protect', label: 'Protect & Sign' },
                      { id: 'batch', label: 'Compare & Batch' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setToolCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                        toolCategory === cat.id
                          ? 'bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 shadow-xs'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {!activeDoc ? (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        No PDF currently open
                      </h2>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Create a new PDF below, upload a file, or try our sample PDF to unlock document tools like OCR, Compress, Watermark, and Password Lock.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 text-xs font-medium hover:opacity-90"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        Upload File
                      </button>
                      <button
                        type="button"
                        disabled={engine.busy}
                        onClick={() => void handleCreateSamplePdf()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Try Sample PDF
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-3">
                      <FileSpreadsheet className="w-5 h-5 text-neutral-500" />
                      <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        Office Docs → PDF
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                        Convert Word (.docx), Excel (.xlsx), PowerPoint (.pptx), or OpenDocument files to PDF.
                      </p>
                      <button
                        type="button"
                        onClick={() => officeInputRef.current?.click()}
                        className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 text-xs font-medium hover:opacity-90"
                      >
                        Choose Office File
                      </button>
                    </div>

                    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-3">
                      <Code2 className="w-5 h-5 text-neutral-500" />
                      <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        Text, Markdown &amp; HTML → PDF
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                        Write or paste formatted text, Markdown, or HTML and turn it into a clean multi-page PDF.
                      </p>
                      <button
                        type="button"
                        onClick={() => setConvertOpen(true)}
                        className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 text-xs font-medium hover:opacity-90"
                      >
                        Create PDF from Text
                      </button>
                    </div>

                    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-3">
                      <FileImage className="w-5 h-5 text-neutral-500" />
                      <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        Images → PDF
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                        Combine one or more PNG or JPEG photos into a single PDF document.
                      </p>
                      <button
                        type="button"
                        onClick={() => imagesToPdfInputRef.current?.click()}
                        className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 text-xs font-medium hover:opacity-90"
                      >
                        Pick Images
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {(toolCategory === 'all' || toolCategory === 'optimize') && (
                    <>
                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Make Scanned PDF Searchable (OCR)
                          </h2>
                          <ScanText className="w-4 h-4 text-neutral-400" />
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          Recognize text on scanned pages or images so you can select, search, and copy words.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={ocrLanguage}
                            onChange={(e) => setOcrLanguage(e.target.value)}
                            placeholder="eng"
                            title="Language code (e.g. eng, fra, deu)"
                            className="w-20 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={engine.busy}
                            onClick={() => void handleOcr()}
                            className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                          >
                            Run OCR ({activeDoc.pageCount}p)
                          </button>
                          <button
                            type="button"
                            disabled={engine.busy || activeJob !== null}
                            onClick={() => void handleEnqueueOcr()}
                            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-200 disabled:opacity-40"
                          >
                            Run in Background
                          </button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Shrink File Size (Compress)
                          </h2>
                          <Minimize2 className="w-4 h-4 text-neutral-400" />
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          Reduce PDF file size for faster email and sharing while keeping pages readable.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={engine.busy}
                            onClick={() => void handleCompress()}
                            className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                          >
                            Compress ({(activeDoc.sizeBytes / 1024).toFixed(1)} KB)
                          </button>
                          <button
                            type="button"
                            disabled={engine.busy || activeJob !== null}
                            onClick={() => void handleEnqueueCompress()}
                            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-200 disabled:opacity-40"
                          >
                            Run in Background
                          </button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Add Watermark
                          </h2>
                          <Stamp className="w-4 h-4 text-neutral-400" />
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          Place a diagonal text stamp (like &ldquo;CONFIDENTIAL&rdquo; or &ldquo;DRAFT&rdquo;) across every page.
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={wmText}
                            onChange={(e) => setWmText(e.target.value)}
                            placeholder="CONFIDENTIAL"
                            className="col-span-2 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                          <input
                            type="number"
                            min={-90}
                            max={90}
                            value={wmAngle}
                            onChange={(e) => setWmAngle(Number(e.target.value))}
                            title="Rotation angle (degrees)"
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <label className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                            Opacity
                            <input
                              type="range"
                              min={0.08}
                              max={0.7}
                              step={0.02}
                              value={wmOpacity}
                              onChange={(e) => setWmOpacity(Number(e.target.value))}
                              className="w-24"
                            />
                          </label>
                          <input
                            type="color"
                            value={wmColor}
                            onChange={(e) => setWmColor(e.target.value)}
                            className="w-7 h-7 rounded border border-neutral-200 dark:border-neutral-700 cursor-pointer"
                          />
                          <button
                            type="button"
                            disabled={engine.busy || !wmText.trim()}
                            onClick={() => void handleWatermark()}
                            className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                          >
                            Apply Watermark
                          </button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Page Numbers &amp; Labels
                          </h2>
                          <Hash className="w-4 h-4 text-neutral-400" />
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          Number every page automatically (leave prefix blank for &ldquo;Page 1 of {activeDoc.pageCount}&rdquo;).
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={batesPrefix}
                            onChange={(e) => setBatesPrefix(e.target.value)}
                            placeholder="Prefix (optional)"
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                          <input
                            type="number"
                            min={0}
                            value={batesStart}
                            onChange={(e) => setBatesStart(Number(e.target.value))}
                            title="Start number"
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                          <select
                            value={batesPos}
                            onChange={(e) => setBatesPos(e.target.value)}
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-2 py-2 text-xs text-neutral-900 dark:text-white"
                          >
                            <option value="bottom-right">Bottom Right</option>
                            <option value="bottom-center">Bottom Center</option>
                            <option value="bottom-left">Bottom Left</option>
                            <option value="top-right">Top Right</option>
                            <option value="top-center">Top Center</option>
                            <option value="top-left">Top Left</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={engine.busy}
                          onClick={() => void handleBates()}
                          className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                        >
                          Add Page Numbers
                        </button>
                      </div>
                    </>
                  )}

                  {(toolCategory === 'all' || toolCategory === 'convert') && (
                    <>
                      <div className="md:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <FileImage className="w-4 h-4 text-neutral-400" />
                            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                              Export Pages as Images (ZIP)
                            </h2>
                          </div>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400">
                            Save all {activeDoc.pageCount} page(s) as PNG or JPEG images in a single ZIP download.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={exportFormat}
                            onChange={(e) => setExportFormat(e.target.value as 'png' | 'jpg')}
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          >
                            <option value="png">PNG</option>
                            <option value="jpg">JPEG</option>
                          </select>
                          <select
                            value={exportDpi}
                            onChange={(e) => setExportDpi(Number(e.target.value))}
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          >
                            <option value={100}>100 DPI</option>
                            <option value={150}>150 DPI</option>
                            <option value={200}>200 DPI</option>
                            <option value={300}>300 DPI</option>
                          </select>
                          <a
                            href={`/api/documents/${activeDoc.id}/export-images?format=${exportFormat}&dpi=${exportDpi}&workspace=${encodeURIComponent(workspaceUser || 'default')}`}
                            download
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download ZIP
                          </a>
                        </div>
                      </div>

                      <div className="md:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Code2 className="w-4 h-4 text-neutral-400" />
                            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                              Create PDF from Text, Office Docs, or Images
                            </h2>
                          </div>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400">
                            Convert Word/Excel/PowerPoint files, HTML/Markdown text, or photos into a new workspace PDF.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => officeInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            Office → PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => imagesToPdfInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            <FileImage className="w-3.5 h-3.5" />
                            Images → PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => setConvertOpen(true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            Text / HTML → PDF
                          </button>
                        </div>
                      </div>

                      <div className="md:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Copy or Export Text
                          </h2>
                          <FileText className="w-4 h-4 text-neutral-400" />
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          Pull clean plain text or formatted Markdown out of {activeDoc.filename}.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={extractedFormat}
                            onChange={(e) => setExtractedFormat(e.target.value as 'text' | 'markdown')}
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          >
                            <option value="markdown">Markdown (.md)</option>
                            <option value="text">Plain Text (.txt)</option>
                          </select>
                          <button
                            type="button"
                            disabled={engine.busy || activeDoc.encrypted}
                            onClick={() => void handleExtractText(extractedFormat)}
                            className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                          >
                            Extract Text
                          </button>
                          {extractedContent !== null && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(extractedContent);
                                  setNotice('Copied extracted text to clipboard');
                                }}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                Copy
                              </button>
                              <button
                                type="button"
                                onClick={handleDownloadExtractedText}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Save
                              </button>
                            </>
                          )}
                        </div>
                        {extractedContent !== null && (
                          <pre className="max-h-36 overflow-y-auto rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 p-3 text-[11px] font-mono text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">
                            {extractedContent}
                          </pre>
                        )}
                      </div>
                    </>
                  )}

                  {(toolCategory === 'all' || toolCategory === 'protect') && (
                    <>
                      {/* PDF Security (Password Protection & Unlock) */}
                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
                            <Shield className="w-4 h-4 text-neutral-400" />
                            Password Protect / Unlock
                          </h2>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              activeDoc.encrypted
                                ? 'bg-amber-500/15 text-amber-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                          >
                            {activeDoc.encrypted ? 'Locked' : 'Unlocked'}
                          </span>
                        </div>
                        {activeDoc.encrypted ? (
                          <div className="space-y-3">
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                              Enter the password to unlock this PDF so you can view, edit, or export it.
                            </p>
                            <div className="flex items-center gap-2">
                              <input
                                type="password"
                                value={unlockPw}
                                onChange={(e) => setUnlockPw(e.target.value)}
                                placeholder="Document password"
                                className="flex-1 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                              />
                              <button
                                type="button"
                                disabled={engine.busy || !unlockPw}
                                onClick={() => void handleUnlockPdf()}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                              >
                                <Unlock className="w-3.5 h-3.5" />
                                Unlock
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                              Lock this PDF with a password and choose whether viewers can print, copy, or edit it.
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="password"
                                value={secUserPw}
                                onChange={(e) => setSecUserPw(e.target.value)}
                                placeholder="Open password"
                                className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                              />
                              <input
                                type="password"
                                value={secOwnerPw}
                                onChange={(e) => setSecOwnerPw(e.target.value)}
                                placeholder="Owner password (optional)"
                                className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600 dark:text-neutral-300">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={secAllowPrint}
                                  onChange={(e) => setSecAllowPrint(e.target.checked)}
                                />
                                Allow Print
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={secAllowCopy}
                                  onChange={(e) => setSecAllowCopy(e.target.checked)}
                                />
                                Allow Copy
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={secAllowModify}
                                  onChange={(e) => setSecAllowModify(e.target.checked)}
                                />
                                Allow Edit
                              </label>
                            </div>
                            <button
                              type="button"
                              disabled={engine.busy || (!secUserPw && !secOwnerPw)}
                              onClick={() => void handleProtectPdf()}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              Protect PDF
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Digital Certificate Signing & Verification */}
                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-neutral-400" />
                            Digital Certificate Signing
                          </h2>
                          <span className="text-[11px] font-mono text-neutral-400">
                            {digitalSignatures.length} sig(s)
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          Add a tamper-evident digital signature to prove authenticity (uses your .p12 certificate or creates one automatically).
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={certSignerName}
                            onChange={(e) => setCertSignerName(e.target.value)}
                            placeholder="Your name"
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                          <input
                            type="text"
                            value={certReason}
                            onChange={(e) => setCertReason(e.target.value)}
                            placeholder="Reason"
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                          <input
                            type="text"
                            value={certLocation}
                            onChange={(e) => setCertLocation(e.target.value)}
                            placeholder="Location"
                            className="rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => p12InputRef.current?.click()}
                            className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {certP12Name ? `Cert: ${certP12Name}` : 'Upload .p12 (Optional)'}
                          </button>
                          {certP12Name && (
                            <input
                              type="password"
                              value={certPassword}
                              onChange={(e) => setCertPassword(e.target.value)}
                              placeholder="Certificate password"
                              className="w-40 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                            />
                          )}
                          <button
                            type="button"
                            disabled={engine.busy || activeDoc.encrypted}
                            onClick={() => void handleCertifyPdf()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Sign &amp; Certify
                          </button>
                        </div>
                        {digitalSignatures.length > 0 && (
                          <div className="space-y-2 pt-1">
                            {digitalSignatures.map((sig) => (
                              <div
                                key={`${sig.fieldName}-${sig.signDate}`}
                                className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-neutral-900 dark:text-white truncate">
                                    {sig.signerName} · {sig.reason || 'Signed'}
                                  </div>
                                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                    {sig.location} {sig.selfSigned ? '(Self-signed)' : '(CA-signed)'}
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                                    sig.integrityVerified
                                      ? 'bg-emerald-500/15 text-emerald-500'
                                      : 'bg-rose-500/15 text-rose-500'
                                  }`}
                                >
                                  {sig.integrityVerified ? 'Verified' : 'Tampered'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {(toolCategory === 'all' || toolCategory === 'optimize') && (
                    /* Embedded Images Inspector & Replace */
                    <div className="md:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <ImageIcon className="w-4 h-4 text-neutral-400" />
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Images Inside This PDF ({embeddedImages.length})
                          </h2>
                        </div>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                          Swap any existing photo or logo in place without shifting text
                        </span>
                      </div>
                      {embeddedImages.length === 0 ? (
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {activeDoc.encrypted
                            ? 'Unlock this PDF to view embedded images.'
                            : 'No embedded images found in this document.'}
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {embeddedImages.map((img) => (
                            <div
                              key={`${img.pageNumber}-${img.resourceName}`}
                              className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F1115] p-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {img.previewDataUrl ? (
                                  <img
                                    src={img.previewDataUrl}
                                    alt={img.resourceName}
                                    className="w-11 h-11 rounded-lg object-cover border border-neutral-200 dark:border-neutral-700 shrink-0 bg-white"
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded-lg bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center shrink-0">
                                    <ImageIcon className="w-4 h-4 text-neutral-400" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-neutral-900 dark:text-white truncate">
                                    Page {img.pageNumber} · {img.resourceName}
                                  </div>
                                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                                    {img.widthPx}×{img.heightPx}px
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={engine.busy}
                                onClick={() => {
                                  setSwapTarget({
                                    pageNumber: img.pageNumber,
                                    resourceName: img.resourceName,
                                  });
                                  replaceImageInputRef.current?.click();
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#16181D] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 shrink-0 disabled:opacity-40"
                              >
                                Replace
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {(toolCategory === 'all' || toolCategory === 'batch') && (
                    <>
                      {/* Version & Document Visual Diff */}
                      <div className="md:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
                            <GitCompareArrows className="w-4 h-4 text-neutral-400" />
                            Compare Changes (Visual &amp; Text Diff)
                          </h2>
                          <span className="text-[11px] font-mono text-neutral-400">
                            Current v{activeDoc.version}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                          See what changed between two versions of this PDF or compare it side-by-side with another file.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={diffOtherId}
                            onChange={(e) => setDiffOtherId(e.target.value)}
                            className="flex-1 min-w-[140px] rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                          >
                            <option value="">Compare with an earlier version of this PDF</option>
                            {documents
                              .filter((d) => d.id !== activeDoc.id && !d.encrypted)
                              .map((d) => (
                                <option key={d.id} value={d.id}>
                                  Other PDF: {d.filename}
                                </option>
                              ))}
                          </select>
                          {!diffOtherId && (
                            <input
                              type="number"
                              min={1}
                              max={Math.max(1, activeDoc.version)}
                              value={diffCompareVer}
                              onChange={(e) => setDiffCompareVer(Number(e.target.value))}
                              title="Version number to compare against"
                              className="w-20 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white"
                            />
                          )}
                          <button
                            type="button"
                            disabled={engine.busy || activeDoc.encrypted}
                            onClick={() => void handleRunDiff()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                          >
                            <GitCompareArrows className="w-3.5 h-3.5" />
                            Compare
                          </button>
                        </div>
                        {diffResult && (
                          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                            {diffResult.pages.map((pg) => (
                              <div
                                key={pg.pageNumber}
                                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F1115] p-3 space-y-2"
                              >
                                <div className="flex items-center justify-between text-xs font-medium">
                                  <span>Page {pg.pageNumber}</span>
                                  <span className="text-[11px] font-mono text-rose-500">
                                    {pg.changedPercent.toFixed(2)}% visual delta
                                  </span>
                                </div>
                                {pg.diffPreviewDataUrl && (
                                  <img
                                    src={pg.diffPreviewDataUrl}
                                    alt={`Diff page ${pg.pageNumber}`}
                                    className="w-full max-h-40 object-contain rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white"
                                  />
                                )}
                                <div className="max-h-24 overflow-y-auto text-[11px] font-mono space-y-0.5">
                                  {pg.lines
                                    .filter((l) => l.type !== 'UNCHANGED')
                                    .slice(0, 12)
                                    .map((l, idx) => (
                                      <div
                                        key={`${pg.pageNumber}-${idx}`}
                                        className={
                                          l.type === 'ADDED'
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-rose-600 dark:text-rose-400'
                                        }
                                      >
                                        {l.type === 'ADDED' ? '+ ' : '- '}
                                        {l.text}
                                      </div>
                                    ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Batch Automation Pipeline */}
                      <div className="md:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
                              <Play className="w-4 h-4 text-neutral-400" />
                              Run Multiple Tools at Once
                            </h2>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                              Check the steps you want and apply them all together in one go.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={engine.busy || activeDoc.encrypted}
                            onClick={() => void handleRunPipeline()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Run Selected Steps
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F1115] p-3 space-y-2">
                            <label className="flex items-center gap-2 font-medium text-neutral-900 dark:text-white cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pipeRedactEnabled}
                                onChange={(e) => setPipeRedactEnabled(e.target.checked)}
                              />
                              1. Find &amp; Black Out
                            </label>
                            <input
                              type="text"
                              value={pipeRedactQuery}
                              onChange={(e) => setPipeRedactQuery(e.target.value)}
                              placeholder="Word or pattern..."
                              className="w-full rounded-lg bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-xs"
                            />
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-500 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pipeRedactRegex}
                                onChange={(e) => setPipeRedactRegex(e.target.checked)}
                              />
                              Use Regex
                            </label>
                          </div>
                          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F1115] p-3 space-y-2">
                            <label className="flex items-center gap-2 font-medium text-neutral-900 dark:text-white cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pipeWatermarkEnabled}
                                onChange={(e) => setPipeWatermarkEnabled(e.target.checked)}
                              />
                              2. Watermark
                            </label>
                            <input
                              type="text"
                              value={pipeWatermarkText}
                              onChange={(e) => setPipeWatermarkText(e.target.value)}
                              placeholder="CONFIDENTIAL"
                              className="w-full rounded-lg bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-xs"
                            />
                            <label className="flex items-center gap-2 font-medium text-neutral-900 dark:text-white cursor-pointer pt-1">
                              <input
                                type="checkbox"
                                checked={pipeBatesEnabled}
                                onChange={(e) => setPipeBatesEnabled(e.target.checked)}
                              />
                              3. Page Number Prefix
                            </label>
                            <input
                              type="text"
                              value={pipeBatesPrefix}
                              onChange={(e) => setPipeBatesPrefix(e.target.value)}
                              placeholder="DOC-"
                              className="w-full rounded-lg bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F1115] p-3 space-y-2">
                            <label className="flex items-center gap-2 font-medium text-neutral-900 dark:text-white cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pipeOcrEnabled}
                                onChange={(e) => setPipeOcrEnabled(e.target.checked)}
                              />
                              4. Make Searchable (OCR)
                            </label>
                            <label className="flex items-center gap-2 font-medium text-neutral-900 dark:text-white cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pipeCompressEnabled}
                                onChange={(e) => setPipeCompressEnabled(e.target.checked)}
                              />
                              5. Shrink File Size
                            </label>
                            <label className="flex items-center gap-2 font-medium text-neutral-900 dark:text-white cursor-pointer pt-1">
                              <input
                                type="checkbox"
                                checked={pipeProtectEnabled}
                                onChange={(e) => setPipeProtectEnabled(e.target.checked)}
                              />
                              6. Lock with Password
                            </label>
                            <input
                              type="password"
                              value={pipeProtectPassword}
                              onChange={(e) => setPipeProtectPassword(e.target.value)}
                              placeholder="Optional open password"
                              className="w-full rounded-lg bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </main>
        ) : (
          /* Workspace Kanban / Document Board */
          <main className="flex-1 overflow-y-auto p-6 bg-neutral-50/40 dark:bg-[#0F1115] transition-colors">
            <div className="max-w-7xl mx-auto space-y-6">
              {/* Drag-and-drop Upload Banner */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleUploadFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="border border-dashed border-neutral-300 dark:border-neutral-700 hover:border-neutral-900 dark:hover:border-white rounded-2xl p-6 flex flex-col lg:flex-row items-center justify-between gap-4 cursor-pointer bg-white dark:bg-[#14161B] hover:bg-neutral-50/80 dark:hover:bg-[#181B22] transition"
              >
                <div className="flex items-center gap-4">
                  <div className="w-11 h-11 rounded-xl bg-[#F5F4EC] dark:bg-[#1E2028] border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shrink-0">
                    <UploadCloud className="w-5 h-5 text-neutral-800 dark:text-neutral-200" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                      Drop any PDF, Office doc, Markdown, or image here
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Edit text, draw &amp; drag signatures, split or merge pages, run OCR, and password-protect PDFs in one place.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {documents.length === 0 && (
                    <button
                      type="button"
                      disabled={engine.busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCreateSamplePdf();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-500/25 transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Try Sample PDF
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      officeInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Office → PDF
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConvertOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    Text / HTML → PDF
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      imagesToPdfInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition"
                  >
                    <FileImage className="w-3.5 h-3.5" />
                    Images → PDF
                  </button>
                  <span className="px-3.5 py-1.5 rounded-xl bg-[#1C1D20] dark:bg-white text-xs font-medium text-white dark:text-neutral-950">
                    Choose File
                  </span>
                </div>
              </div>

              {/* 3-Column Document Board */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {columns.map((col) => (
                  <div key={col.title} className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-white">
                        {col.title}
                      </h2>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#16181D] text-xs font-medium text-neutral-700 dark:text-neutral-300 tabular-nums">
                        {col.docs.length}
                        <ArrowUpDown className="w-3 h-3 text-neutral-400" />
                      </span>
                    </div>

                    {col.docs.length === 0 ? (
                      <div className="rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 bg-white/60 dark:bg-[#14161B]/60 p-6 text-center text-xs text-neutral-400 dark:text-neutral-500">
                        No documents in {col.title.toLowerCase()}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {col.docs.map((doc) => {
                          const isSelected = activeDoc?.id === doc.id;
                          return (
                            <div
                              key={doc.id}
                              onClick={() => openDocument(doc)}
                              className={`group rounded-2xl p-4 border transition cursor-pointer ${
                                isSelected
                                  ? 'bg-[#1C1D20] dark:bg-[#222631] text-white border-[#1C1D20] dark:border-neutral-500 shadow-md'
                                  : 'bg-white dark:bg-[#16181D] text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-600'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText
                                    className={`w-4 h-4 shrink-0 ${
                                      isSelected
                                        ? 'text-neutral-300'
                                        : 'text-neutral-400 dark:text-neutral-500'
                                    }`}
                                  />
                                  <span className="text-sm font-semibold truncate">
                                    {doc.filename}
                                  </span>
                                  {doc.encrypted && (
                                    <Lock
                                      className="w-3.5 h-3.5 text-amber-500 shrink-0"
                                      aria-label="Password protected"
                                    />
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActiveDoc(doc);
                                      setCurrentPage(1);
                                      setSelectedPages([]);
                                      setOrganizerDraft(
                                        doc.pages.map((p) => ({
                                          pageNumber: p.pageNumber,
                                          rotateDelta: 0,
                                        }))
                                      );
                                      setSection('organizer');
                                    }}
                                    title="Organize & split pages"
                                    className={`p-1 rounded-md opacity-0 group-hover:opacity-100 transition ${
                                      isSelected
                                        ? 'hover:bg-white/10 text-neutral-300 opacity-80'
                                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500'
                                    }`}
                                  >
                                    <Scissors className="w-3.5 h-3.5" />
                                  </button>
                                  <a
                                    href={`/api/documents/${doc.id}/file?v=${doc.version}&workspace=${encodeURIComponent(workspaceUser || 'default')}`}
                                    download={doc.filename}
                                    onClick={(e) => e.stopPropagation()}
                                    title="Download PDF"
                                    className={`p-1 rounded-md opacity-0 group-hover:opacity-100 transition ${
                                      isSelected
                                        ? 'hover:bg-white/10 text-neutral-300 opacity-80'
                                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500'
                                    }`}
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDeleteDoc(doc.id);
                                    }}
                                    title="Delete document"
                                    className={`p-1 rounded-md opacity-60 group-hover:opacity-100 transition ${
                                      isSelected
                                        ? 'hover:bg-white/10 text-neutral-300'
                                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-rose-500'
                                    }`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <p
                                className={`text-xs mt-1.5 ${
                                  isSelected
                                    ? 'text-neutral-300'
                                    : 'text-neutral-500 dark:text-neutral-400'
                                }`}
                              >
                                {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'} •{' '}
                                {doc.pages[0]
                                  ? `${Math.round(doc.pages[0].widthPt)}×${Math.round(
                                      doc.pages[0].heightPt
                                    )}pt`
                                  : 'PDF'}
                              </p>

                              <div className="mt-4 flex items-center justify-between text-[11px]">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border tabular-nums ${
                                    isSelected
                                      ? 'border-neutral-700 bg-neutral-800 text-neutral-200'
                                      : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0F1115] text-neutral-600 dark:text-neutral-300'
                                  }`}
                                >
                                  {(doc.sizeBytes / 1024).toFixed(1)} KB
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono text-neutral-400">
                                  v{doc.version}
                                  <ExternalLink className="w-3 h-3 opacity-60" />
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </main>
        )}
      </div>

      {/* Non-intrusive floating success toast */}
      {notice && !engine.error && (
        <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 px-4 py-2.5 rounded-2xl shadow-xl border border-neutral-800 dark:border-neutral-200 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-60 hover:opacity-100 ml-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Signature Modal */}
      {signatureModalOpen && (
        <SignatureModal
          onClose={() => setSignatureModalOpen(false)}
          onConfirm={(dataUrl, aspectRatio) => {
            setSignatureModalOpen(false);
            setPendingStamp({ dataUrl, aspectRatio, label: 'signature' });
            setTool('sign');
            setNotice(`Click anywhere on page ${currentPage} to place your signature`);
          }}
        />
      )}

      {/* Extract / Split Pages Modal */}
      {splitModalOpen && activeDoc && (
        <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scissors className="w-4 h-4 text-neutral-900 dark:text-white" />
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Extract Pages to New PDF
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSplitModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Choose which pages from <span className="font-medium text-neutral-800 dark:text-neutral-200">{activeDoc.filename}</span> (1–{activeDoc.pageCount}) to extract:
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSplitModalRange(`${currentPage}`)}
                className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-neutral-200"
              >
                Current page ({currentPage})
              </button>
              {activeDoc.pageCount > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setSplitModalRange(`1-${Math.ceil(activeDoc.pageCount / 2)}`)}
                    className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-neutral-200"
                  >
                    First half (1–{Math.ceil(activeDoc.pageCount / 2)})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSplitModalRange(`${Math.ceil(activeDoc.pageCount / 2) + 1}-${activeDoc.pageCount}`)
                    }
                    className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[11px] font-medium text-neutral-700 dark:text-neutral-200"
                  >
                    Second half ({Math.ceil(activeDoc.pageCount / 2) + 1}–{activeDoc.pageCount})
                  </button>
                </>
              )}
            </div>
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                Page numbers or ranges (e.g. 1-2, 4)
              </label>
              <input
                type="text"
                value={splitModalRange}
                onChange={(e) => setSplitModalRange(e.target.value)}
                placeholder={`1-${activeDoc.pageCount}`}
                className="w-full rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none focus:border-neutral-900 dark:focus:border-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSplitModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={engine.busy || !splitModalRange.trim()}
                onClick={() => void handleConfirmSplitModal()}
                className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
              >
                Extract PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Modal */}
      {mergeOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-neutral-900 dark:text-white" />
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Merge Documents
                </h3>
              </div>
              <button
                onClick={() => setMergeOpen(false)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Select at least 2 PDFs in the order you want them combined:
            </p>
            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {documents.map((d) => {
                const idx = mergeSelection.indexOf(d.id);
                const checked = idx !== -1;
                return (
                  <label
                    key={d.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setMergeSelection((prev) =>
                            checked ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                          )
                        }
                      />
                      <span className="truncate text-neutral-800 dark:text-neutral-200">
                        {d.filename}
                      </span>
                    </div>
                    {checked && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[#1C1D20] dark:bg-white text-white dark:text-neutral-950 font-mono text-[10px]">
                        #{idx + 1}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                Output filename
              </label>
              <input
                type="text"
                value={mergeFilename}
                onChange={(e) => setMergeFilename(e.target.value)}
                className="w-full rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none focus:border-neutral-900 dark:focus:border-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMergeOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={engine.busy || mergeSelection.length < 2}
                onClick={() => void handleMergeSubmit()}
                className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
              >
                Merge ({mergeSelection.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HTML / Markdown / Text → PDF Modal */}
      {convertOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  HTML, Markdown & Text → PDF
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConvertOpen(false)}
                className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                  Output filename
                </label>
                <input
                  type="text"
                  value={convertFilename}
                  onChange={(e) => setConvertFilename(e.target.value)}
                  placeholder="converted.pdf"
                  className="w-full rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none focus:border-neutral-900 dark:focus:border-white"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                  Source format
                </label>
                <select
                  value={convertFormat}
                  onChange={(e) =>
                    setConvertFormat(e.target.value as 'html' | 'markdown' | 'text')
                  }
                  className="w-full rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none focus:border-neutral-900 dark:focus:border-white"
                >
                  <option value="markdown">Markdown</option>
                  <option value="html">HTML</option>
                  <option value="text">Plain Text</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                Content
              </label>
              <textarea
                rows={8}
                value={convertContent}
                onChange={(e) => setConvertContent(e.target.value)}
                placeholder="Paste HTML, Markdown, or plain text..."
                className="w-full rounded-xl bg-neutral-50 dark:bg-[#0F1115] border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-mono text-neutral-900 dark:text-white outline-none focus:border-neutral-900 dark:focus:border-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConvertOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={engine.busy || !convertContent.trim()}
                onClick={() => void handleConvertToPdf()}
                className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950 disabled:opacity-40"
              >
                Generate PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preferences Modal */}
      {preferencesOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#16181D] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-neutral-900 dark:text-white" />
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Preferences
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreferencesOpen(false)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <label className="flex items-start justify-between gap-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0F1115] p-4 cursor-pointer">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-white">
                    Multi-Folder Workspaces
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                    Show a folder switcher in the sidebar to keep separate sets of PDFs (optional — most people only need one document list).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={workspacesEnabled}
                  onChange={handleToggleWorkspacesEnabled}
                  aria-label="Enable multi-folder workspaces"
                  className="mt-1 h-4 w-4 rounded accent-[#1C1D20] dark:accent-white shrink-0"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreferencesOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#1C1D20] dark:bg-white hover:opacity-90 text-xs font-medium text-white dark:text-neutral-950"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
