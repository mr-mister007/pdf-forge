package io.github.pdfstudio.service;

import jakarta.enterprise.context.ApplicationScoped;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.sejda.io.SeekableSources;
import org.sejda.sambox.input.PDFParser;
import org.sejda.sambox.output.WriteOption;
import org.sejda.sambox.pdmodel.PDDocument;
import org.sejda.sambox.pdmodel.PDPage;
import org.sejda.sambox.pdmodel.PDPageContentStream;
import org.sejda.sambox.pdmodel.PDPageContentStream.AppendMode;
import org.sejda.sambox.pdmodel.common.PDRectangle;
import org.sejda.sambox.pdmodel.font.PDType1Font;
import org.sejda.sambox.pdmodel.graphics.state.RenderingMode;
import org.sejda.sambox.rendering.ImageType;
import org.sejda.sambox.rendering.PDFRenderer;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

@ApplicationScoped
public class PdfOcrService {

    public record OcrResult(int pagesProcessed, int wordsRecognized) {}

    private static final float OCR_DPI = 240f;

    @ConfigProperty(name = "pdfstudio.tesseract.cmd", defaultValue = "tesseract")
    String tesseractCmd;

    public OcrResult applyOcr(Path sourcePdf, Path destPdf, String language, List<Integer> targetPages) throws IOException {
        String lang = (language == null || language.isBlank()) ? "eng" : language.replaceAll("[^a-zA-Z0-9_+]", "");
        int pagesProcessed = 0;
        int wordsRecognized = 0;

        try (PDDocument doc = PDFParser.parse(SeekableSources.seekableSourceFrom(sourcePdf))) {
            PDFRenderer renderer = new PDFRenderer(doc);
            PDType1Font font = PDType1Font.HELVETICA();
            int totalPages = doc.getNumberOfPages();

            for (int pageIdx = 0; pageIdx < totalPages; pageIdx++) {
                int pageNum = pageIdx + 1;
                if (targetPages != null && !targetPages.isEmpty() && !targetPages.contains(pageNum)) {
                    continue;
                }

                PDPage page = doc.getPage(pageIdx);
                PDRectangle box = page.getCropBox() != null ? page.getCropBox() : page.getMediaBox();
                BufferedImage rawImg = renderer.renderImageWithDPI(pageIdx, OCR_DPI, ImageType.GRAY);
                BufferedImage img = preprocessForOcr(rawImg);

                Path tempImg = Files.createTempFile("pdfstudio-ocr-", ".png");
                try {
                    ImageIO.write(img, "png", tempImg.toFile());
                    List<OcrWord> words = runTesseractTsv(tempImg, lang);
                    float scaleX = box.getWidth() / img.getWidth();
                    float scaleY = box.getHeight() / img.getHeight();

                    if (!words.isEmpty()) {
                        try (PDPageContentStream cs = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                            cs.setRenderingMode(RenderingMode.NEITHER);
                            for (OcrWord word : words) {
                                String cleanText = stripUnsupportedAscii(word.text());
                                if (cleanText.isEmpty()) continue;

                                float pdfX = box.getLowerLeftX() + word.left() * scaleX;
                                float wordHeightPt = Math.max(6f, word.height() * scaleY);
                                float pdfY = box.getUpperRightY() - (word.top() + word.height()) * scaleY;
                                float fontSize = Math.max(6f, wordHeightPt * 0.85f);

                                cs.beginText();
                                cs.setFont(font, fontSize);
                                cs.newLineAtOffset(pdfX, pdfY);
                                cs.showText(cleanText);
                                cs.endText();
                                wordsRecognized++;
                            }
                        }
                    }
                    pagesProcessed++;
                } finally {
                    Files.deleteIfExists(tempImg);
                }
            }
            doc.writeTo(destPdf.toFile(), WriteOption.XREF_STREAM, WriteOption.COMPRESS_STREAMS);
        }

        return new OcrResult(pagesProcessed, wordsRecognized);
    }

    private record OcrWord(int left, int top, int width, int height, String text) {}

    private List<OcrWord> runTesseractTsv(Path imagePath, String lang) throws IOException {
        ProcessBuilder pb = new ProcessBuilder(
                tesseractCmd,
                imagePath.toAbsolutePath().toString(),
                "stdout",
                "-l", lang,
                "--psm", "3",
                "tsv"
        );
        pb.redirectErrorStream(false);
        Process process = pb.start();

        List<OcrWord> words = new java.util.ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
            String header = reader.readLine(); // skip header
            if (header == null) {
                return words;
            }
            String line;
            while ((line = reader.readLine()) != null) {
                String[] cols = line.split("\t", -1);
                if (cols.length < 12) continue;
                String level = cols[0];
                if (!"5".equals(level)) continue; // word level
                String text = cols[11].trim();
                if (text.isEmpty()) continue;
                int conf = parseIntSafe(cols[10], -1);
                if (conf < 20) continue;

                int left = parseIntSafe(cols[6], 0);
                int top = parseIntSafe(cols[7], 0);
                int width = parseIntSafe(cols[8], 0);
                int height = parseIntSafe(cols[9], 0);
                if (width <= 0 || height <= 0) continue;

                words.add(new OcrWord(left, top, width, height, text));
            }
        }
        try {
            boolean finished = process.waitFor(60, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                throw new IOException("Tesseract OCR timed out");
            }
            if (process.exitValue() != 0) {
                String err = new String(process.getErrorStream().readAllBytes(), StandardCharsets.UTF_8);
                throw new IOException("Tesseract OCR failed (" + process.exitValue() + "): " + err);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Tesseract OCR interrupted", e);
        }
        return words;
    }

    private static int parseIntSafe(String s, int fallback) {
        try {
            return (int) Float.parseFloat(s.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private static BufferedImage preprocessForOcr(BufferedImage src) {
        int w = src.getWidth();
        int h = src.getHeight();
        int minLuma = 255;
        int maxLuma = 0;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int v = src.getRaster().getSample(x, y, 0);
                if (v < minLuma) minLuma = v;
                if (v > maxLuma) maxLuma = v;
            }
        }
        int range = Math.max(1, maxLuma - minLuma);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_BYTE_GRAY);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int v = src.getRaster().getSample(x, y, 0);
                int stretched = range >= 32 ? ((v - minLuma) * 255) / range : v;
                // Gentle light-background lift while preserving crisp dark glyph edges
                int clean = stretched > 210 ? 255 : stretched;
                out.getRaster().setSample(x, y, 0, clean);
            }
        }
        return out;
    }

    private static String stripUnsupportedAscii(String text) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 32 && c <= 126) {
                sb.append(c);
            }
        }
        return sb.toString().trim();
    }
}
