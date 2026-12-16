package io.github.pdfstudio.service;

import io.github.pdfstudio.model.PdfDtos.DocumentInfo;
import io.github.pdfstudio.model.PdfDtos.FormFieldDto;
import io.github.pdfstudio.model.PdfDtos.PageInfo;
import io.github.pdfstudio.model.PdfDtos.TextRunDto;
import io.github.pdfstudio.storage.DocumentStorageService.StoredMeta;
import jakarta.enterprise.context.ApplicationScoped;
import org.sejda.io.SeekableSources;
import org.sejda.sambox.input.PDFParser;
import org.sejda.sambox.pdmodel.PDDocument;
import org.sejda.sambox.pdmodel.PDPage;
import org.sejda.sambox.pdmodel.common.PDRectangle;
import org.sejda.sambox.pdmodel.graphics.color.PDColor;
import org.sejda.sambox.pdmodel.graphics.state.RenderingMode;
import org.sejda.sambox.pdmodel.interactive.form.PDAcroForm;
import org.sejda.sambox.pdmodel.interactive.form.PDChoice;
import org.sejda.sambox.pdmodel.interactive.form.PDField;
import org.sejda.sambox.text.PDFTextStripper;
import org.sejda.sambox.text.TextPosition;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

@ApplicationScoped
public class PdfInspectionService {

    public DocumentInfo inspect(StoredMeta meta, Path pdfPath) throws IOException {
        long sizeBytes = Files.size(pdfPath);
        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(pdfPath))) {
            List<PageInfo> pages = new ArrayList<>();
            int count = doc.getNumberOfPages();
            for (int i = 0; i < count; i++) {
                PDPage page = doc.getPage(i);
                PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                int rotation = page.getRotation();
                float w = (rotation == 90 || rotation == 270) ? box.getHeight() : box.getWidth();
                float h = (rotation == 90 || rotation == 270) ? box.getWidth() : box.getHeight();
                pages.add(new PageInfo(i + 1, w, h, rotation));
            }
            return new DocumentInfo(
                    meta.id(),
                    meta.filename(),
                    count,
                    sizeBytes,
                    meta.version(),
                    meta.version() > 1,
                    pages
            );
        }
    }

    public List<TextRunDto> extractTextRuns(Path pdfPath, int pageNumber) throws IOException {
        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(pdfPath))) {
            if (pageNumber < 1 || pageNumber > doc.getNumberOfPages()) {
                throw new IllegalArgumentException("Page out of range: " + pageNumber);
            }
            List<TextRunDto> runs = new ArrayList<>();
            AtomicInteger seq = new AtomicInteger(0);

            PDFTextStripper stripper = new PDFTextStripper() {
                @Override
                protected void writeString(String text, List<TextPosition> textPositions) throws IOException {
                    if (text == null || text.isBlank() || textPositions == null || textPositions.isEmpty()) {
                        return;
                    }
                    // Split into contiguous runs with consistent font/size/line gaps
                    List<TextPosition> current = new ArrayList<>();
                    for (TextPosition tp : textPositions) {
                        if (tp.getRenderingMode() == RenderingMode.NEITHER || tp.getRenderingMode() == RenderingMode.NEITHER_CLIP) {
                            continue;
                        }
                        if (current.isEmpty()) {
                            current.add(tp);
                            continue;
                        }
                        TextPosition prev = current.get(current.size() - 1);
                        float gap = tp.getXDirAdj() - (prev.getXDirAdj() + prev.getWidthDirAdj());
                        boolean sameLine = Math.abs(tp.getYDirAdj() - prev.getYDirAdj()) < Math.max(2f, prev.getFontSizeInPt() * 0.35f);
                        boolean largeGap = gap > Math.max(prev.getWidthOfSpace() * 2.2f, prev.getFontSizeInPt() * 0.9f);
                        boolean fontChanged = Math.abs(tp.getFontSizeInPt() - prev.getFontSizeInPt()) > 0.8f;

                        if (!sameLine || largeGap || fontChanged) {
                            emitRun(runs, seq, pageNumber, current);
                            current = new ArrayList<>();
                        }
                        current.add(tp);
                    }
                    if (!current.isEmpty()) {
                        emitRun(runs, seq, pageNumber, current);
                    }
                }
            };
            stripper.setSortByPosition(true);
            stripper.setStartPage(pageNumber);
            stripper.setEndPage(pageNumber);
            stripper.getText(doc);
            return runs;
        }
    }

    private void emitRun(List<TextRunDto> runs, AtomicInteger seq, int pageNumber, List<TextPosition> positions) {
        StringBuilder sb = new StringBuilder();
        float minX = Float.MAX_VALUE;
        float maxRight = 0f;
        float baselineY = 0f;
        float maxHeight = 0f;
        float fontSizePt = 12f;
        String fontName = "Helvetica";
        String colorHex = "#000000";

        boolean first = true;
        for (TextPosition tp : positions) {
            String u = tp.getUnicode();
            if (u != null) {
                sb.append(u);
            }
            float x = tp.getXDirAdj();
            float right = x + tp.getWidthDirAdj();
            if (x < minX) minX = x;
            if (right > maxRight) maxRight = right;
            if (tp.getHeightDir() > maxHeight) maxHeight = tp.getHeightDir();
            if (first) {
                baselineY = tp.getYDirAdj();
                fontSizePt = tp.getFontSizeInPt() > 0 ? tp.getFontSizeInPt() : 12f;
                if (tp.getFont() != null && tp.getFont().getName() != null) {
                    fontName = tp.getFont().getName();
                }
                colorHex = toHex(tp.getColor());
                first = false;
            }
        }
        String text = sb.toString().trim();
        if (text.isEmpty() || minX == Float.MAX_VALUE) {
            return;
        }
        float boxHeight = Math.max(maxHeight * 1.25f, fontSizePt * 1.15f);
        float topY = Math.max(0f, baselineY - Math.max(maxHeight, fontSizePt * 0.85f));
        float width = Math.max(4f, maxRight - minX);

        runs.add(new TextRunDto(
                "p" + pageNumber + "-r" + seq.incrementAndGet(),
                pageNumber,
                text,
                minX,
                topY,
                width,
                boxHeight,
                fontName,
                fontSizePt,
                colorHex
        ));
    }

    public List<FormFieldDto> extractFormFields(Path pdfPath) throws IOException {
        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(pdfPath))) {
            PDAcroForm acroForm = doc.getDocumentCatalog().getAcroForm();
            if (acroForm == null) {
                return List.of();
            }
            List<FormFieldDto> fields = new ArrayList<>();
            for (PDField field : acroForm.getFields()) {
                List<String> options = Collections.emptyList();
                if (field instanceof PDChoice choice) {
                    options = choice.getOptions();
                }
                fields.add(new FormFieldDto(
                        field.getFullyQualifiedName(),
                        field.getFieldType(),
                        field.getValueAsString(),
                        field.isReadonly(),
                        options
                ));
            }
            return fields;
        }
    }

    private static String toHex(PDColor color) {
        if (color == null) {
            return "#000000";
        }
        try {
            int rgb = color.toRGB() & 0xFFFFFF;
            return String.format("#%06x", rgb);
        } catch (Exception e) {
            return "#000000";
        }
    }
}
