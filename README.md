# PDF Forge

[![CI Verification](https://github.com/mr-mister007/pdf-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/mr-mister007/pdf-forge/actions/workflows/ci.yml)

**Self-hosted, privacy-first PDF workspace and editor** built with **Quarkus + SAMBox (Apache-2.0)**, **React + TypeScript + Vite + Tailwind v4 + PDF.js (MIT)**, **PostgreSQL**, **Redis**, and **SeaweedFS**.

Zero external cloud uploads — edit text in place, redact sensitive tokens, fill AcroForms, run Tesseract 5 OCR, organize pages, and convert HTML/Markdown/images to PDF on your own infrastructure.

---

## Screenshots

### PDF Editor & Inline Text Editing (Dark Mode)
![PDF Editor Dark Mode](docs/screenshots/editor-dark.png)

### Tools & Convert Suite (Light Mode)
![Tools and Convert Light Mode](docs/screenshots/tools-light.png)

### HTML, Markdown & Text → PDF Creator
![Workspace and Text to PDF Modal](docs/screenshots/workspace-convert-dark.png)

---

## Key Features

- **In-Place Text Editing & Unicode Fonts:** Extracts positioned text runs (`PDFTextStripper`), rewrites PDF content streams via SAMBox with automatic overlay fallback and overflow warnings, and embeds Liberation/DejaVu Unicode TTF subset fonts (`PDType0Font`).
- **True Glyph-Stripping Redaction:** Supports both interactive box redaction and **Search-and-Redact** (literal or regex across all pages) with optional metadata/XMP stripping.
- **PDF Security (AES-256) & Cryptographic Signing (PKCS#12):** Password-protect PDFs with user/owner passwords and granular permission flags (or unlock encrypted PDFs), embed detached CMS/PKCS#7 X.509 digital signatures (`BouncyCastle` + `PDFBox`), and verify signature integrity.
- **Embedded Image Inspector & Swap:** Inspect raster `PDImageXObject` assets inside any PDF with live thumbnails and swap images in-place while keeping layout bounds intact.
- **Annotations & Signing:** Add text boxes, highlights, freehand ink strokes, signature stamps, image overlays, watermarks, Bates/page numbering, and page cropping.
- **Page Operations, Office & Document Conversions:** Split page ranges, merge multiple documents, reorder/rotate/delete pages, convert **Office files** (`.docx`, `.xlsx`, `.pptx`, `.odt`, `.rtf`, `.csv` via **Gotenberg / LibreOffice**), PNG/JPEG batches, HTML/Markdown/plain text → PDF, extract UTF-8 text or Markdown (`PDF → Text / MD`), and export pages as PNG/JPEG ZIP archives.
- **Version Diff & Batch Automation Pipelines:** Compare any two versions or PDFs with LCS line deltas and highlighted visual pixel diff overlays, and chain multi-step pipelines (`Search-Redact → Watermark → Bates → OCR → Compress → Protect`) into one atomic version.
- **AcroForm Inspection & Filling:** Inspect interactive form fields, fill text/checkbox/choice values, and optionally flatten forms.
- **Async OCR & Compression:** Run Tesseract 5 searchable OCR (with 240 DPI contrast-normalized grayscale preprocessing) and image/stream Flate compression synchronously or via background worker jobs tracked with live polling (`GET /api/jobs/{jobId}`).
- **Multi-User Persistence & Observability:** Stores document metadata, version history (with undo), and async jobs in **PostgreSQL**, caches hot state in **Redis**, stores PDF blobs in **SeaweedFS**, isolates workspaces (`X-Workspace-User`), and exposes Prometheus metrics at `/q/metrics`.
- **Modern Workspace UI:** Dark & Light themes, collapsible sidebar rail, PDF.js canvas viewer with thumbnail strip, zoom/rotation controls, and Vite chunk splitting (`pdfjs`, `icons`).

---

## Architecture

| Component | Stack | Role |
| :--- | :--- | :--- |
| **Backend Engine** (`pdf-engine/`) | Quarkus 4, Java 25, SAMBox `3.0.43`, Tesseract 5 | REST API, PDF parsing/rewriting, OCR, async job execution |
| **Frontend UI** (`frontend/`) | React 19, TypeScript, Vite 8, Tailwind v4, PDF.js | Canvas PDF viewer, inline text/redaction overlay, workspace UI |
| **Metadata Store** (`postgres`) | PostgreSQL 17 | Panache JPA entities (`pdf_documents`, `pdf_versions`, `async_jobs`) |
| **Blob Storage** (`seaweedfs`) | SeaweedFS Filer / S3 | Apache-2.0 distributed object storage for versioned PDF blobs |
| **Cache** (`redis`) | Redis 7 | Job status and document metadata caching |
| **Deployment** (`helm/pdf-studio/`) | Docker Compose & Kubernetes Helm v3 | 5-container local compose stack & production Helm chart |

---

## Quick Start (Docker Compose)

Start the entire 5-container stack (`frontend`, `pdf-engine`, `postgres`, `redis`, `seaweedfs`):

```bash
docker compose up -d --build
```

- **Web UI:** `http://localhost:3000`
- **API & Swagger UI:** `http://localhost:8085/q/swagger-ui` (override port with `PDF_ENGINE_PORT`)
- **Health Check:** `http://localhost:8085/q/health`
- **SeaweedFS Filer:** `http://localhost:8888`

Environment variables wired in [docker-compose.yml](docker-compose.yml):
- `POSTGRES_JDBC_URL` (`jdbc:postgresql://postgres:5432/pdfstudio`)
- `POSTGRES_USER` / `POSTGRES_PASSWORD`
- `REDIS_URL` (`redis://redis:6379`)
- `PDFSTUDIO_BLOB_MODE` (`seaweed` in Compose, `local` default for dev/tests)
- `SEAWEED_FILER_URL` (`http://seaweedfs:8888`)

---

## Local Development

### 1. Start Backing Services (optional — tests use H2 in-memory DB)
```bash
docker compose up -d postgres redis seaweedfs
```

### 2. Run the Backend (`pdf-engine`)
```bash
cd pdf-engine
./mvnw quarkus:dev
```
Runs on `http://localhost:8080`.

### 3. Run the Frontend (`frontend`)
```bash
cd frontend
npm ci
npm run dev
```
Runs on `http://localhost:5173` and proxies `/api/*` to `http://localhost:8080`.

---

## Verification & CI Pipeline

Every push and pull request to `main` is verified by [`.github/workflows/ci.yml`](.github/workflows/ci.yml):
1. **Backend:** Installs Tesseract OCR and runs `./mvnw test -B` + `./mvnw package -DskipTests -B`.
2. **Frontend:** Runs `oxlint` (`npm run lint`) and `tsc -b && vite build` (`npm run build`).
3. **Containers & Helm:** Validates `docker compose config -q`, runs `helm lint` and `helm template` on [`helm/pdf-studio`](helm/pdf-studio), and executes `docker compose build`.

Run the same checks locally:

```bash
cd pdf-engine && ./mvnw test
cd frontend && npm run lint && npm run build
docker compose config -q
```

---

## Kubernetes Deployment (Helm)

```bash
helm upgrade --install pdf-forge ./helm/pdf-studio
```

Configure database credentials, Redis/SeaweedFS endpoints, persistent volumes, and Ingress in [`helm/pdf-studio/values.yaml`](helm/pdf-studio/values.yaml).

---

## API Overview

| Endpoint | Description |
| :--- | :--- |
| `GET / POST /api/documents` | List or upload PDFs (scoped by `X-Workspace-User`) |
| `GET / DELETE /api/documents/{id}` | Inspect metadata or delete a document |
| `GET /api/documents/{id}/file` | Download current or versioned PDF binary |
| `POST /api/documents/{id}/undo` | Revert document to previous version |
| `GET /api/documents/{id}/pages/{page}/text-runs` | Extract positioned text runs for inline editing |
| `POST /api/documents/{id}/edit-text` | In-place content-stream text replacement |
| `POST /api/documents/{id}/add-text` | Insert new text onto a page |
| `POST /api/documents/{id}/annotate` | Apply highlight and freehand ink annotations |
| `POST /api/documents/{id}/sign` | Stamp signature or PNG/JPEG image overlay |
| `POST /api/documents/{id}/redact` | True glyph-stripping box redaction |
| `POST /api/documents/{id}/search-redact` | Multi-page literal/regex search-and-redact |
| `POST /api/documents/{id}/split` & `/merge` & `/organize` | Split, merge, reorder, rotate, or delete pages |
| `POST /api/documents/from-images` | Combine PNG/JPEG images into a PDF |
| `POST /api/documents/convert-to-pdf` | Convert HTML, Markdown, or plain text to A4 PDF |
| `POST /api/documents/{id}/ocr` & `/compress` | Run Tesseract OCR or stream/image compression |
| `POST /api/documents/{id}/jobs/ocr` & `/jobs/compress` | Enqueue async background OCR / compression jobs |
| `GET /api/jobs` & `/api/jobs/{jobId}` | List or poll async job status (`PENDING`, `RUNNING`, `SUCCEEDED`, `FAILED`) |
| `GET / POST /api/documents/{id}/forms` & `/forms/fill` | Inspect and fill/flatten AcroForm fields |
| `POST /api/documents/{id}/protect` & `/unlock` | Encrypt PDF with AES-256 permissions or unlock with password |
| `POST /api/documents/{id}/certify` & `GET /signatures` | Embed PKCS#12 cryptographic CMS signature and verify integrity |
| `POST /api/documents/from-office` | Convert DOCX/XLSX/PPTX/ODT/RTF/CSV/HTML/MD/TXT to PDF via Gotenberg |
| `GET /api/documents/{id}/diff` | Line-level text diff + visual pixel-highlight diff across versions or PDFs |
| `POST /api/documents/{id}/pipeline` | Chain Search-Redact, Watermark, Bates, OCR, Compress, and Protect in one run |
| `GET /api/documents/{id}/images` & `POST /replace-image` | Inspect embedded raster images and swap in-place |
| `GET /api/documents/{id}/extract-text` | Extract plain text or Markdown headings/paragraphs (`?format=text\|markdown`) |
| `GET /api/documents/{id}/export-images` | Export all pages as PNG/JPEG ZIP |
| `GET /q/metrics` & `GET /q/health` | Prometheus metrics & Quarkus health checks |

## License

- Engine, Helm chart, and Docker orchestration: **Apache-2.0** ([`LICENSE`](LICENSE))
- Frontend web workspace: **MIT** ([`frontend/LICENSE`](frontend/LICENSE))
