# PDF Studio

Self-hosted PDF editor built with **Quarkus + SAMBox (Apache-2.0)** and **React + TypeScript + Vite + Tailwind v4 + PDF.js (MIT)**.

## Architecture

- **`pdf-engine/`** — Quarkus 4 REST API backed by `org.sejda:sambox:3.0.43` (Apache-2.0), Tesseract OCR, PostgreSQL (Panache ORM), SeaweedFS Filer (Apache-2.0 blob store), and Redis caching:
  - Multi-user workspace isolation via `X-Workspace-User` header (`GET/POST /api/documents`, `GET /api/jobs`)
  - Upload, inspect, versioned undo, download (`POST /api/documents`, `GET /api/documents/{id}/file`, `POST /api/documents/{id}/undo`)
  - Extract positioned text runs (`GET /api/documents/{id}/pages/{page}/text-runs`)
  - In-place content-stream text editing with overlay fallback & overflow warnings (`POST /api/documents/{id}/edit-text`)
  - Insert text, highlight, draw, and stamp signatures/watermarks/Bates numbers (`add-text`, `annotate`, `sign`, `watermark`, `bates`)
  - True glyph-stripping redaction & multi-page regex/literal search-and-redact (`POST /api/documents/{id}/redact`, `POST /api/documents/{id}/search-redact`)
  - Split, Merge, Organize pages, Images → PDF, and HTML/Markdown/Text → PDF (`split`, `merge`, `organize`, `from-images`, `convert-to-pdf`)
  - Synchronous & async background OCR (`POST /api/documents/{id}/ocr`, `POST /api/documents/{id}/jobs/ocr`) and Compression (`compress`, `jobs/compress`) tracked via `GET /api/jobs/{jobId}`
  - AcroForm inspection, fill & flatten (`GET /api/documents/{id}/forms`, `POST /api/documents/{id}/forms/fill`) and Page-to-Image ZIP export (`GET /api/documents/{id}/export-images`)
- **`frontend/`** — React + Vite + Tailwind v4 + PDF.js canvas viewer with dark mode, collapsible sidebar, inline text-run overlay editor, draw/highlight/redact/search-and-redact toolbar, page organizer, HTML/Markdown → PDF creator, and async background job progress polling.
- **`docker-compose.yml`** — Full 5-container stack (`pdf-engine`, `frontend`, `postgres`, `redis`, `seaweedfs`).
- **`helm/pdf-studio/`** — Kubernetes Helm v3 chart for `pdf-engine`, `frontend`, PVC, Services, and Ingress.

## Local Development

### 1. Start Infrastructure (optional for local dev; H2 used in tests)
```bash
docker compose up -d postgres redis seaweedfs
```

### 2. Start the PDF Engine (Quarkus)
```bash
cd pdf-engine
./mvnw quarkus:dev
```
Runs on `http://localhost:8080` (Swagger UI at `/q/swagger-ui`, health at `/q/health`).

### 3. Start the Frontend (Vite)
```bash
cd frontend
npm run dev
```
Runs on `http://localhost:5173` and proxies `/api/*` to `http://localhost:8080`.

### 4. Run Tests & Production Builds
```bash
cd pdf-engine && ./mvnw test
cd frontend && npm run lint && npm run build
```

## Docker Compose (Full Stack)
```bash
docker compose up -d --build
```
Frontend will be available at `http://localhost:3000` and the API at `http://localhost:8085` (override with `PDF_ENGINE_PORT`). Persistence uses PostgreSQL (`pdfstudio`), Redis, and SeaweedFS Filer (`http://seaweedfs:8888`).

## Kubernetes (Helm)
```bash
helm upgrade --install pdf-studio ./helm/pdf-studio
```
See [helm/pdf-studio/values.yaml](helm/pdf-studio/values.yaml) to configure PostgreSQL, Redis, SeaweedFS, persistent volumes, and Ingress.
