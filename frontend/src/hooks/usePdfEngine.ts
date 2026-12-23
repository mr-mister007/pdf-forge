import { useCallback, useMemo, useState } from 'react';
import type {
  AnnotationItem,
  DigitalSignatureInfo,
  DocumentDiffResponse,
  DocumentInfo,
  EditTextResponse,
  ExtractedTextResponse,
  FormFieldDto,
  ImageObjectDto,
  JobInfo,
  OcrResponse,
  OrganizePageItem,
  PipelineResponse,
  PipelineStepRequest,
  RedactArea,
  RedactResponse,
  SearchRedactResponse,
  TextEditOp,
  TextRunDto,
} from '../types/pdf';

const API_BASE = '/api/documents';
const WORKSPACE_STORAGE_KEY = 'pdfstudio-workspace';

export function getActiveWorkspace(): string {
  try {
    return (localStorage.getItem(WORKSPACE_STORAGE_KEY) || 'default').trim() || 'default';
  } catch {
    return 'default';
  }
}

export function setActiveWorkspace(workspace: string): string {
  const clean = workspace.trim() || 'default';
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, clean);
  } catch {
    // Ignore storage errors
  }
  return clean;
}

function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('X-Workspace-User', getActiveWorkspace());
  return fetch(input, { ...init, headers });
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.text();
    let msg = `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(body);
      if (parsed?.error) msg = parsed.error;
    } catch {
      if (body) msg = body;
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function usePdfEngine() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unexpected error';
      setError(msg);
      throw e;
    } finally {
      setBusy(false);
    }
  }, []);

  const listDocuments = useCallback(
    () => run(async () => parseJson<DocumentInfo[]>(await apiFetch(API_BASE))),
    [run]
  );

  const uploadPdf = useCallback(
    (file: File) =>
      run(async () => {
        const form = new FormData();
        form.append('file', file);
        return parseJson<DocumentInfo>(
          await apiFetch(API_BASE, { method: 'POST', body: form })
        );
      }),
    [run]
  );

  const fetchPdfBytes = useCallback(async (id: string, version: number): Promise<ArrayBuffer> => {
    const res = await apiFetch(`${API_BASE}/${id}/file?v=${version}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch PDF (${res.status})`);
    }
    return res.arrayBuffer();
  }, []);

  const getTextRuns = useCallback(
    (id: string, pageNumber: number) =>
      run(async () =>
        parseJson<TextRunDto[]>(await apiFetch(`${API_BASE}/${id}/pages/${pageNumber}/text-runs`))
      ),
    [run]
  );

  const getFormFields = useCallback(
    (id: string) =>
      run(async () => parseJson<FormFieldDto[]>(await apiFetch(`${API_BASE}/${id}/forms`))),
    [run]
  );

  const fillForm = useCallback(
    (id: string, values: Record<string, string>, flatten: boolean) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/forms/fill`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ values, flatten }),
          })
        )
      ),
    [run]
  );

  const addText = useCallback(
    (
      id: string,
      payload: {
        pageNumber: number;
        text: string;
        x: number;
        y: number;
        fontSize: number;
        colorHex: string;
        fontFamily: string;
      }
    ) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/add-text`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const editText = useCallback(
    (id: string, edits: TextEditOp[]) =>
      run(async () =>
        parseJson<EditTextResponse>(
          await apiFetch(`${API_BASE}/${id}/edit-text`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ edits }),
          })
        )
      ),
    [run]
  );

  const addImage = useCallback(
    (
      id: string,
      payload: {
        pageNumber: number;
        dataUrl: string;
        x: number;
        y: number;
        width: number;
        height: number;
      }
    ) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/add-image`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const annotate = useCallback(
    (id: string, annotations: AnnotationItem[]) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/annotate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ annotations }),
          })
        )
      ),
    [run]
  );

  const redact = useCallback(
    (id: string, areas: RedactArea[], stripMetadata: boolean) =>
      run(async () =>
        parseJson<RedactResponse>(
          await apiFetch(`${API_BASE}/${id}/redact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ areas, stripMetadata }),
          })
        )
      ),
    [run]
  );

  const splitPdf = useCallback(
    (id: string, payload: { ranges?: string; pages?: number[] }) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/split`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const mergePdfs = useCallback(
    (documentIds: string[], filename = 'merged.pdf') =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/merge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ documentIds, filename }),
          })
        )
      ),
    [run]
  );

  const compressPdf = useCallback(
    (id: string) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/compress`, { method: 'POST' })
        )
      ),
    [run]
  );

  const runOcr = useCallback(
    (id: string, language = 'eng', pages?: number[]) =>
      run(async () =>
        parseJson<OcrResponse>(
          await apiFetch(`${API_BASE}/${id}/ocr`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ language, pages: pages ?? null }),
          })
        )
      ),
    [run]
  );

  const undo = useCallback(
    (id: string) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/undo`, { method: 'POST' })
        )
      ),
    [run]
  );

  const deleteDocument = useCallback(
    (id: string) =>
      run(async () => {
        const res = await apiFetch(`${API_BASE}/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error(`Failed to delete document (${res.status})`);
      }),
    [run]
  );

  const organizePages = useCallback(
    (id: string, pages: OrganizePageItem[]) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/organize`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pages }),
          })
        )
      ),
    [run]
  );

  const watermarkPdf = useCallback(
    (
      id: string,
      payload: {
        text: string;
        opacity: number;
        fontSize: number;
        rotationDeg: number;
        colorHex: string;
        pages?: number[];
      }
    ) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/watermark`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const batesPdf = useCallback(
    (
      id: string,
      payload: {
        prefix: string;
        startNumber: number;
        digits: number;
        position: string;
        fontSize: number;
        colorHex: string;
        pages?: number[];
      }
    ) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/bates`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const cropPdf = useCallback(
    (
      id: string,
      payload: {
        pageNumber: number;
        applyToAll: boolean;
        x: number;
        y: number;
        width: number;
        height: number;
      }
    ) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/crop`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const imagesToPdf = useCallback(
    (filename: string, images: string[]) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/from-images`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename, images }),
          })
        )
      ),
    [run]
  );

  const searchRedact = useCallback(
    (
      id: string,
      payload: {
        query: string;
        regex: boolean;
        caseSensitive: boolean;
        stripMetadata: boolean;
      }
    ) =>
      run(async () =>
        parseJson<SearchRedactResponse>(
          await apiFetch(`${API_BASE}/${id}/search-redact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const convertToPdf = useCallback(
    (filename: string, content: string, format: 'html' | 'markdown' | 'text') =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/convert-to-pdf`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename, content, format }),
          })
        )
      ),
    [run]
  );

  const enqueueOcrJob = useCallback(
    (id: string, language = 'eng') =>
      run(async () =>
        parseJson<JobInfo>(
          await apiFetch(`${API_BASE}/${id}/jobs/ocr`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ language }),
          })
        )
      ),
    [run]
  );

  const enqueueCompressJob = useCallback(
    (id: string) =>
      run(async () =>
        parseJson<JobInfo>(await apiFetch(`${API_BASE}/${id}/jobs/compress`, { method: 'POST' }))
      ),
    [run]
  );

  const getJob = useCallback(async (jobId: string): Promise<JobInfo> => {
    return parseJson<JobInfo>(await apiFetch(`/api/jobs/${jobId}`));
  }, []);

  const protectPdf = useCallback(
    (
      id: string,
      payload: {
        userPassword: string;
        ownerPassword: string;
        allowPrint: boolean;
        allowCopy: boolean;
        allowModify: boolean;
      }
    ) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/protect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const unlockPdf = useCallback(
    (id: string, password: string) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/unlock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password }),
          })
        )
      ),
    [run]
  );

  const listEmbeddedImages = useCallback(
    (id: string) =>
      run(async () => parseJson<ImageObjectDto[]>(await apiFetch(`${API_BASE}/${id}/images`))),
    [run]
  );

  const replaceEmbeddedImage = useCallback(
    (id: string, pageNumber: number, resourceName: string, dataUrl: string) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/replace-image`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pageNumber, resourceName, dataUrl }),
          })
        )
      ),
    [run]
  );

  const extractText = useCallback(
    (id: string, format: 'text' | 'markdown' = 'text') =>
      run(async () =>
        parseJson<ExtractedTextResponse>(
          await apiFetch(`${API_BASE}/${id}/extract-text?format=${encodeURIComponent(format)}`)
        )
      ),
    [run]
  );

  const uploadOfficeFile = useCallback(
    (file: File) =>
      run(async () => {
        const form = new FormData();
        form.append('file', file);
        return parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/from-office`, { method: 'POST', body: form })
        );
      }),
    [run]
  );

  const certifyPdf = useCallback(
    (
      id: string,
      payload: {
        p12Base64?: string;
        password?: string;
        signerName?: string;
        reason?: string;
        location?: string;
      }
    ) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await apiFetch(`${API_BASE}/${id}/certify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        )
      ),
    [run]
  );

  const getSignatures = useCallback(
    (id: string) =>
      run(async () =>
        parseJson<DigitalSignatureInfo[]>(await apiFetch(`${API_BASE}/${id}/signatures`))
      ),
    [run]
  );

  const diffDocument = useCallback(
    (id: string, compareVersion?: number, otherId?: string) =>
      run(async () => {
        const params = new URLSearchParams();
        if (compareVersion) params.set('compareVersion', String(compareVersion));
        if (otherId) params.set('otherId', otherId);
        return parseJson<DocumentDiffResponse>(
          await apiFetch(`${API_BASE}/${id}/diff?${params.toString()}`)
        );
      }),
    [run]
  );

  const runPipeline = useCallback(
    (id: string, steps: PipelineStepRequest[]) =>
      run(async () =>
        parseJson<PipelineResponse>(
          await apiFetch(`${API_BASE}/${id}/pipeline`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ steps }),
          })
        )
      ),
    [run]
  );

  const clearError = useCallback(() => setError(null), []);

  return useMemo(
    () => ({
      busy,
      error,
      clearError,
      listDocuments,
      uploadPdf,
      fetchPdfBytes,
      getTextRuns,
      getFormFields,
      fillForm,
      addText,
      editText,
      addImage,
      annotate,
      redact,
      splitPdf,
      mergePdfs,
      compressPdf,
      runOcr,
      undo,
      deleteDocument,
      organizePages,
      watermarkPdf,
      batesPdf,
      cropPdf,
      imagesToPdf,
      searchRedact,
      convertToPdf,
      enqueueOcrJob,
      enqueueCompressJob,
      getJob,
      protectPdf,
      unlockPdf,
      listEmbeddedImages,
      replaceEmbeddedImage,
      extractText,
      uploadOfficeFile,
      certifyPdf,
      getSignatures,
      diffDocument,
      runPipeline,
    }),
    [
      busy,
      error,
      clearError,
      listDocuments,
      uploadPdf,
      fetchPdfBytes,
      getTextRuns,
      getFormFields,
      fillForm,
      addText,
      editText,
      addImage,
      annotate,
      redact,
      splitPdf,
      mergePdfs,
      compressPdf,
      runOcr,
      undo,
      deleteDocument,
      organizePages,
      watermarkPdf,
      batesPdf,
      cropPdf,
      imagesToPdf,
      searchRedact,
      convertToPdf,
      enqueueOcrJob,
      enqueueCompressJob,
      getJob,
      protectPdf,
      unlockPdf,
      listEmbeddedImages,
      replaceEmbeddedImage,
      extractText,
      uploadOfficeFile,
      certifyPdf,
      getSignatures,
      diffDocument,
      runPipeline,
    ]
  );
}
