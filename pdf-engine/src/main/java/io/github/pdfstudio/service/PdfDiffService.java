package io.github.pdfstudio.service;

import io.github.pdfstudio.model.PdfDtos.DiffLineDto;
import io.github.pdfstudio.model.PdfDtos.DocumentDiffResponse;
import io.github.pdfstudio.model.PdfDtos.PageDiffDto;
import jakarta.enterprise.context.ApplicationScoped;
import org.sejda.io.SeekableSources;
import org.sejda.sambox.input.PDFParser;
import org.sejda.sambox.pdmodel.PDDocument;
import org.sejda.sambox.rendering.ImageType;
import org.sejda.sambox.rendering.PDFRenderer;
import org.sejda.sambox.text.PDFTextStripper;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.List;

/**
 * Computes per-page text diffs (LCS) and visual pixel-level highlight overlays between two PDFs or versions.
 */
@ApplicationScoped
public class PdfDiffService {

    private static final float DIFF_DPI = 96f;

    public DocumentDiffResponse compare(Path leftPdf, int leftVer, Path rightPdf, int rightVer) throws IOException {
        try (PDDocument leftDoc = PDFParser.parse(SeekableSources.seekableSourceFrom(leftPdf));
             PDDocument rightDoc = PDFParser.parse(SeekableSources.seekableSourceFrom(rightPdf))) {

            int leftCount = leftDoc.getNumberOfPages();
            int rightCount = rightDoc.getNumberOfPages();
            int total = Math.max(leftCount, rightCount);

            PDFRenderer leftRenderer = new PDFRenderer(leftDoc);
            PDFRenderer rightRenderer = new PDFRenderer(rightDoc);
            List<PageDiffDto> pages = new ArrayList<>();

            for (int pageIdx = 0; pageIdx < total; pageIdx++) {
                int pageNum = pageIdx + 1;
                List<String> leftLines = pageIdx < leftCount ? extractLines(leftDoc, pageNum) : List.of();
                List<String> rightLines = pageIdx < rightCount ? extractLines(rightDoc, pageNum) : List.of();
                List<DiffLineDto> lineDiffs = computeLineDiff(leftLines, rightLines);

                BufferedImage leftImg = pageIdx < leftCount
                        ? leftRenderer.renderImageWithDPI(pageIdx, DIFF_DPI, ImageType.RGB)
                        : null;
                BufferedImage rightImg = pageIdx < rightCount
                        ? rightRenderer.renderImageWithDPI(pageIdx, DIFF_DPI, ImageType.RGB)
                        : null;

                PixelDiffResult visual = buildVisualDiff(leftImg, rightImg);
                pages.add(new PageDiffDto(pageNum, visual.changedPercent(), lineDiffs, visual.dataUrl()));
            }
            return new DocumentDiffResponse(leftVer, rightVer, total, pages);
        }
    }

    private static List<String> extractLines(PDDocument doc, int pageNum) throws IOException {
        PDFTextStripper stripper = new PDFTextStripper();
        stripper.setSortByPosition(true);
        stripper.setStartPage(pageNum);
        stripper.setEndPage(pageNum);
        String text = stripper.getText(doc);
        if (text == null || text.isBlank()) {
            return List.of();
        }
        return Arrays.stream(text.replace("\r\n", "\n").split("\n"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .limit(200)
                .toList();
    }

    private static List<DiffLineDto> computeLineDiff(List<String> a, List<String> b) {
        int n = a.size();
        int m = b.size();
        int[][] dp = new int[n + 1][m + 1];
        for (int i = n - 1; i >= 0; i--) {
            for (int j = m - 1; j >= 0; j--) {
                if (a.get(i).equals(b.get(j))) {
                    dp[i][j] = 1 + dp[i + 1][j + 1];
                } else {
                    dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
                }
            }
        }
        List<DiffLineDto> out = new ArrayList<>();
        int i = 0;
        int j = 0;
        while (i < n && j < m) {
            if (a.get(i).equals(b.get(j))) {
                out.add(new DiffLineDto("UNCHANGED", a.get(i)));
                i++;
                j++;
            } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                out.add(new DiffLineDto("REMOVED", a.get(i)));
                i++;
            } else {
                out.add(new DiffLineDto("ADDED", b.get(j)));
                j++;
            }
        }
        while (i < n) out.add(new DiffLineDto("REMOVED", a.get(i++)));
        while (j < m) out.add(new DiffLineDto("ADDED", b.get(j++)));
        return Collections.unmodifiableList(out);
    }

    private record PixelDiffResult(double changedPercent, String dataUrl) {}

    private static PixelDiffResult buildVisualDiff(BufferedImage left, BufferedImage right) throws IOException {
        if (left == null && right == null) {
            return new PixelDiffResult(0.0, "");
        }
        int w = Math.max(left != null ? left.getWidth() : 0, right != null ? right.getWidth() : 0);
        int h = Math.max(left != null ? left.getHeight() : 0, right != null ? right.getHeight() : 0);
        BufferedImage overlay = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = overlay.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, w, h);
        g.dispose();

        long totalPixels = (long) w * h;
        long changedPixels = 0;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int lRgb = (left != null && x < left.getWidth() && y < left.getHeight()) ? left.getRGB(x, y) : 0xFFFFFF;
                int rRgb = (right != null && x < right.getWidth() && y < right.getHeight()) ? right.getRGB(x, y) : 0xFFFFFF;

                int dr = Math.abs(((lRgb >> 16) & 0xFF) - ((rRgb >> 16) & 0xFF));
                int dg = Math.abs(((lRgb >> 8) & 0xFF) - ((rRgb >> 8) & 0xFF));
                int db = Math.abs((lRgb & 0xFF) - (rRgb & 0xFF));

                if (dr + dg + db > 30) {
                    changedPixels++;
                    overlay.setRGB(x, y, 0xEF4444); // Highlight changed pixels in crisp red
                } else {
                    int gray = (((rRgb >> 16) & 0xFF) + ((rRgb >> 8) & 0xFF) + (rRgb & 0xFF)) / 3;
                    int muted = 255 - ((255 - gray) / 3);
                    overlay.setRGB(x, y, (muted << 16) | (muted << 8) | muted);
                }
            }
        }

        double pct = totalPixels > 0 ? Math.round((changedPixels * 10000.0) / totalPixels) / 100.0 : 0.0;
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(overlay, "png", baos);
        String url = "data:image/png;base64," + Base64.getEncoder().encodeToString(baos.toByteArray());
        return new PixelDiffResult(pct, url);
    }
}
