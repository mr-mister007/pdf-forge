package io.github.pdfstudio.model;

import java.util.List;
import java.util.Map;

public final class PdfDtos {

    private PdfDtos() {}

    public record PageInfo(
            int pageNumber,
            float widthPt,
            float heightPt,
            int rotation
    ) {}

    public record DocumentInfo(
            String id,
            String filename,
            int pageCount,
            long sizeBytes,
            int version,
            boolean canUndo,
            List<PageInfo> pages,
            boolean encrypted
    ) {
        public DocumentInfo(
                String id,
                String filename,
                int pageCount,
                long sizeBytes,
                int version,
                boolean canUndo,
                List<PageInfo> pages
        ) {
            this(id, filename, pageCount, sizeBytes, version, canUndo, pages, false);
        }
    }

    public record TextRunDto(
            String id,
            int pageNumber,
            String text,
            float x,
            float y,
            float width,
            float height,
            String fontName,
            float fontSizePt,
            String colorHex
    ) {}

    public record AddTextRequest(
            int pageNumber,
            String text,
            float x,
            float y,
            float fontSize,
            String colorHex,
            String fontFamily
    ) {}

    public record TextEditOp(
            int pageNumber,
            String originalText,
            String newText,
            float x,
            float y,
            float width,
            float height,
            float fontSizePt,
            String colorHex
    ) {}

    public record EditTextRequest(List<TextEditOp> edits) {}

    public record EditTextResponse(
            DocumentInfo document,
            int streamEdits,
            int overlayFallbacks,
            List<String> warnings
    ) {}

    public record SplitRequest(
            String ranges,
            List<Integer> pages
    ) {}

    public record MergeRequest(
            List<String> documentIds,
            String filename
    ) {}

    public record OcrRequest(
            String language,
            List<Integer> pages
    ) {}

    public record OcrResponse(
            DocumentInfo document,
            int pagesProcessed,
            int wordsRecognized
    ) {}

    public record FormFieldDto(
            String name,
            String fieldType,
            String value,
            boolean readOnly,
            List<String> options
    ) {}

    public record FillFormRequest(
            Map<String, String> values,
            boolean flatten
    ) {}

    public record ImageStampRequest(
            int pageNumber,
            String dataUrl,
            float x,
            float y,
            float width,
            float height
    ) {}

    public record AnnotationItem(
            String kind,
            int pageNumber,
            float x,
            float y,
            float width,
            float height,
            String colorHex,
            float opacity,
            List<List<Float>> points
    ) {}

    public record AnnotateRequest(List<AnnotationItem> annotations) {}

    public record RedactArea(
            int pageNumber,
            float x,
            float y,
            float width,
            float height
    ) {}

    public record RedactRequest(
            List<RedactArea> areas,
            boolean stripMetadata
    ) {}

    public record RedactResponse(
            DocumentInfo document,
            int redactedGlyphs,
            boolean metadataStripped
    ) {}

    public record OrganizePageItem(
            int pageNumber,
            int rotateDelta
    ) {}

    public record OrganizeRequest(List<OrganizePageItem> pages) {}

    public record WatermarkRequest(
            String text,
            float opacity,
            float fontSize,
            float rotationDeg,
            String colorHex,
            List<Integer> pages
    ) {}

    public record BatesRequest(
            String prefix,
            int startNumber,
            int digits,
            String position,
            float fontSize,
            String colorHex,
            List<Integer> pages
    ) {}

    public record CropRequest(
            int pageNumber,
            boolean applyToAll,
            float x,
            float y,
            float width,
            float height
    ) {}

    public record ImagesToPdfRequest(
            String filename,
            List<String> images
    ) {}

    public record SearchRedactRequest(
            String query,
            boolean regex,
            boolean caseSensitive,
            boolean stripMetadata
    ) {}

    public record SearchRedactResponse(
            DocumentInfo document,
            int matchesFound,
            int pagesAffected,
            int redactedGlyphs,
            boolean metadataStripped
    ) {}

    public record ConvertToPdfRequest(
            String filename,
            String content,
            String format
    ) {}

    public record JobInfo(
            String id,
            String documentId,
            String jobType,
            String status,
            String message,
            String createdAt,
            String completedAt
    ) {}

    public record ProtectPdfRequest(
            String userPassword,
            String ownerPassword,
            boolean allowPrint,
            boolean allowCopy,
            boolean allowModify
    ) {}

    public record UnlockPdfRequest(
            String password
    ) {}

    public record ImageObjectDto(
            int pageNumber,
            String resourceName,
            int widthPx,
            int heightPx,
            String previewDataUrl
    ) {}

    public record ReplaceImageRequest(
            int pageNumber,
            String resourceName,
            String dataUrl
    ) {}

    public record ExtractedTextResponse(
            String format,
            String content
    ) {}

    public record CertifyPdfRequest(
            String p12Base64,
            String password,
            String signerName,
            String reason,
            String location
    ) {}

    public record DigitalSignatureInfo(
            String fieldName,
            String signerName,
            String reason,
            String location,
            String signDate,
            boolean integrityVerified,
            boolean selfSigned
    ) {}

    public record DiffLineDto(
            String type,
            String text
    ) {}

    public record PageDiffDto(
            int pageNumber,
            double changedPercent,
            List<DiffLineDto> lines,
            String diffPreviewDataUrl
    ) {}

    public record DocumentDiffResponse(
            int leftVersion,
            int rightVersion,
            int totalPages,
            List<PageDiffDto> pages
    ) {}

    public record PipelineStepRequest(
            String type,
            String text,
            String query,
            Boolean regex,
            String language,
            String prefix,
            String userPassword
    ) {}

    public record PipelineRequest(
            List<PipelineStepRequest> steps
    ) {}

    public record PipelineResponse(
            DocumentInfo document,
            List<String> executedSteps
    ) {}
}
