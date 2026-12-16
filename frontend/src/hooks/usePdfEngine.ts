import { useCallback, useMemo, useState } from 'react';
import type {
  AnnotationItem,
  DocumentInfo,
  EditTextResponse,
  FormFieldDto,
  JobInfo,
  OcrResponse,
  OrganizePageItem,
  RedactArea,
  RedactResponse,
  SearchRedactResponse,
  TextEditOp,
  TextRunDto,
} from '../types/pdf';

const API_BASE = '/api/documents';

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
    () => run(async () => parseJson<DocumentInfo[]>(await fetch(API_BASE))),
    [run]
  );

  const uploadPdf = useCallback(
    (file: File) =>
      run(async () => {
        const form = new FormData();
        form.append('file', file);
        return parseJson<DocumentInfo>(
          await fetch(API_BASE, { method: 'POST', body: form })
        );
      }),
    [run]
  );

  const fetchPdfBytes = useCallback(async (id: string, version: number): Promise<ArrayBuffer> => {
    const res = await fetch(`${API_BASE}/${id}/file?v=${version}`, {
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
        parseJson<TextRunDto[]>(await fetch(`${API_BASE}/${id}/pages/${pageNumber}/text-runs`))
      ),
    [run]
  );

  const getFormFields = useCallback(
    (id: string) =>
      run(async () => parseJson<FormFieldDto[]>(await fetch(`${API_BASE}/${id}/forms`))),
    [run]
  );

  const fillForm = useCallback(
    (id: string, values: Record<string, string>, flatten: boolean) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await fetch(`${API_BASE}/${id}/forms/fill`, {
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
          await fetch(`${API_BASE}/${id}/add-text`, {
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
          await fetch(`${API_BASE}/${id}/edit-text`, {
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
          await fetch(`${API_BASE}/${id}/add-image`, {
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
          await fetch(`${API_BASE}/${id}/annotate`, {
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
          await fetch(`${API_BASE}/${id}/redact`, {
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
          await fetch(`${API_BASE}/${id}/split`, {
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
          await fetch(`${API_BASE}/merge`, {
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
          await fetch(`${API_BASE}/${id}/compress`, { method: 'POST' })
        )
      ),
    [run]
  );

  const runOcr = useCallback(
    (id: string, language = 'eng', pages?: number[]) =>
      run(async () =>
        parseJson<OcrResponse>(
          await fetch(`${API_BASE}/${id}/ocr`, {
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
          await fetch(`${API_BASE}/${id}/undo`, { method: 'POST' })
        )
      ),
    [run]
  );

  const deleteDocument = useCallback(
    (id: string) =>
      run(async () => {
        const res = await fetch(`${API_BASE}/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error(`Failed to delete document (${res.status})`);
      }),
    [run]
  );

  const organizePages = useCallback(
    (id: string, pages: OrganizePageItem[]) =>
      run(async () =>
        parseJson<DocumentInfo>(
          await fetch(`${API_BASE}/${id}/organize`, {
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
          await fetch(`${API_BASE}/${id}/watermark`, {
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
          await fetch(`${API_BASE}/${id}/bates`, {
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
          await fetch(`${API_BASE}/${id}/crop`, {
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
          await fetch(`${API_BASE}/from-images`, {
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
          await fetch(`${API_BASE}/${id}/search-redact`, {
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
          await fetch(`${API_BASE}/convert-to-pdf`, {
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
          await fetch(`${API_BASE}/${id}/jobs/ocr`, {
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
        parseJson<JobInfo>(await fetch(`${API_BASE}/${id}/jobs/compress`, { method: 'POST' }))
      ),
    [run]
  );

  const getJob = useCallback(async (jobId: string): Promise<JobInfo> => {
    return parseJson<JobInfo>(await fetch(`/api/jobs/${jobId}`));
  }, []);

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
    ]
  );
}
