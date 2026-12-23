export interface PageInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
}

export interface DocumentInfo {
  id: string;
  filename: string;
  pageCount: number;
  sizeBytes: number;
  version: number;
  canUndo: boolean;
  pages: PageInfo[];
  encrypted?: boolean;
}

export interface TextRunDto {
  id: string;
  pageNumber: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName: string;
  fontSizePt: number;
  colorHex: string;
}

export interface TextEditOp {
  pageNumber: number;
  originalText: string;
  newText: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSizePt: number;
  colorHex: string;
}

export interface EditTextResponse {
  document: DocumentInfo;
  streamEdits: number;
  overlayFallbacks: number;
  warnings: string[];
}

export interface OcrResponse {
  document: DocumentInfo;
  pagesProcessed: number;
  wordsRecognized: number;
}

export interface FormFieldDto {
  name: string;
  fieldType: string;
  value: string | null;
  readOnly: boolean;
  options: string[];
}

export interface AnnotationItem {
  kind: 'highlight' | 'rect' | 'freehand';
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  colorHex: string;
  opacity: number;
  points?: number[][];
}

export interface RedactArea {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RedactResponse {
  document: DocumentInfo;
  redactedGlyphs: number;
  metadataStripped: boolean;
}

export interface OrganizePageItem {
  pageNumber: number;
  rotateDelta: number;
}

export interface SearchRedactResponse {
  document: DocumentInfo;
  matchesFound: number;
  pagesAffected: number;
  redactedGlyphs: number;
  metadataStripped: boolean;
}

export interface JobInfo {
  id: string;
  documentId: string;
  jobType: string;
  status: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  message: string | null;
  createdAt: string | null;
  completedAt: string | null;
}

export interface ImageObjectDto {
  pageNumber: number;
  resourceName: string;
  widthPx: number;
  heightPx: number;
  previewDataUrl: string;
}

export interface ExtractedTextResponse {
  format: string;
  content: string;
}

export interface DigitalSignatureInfo {
  fieldName: string;
  signerName: string;
  reason: string;
  location: string;
  signDate: string;
  integrityVerified: boolean;
  selfSigned: boolean;
}

export interface DiffLineDto {
  type: 'ADDED' | 'REMOVED' | 'UNCHANGED';
  text: string;
}

export interface PageDiffDto {
  pageNumber: number;
  changedPercent: number;
  lines: DiffLineDto[];
  diffPreviewDataUrl: string;
}

export interface DocumentDiffResponse {
  leftVersion: number;
  rightVersion: number;
  totalPages: number;
  pages: PageDiffDto[];
}

export interface PipelineStepRequest {
  type: 'search-redact' | 'watermark' | 'bates' | 'ocr' | 'compress' | 'protect';
  text?: string;
  query?: string;
  regex?: boolean;
  language?: string;
  prefix?: string;
  userPassword?: string;
}

export interface PipelineResponse {
  document: DocumentInfo;
  executedSteps: string[];
}

export type EditorTool =
  | 'view'
  | 'edit-text'
  | 'add-text'
  | 'highlight'
  | 'redact'
  | 'crop'
  | 'sign'
  | 'add-image';
