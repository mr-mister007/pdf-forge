package io.github.pdfstudio.service;

import io.github.pdfstudio.model.PdfDtos.AddTextRequest;
import io.github.pdfstudio.model.PdfDtos.AnnotationItem;
import io.github.pdfstudio.model.PdfDtos.BatesRequest;
import io.github.pdfstudio.model.PdfDtos.ConvertToPdfRequest;
import io.github.pdfstudio.model.PdfDtos.CropRequest;
import io.github.pdfstudio.model.PdfDtos.ImageStampRequest;
import io.github.pdfstudio.model.PdfDtos.OrganizePageItem;
import io.github.pdfstudio.model.PdfDtos.ProtectPdfRequest;
import io.github.pdfstudio.model.PdfDtos.RedactArea;
import io.github.pdfstudio.model.PdfDtos.ReplaceImageRequest;
import io.github.pdfstudio.model.PdfDtos.SearchRedactRequest;
import io.github.pdfstudio.model.PdfDtos.TextEditOp;
import io.github.pdfstudio.model.PdfDtos.UnlockPdfRequest;
import io.github.pdfstudio.model.PdfDtos.WatermarkRequest;
import jakarta.enterprise.context.ApplicationScoped;
import org.sejda.io.CountingWritableByteChannel;
import org.sejda.io.SeekableSources;
import org.sejda.sambox.contentstream.operator.Operator;
import org.sejda.sambox.cos.COSArray;
import org.sejda.sambox.cos.COSBase;
import org.sejda.sambox.cos.COSDictionary;
import org.sejda.sambox.cos.COSFloat;
import org.sejda.sambox.cos.COSName;
import org.sejda.sambox.cos.COSNumber;
import org.sejda.sambox.cos.COSString;
import org.sejda.sambox.encryption.StandardSecurity;
import org.sejda.sambox.encryption.StandardSecurityEncryption;
import org.sejda.sambox.input.ContentStreamParser;
import org.sejda.sambox.input.PDFParser;
import org.sejda.sambox.output.ContentStreamWriter;
import org.sejda.sambox.output.WriteOption;
import org.sejda.sambox.pdmodel.PDDocument;
import org.sejda.sambox.pdmodel.PDDocumentInformation;
import org.sejda.sambox.pdmodel.PDPage;
import org.sejda.sambox.pdmodel.PDPageContentStream;
import org.sejda.sambox.pdmodel.PDPageContentStream.AppendMode;
import org.sejda.sambox.pdmodel.PDResources;
import org.sejda.sambox.pdmodel.common.PDRectangle;
import org.sejda.sambox.pdmodel.common.PDStream;
import org.sejda.sambox.pdmodel.encryption.AccessPermission;
import org.sejda.sambox.pdmodel.encryption.InvalidPasswordException;
import org.sejda.sambox.pdmodel.font.PDFont;
import org.sejda.sambox.pdmodel.font.PDType0Font;
import org.sejda.sambox.pdmodel.font.PDType1Font;
import org.sejda.sambox.pdmodel.graphics.PDXObject;
import org.sejda.sambox.pdmodel.graphics.form.PDFormXObject;
import org.sejda.sambox.pdmodel.graphics.image.JPEGFactory;
import org.sejda.sambox.pdmodel.graphics.image.LosslessFactory;
import org.sejda.sambox.pdmodel.graphics.image.PDImageXObject;
import org.sejda.sambox.pdmodel.graphics.state.PDExtendedGraphicsState;
import org.sejda.sambox.pdmodel.interactive.form.PDAcroForm;
import org.sejda.sambox.pdmodel.interactive.form.PDField;
import org.sejda.sambox.rendering.ImageType;
import org.sejda.sambox.rendering.PDFRenderer;
import org.sejda.sambox.text.PDFTextStripper;
import org.sejda.sambox.text.TextPosition;
import org.sejda.sambox.util.Matrix;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@ApplicationScoped
public class PdfManipulationService {

    public record EditOutcome(int streamEdits, int overlayFallbacks, List<String> warnings) {}
    public record RedactOutcome(int redactedGlyphs, boolean metadataStripped) {}
    public record SearchRedactOutcome(int matchesFound, int pagesAffected, int redactedGlyphs, boolean metadataStripped) {}

    /**
     * Parses a page-range string like "1-3, 5, 7-8" into ordered 1-based page numbers.
     */
    public List<Integer> parsePageRanges(String ranges, int totalPages) {
        if (ranges == null || ranges.isBlank()) {
            throw new IllegalArgumentException("Page ranges cannot be empty");
        }
        Set<Integer> selected = new LinkedHashSet<>();
        for (String part : ranges.split(",")) {
            String trimmed = part.trim();
            if (trimmed.isEmpty()) continue;
            if (trimmed.contains("-")) {
                String[] bounds = trimmed.split("-", 2);
                int start = Integer.parseInt(bounds[0].trim());
                int end = Integer.parseInt(bounds[1].trim());
                if (start < 1 || end > totalPages || start > end) {
                    throw new IllegalArgumentException("Invalid range: " + trimmed + " (total pages: " + totalPages + ")");
                }
                for (int p = start; p <= end; p++) {
                    selected.add(p);
                }
            } else {
                int p = Integer.parseInt(trimmed);
                if (p < 1 || p > totalPages) {
                    throw new IllegalArgumentException("Page out of range: " + p + " (total pages: " + totalPages + ")");
                }
                selected.add(p);
            }
        }
        if (selected.isEmpty()) {
            throw new IllegalArgumentException("No valid pages selected");
        }
        return new ArrayList<>(selected);
    }

    public void split(Path sourcePdf, String ranges, List<Integer> explicitPages, Path destPdf) throws IOException {
        try (PDDocument src = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf));
             PDDocument out = new PDDocument()) {
            int total = src.getNumberOfPages();
            List<Integer> pages = (explicitPages != null && !explicitPages.isEmpty())
                    ? explicitPages
                    : parsePageRanges(ranges, total);

            for (int pageNum : pages) {
                if (pageNum < 1 || pageNum > total) {
                    throw new IllegalArgumentException("Page out of range: " + pageNum);
                }
                out.addPage(clonePage(src.getPage(pageNum - 1)));
            }
            out.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    public void merge(List<Path> sourcePdfs, Path destPdf) throws IOException {
        if (sourcePdfs == null || sourcePdfs.size() < 2) {
            throw new IllegalArgumentException("At least 2 PDFs are required to merge");
        }
        List<PDDocument> opened = new ArrayList<>();
        try (PDDocument out = new PDDocument()) {
            for (Path path : sourcePdfs) {
                PDDocument src = PDFParser.parse(SeekableSources.seekableSourceFrom(path));
                opened.add(src);
                for (PDPage page : src.getPages()) {
                    out.addPage(clonePage(page));
                }
            }
            out.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        } finally {
            for (PDDocument doc : opened) {
                try {
                    doc.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    public void addText(Path sourcePdf, AddTextRequest req, Path destPdf) throws IOException {
        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            int idx = req.pageNumber() - 1;
            if (idx < 0 || idx >= doc.getNumberOfPages()) {
                throw new IllegalArgumentException("Page out of range: " + req.pageNumber());
            }
            PDPage page = doc.getPage(idx);
            PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
            float fontSize = req.fontSize() > 0 ? req.fontSize() : 14f;
            PDFont font = loadMatchedUnicodeFont(doc, req.fontFamily(), new HashMap<>());
            Color color = parseColor(req.colorHex());
            String safe = filterRenderableText(font, req.text());

            float pdfX = box.getLowerLeftX() + req.x();
            float pdfY = box.getUpperRightY() - req.y() - fontSize * 0.85f;

            try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                cs.beginText();
                cs.setFont(font, fontSize);
                cs.setNonStrokingColor(color);
                cs.newLineAtOffset(pdfX, pdfY);
                cs.showText(safe);
                cs.endText();
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Stamps a PNG/JPEG image or signature (base64 data URL) at top-left PDF coordinates.
     */
    public void addImage(Path sourcePdf, ImageStampRequest req, Path destPdf) throws IOException {
        if (req == null || req.dataUrl() == null || req.dataUrl().isBlank()) {
            throw new IllegalArgumentException("Image dataUrl is required");
        }
        byte[] imageBytes = decodeDataUrl(req.dataUrl());
        String ext = req.dataUrl().contains("image/jpeg") || req.dataUrl().contains("image/jpg")
                ? "signature.jpg"
                : "signature.png";

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            int idx = req.pageNumber() - 1;
            if (idx < 0 || idx >= doc.getNumberOfPages()) {
                throw new IllegalArgumentException("Page out of range: " + req.pageNumber());
            }
            PDPage page = doc.getPage(idx);
            PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();

            PDImageXObject pdImage;
            try {
                pdImage = PDImageXObject.createFromSeekableSource(
                        SeekableSources.inMemorySeekableSourceFrom(imageBytes), ext);
            } catch (Exception e) {
                BufferedImage bi = ImageIO.read(new ByteArrayInputStream(imageBytes));
                if (bi == null) {
                    throw new IllegalArgumentException("Unsupported or corrupt image data");
                }
                pdImage = LosslessFactory.createFromImage(bi);
            }

            float w = req.width() > 0 ? req.width() : 120f;
            float h = req.height() > 0 ? req.height() : 60f;
            float pdfX = box.getLowerLeftX() + req.x();
            float pdfY = box.getUpperRightY() - req.y() - h;

            try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                cs.drawImage(pdImage, pdfX, pdfY, w, h);
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Applies translucent highlights, rectangle outlines, or freehand strokes onto PDF pages.
     */
    public void annotate(Path sourcePdf, List<AnnotationItem> items, Path destPdf) throws IOException {
        if (items == null || items.isEmpty()) {
            throw new IllegalArgumentException("No annotations provided");
        }
        Map<Integer, List<AnnotationItem>> byPage = items.stream()
                .collect(Collectors.groupingBy(AnnotationItem::pageNumber));

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            for (var entry : byPage.entrySet()) {
                int idx = entry.getKey() - 1;
                if (idx < 0 || idx >= doc.getNumberOfPages()) {
                    throw new IllegalArgumentException("Page out of range: " + entry.getKey());
                }
                PDPage page = doc.getPage(idx);
                PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();

                try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                    for (AnnotationItem item : entry.getValue()) {
                        Color color = parseColor(item.colorHex());
                        String kind = item.kind() != null ? item.kind().toLowerCase() : "highlight";
                        if ("highlight".equals(kind)) {
                            float alpha = item.opacity() > 0 && item.opacity() <= 1f ? item.opacity() : 0.35f;
                            PDExtendedGraphicsState gs = new PDExtendedGraphicsState();
                            gs.setNonStrokingAlphaConstant(alpha);
                            cs.saveGraphicsState();
                            cs.setGraphicsStateParameters(gs);
                            cs.setNonStrokingColor(color);
                            float pdfX = box.getLowerLeftX() + item.x();
                            float pdfY = box.getUpperRightY() - item.y() - item.height();
                            cs.addRect(pdfX, pdfY, item.width(), item.height());
                            cs.fill();
                            cs.restoreGraphicsState();
                        } else if ("rect".equals(kind)) {
                            cs.setStrokingColor(color);
                            cs.setLineWidth(1.75f);
                            float pdfX = box.getLowerLeftX() + item.x();
                            float pdfY = box.getUpperRightY() - item.y() - item.height();
                            cs.addRect(pdfX, pdfY, item.width(), item.height());
                            cs.stroke();
                        } else if ("freehand".equals(kind) && item.points() != null && item.points().size() >= 2) {
                            cs.setStrokingColor(color);
                            cs.setLineWidth(2f);
                            List<Float> first = item.points().get(0);
                            cs.moveTo(box.getLowerLeftX() + first.get(0), box.getUpperRightY() - first.get(1));
                            for (int p = 1; p < item.points().size(); p++) {
                                List<Float> pt = item.points().get(p);
                                cs.lineTo(box.getLowerLeftX() + pt.get(0), box.getUpperRightY() - pt.get(1));
                            }
                            cs.stroke();
                        }
                    }
                }
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Performs true PDF redaction: strips intersecting glyphs from the page content stream
     * (replacing redacted glyphs inside Tj/TJ with blank spacing or empty strings), paints
     * opaque black bars over the redacted areas, and optionally strips document metadata.
     */
    public RedactOutcome redact(Path sourcePdf, List<RedactArea> areas, boolean stripMetadata, Path destPdf)
            throws IOException {
        if ((areas == null || areas.isEmpty()) && !stripMetadata) {
            throw new IllegalArgumentException("Provide redaction areas or enable stripMetadata");
        }
        int totalRedactedGlyphs = 0;

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            if (areas != null && !areas.isEmpty()) {
                Map<Integer, List<RedactArea>> byPage = areas.stream()
                        .collect(Collectors.groupingBy(RedactArea::pageNumber));

                for (var entry : byPage.entrySet()) {
                    int pageNum = entry.getKey();
                    int idx = pageNum - 1;
                    if (idx < 0 || idx >= doc.getNumberOfPages()) {
                        throw new IllegalArgumentException("Page out of range: " + pageNum);
                    }
                    PDPage page = doc.getPage(idx);
                    List<RedactArea> pageAreas = entry.getValue();

                    RedactionGlyphResult glyphScan = scanRedactedGlyphs(doc, pageNum, pageAreas);
                    totalRedactedGlyphs += glyphScan.redactedCount();

                    if (glyphScan.redactedCount() > 0 && page.hasContents()) {
                        stripRedactedTokens(page, glyphScan.perOperatorRedactions());
                    }

                    PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                    try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                        cs.setNonStrokingColor(Color.BLACK);
                        for (RedactArea area : pageAreas) {
                            float pdfX = box.getLowerLeftX() + area.x();
                            float pdfY = box.getUpperRightY() - area.y() - area.height();
                            cs.addRect(pdfX, pdfY, area.width(), area.height());
                            cs.fill();
                        }
                    }
                }
            }

            if (stripMetadata) {
                PDDocumentInformation info = doc.getDocumentInformation();
                if (info != null) {
                    info.setTitle(null);
                    info.setAuthor(null);
                    info.setSubject(null);
                    info.setKeywords(null);
                    info.setCreator(null);
                    info.setProducer(null);
                    info.setCreationDate(null);
                    info.setModificationDate(null);
                }
                doc.getDocumentCatalog().setMetadata(null);
            }

            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }

        return new RedactOutcome(totalRedactedGlyphs, stripMetadata);
    }

    /**
     * Performs in-place PDF content stream replacement (Tj/TJ). When a subsetted font
     * lacks glyphs for the replacement text, embeds a matched Unicode TrueType font
     * right inside the content stream (swapping Tf around the replaced Tj).
     */
    public EditOutcome editText(Path sourcePdf, List<TextEditOp> edits, Path destPdf) throws IOException {
        if (edits == null || edits.isEmpty()) {
            throw new IllegalArgumentException("No text edits provided");
        }
        int streamEdits = 0;
        int overlayFallbacks = 0;
        List<String> warnings = new ArrayList<>();

        Map<Integer, List<TextEditOp>> byPage = edits.stream()
                .collect(Collectors.groupingBy(TextEditOp::pageNumber));

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            Map<String, PDFont> fontCache = new HashMap<>();

            for (var entry : byPage.entrySet()) {
                int pageNum = entry.getKey();
                int pageIdx = pageNum - 1;
                if (pageIdx < 0 || pageIdx >= doc.getNumberOfPages()) {
                    throw new IllegalArgumentException("Page out of range: " + pageNum);
                }
                PDPage page = doc.getPage(pageIdx);
                List<TextEditOp> remaining = new ArrayList<>(entry.getValue());

                StreamRewriteResult rewrite = tryRewriteContentStream(doc, page, remaining, fontCache);
                streamEdits += rewrite.appliedCount();
                warnings.addAll(rewrite.warnings());

                if (!rewrite.unmatched().isEmpty()) {
                    applyOverlayFallback(doc, page, rewrite.unmatched(), warnings);
                    overlayFallbacks += rewrite.unmatched().size();
                }
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }

        return new EditOutcome(streamEdits, overlayFallbacks, warnings);
    }

    /**
     * Compresses the PDF by downsampling oversized embedded images to JPEG and
     * rewriting streams/cross-references with Flate & object stream compression.
     */
    public void compress(Path sourcePdf, Path destPdf) throws IOException {
        final int maxImageDim = 1200;
        final float jpegQuality = 0.72f;

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            for (PDPage page : doc.getPages()) {
                PDResources resources = page.getResources();
                if (resources == null) continue;
                for (COSName name : resources.getXObjectNames()) {
                    try {
                        PDXObject xobj = resources.getXObject(name);
                        if (!(xobj instanceof PDImageXObject img)) {
                            continue;
                        }
                        if (img.getCOSObject().containsKey(COSName.SMASK)
                                || img.getCOSObject().containsKey(COSName.MASK)) {
                            continue; // preserve alpha-masked images cleanly
                        }
                        int w = img.getWidth();
                        int h = img.getHeight();
                        if (w <= 64 || h <= 64) {
                            continue;
                        }
                        BufferedImage src = img.getImage();
                        if (src == null) continue;

                        int targetW = w;
                        int targetH = h;
                        if (w > maxImageDim || h > maxImageDim) {
                            float ratio = Math.min((float) maxImageDim / w, (float) maxImageDim / h);
                            targetW = Math.max(1, Math.round(w * ratio));
                            targetH = Math.max(1, Math.round(h * ratio));
                        }

                        BufferedImage rgb = new BufferedImage(targetW, targetH, BufferedImage.TYPE_INT_RGB);
                        Graphics2D g = rgb.createGraphics();
                        g.setColor(Color.WHITE);
                        g.fillRect(0, 0, targetW, targetH);
                        g.setRenderingHint(
                                RenderingHints.KEY_INTERPOLATION,
                                RenderingHints.VALUE_INTERPOLATION_BICUBIC
                        );
                        g.drawImage(src, 0, 0, targetW, targetH, null);
                        g.dispose();

                        PDImageXObject recompressed = JPEGFactory.createFromImage(rgb, jpegQuality);
                        if (recompressed.getCOSObject().getFilteredLength() < img.getCOSObject().getFilteredLength()) {
                            resources.put(name, recompressed);
                        }
                    } catch (Exception ignored) {
                        // Skip images with unusual color spaces safely
                    }
                }
            }
            doc.writeTo(
                    destPdf.toFile(),
                    WriteOption.XREF_STREAM,
                    WriteOption.OBJECT_STREAMS,
                    WriteOption.COMPRESS_STREAMS
            );
        }
    }

    public void fillForm(Path sourcePdf, Map<String, String> values, boolean flatten, Path destPdf) throws IOException {
        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            PDAcroForm acroForm = doc.getDocumentCatalog().getAcroForm();
            if (acroForm == null) {
                throw new IllegalArgumentException("Document contains no AcroForm fields");
            }
            if (values != null) {
                for (var entry : values.entrySet()) {
                    PDField field = acroForm.getField(entry.getKey());
                    if (field != null && !field.isReadonly()) {
                        field.setValue(entry.getValue());
                    }
                }
            }
            if (flatten) {
                acroForm.flatten();
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Reorders, rotates, and deletes pages according to the supplied page list.
     */
    public void organize(Path sourcePdf, List<OrganizePageItem> items, Path destPdf) throws IOException {
        if (items == null || items.isEmpty()) {
            throw new IllegalArgumentException("At least 1 page must remain in the document");
        }
        try (PDDocument src = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf));
             PDDocument out = new PDDocument()) {
            int total = src.getNumberOfPages();
            for (OrganizePageItem item : items) {
                if (item.pageNumber() < 1 || item.pageNumber() > total) {
                    throw new IllegalArgumentException("Page out of range: " + item.pageNumber());
                }
                PDPage cloned = clonePage(src.getPage(item.pageNumber() - 1));
                int nextRot = ((cloned.getRotation() + item.rotateDelta()) % 360 + 360) % 360;
                cloned.setRotation(nextRot);
                out.addPage(cloned);
            }
            out.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Stamps a translucent rotated text watermark across selected (or all) pages.
     */
    public void watermark(Path sourcePdf, WatermarkRequest req, Path destPdf) throws IOException {
        if (req == null || req.text() == null || req.text().isBlank()) {
            throw new IllegalArgumentException("Watermark text is required");
        }
        String text = sanitizeSingleByte(req.text().trim());
        float alpha = (req.opacity() > 0 && req.opacity() <= 1f) ? req.opacity() : 0.22f;
        float fontSize = req.fontSize() > 0 ? req.fontSize() : 48f;
        float angleRad = (float) Math.toRadians(req.rotationDeg() != 0 ? req.rotationDeg() : 45f);
        Color color = parseColor(req.colorHex() != null ? req.colorHex() : "#64748b");
        PDType1Font font = PDType1Font.HELVETICA_BOLD();

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            int total = doc.getNumberOfPages();
            for (int i = 0; i < total; i++) {
                int pageNum = i + 1;
                if (req.pages() != null && !req.pages().isEmpty() && !req.pages().contains(pageNum)) {
                    continue;
                }
                PDPage page = doc.getPage(i);
                PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                float textWidth = (font.getStringWidth(text) / 1000f) * fontSize;
                float cx = box.getLowerLeftX() + box.getWidth() / 2f;
                float cy = box.getLowerLeftY() + box.getHeight() / 2f;

                // Shift start point so rotated text is centered at (cx, cy)
                float dx = -textWidth / 2f;
                float dy = -fontSize / 3f;
                float startX = (float) (cx + dx * Math.cos(angleRad) - dy * Math.sin(angleRad));
                float startY = (float) (cy + dx * Math.sin(angleRad) + dy * Math.cos(angleRad));

                PDExtendedGraphicsState gs = new PDExtendedGraphicsState();
                gs.setNonStrokingAlphaConstant(alpha);

                try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                    cs.saveGraphicsState();
                    cs.setGraphicsStateParameters(gs);
                    cs.beginText();
                    cs.setFont(font, fontSize);
                    cs.setNonStrokingColor(color);
                    cs.setTextMatrix(Matrix.getRotateInstance(angleRad, startX, startY));
                    cs.showText(text);
                    cs.endText();
                    cs.restoreGraphicsState();
                }
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Stamps sequential Bates numbers or page counters into page margins.
     */
    public void batesNumber(Path sourcePdf, BatesRequest req, Path destPdf) throws IOException {
        String prefix = req.prefix() != null ? sanitizeSingleByte(req.prefix()) : "";
        int start = Math.max(0, req.startNumber());
        int digits = Math.max(1, Math.min(10, req.digits() > 0 ? req.digits() : 4));
        float fontSize = req.fontSize() > 0 ? req.fontSize() : 10f;
        String pos = req.position() != null ? req.position().toLowerCase() : "bottom-right";
        Color color = parseColor(req.colorHex() != null ? req.colorHex() : "#334155");
        PDType1Font font = PDType1Font.HELVETICA();

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            int total = doc.getNumberOfPages();
            int seq = start;

            for (int i = 0; i < total; i++) {
                int pageNum = i + 1;
                if (req.pages() != null && !req.pages().isEmpty() && !req.pages().contains(pageNum)) {
                    continue;
                }
                PDPage page = doc.getPage(i);
                PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                int rot = ((page.getRotation() % 360) + 360) % 360;
                float dispW = (rot == 90 || rot == 270) ? box.getHeight() : box.getWidth();
                float dispH = (rot == 90 || rot == 270) ? box.getWidth() : box.getHeight();

                String formattedNum = String.format("%0" + digits + "d", seq++);
                String label = prefix.isEmpty() ? ("Page " + pageNum + " of " + total) : (prefix + formattedNum);
                float textWidth = (font.getStringWidth(label) / 1000f) * fontSize;
                float margin = 28f;

                float dispX;
                if (pos.endsWith("left")) {
                    dispX = margin;
                } else if (pos.endsWith("center")) {
                    dispX = (dispW - textWidth) / 2f;
                } else {
                    dispX = dispW - margin - textWidth;
                }

                float dispY = pos.startsWith("top")
                        ? dispH - margin - fontSize
                        : margin;

                float tx;
                float ty;
                if (rot == 90) {
                    tx = box.getUpperRightX() - dispY;
                    ty = box.getLowerLeftY() + dispX;
                } else if (rot == 180) {
                    tx = box.getUpperRightX() - dispX;
                    ty = box.getUpperRightY() - dispY;
                } else if (rot == 270) {
                    tx = box.getLowerLeftX() + dispY;
                    ty = box.getUpperRightY() - dispX;
                } else {
                    tx = box.getLowerLeftX() + dispX;
                    ty = box.getLowerLeftY() + dispY;
                }

                try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                    cs.beginText();
                    cs.setFont(font, fontSize);
                    cs.setNonStrokingColor(color);
                    cs.setTextMatrix(Matrix.getRotateInstance(Math.toRadians(rot), tx, ty));
                    cs.showText(label);
                    cs.endText();
                }
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Crops one or all pages by updating CropBox from top-left display coordinates.
     */
    public void crop(Path sourcePdf, CropRequest req, Path destPdf) throws IOException {
        if (req.width() < 10f || req.height() < 10f) {
            throw new IllegalArgumentException("Crop selection is too small");
        }
        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            int total = doc.getNumberOfPages();
            if (!req.applyToAll() && (req.pageNumber() < 1 || req.pageNumber() > total)) {
                throw new IllegalArgumentException("Page out of range: " + req.pageNumber());
            }

            for (int i = 0; i < total; i++) {
                int pageNum = i + 1;
                if (!req.applyToAll() && pageNum != req.pageNumber()) {
                    continue;
                }
                PDPage page = doc.getPage(i);
                PDRectangle cur = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                int rot = ((page.getRotation() % 360) + 360) % 360;

                float llx;
                float lly;
                float w;
                float h;
                if (rot == 90) {
                    llx = cur.getLowerLeftX() + req.y();
                    lly = cur.getLowerLeftY() + req.x();
                    w = req.height();
                    h = req.width();
                } else if (rot == 180) {
                    llx = cur.getUpperRightX() - req.x() - req.width();
                    lly = cur.getLowerLeftY() + req.y();
                    w = req.width();
                    h = req.height();
                } else if (rot == 270) {
                    llx = cur.getUpperRightX() - req.y() - req.height();
                    lly = cur.getUpperRightY() - req.x() - req.width();
                    w = req.height();
                    h = req.width();
                } else {
                    llx = cur.getLowerLeftX() + req.x();
                    lly = cur.getUpperRightY() - req.y() - req.height();
                    w = req.width();
                    h = req.height();
                }

                float clampedLlx = Math.max(cur.getLowerLeftX(), Math.min(llx, cur.getUpperRightX() - 10f));
                float clampedLly = Math.max(cur.getLowerLeftY(), Math.min(lly, cur.getUpperRightY() - 10f));
                float clampedW = Math.min(w, cur.getUpperRightX() - clampedLlx);
                float clampedH = Math.min(h, cur.getUpperRightY() - clampedLly);
                page.setCropBox(new PDRectangle(clampedLlx, clampedLly, Math.max(10f, clampedW), Math.max(10f, clampedH)));
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Renders every PDF page to PNG or JPEG and returns a ZIP archive byte array.
     */
    public byte[] exportImagesZip(Path sourcePdf, String format, float dpi) throws IOException {
        String fmt = "jpg".equalsIgnoreCase(format) || "jpeg".equalsIgnoreCase(format) ? "jpg" : "png";
        float targetDpi = dpi >= 72f && dpi <= 300f ? dpi : 150f;

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf));
             ByteArrayOutputStream baos = new ByteArrayOutputStream();
             ZipOutputStream zos = new ZipOutputStream(baos)) {
            PDFRenderer renderer = new PDFRenderer(doc);
            int total = doc.getNumberOfPages();
            for (int i = 0; i < total; i++) {
                BufferedImage img = renderer.renderImageWithDPI(i, targetDpi, ImageType.RGB);
                ZipEntry entry = new ZipEntry(String.format("page-%03d.%s", i + 1, fmt));
                zos.putNextEntry(entry);
                ImageIO.write(img, "jpg".equals(fmt) ? "jpeg" : "png", zos);
                zos.closeEntry();
            }
            zos.finish();
            return baos.toByteArray();
        }
    }

    /**
     * Converts a list of base64 PNG/JPEG image data URLs into a multi-page PDF.
     */
    public void imagesToPdf(List<String> dataUrls, Path destPdf) throws IOException {
        if (dataUrls == null || dataUrls.isEmpty()) {
            throw new IllegalArgumentException("Provide at least 1 image");
        }
        try (PDDocument out = new PDDocument()) {
            for (String dataUrl : dataUrls) {
                byte[] bytes = decodeDataUrl(dataUrl);
                BufferedImage bi = ImageIO.read(new ByteArrayInputStream(bytes));
                if (bi == null) {
                    throw new IllegalArgumentException("Unsupported or corrupt image");
                }
                float widthPt = Math.min(842f, Math.max(200f, bi.getWidth() * 0.75f));
                float heightPt = widthPt * ((float) bi.getHeight() / Math.max(1, bi.getWidth()));

                PDPage page = new PDPage(new PDRectangle(widthPt, heightPt));
                out.addPage(page);

                PDImageXObject pdImg;
                try {
                    String ext = dataUrl.contains("image/jpeg") || dataUrl.contains("image/jpg") ? "img.jpg" : "img.png";
                    pdImg = PDImageXObject.createFromSeekableSource(
                            SeekableSources.inMemorySeekableSourceFrom(bytes), ext);
                } catch (Exception e) {
                    pdImg = LosslessFactory.createFromImage(bi);
                }

                try (PDPageContentStream cs = new PDPageContentStream(out, page)) {
                    cs.drawImage(pdImg, 0, 0, widthPt, heightPt);
                }
            }
            out.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Searches all pages for a literal string or regex and permanently redacts every match.
     */
    public SearchRedactOutcome searchAndRedact(Path sourcePdf, SearchRedactRequest req, Path destPdf) throws IOException {
        if (req == null || req.query() == null || req.query().isBlank()) {
            throw new IllegalArgumentException("Search query cannot be empty");
        }
        int flags = req.caseSensitive() ? 0 : Pattern.CASE_INSENSITIVE;
        Pattern pattern = req.regex()
                ? Pattern.compile(req.query(), flags)
                : Pattern.compile(Pattern.quote(req.query()), flags);

        List<RedactArea> areas = new ArrayList<>();
        Set<Integer> pagesHit = new LinkedHashSet<>();

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            int total = doc.getNumberOfPages();
            for (int pageNum = 1; pageNum <= total; pageNum++) {
                final int currentPageNum = pageNum;
                PDFTextStripper finder = new PDFTextStripper() {
                    @Override
                    protected void writeString(String text, List<TextPosition> positions) throws IOException {
                        if (text == null || positions == null || positions.isEmpty()) return;
                        StringBuilder lineText = new StringBuilder();
                        List<TextPosition> charPositions = new ArrayList<>();
                        for (TextPosition tp : positions) {
                            String u = tp.getUnicode();
                            if (u == null) continue;
                            for (int c = 0; c < u.length(); c++) {
                                lineText.append(u.charAt(c));
                                charPositions.add(tp);
                            }
                        }
                        Matcher m = pattern.matcher(lineText.toString());
                        while (m.find()) {
                            int start = m.start();
                            int end = m.end();
                            if (start >= end || end > charPositions.size()) continue;
                            float minX = Float.MAX_VALUE;
                            float maxRight = 0f;
                            float minTop = Float.MAX_VALUE;
                            float maxBottom = 0f;
                            for (int idx = start; idx < end; idx++) {
                                TextPosition tp = charPositions.get(idx);
                                float h = Math.max(tp.getHeightDir(), tp.getFontSizeInPt() * 0.85f);
                                float top = tp.getYDirAdj() - h;
                                float bottom = tp.getYDirAdj() + Math.max(2f, tp.getFontSizeInPt() * 0.2f);
                                minX = Math.min(minX, tp.getXDirAdj());
                                maxRight = Math.max(maxRight, tp.getXDirAdj() + tp.getWidthDirAdj());
                                minTop = Math.min(minTop, top);
                                maxBottom = Math.max(maxBottom, bottom);
                            }
                            if (minX < Float.MAX_VALUE) {
                                areas.add(new RedactArea(
                                        currentPageNum,
                                        Math.max(0f, minX - 1f),
                                        Math.max(0f, minTop - 1f),
                                        Math.max(4f, maxRight - minX + 2f),
                                        Math.max(6f, maxBottom - minTop + 2f)
                                ));
                                pagesHit.add(currentPageNum);
                            }
                        }
                    }
                };
                finder.setSortByPosition(true);
                finder.setStartPage(pageNum);
                finder.setEndPage(pageNum);
                finder.getText(doc);
            }
        }

        if (areas.isEmpty()) {
            throw new IllegalArgumentException("No matches found for: " + req.query());
        }
        RedactOutcome outcome = redact(sourcePdf, areas, req.stripMetadata(), destPdf);
        return new SearchRedactOutcome(areas.size(), pagesHit.size(), outcome.redactedGlyphs(), outcome.metadataStripped());
    }

    /**
     * Converts HTML, Markdown, or plain text content into a clean multi-page A4 PDF.
     */
    public void convertToPdf(ConvertToPdfRequest req, Path destPdf) throws IOException {
        if (req == null || req.content() == null || req.content().isBlank()) {
            throw new IllegalArgumentException("Content cannot be empty");
        }
        String fmt = req.format() != null ? req.format().toLowerCase() : "text";
        List<StyledLine> lines = "html".equals(fmt)
                ? parseHtmlToLines(req.content())
                : parseTextOrMarkdownToLines(req.content(), "markdown".equals(fmt));

        try (PDDocument doc = new PDDocument()) {
            Map<String, PDFont> fontCache = new HashMap<>();
            float pageW = PDRectangle.A4.getWidth();
            float pageH = PDRectangle.A4.getHeight();
            float margin = 52f;
            float maxLineW = pageW - margin * 2f;

            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            PDPageContentStream cs = new PDPageContentStream(doc, page);
            float y = pageH - margin;

            try {
                for (StyledLine sl : lines) {
                    String fontKey = sl.mono()
                            ? "Courier"
                            : sl.bold()
                            ? "Helvetica-Bold"
                            : "Helvetica";
                    PDFont font = loadMatchedUnicodeFont(doc, fontKey, fontCache);
                    float fontSize = sl.fontSize();
                    float leading = fontSize * 1.45f;

                    String clean = filterRenderableText(font, sl.text());
                    if (clean.isBlank()) {
                        y -= leading * 0.6f;
                        if (y < margin) {
                            cs.close();
                            page = new PDPage(PDRectangle.A4);
                            doc.addPage(page);
                            cs = new PDPageContentStream(doc, page);
                            y = pageH - margin;
                        }
                        continue;
                    }

                    for (String wrapped : wrapText(clean, font, fontSize, maxLineW)) {
                        if (y - leading < margin) {
                            cs.close();
                            page = new PDPage(PDRectangle.A4);
                            doc.addPage(page);
                            cs = new PDPageContentStream(doc, page);
                            y = pageH - margin;
                        }
                        cs.beginText();
                        cs.setFont(font, fontSize);
                        cs.setNonStrokingColor(Color.DARK_GRAY);
                        cs.newLineAtOffset(margin, y);
                        cs.showText(wrapped);
                        cs.endText();
                        y -= leading;
                    }
                    if (sl.bold()) {
                        y -= 4f;
                    }
                }
            } finally {
                cs.close();
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    /**
     * Encrypts a PDF with AES-256 standard security and permission flags.
     */
    public void protectPdf(Path sourcePdf, ProtectPdfRequest req, Path destPdf) throws IOException {
        if (req == null || ((req.userPassword() == null || req.userPassword().isEmpty())
                && (req.ownerPassword() == null || req.ownerPassword().isEmpty()))) {
            throw new IllegalArgumentException("Provide a user password or owner password");
        }
        String userPw = req.userPassword() != null ? req.userPassword() : "";
        String ownerPw = (req.ownerPassword() != null && !req.ownerPassword().isEmpty())
                ? req.ownerPassword()
                : userPw;

        AccessPermission perms = new AccessPermission();
        perms.setCanPrint(req.allowPrint());
        perms.setCanPrintFaithful(req.allowPrint());
        perms.setCanExtractContent(req.allowCopy());
        perms.setCanExtractForAccessibility(true);
        perms.setCanModify(req.allowModify());
        perms.setCanModifyAnnotations(req.allowModify());
        perms.setCanFillInForm(req.allowModify());
        perms.setCanAssembleDocument(req.allowModify());

        StandardSecurity security = new StandardSecurity(
                ownerPw,
                userPw,
                StandardSecurityEncryption.AES_256,
                perms,
                true
        );

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            doc.writeTo(destPdf.toFile(), security, WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        } catch (InvalidPasswordException e) {
            throw new IllegalArgumentException("Document is already password-protected; unlock it first.");
        }
    }

    /**
     * Removes password encryption from a PDF using the supplied user or owner password.
     */
    public void unlockPdf(Path sourcePdf, UnlockPdfRequest req, Path destPdf) throws IOException {
        String password = (req != null && req.password() != null) ? req.password() : "";
        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf), password)) {
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        } catch (InvalidPasswordException e) {
            throw new IllegalArgumentException("Incorrect PDF password");
        }
    }

    /**
     * Swaps an existing embedded PDImageXObject in a page's XObject resources while keeping layout bounds.
     */
    public void replaceImage(Path sourcePdf, ReplaceImageRequest req, Path destPdf) throws IOException {
        if (req == null || req.resourceName() == null || req.resourceName().isBlank()
                || req.dataUrl() == null || req.dataUrl().isBlank()) {
            throw new IllegalArgumentException("resourceName and dataUrl are required");
        }
        byte[] imageBytes = decodeDataUrl(req.dataUrl());
        String ext = req.dataUrl().contains("image/jpeg") || req.dataUrl().contains("image/jpg")
                ? "replacement.jpg"
                : "replacement.png";

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            int idx = req.pageNumber() - 1;
            if (idx < 0 || idx >= doc.getNumberOfPages()) {
                throw new IllegalArgumentException("Page out of range: " + req.pageNumber());
            }
            PDPage page = doc.getPage(idx);
            PDResources resources = page.getResources();
            COSName resKey = COSName.getPDFName(req.resourceName());
            if (resources == null || !(resources.getXObject(resKey) instanceof PDImageXObject)) {
                throw new IllegalArgumentException("Image resource not found on page " + req.pageNumber() + ": " + req.resourceName());
            }

            PDImageXObject replacement;
            try {
                replacement = PDImageXObject.createFromSeekableSource(
                        SeekableSources.inMemorySeekableSourceFrom(imageBytes), ext);
            } catch (Exception e) {
                BufferedImage bi = ImageIO.read(new ByteArrayInputStream(imageBytes));
                if (bi == null) {
                    throw new IllegalArgumentException("Unsupported or corrupt image data");
                }
                replacement = LosslessFactory.createFromImage(bi);
            }
            resources.put(resKey, replacement);
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }
    }

    private record StyledLine(String text, float fontSize, boolean bold, boolean mono) {}

    private static List<StyledLine> parseHtmlToLines(String html) {
        String normalized = html
                .replaceAll("(?is)<style[^>]*>.*?</style>", "")
                .replaceAll("(?is)<script[^>]*>.*?</script>", "")
                .replaceAll("(?i)<br\\s*/?>", "\n")
                .replaceAll("(?i)<h1[^>]*>", "\n#H1# ")
                .replaceAll("(?i)</h1>", "\n")
                .replaceAll("(?i)<h2[^>]*>", "\n#H2# ")
                .replaceAll("(?i)</h2>", "\n")
                .replaceAll("(?i)<h3[^>]*>", "\n#H3# ")
                .replaceAll("(?i)</h3>", "\n")
                .replaceAll("(?i)<li[^>]*>", "\n• ")
                .replaceAll("(?i)</(p|div|li|tr)>", "\n")
                .replaceAll("<[^>]+>", " ")
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&nbsp;", " ");

        List<StyledLine> out = new ArrayList<>();
        for (String raw : normalized.split("\n")) {
            String line = raw.trim().replaceAll("\\s+", " ");
            if (line.startsWith("#H1# ")) {
                out.add(new StyledLine(line.substring(5).trim(), 20f, true, false));
            } else if (line.startsWith("#H2# ")) {
                out.add(new StyledLine(line.substring(5).trim(), 16f, true, false));
            } else if (line.startsWith("#H3# ")) {
                out.add(new StyledLine(line.substring(5).trim(), 13f, true, false));
            } else {
                out.add(new StyledLine(line, 11f, false, false));
            }
        }
        return out;
    }

    private static List<StyledLine> parseTextOrMarkdownToLines(String content, boolean markdown) {
        List<StyledLine> out = new ArrayList<>();
        for (String raw : content.replace("\r\n", "\n").split("\n")) {
            if (markdown) {
                String trimmed = raw.trim();
                if (trimmed.startsWith("### ")) {
                    out.add(new StyledLine(trimmed.substring(4), 13f, true, false));
                } else if (trimmed.startsWith("## ")) {
                    out.add(new StyledLine(trimmed.substring(3), 16f, true, false));
                } else if (trimmed.startsWith("# ")) {
                    out.add(new StyledLine(trimmed.substring(2), 20f, true, false));
                } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                    out.add(new StyledLine("• " + trimmed.substring(2), 11f, false, false));
                } else {
                    out.add(new StyledLine(raw, 11f, false, false));
                }
            } else {
                out.add(new StyledLine(raw, 11f, false, false));
            }
        }
        return out;
    }

    private static List<String> wrapText(String text, PDFont font, float fontSize, float maxWidth) throws IOException {
        List<String> lines = new ArrayList<>();
        String[] words = text.split("\\s+");
        StringBuilder current = new StringBuilder();
        for (String word : words) {
            String candidate = current.isEmpty() ? word : current + " " + word;
            float w = (font.getStringWidth(candidate) / 1000f) * fontSize;
            if (w > maxWidth && !current.isEmpty()) {
                lines.add(current.toString());
                current = new StringBuilder(word);
            } else {
                current = new StringBuilder(candidate);
            }
        }
        if (!current.isEmpty()) {
            lines.add(current.toString());
        }
        return lines;
    }

    private record RedactionGlyphResult(Map<Integer, List<Boolean>> perOperatorRedactions, int redactedCount) {}

    private RedactionGlyphResult scanRedactedGlyphs(PDDocument doc, int pageNum, List<RedactArea> areas)
            throws IOException {
        Map<Integer, List<Boolean>> perOp = new HashMap<>();
        int[] totalRedacted = {0};

        PDFTextStripper scanner = new PDFTextStripper() {
            private int opSeq = -1;
            private int formDepth = 0;

            @Override
            public void showForm(PDFormXObject form) throws IOException {
                formDepth++;
                try {
                    super.showForm(form);
                } finally {
                    formDepth--;
                }
            }

            @Override
            protected void processOperator(Operator operator, List<COSBase> operands) throws IOException {
                String opName = operator.getName();
                if (formDepth == 0 && isTextShowOp(opName)) {
                    opSeq++;
                    perOp.putIfAbsent(opSeq, new ArrayList<>());
                }
                super.processOperator(operator, operands);
            }

            @Override
            protected void processTextPosition(TextPosition tp) {
                if (formDepth == 0 && opSeq >= 0) {
                    float x = tp.getXDirAdj();
                    float h = Math.max(tp.getHeightDir(), tp.getFontSizeInPt() * 0.8f);
                    float y = tp.getYDirAdj() - h;
                    float w = Math.max(tp.getWidthDirAdj(), 1f);
                    boolean hit = intersectsAny(x, y, w, h, areas);
                    perOp.computeIfAbsent(opSeq, k -> new ArrayList<>()).add(hit);
                    if (hit) {
                        totalRedacted[0]++;
                    }
                }
                super.processTextPosition(tp);
            }
        };
        scanner.setSortByPosition(false);
        scanner.setStartPage(pageNum);
        scanner.setEndPage(pageNum);
        scanner.getText(doc);

        return new RedactionGlyphResult(perOp, totalRedacted[0]);
    }

    private void stripRedactedTokens(PDPage page, Map<Integer, List<Boolean>> perOp) throws IOException {
        ContentStreamParser parser = new ContentStreamParser(page);
        List<Object> tokens = new ArrayList<>(parser.tokens());
        PDResources resources = page.getResources();

        PDFont currentFont = null;
        int opSeq = -1;
        boolean modified = false;

        for (int i = 0; i < tokens.size(); i++) {
            Object tok = tokens.get(i);
            if (!(tok instanceof Operator op)) continue;
            String name = op.getName();

            if ("Tf".equals(name) && i >= 2 && tokens.get(i - 2) instanceof COSName cosName && resources != null) {
                currentFont = resources.getFont(cosName);
            } else if (isTextShowOp(name) && i >= 1) {
                opSeq++;
                List<Boolean> flags = perOp.get(opSeq);
                if (flags == null || flags.stream().noneMatch(Boolean::booleanValue)) {
                    continue;
                }
                boolean allRedacted = flags.stream().allMatch(Boolean::booleanValue);
                Object operand = tokens.get(i - 1);

                if (allRedacted) {
                    tokens.set(i - 1, new COSString(new byte[0]));
                    if ("TJ".equals(name)) {
                        tokens.set(i, Operator.getOperator("Tj"));
                    }
                    modified = true;
                } else if (currentFont != null && ("Tj".equals(name) || "TJ".equals(name))) {
                    COSArray rebuilt = rebuildArrayWithoutRedactedGlyphs(currentFont, operand, flags);
                    tokens.set(i - 1, rebuilt);
                    tokens.set(i, Operator.getOperator("TJ"));
                    modified = true;
                }
            }
        }

        if (modified) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            try (CountingWritableByteChannel channel = CountingWritableByteChannel.from(baos)) {
                ContentStreamWriter writer = new ContentStreamWriter(channel);
                writer.writeTokens(tokens);
                writer.writer().flush();
            }
            PDStream newStream = new PDStream(new ByteArrayInputStream(baos.toByteArray()), COSName.FLATE_DECODE);
            page.setContents(newStream);
        }
    }

    private static COSArray rebuildArrayWithoutRedactedGlyphs(
            PDFont font,
            Object operand,
            List<Boolean> flags
    ) throws IOException {
        COSArray out = new COSArray();
        int glyphIdx = 0;

        List<? extends COSBase> items = operand instanceof COSArray arr
                ? arr.toList()
                : operand instanceof COSString cs
                ? List.of(cs)
                : List.of();

        for (COSBase item : items) {
            if (item instanceof COSNumber) {
                out.add(item);
            } else if (item instanceof COSString cs) {
                ByteArrayOutputStream kept = new ByteArrayOutputStream();
                byte[] raw = cs.getBytes();
                try (ByteArrayInputStream in = new ByteArrayInputStream(raw)) {
                    while (in.available() > 0) {
                        int before = in.available();
                        int code = font.readCode(in);
                        int consumed = before - in.available();
                        byte[] charBytes = new byte[consumed];
                        System.arraycopy(raw, raw.length - before, charBytes, 0, consumed);

                        boolean redacted = glyphIdx < flags.size() && flags.get(glyphIdx);
                        glyphIdx++;

                        if (redacted) {
                            if (kept.size() > 0) {
                                out.add(new COSString(kept.toByteArray()));
                                kept.reset();
                            }
                            float width1000 = font.getWidth(code);
                            if (width1000 > 0) {
                                out.add(new COSFloat(-width1000));
                            }
                        } else {
                            kept.write(charBytes);
                        }
                    }
                }
                if (kept.size() > 0) {
                    out.add(new COSString(kept.toByteArray()));
                }
            }
        }
        return out;
    }

    private static boolean isTextShowOp(String opName) {
        return "Tj".equals(opName) || "TJ".equals(opName) || "'".equals(opName) || "\"".equals(opName);
    }

    private static boolean intersectsAny(float x, float y, float w, float h, List<RedactArea> areas) {
        for (RedactArea a : areas) {
            boolean overlapX = x < a.x() + a.width() && x + w > a.x();
            boolean overlapY = y < a.y() + a.height() && y + h > a.y();
            if (overlapX && overlapY) {
                return true;
            }
        }
        return false;
    }

    private record StreamRewriteResult(int appliedCount, List<TextEditOp> unmatched, List<String> warnings) {}

    private StreamRewriteResult tryRewriteContentStream(
            PDDocument doc,
            PDPage page,
            List<TextEditOp> ops,
            Map<String, PDFont> fontCache
    ) throws IOException {
        if (!page.hasContents()) {
            return new StreamRewriteResult(0, ops, List.of());
        }
        ContentStreamParser parser = new ContentStreamParser(page);
        List<Object> tokens = new ArrayList<>(parser.tokens());
        PDResources resources = page.getResources();
        if (resources == null) {
            resources = new PDResources();
            page.setResources(resources);
        }

        List<TextEditOp> pending = new ArrayList<>(ops);
        List<String> warnings = new ArrayList<>();
        int applied = 0;
        boolean modified = false;

        COSName currentFontName = null;
        PDFont currentFont = null;
        float currentFontSize = 12f;

        for (int i = 0; i < tokens.size(); i++) {
            Object tok = tokens.get(i);
            if (!(tok instanceof Operator op)) {
                continue;
            }
            String name = op.getName();
            if ("Tf".equals(name) && i >= 2) {
                Object fontNameObj = tokens.get(i - 2);
                Object sizeObj = tokens.get(i - 1);
                if (fontNameObj instanceof COSName cosName) {
                    currentFontName = cosName;
                    currentFont = resources.getFont(cosName);
                }
                if (sizeObj instanceof COSNumber num) {
                    currentFontSize = num.floatValue();
                }
            } else if (("Tj".equals(name) || "TJ".equals(name)) && i >= 1 && currentFont != null && !pending.isEmpty()) {
                Object operand = tokens.get(i - 1);
                String decoded = decodeTextOperand(currentFont, operand);
                if (decoded == null || decoded.isBlank()) {
                    continue;
                }
                TextEditOp match = findMatchingOp(pending, decoded);
                if (match == null) {
                    continue;
                }

                PDFont activeFont = currentFont;
                COSName swappedFontName = null;
                byte[] encoded;

                try {
                    encoded = currentFont.encode(match.newText());
                } catch (Exception subsetMissingGlyph) {
                    PDFont unicodeFont = loadMatchedUnicodeFont(doc, currentFont.getName(), fontCache);
                    try {
                        encoded = unicodeFont.encode(match.newText());
                        activeFont = unicodeFont;
                        swappedFontName = resources.add(unicodeFont);
                    } catch (Exception fallbackFailure) {
                        continue;
                    }
                }

                COSString replacementStr = new COSString(encoded);
                if (activeFont instanceof PDType0Font) {
                    replacementStr.setForceHexForm(true);
                }
                tokens.set(i - 1, replacementStr);
                if ("TJ".equals(name)) {
                    tokens.set(i, Operator.getOperator("Tj"));
                }

                if (swappedFontName != null) {
                    int operandIdx = i - 1;
                    tokens.add(operandIdx, swappedFontName);
                    tokens.add(operandIdx + 1, new COSFloat(currentFontSize));
                    tokens.add(operandIdx + 2, Operator.getOperator("Tf"));
                    i += 3;

                    if (currentFontName != null) {
                        tokens.add(i + 1, currentFontName);
                        tokens.add(i + 2, new COSFloat(currentFontSize));
                        tokens.add(i + 3, Operator.getOperator("Tf"));
                        i += 3;
                    }
                }

                float newWidthPt = (activeFont.getStringWidth(match.newText()) / 1000f) * currentFontSize;
                if (match.width() > 0 && newWidthPt > match.width() * 1.15f) {
                    warnings.add("Page " + match.pageNumber() + ": \"" + match.newText()
                            + "\" is wider than original box (" + Math.round(newWidthPt) + "pt > "
                            + Math.round(match.width()) + "pt); PDF layout does not reflow.");
                }
                pending.remove(match);
                applied++;
                modified = true;
            }
        }

        if (modified) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            try (CountingWritableByteChannel channel = CountingWritableByteChannel.from(baos)) {
                ContentStreamWriter writer = new ContentStreamWriter(channel);
                writer.writeTokens(tokens);
                writer.writer().flush();
            }
            PDStream newStream = new PDStream(new ByteArrayInputStream(baos.toByteArray()), COSName.FLATE_DECODE);
            page.setContents(newStream);
        }

        return new StreamRewriteResult(applied, pending, warnings);
    }

    private void applyOverlayFallback(PDDocument doc, PDPage page, List<TextEditOp> ops, List<String> warnings) throws IOException {
        PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
        PDType1Font fallbackFont = PDType1Font.HELVETICA();

        try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
            for (TextEditOp op : ops) {
                float fontSize = op.fontSizePt() > 0 ? op.fontSizePt() : 12f;
                float pad = 2f;
                float rectX = box.getLowerLeftX() + op.x() - pad;
                float rectW = Math.max(op.width() + pad * 2f, 12f);
                float rectH = Math.max(op.height() + pad * 2f, fontSize * 1.3f);
                float rectY = box.getUpperRightY() - op.y() - rectH + pad;

                cs.setNonStrokingColor(Color.WHITE);
                cs.addRect(rectX, rectY, rectW, rectH);
                cs.fill();

                String cleanText = sanitizeSingleByte(op.newText());
                if (!cleanText.isEmpty()) {
                    float baselineY = box.getUpperRightY() - op.y() - fontSize * 0.85f;
                    cs.beginText();
                    cs.setFont(fallbackFont, fontSize);
                    cs.setNonStrokingColor(parseColor(op.colorHex()));
                    cs.newLineAtOffset(box.getLowerLeftX() + op.x(), baselineY);
                    cs.showText(cleanText);
                    cs.endText();

                    float newWidthPt = (fallbackFont.getStringWidth(cleanText) / 1000f) * fontSize;
                    if (op.width() > 0 && newWidthPt > op.width() * 1.15f) {
                        warnings.add("Page " + op.pageNumber() + ": \"" + cleanText
                                + "\" is wider than original box (" + Math.round(newWidthPt) + "pt > "
                                + Math.round(op.width()) + "pt).");
                    }
                }
            }
        }
    }

    private static PDFont loadMatchedUnicodeFont(
            PDDocument doc,
            String originalFontName,
            Map<String, PDFont> fontCache
    ) throws IOException {
        String lower = originalFontName != null ? originalFontName.toLowerCase() : "";
        boolean bold = lower.contains("bold");
        boolean italic = lower.contains("italic") || lower.contains("oblique");
        boolean serif = lower.contains("serif") || lower.contains("times") || lower.contains("georgia");
        boolean mono = lower.contains("mono") || lower.contains("courier") || lower.contains("consol");

        String key = (mono ? "mono" : serif ? "serif" : "sans") + (bold ? "-b" : "") + (italic ? "-i" : "");
        if (fontCache.containsKey(key)) {
            return fontCache.get(key);
        }

        List<String> candidates = new ArrayList<>();
        if (mono) {
            if (bold) {
                candidates.add("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationMono-Bold.ttf");
            } else {
                candidates.add("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationMono-Regular.ttf");
            }
        } else if (serif) {
            if (bold) {
                candidates.add("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationSerif-Bold.ttf");
            } else {
                candidates.add("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationSerif-Regular.ttf");
            }
        } else {
            if (bold && italic) {
                candidates.add("/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationSans-BoldItalic.ttf");
            } else if (bold) {
                candidates.add("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf");
            } else if (italic) {
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationSans-Italic.ttf");
            } else {
                candidates.add("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf");
                candidates.add("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf");
            }
        }

        for (String path : candidates) {
            if (Files.isReadable(Path.of(path))) {
                PDFont loaded = PDType0Font.load(doc, new File(path));
                fontCache.put(key, loaded);
                return loaded;
            }
        }

        PDFont std = mono
                ? (bold ? PDType1Font.COURIER_BOLD() : PDType1Font.COURIER())
                : serif
                ? (bold ? PDType1Font.TIMES_BOLD() : PDType1Font.TIMES_ROMAN())
                : (bold ? PDType1Font.HELVETICA_BOLD() : PDType1Font.HELVETICA());
        fontCache.put(key, std);
        return std;
    }

    private static byte[] decodeDataUrl(String dataUrl) {
        int comma = dataUrl.indexOf(',');
        String base64 = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
        return Base64.getDecoder().decode(base64.trim());
    }

    private static TextEditOp findMatchingOp(List<TextEditOp> pending, String decoded) {
        String normalizedDecoded = decoded.trim();
        for (TextEditOp op : pending) {
            if (op.originalText() != null && op.originalText().trim().equals(normalizedDecoded)) {
                return op;
            }
        }
        return null;
    }

    private static String decodeTextOperand(PDFont font, Object operand) throws IOException {
        if (operand instanceof COSString cs) {
            return decodeBytes(font, cs.getBytes());
        }
        if (operand instanceof COSArray arr) {
            StringBuilder sb = new StringBuilder();
            for (COSBase item : arr) {
                if (item instanceof COSString cs) {
                    sb.append(decodeBytes(font, cs.getBytes()));
                } else if (item instanceof COSNumber num && num.floatValue() < -180f) {
                    sb.append(' ');
                }
            }
            return sb.toString();
        }
        return null;
    }

    private static String decodeBytes(PDFont font, byte[] bytes) throws IOException {
        StringBuilder sb = new StringBuilder();
        try (ByteArrayInputStream in = new ByteArrayInputStream(bytes)) {
            while (in.available() > 0) {
                int code = font.readCode(in);
                String u = font.toUnicode(code);
                if (u != null) {
                    sb.append(u);
                }
            }
        }
        return sb.toString();
    }

    private static PDPage clonePage(PDPage src) {
        COSDictionary dict = src.getCOSObject().duplicate();
        dict.removeItem(COSName.PARENT);
        if (dict.getDictionaryObject(COSName.MEDIA_BOX) == null && src.getMediaBox() != null) {
            dict.setItem(COSName.MEDIA_BOX, src.getMediaBox().getCOSObject());
        }
        if (dict.getDictionaryObject(COSName.CROP_BOX) == null && src.getCropBoxRaw() != null) {
            dict.setItem(COSName.CROP_BOX, src.getCropBoxRaw().getCOSObject());
        }
        if (dict.getDictionaryObject(COSName.RESOURCES) == null && src.getResources() != null) {
            dict.setItem(COSName.RESOURCES, src.getResources().getCOSObject());
        }
        if (!dict.containsKey(COSName.ROTATE) && src.getRotation() != 0) {
            dict.setInt(COSName.ROTATE, src.getRotation());
        }
        return new PDPage(dict);
    }

    private static Color parseColor(String hex) {
        if (hex == null || hex.isBlank()) return Color.BLACK;
        try {
            String clean = hex.startsWith("#") ? hex.substring(1) : hex;
            return new Color(Integer.parseInt(clean, 16));
        } catch (Exception e) {
            return Color.BLACK;
        }
    }

    private static String filterRenderableText(PDFont font, String text) {
        if (text == null) return "";
        if (font instanceof PDType0Font) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < text.length(); ) {
                int cp = text.codePointAt(i);
                i += Character.charCount(cp);
                if (cp < 32) continue;
                String ch = new String(Character.toChars(cp));
                try {
                    font.getStringWidth(ch);
                    sb.append(ch);
                    continue;
                } catch (Exception ignored) {
                }
                if (cp == 0x2022) sb.append('*');
            }
            return sb.toString();
        }
        return sanitizeSingleByte(text);
    }

    private static String sanitizeSingleByte(String text) {
        if (text == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 32 && c <= 255) {
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
