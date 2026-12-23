package io.github.pdfstudio;

import io.github.pdfstudio.model.PdfDtos.AddTextRequest;
import io.github.pdfstudio.model.PdfDtos.AnnotateRequest;
import io.github.pdfstudio.model.PdfDtos.AnnotationItem;
import io.github.pdfstudio.model.PdfDtos.BatesRequest;
import io.github.pdfstudio.model.PdfDtos.CertifyPdfRequest;
import io.github.pdfstudio.model.PdfDtos.ConvertToPdfRequest;
import io.github.pdfstudio.model.PdfDtos.CropRequest;
import io.github.pdfstudio.model.PdfDtos.DigitalSignatureInfo;
import io.github.pdfstudio.model.PdfDtos.DocumentDiffResponse;
import io.github.pdfstudio.model.PdfDtos.DocumentInfo;
import io.github.pdfstudio.model.PdfDtos.EditTextRequest;
import io.github.pdfstudio.model.PdfDtos.EditTextResponse;
import io.github.pdfstudio.model.PdfDtos.ExtractedTextResponse;
import io.github.pdfstudio.model.PdfDtos.ImageObjectDto;
import io.github.pdfstudio.model.PdfDtos.ImageStampRequest;
import io.github.pdfstudio.model.PdfDtos.ImagesToPdfRequest;
import io.github.pdfstudio.model.PdfDtos.JobInfo;
import io.github.pdfstudio.model.PdfDtos.MergeRequest;
import io.github.pdfstudio.model.PdfDtos.OcrRequest;
import io.github.pdfstudio.model.PdfDtos.OcrResponse;
import io.github.pdfstudio.model.PdfDtos.OrganizePageItem;
import io.github.pdfstudio.model.PdfDtos.OrganizeRequest;
import io.github.pdfstudio.model.PdfDtos.PipelineRequest;
import io.github.pdfstudio.model.PdfDtos.PipelineResponse;
import io.github.pdfstudio.model.PdfDtos.PipelineStepRequest;
import io.github.pdfstudio.model.PdfDtos.ProtectPdfRequest;
import io.github.pdfstudio.model.PdfDtos.RedactArea;
import io.github.pdfstudio.model.PdfDtos.RedactRequest;
import io.github.pdfstudio.model.PdfDtos.RedactResponse;
import io.github.pdfstudio.model.PdfDtos.ReplaceImageRequest;
import io.github.pdfstudio.model.PdfDtos.SearchRedactRequest;
import io.github.pdfstudio.model.PdfDtos.SearchRedactResponse;
import io.github.pdfstudio.model.PdfDtos.SplitRequest;
import io.github.pdfstudio.model.PdfDtos.TextEditOp;
import io.github.pdfstudio.model.PdfDtos.TextRunDto;
import io.github.pdfstudio.model.PdfDtos.UnlockPdfRequest;
import io.github.pdfstudio.model.PdfDtos.WatermarkRequest;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.common.mapper.TypeRef;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.Test;
import org.sejda.io.SeekableSources;
import org.sejda.sambox.input.PDFParser;
import org.sejda.sambox.pdmodel.PDDocument;
import org.sejda.sambox.pdmodel.PDPage;
import org.sejda.sambox.pdmodel.PDPageContentStream;
import org.sejda.sambox.pdmodel.font.PDType0Font;
import org.sejda.sambox.pdmodel.font.PDType1Font;
import org.sejda.sambox.pdmodel.graphics.image.LosslessFactory;
import org.sejda.sambox.pdmodel.graphics.image.PDImageXObject;
import org.sejda.sambox.text.PDFTextStripper;

import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.List;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class DocumentResourceTest {

    private byte[] createSamplePdf() throws IOException {
        try (PDDocument doc = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage p1 = new PDPage();
            doc.addPage(p1);
            try (PDPageContentStream cs = new PDPageContentStream(doc, p1)) {
                cs.beginText();
                cs.setFont(PDType1Font.HELVETICA(), 18);
                cs.newLineAtOffset(72, 700);
                cs.showText("Hello PDF Studio");
                cs.endText();
            }

            PDPage p2 = new PDPage();
            doc.addPage(p2);
            try (PDPageContentStream cs = new PDPageContentStream(doc, p2)) {
                cs.beginText();
                cs.setFont(PDType1Font.HELVETICA(), 14);
                cs.newLineAtOffset(72, 700);
                cs.showText("Second Page Content");
                cs.endText();
            }

            doc.writeTo(out);
            return out.toByteArray();
        }
    }

    private byte[] createImageOnlyPdf(String word) throws IOException {
        BufferedImage img = new BufferedImage(800, 300, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 800, 300);
        g.setColor(Color.BLACK);
        g.setFont(new Font("SansSerif", Font.BOLD, 54));
        g.drawString(word, 60, 160);
        g.dispose();

        try (PDDocument doc = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            PDImageXObject pdImg = LosslessFactory.createFromImage(img);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.drawImage(pdImg, 50, 450, 500, 187.5f);
            }
            doc.writeTo(out);
            return out.toByteArray();
        }
    }

    @Test
    void testUploadExtractEditAddUndoSplitMergeCompress() throws IOException {
        byte[] samplePdf = createSamplePdf();

        DocumentInfo uploaded = given()
                .multiPart("file", "sample.pdf", samplePdf, "application/pdf")
                .when().post("/api/documents")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);

        assertEquals(2, uploaded.pageCount());
        assertEquals("sample.pdf", uploaded.filename());
        assertFalse(uploaded.canUndo());

        // Extract text runs from page 1
        List<TextRunDto> runs = given()
                .when().get("/api/documents/{id}/pages/1/text-runs", uploaded.id())
                .then().statusCode(200)
                .extract().as(new TypeRef<>() {});

        assertFalse(runs.isEmpty());
        TextRunDto firstRun = runs.get(0);
        assertEquals("Hello PDF Studio", firstRun.text());

        // Edit text in-place
        EditTextRequest editReq = new EditTextRequest(List.of(
                new TextEditOp(
                        1,
                        firstRun.text(),
                        "Edited PDF Studio",
                        firstRun.x(),
                        firstRun.y(),
                        firstRun.width(),
                        firstRun.height(),
                        firstRun.fontSizePt(),
                        firstRun.colorHex()
                )
        ));
        EditTextResponse editResp = given()
                .contentType(ContentType.JSON)
                .body(editReq)
                .when().post("/api/documents/{id}/edit-text", uploaded.id())
                .then().statusCode(200)
                .extract().as(EditTextResponse.class);

        assertEquals(1, editResp.streamEdits(), "EditResp was: " + editResp);
        assertTrue(editResp.document().canUndo());

        byte[] updatedBytes = given()
                .when().get("/api/documents/{id}/file", uploaded.id())
                .then().statusCode(200)
                .extract().asByteArray();

        try (PDDocument parsed = PDFParser.parse(SeekableSources.inMemorySeekableSourceFrom(updatedBytes))) {
            String extracted = new PDFTextStripper().getText(parsed);
            assertTrue(extracted.contains("Edited PDF Studio"));
        }

        // Add text
        DocumentInfo afterAdd = given()
                .contentType(ContentType.JSON)
                .body(new AddTextRequest(1, "Added Note", 100f, 200f, 14f, "#1e40af", "helvetica"))
                .when().post("/api/documents/{id}/add-text", uploaded.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(3, afterAdd.version());

        // Undo back to version 2
        DocumentInfo afterUndo = given()
                .when().post("/api/documents/{id}/undo", uploaded.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(2, afterUndo.version());

        // Split page 2
        DocumentInfo splitDoc = given()
                .contentType(ContentType.JSON)
                .body(new SplitRequest("2", null))
                .when().post("/api/documents/{id}/split", uploaded.id())
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);
        assertEquals(1, splitDoc.pageCount());

        // Merge original (2 pages) + split (1 page) = 3 pages
        DocumentInfo mergedDoc = given()
                .contentType(ContentType.JSON)
                .body(new MergeRequest(List.of(uploaded.id(), splitDoc.id()), "combined.pdf"))
                .when().post("/api/documents/merge")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);
        assertEquals(3, mergedDoc.pageCount());

        // Compress
        DocumentInfo compressed = given()
                .when().post("/api/documents/{id}/compress", mergedDoc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(2, compressed.version());
    }

    @Test
    void testOcrAddsSearchableText() throws IOException {
        byte[] scanPdf = createImageOnlyPdf("INVOICE");

        DocumentInfo uploaded = given()
                .multiPart("file", "scan.pdf", scanPdf, "application/pdf")
                .when().post("/api/documents")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);

        OcrResponse ocrResp = given()
                .contentType(ContentType.JSON)
                .body(new OcrRequest("eng", List.of(1)))
                .when().post("/api/documents/{id}/ocr", uploaded.id())
                .then().statusCode(200)
                .extract().as(OcrResponse.class);

        assertEquals(1, ocrResp.pagesProcessed());
        assertTrue(ocrResp.wordsRecognized() >= 1);

        byte[] ocrBytes = given()
                .when().get("/api/documents/{id}/file", uploaded.id())
                .then().statusCode(200)
                .extract().asByteArray();

        try (PDDocument parsed = PDFParser.parse(SeekableSources.inMemorySeekableSourceFrom(ocrBytes))) {
            String extracted = new PDFTextStripper().getText(parsed);
            assertTrue(extracted.toUpperCase().contains("INVOICE"), "Expected OCR text INVOICE, got: " + extracted);
        }
    }

    @Test
    void testEditTextWithSubsettedFontSwapsUnicodeFontInStream() throws IOException {
        java.io.File ttf = new java.io.File("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf");
        if (!ttf.exists()) {
            ttf = new java.io.File("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
        }
        assertTrue(ttf.exists(), "Expected system TTF font for test");

        byte[] subsetPdf;
        try (PDDocument doc = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            PDType0Font font = PDType0Font.load(doc, ttf);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(font, 11);
                cs.newLineAtOffset(72, 700);
                cs.showText("Old Place");
                cs.endText();
            }
            doc.writeTo(out);
            subsetPdf = out.toByteArray();
        }

        DocumentInfo uploaded = given()
                .multiPart("file", "subset.pdf", subsetPdf, "application/pdf")
                .when().post("/api/documents")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);

        List<TextRunDto> runs = given()
                .when().get("/api/documents/{id}/pages/1/text-runs", uploaded.id())
                .then().statusCode(200)
                .extract().as(new TypeRef<>() {});
        TextRunDto run = runs.get(0);

        EditTextResponse editResp = given()
                .contentType(ContentType.JSON)
                .body(new EditTextRequest(List.of(new TextEditOp(
                        1,
                        run.text(),
                        "Kochi, Kerala, India",
                        run.x(),
                        run.y(),
                        run.width(),
                        run.height(),
                        run.fontSizePt(),
                        run.colorHex()
                ))))
                .when().post("/api/documents/{id}/edit-text", uploaded.id())
                .then().statusCode(200)
                .extract().as(EditTextResponse.class);

        assertEquals(1, editResp.streamEdits());
        assertEquals(0, editResp.overlayFallbacks());

        byte[] updated = given()
                .when().get("/api/documents/{id}/file", uploaded.id())
                .then().statusCode(200)
                .extract().asByteArray();

        try (PDDocument parsed = PDFParser.parse(SeekableSources.inMemorySeekableSourceFrom(updated))) {
            String extracted = new PDFTextStripper().getText(parsed).trim();
            assertEquals("Kochi, Kerala, India", extracted);
        }
    }

    @Test
    void testTrueRedactionStripsTextAndMetadata() throws IOException {
        byte[] secretPdf;
        try (PDDocument doc = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            doc.getDocumentInformation().setAuthor("Secret Author");
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(PDType1Font.HELVETICA(), 14);
                cs.newLineAtOffset(72, 700);
                cs.showText("Public Header");
                cs.endText();

                cs.beginText();
                cs.setFont(PDType1Font.HELVETICA(), 14);
                cs.newLineAtOffset(72, 660);
                cs.showText("SSN: 999-00-1234");
                cs.endText();
            }
            doc.writeTo(out);
            secretPdf = out.toByteArray();
        }

        DocumentInfo uploaded = given()
                .multiPart("file", "secret.pdf", secretPdf, "application/pdf")
                .when().post("/api/documents")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);

        List<TextRunDto> runs = given()
                .when().get("/api/documents/{id}/pages/1/text-runs", uploaded.id())
                .then().statusCode(200)
                .extract().as(new TypeRef<>() {});
        TextRunDto ssnRun = runs.stream().filter(r -> r.text().contains("999-00-1234")).findFirst().orElseThrow();

        // Redact only the right half (999-00-1234) while keeping "SSN:"
        float partialX = ssnRun.x() + ssnRun.width() * 0.30f;
        RedactResponse redactResp = given()
                .contentType(ContentType.JSON)
                .body(new RedactRequest(
                        List.of(new RedactArea(1, partialX, ssnRun.y() - 2, ssnRun.width() * 0.75f, ssnRun.height() + 4)),
                        true
                ))
                .when().post("/api/documents/{id}/redact", uploaded.id())
                .then().statusCode(200)
                .extract().as(RedactResponse.class);

        assertTrue(redactResp.redactedGlyphs() >= 10);
        assertTrue(redactResp.metadataStripped());

        byte[] redactedBytes = given()
                .when().get("/api/documents/{id}/file", uploaded.id())
                .then().statusCode(200)
                .extract().asByteArray();

        try (PDDocument parsed = PDFParser.parse(SeekableSources.inMemorySeekableSourceFrom(redactedBytes))) {
            String extracted = new PDFTextStripper().getText(parsed);
            assertTrue(extracted.contains("Public Header"));
            assertFalse(extracted.contains("999-00-1234"), "Redacted secret still present: " + extracted);
            assertNull(parsed.getDocumentInformation().getAuthor());
        }
    }

    @Test
    void testImageStampAnnotateAndDownsampleCompress() throws IOException {
        // Create PDF with an oversized 1800x1200 photographic/noisy image for compression test
        BufferedImage bigImg = new BufferedImage(1800, 1200, BufferedImage.TYPE_INT_RGB);
        java.util.Random rng = new java.util.Random(42);
        for (int y = 0; y < 1200; y++) {
            for (int x = 0; x < 1800; x++) {
                int r = (x * 255 / 1800 + rng.nextInt(40)) & 0xFF;
                int gr = (y * 255 / 1200 + rng.nextInt(40)) & 0xFF;
                int b = ((x + y) % 256);
                bigImg.setRGB(x, y, (r << 16) | (gr << 8) | b);
            }
        }

        byte[] pdfBytes;
        try (PDDocument doc = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            PDImageXObject pdImg = LosslessFactory.createFromImage(bigImg);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.drawImage(pdImg, 50, 300, 400, 266);
            }
            doc.writeTo(out);
            pdfBytes = out.toByteArray();
        }

        DocumentInfo uploaded = given()
                .multiPart("file", "photo.pdf", pdfBytes, "application/pdf")
                .when().post("/api/documents")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);

        // Stamp a small signature PNG
        BufferedImage sig = new BufferedImage(120, 40, BufferedImage.TYPE_INT_ARGB);
        Graphics2D sg = sig.createGraphics();
        sg.setColor(Color.BLACK);
        sg.drawLine(10, 30, 110, 10);
        sg.dispose();
        ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(sig, "png", pngOut);
        String dataUrl = "data:image/png;base64," + java.util.Base64.getEncoder().encodeToString(pngOut.toByteArray());

        DocumentInfo signed = given()
                .contentType(ContentType.JSON)
                .body(new ImageStampRequest(1, dataUrl, 80f, 500f, 120f, 40f))
                .when().post("/api/documents/{id}/add-image", uploaded.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(2, signed.version());

        // Highlight annotation
        DocumentInfo annotated = given()
                .contentType(ContentType.JSON)
                .body(new AnnotateRequest(List.of(
                        new AnnotationItem("highlight", 1, 72f, 100f, 200f, 20f, "#fde047", 0.35f, null)
                )))
                .when().post("/api/documents/{id}/annotate", uploaded.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(3, annotated.version());

        // Compress with image downsampling
        DocumentInfo compressed = given()
                .when().post("/api/documents/{id}/compress", uploaded.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(4, compressed.version());
        assertTrue(compressed.sizeBytes() < uploaded.sizeBytes(), "Expected compressed PDF to be smaller");
    }

    @Test
    void testOrganizeWatermarkBatesCropAndImageConversions() throws IOException {
        byte[] samplePdf = createSamplePdf();

        DocumentInfo doc = given()
                .multiPart("file", "multi.pdf", samplePdf, "application/pdf")
                .when().post("/api/documents")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);
        assertEquals(2, doc.pageCount());

        // Reverse page order and rotate page 2 by 90 deg
        DocumentInfo organized = given()
                .contentType(ContentType.JSON)
                .body(new OrganizeRequest(List.of(
                        new OrganizePageItem(2, 90),
                        new OrganizePageItem(1, 0)
                )))
                .when().post("/api/documents/{id}/organize", doc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(2, organized.pageCount());
        assertEquals(90, organized.pages().get(0).rotation());

        // Watermark + Bates numbering
        DocumentInfo watermarked = given()
                .contentType(ContentType.JSON)
                .body(new WatermarkRequest("CONFIDENTIAL", 0.25f, 44f, 45f, "#64748b", null))
                .when().post("/api/documents/{id}/watermark", doc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(3, watermarked.version());

        DocumentInfo batesed = given()
                .contentType(ContentType.JSON)
                .body(new BatesRequest("DOC-", 1, 4, "bottom-right", 10f, "#334155", null))
                .when().post("/api/documents/{id}/bates", doc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(4, batesed.version());

        byte[] stampedBytes = given()
                .when().get("/api/documents/{id}/file", doc.id())
                .then().statusCode(200)
                .extract().asByteArray();
        try (PDDocument parsed = PDFParser.parse(SeekableSources.inMemorySeekableSourceFrom(stampedBytes))) {
            String text = new PDFTextStripper().getText(parsed);
            assertTrue(text.contains("CONFIDENTIAL"), "Extracted: " + text);
            assertTrue(text.contains("DOC-0001"), "Extracted: " + text);
            assertTrue(text.contains("DOC-0002"), "Extracted: " + text);
        }

        // Crop page 2
        DocumentInfo cropped = given()
                .contentType(ContentType.JSON)
                .body(new CropRequest(2, false, 50f, 50f, 300f, 400f))
                .when().post("/api/documents/{id}/crop", doc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(300f, cropped.pages().get(1).widthPt(), 1f);
        assertEquals(400f, cropped.pages().get(1).heightPt(), 1f);

        // Export pages as PNG ZIP
        byte[] zipBytes = given()
                .when().get("/api/documents/{id}/export-images?format=png&dpi=100", doc.id())
                .then().statusCode(200)
                .extract().asByteArray();
        try (java.util.zip.ZipInputStream zis = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(zipBytes))) {
            int entries = 0;
            while (zis.getNextEntry() != null) {
                entries++;
            }
            assertEquals(2, entries);
        }

        // Convert images back to PDF
        BufferedImage img = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(img, "png", pngOut);
        String imgUrl = "data:image/png;base64," + java.util.Base64.getEncoder().encodeToString(pngOut.toByteArray());

        DocumentInfo fromImg = given()
                .contentType(ContentType.JSON)
                .body(new ImagesToPdfRequest("scans.pdf", List.of(imgUrl, imgUrl)))
                .when().post("/api/documents/from-images")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);
        assertEquals(2, fromImg.pageCount());
        assertEquals("scans.pdf", fromImg.filename());
    }

    @Test
    void testSearchAndRedactConvertToPdfAsyncJobsAndWorkspaceIsolation() throws Exception {
        // 1. Multi-page PDF with repeating secret across both pages
        byte[] multiSecret;
        try (PDDocument doc = new PDDocument();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 1; i <= 2; i++) {
                PDPage p = new PDPage();
                doc.addPage(p);
                try (PDPageContentStream cs = new PDPageContentStream(doc, p)) {
                    cs.beginText();
                    cs.setFont(PDType1Font.HELVETICA(), 13);
                    cs.newLineAtOffset(72, 700);
                    cs.showText("Page " + i + " Account: ACCT-88412 ok");
                    cs.endText();
                }
            }
            doc.writeTo(out);
            multiSecret = out.toByteArray();
        }

        DocumentInfo uploaded = given()
                .header("X-Workspace-User", "alice")
                .multiPart("file", "accounts.pdf", multiSecret, "application/pdf")
                .when().post("/api/documents")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);

        // Workspace isolation check: bob should not see or access alice's document
        List<DocumentInfo> bobDocs = given()
                .header("X-Workspace-User", "bob")
                .when().get("/api/documents")
                .then().statusCode(200)
                .extract().as(new TypeRef<>() {});
        assertTrue(bobDocs.stream().noneMatch(d -> d.id().equals(uploaded.id())));
        given()
                .header("X-Workspace-User", "bob")
                .when().get("/api/documents/{id}", uploaded.id())
                .then().statusCode(404);
        given()
                .header("X-Workspace-User", "bob")
                .when().get("/api/documents/{id}/file", uploaded.id())
                .then().statusCode(404);

        // Search-and-redact via regex across all pages
        SearchRedactResponse sres = given()
                .contentType(ContentType.JSON)
                .body(new SearchRedactRequest("ACCT-\\d+", true, true, true))
                .when().post("/api/documents/{id}/search-redact", uploaded.id())
                .then().statusCode(200)
                .extract().as(SearchRedactResponse.class);
        assertEquals(2, sres.matchesFound());
        assertEquals(2, sres.pagesAffected());
        assertTrue(sres.metadataStripped());

        byte[] redactedBytes = given()
                .header("X-Workspace-User", "alice")
                .when().get("/api/documents/{id}/file", uploaded.id())
                .then().statusCode(200)
                .extract().asByteArray();
        try (PDDocument parsed = PDFParser.parse(SeekableSources.inMemorySeekableSourceFrom(redactedBytes))) {
            String extracted = new PDFTextStripper().getText(parsed);
            assertFalse(extracted.contains("ACCT-88412"), "Secret still present: " + extracted);
            assertTrue(extracted.contains("Page 1 Account:"));
            assertTrue(extracted.contains("Page 2 Account:"));
        }

        // 2. HTML -> PDF conversion
        DocumentInfo htmlPdf = given()
                .contentType(ContentType.JSON)
                .body(new ConvertToPdfRequest(
                        "report.pdf",
                        "<h1>Quarterly Report</h1><p>Revenue grew cleanly across all regions.</p>",
                        "html"
                ))
                .when().post("/api/documents/convert-to-pdf")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);
        assertEquals("report.pdf", htmlPdf.filename());
        byte[] htmlBytes = given()
                .when().get("/api/documents/{id}/file", htmlPdf.id())
                .then().statusCode(200)
                .extract().asByteArray();
        try (PDDocument parsed = PDFParser.parse(SeekableSources.inMemorySeekableSourceFrom(htmlBytes))) {
            String extracted = new PDFTextStripper().getText(parsed);
            assertTrue(extracted.contains("Quarterly Report"));
            assertTrue(extracted.contains("Revenue grew cleanly"));
        }

        // 3. Async compression job
        JobInfo job = given()
                .header("X-Workspace-User", "alice")
                .when().post("/api/documents/{id}/jobs/compress", uploaded.id())
                .then().statusCode(202)
                .extract().as(JobInfo.class);

        JobInfo finalJob = job;
        for (int attempt = 0; attempt < 30; attempt++) {
            finalJob = given()
                    .when().get("/api/jobs/{jobId}", job.id())
                    .then().statusCode(200)
                    .extract().as(JobInfo.class);
            if ("SUCCEEDED".equals(finalJob.status()) || "FAILED".equals(finalJob.status())) {
                break;
            }
            Thread.sleep(100);
        }
        assertEquals("SUCCEEDED", finalJob.status(), "Job failed: " + finalJob.message());
    }

    @Test
    void testProtectUnlockImageReplaceUnicodeAndExtractText() throws Exception {
        // 1. Unicode Markdown -> PDF + Markdown text extraction
        DocumentInfo unicodeDoc = given()
                .contentType(ContentType.JSON)
                .body(new ConvertToPdfRequest(
                        "unicode-summary.pdf",
                        "# Invoice Summary\n\nTotal amount: ₹500 & €45 — Paid ✓",
                        "markdown"
                ))
                .when().post("/api/documents/convert-to-pdf")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);
        assertFalse(unicodeDoc.encrypted());

        ExtractedTextResponse extractedMd = given()
                .queryParam("format", "markdown")
                .when().get("/api/documents/{id}/extract-text", unicodeDoc.id())
                .then().statusCode(200)
                .extract().as(ExtractedTextResponse.class);
        assertTrue(extractedMd.content().contains("# Invoice Summary"));
        assertTrue(extractedMd.content().contains("₹500"));
        assertTrue(extractedMd.content().contains("€45"));
        assertTrue(extractedMd.content().contains("Paid"));

        // 2. Password-protect with AES-256 -> encrypted=true -> wrong unlock fails -> valid unlock succeeds
        DocumentInfo encrypted = given()
                .contentType(ContentType.JSON)
                .body(new ProtectPdfRequest("user123", "owner456", true, false, false))
                .when().post("/api/documents/{id}/protect", unicodeDoc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertTrue(encrypted.encrypted());
        assertEquals(2, encrypted.version());

        given()
                .contentType(ContentType.JSON)
                .body(new UnlockPdfRequest("wrong-password"))
                .when().post("/api/documents/{id}/unlock", unicodeDoc.id())
                .then().statusCode(400);

        DocumentInfo unlocked = given()
                .contentType(ContentType.JSON)
                .body(new UnlockPdfRequest("user123"))
                .when().post("/api/documents/{id}/unlock", unicodeDoc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertFalse(unlocked.encrypted());
        assertEquals(3, unlocked.version());

        // 3. Embedded image inspection & in-place image replacement
        BufferedImage imgA = new BufferedImage(80, 40, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream pngA = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(imgA, "png", pngA);
        String urlA = "data:image/png;base64," + Base64.getEncoder().encodeToString(pngA.toByteArray());

        DocumentInfo imgDoc = given()
                .contentType(ContentType.JSON)
                .body(new ImagesToPdfRequest("img-doc.pdf", List.of(urlA)))
                .when().post("/api/documents/from-images")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);

        List<ImageObjectDto> imgs = given()
                .when().get("/api/documents/{id}/images", imgDoc.id())
                .then().statusCode(200)
                .extract().as(new TypeRef<>() {});
        assertEquals(1, imgs.size());
        assertEquals(80, imgs.get(0).widthPx());
        assertEquals(40, imgs.get(0).heightPx());
        assertTrue(imgs.get(0).previewDataUrl().startsWith("data:image/png;base64,"));

        BufferedImage imgB = new BufferedImage(120, 60, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream pngB = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(imgB, "png", pngB);
        String urlB = "data:image/png;base64," + Base64.getEncoder().encodeToString(pngB.toByteArray());

        DocumentInfo replaced = given()
                .contentType(ContentType.JSON)
                .body(new ReplaceImageRequest(imgs.get(0).pageNumber(), imgs.get(0).resourceName(), urlB))
                .when().post("/api/documents/{id}/replace-image", imgDoc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(2, replaced.version());

        List<ImageObjectDto> afterSwap = given()
                .when().get("/api/documents/{id}/images", imgDoc.id())
                .then().statusCode(200)
                .extract().as(new TypeRef<>() {});
        assertEquals(1, afterSwap.size());
        assertEquals(120, afterSwap.get(0).widthPx());
        assertEquals(60, afterSwap.get(0).heightPx());
    }

    @Test
    void testCertifySignatureDiffPipelineOfficeFallbackAndMetrics() {
        // 1. Upload via /from-office using native Markdown fallback + run pipeline (watermark + bates + compress)
        DocumentInfo doc = given()
                .multiPart("file", "notes.md", "# Phase 6 Notes\n\nOriginal paragraph here.".getBytes(), "text/markdown")
                .when().post("/api/documents/from-office")
                .then().statusCode(201)
                .extract().as(DocumentInfo.class);
        assertEquals("notes.pdf", doc.filename());

        PipelineResponse pipe = given()
                .contentType(ContentType.JSON)
                .body(new PipelineRequest(List.of(
                        new PipelineStepRequest("watermark", "DRAFT", null, null, null, null, null),
                        new PipelineStepRequest("bates", null, null, null, null, "P6-", null),
                        new PipelineStepRequest("compress", null, null, null, null, null, null)
                )))
                .when().post("/api/documents/{id}/pipeline", doc.id())
                .then().statusCode(200)
                .extract().as(PipelineResponse.class);
        assertEquals(2, pipe.document().version());
        assertEquals(3, pipe.executedSteps().size());

        // 2. Cryptographic self-signed certification + verification
        DocumentInfo signed = given()
                .contentType(ContentType.JSON)
                .body(new CertifyPdfRequest(null, null, "QA Signer", "Release Approval", "Kochi"))
                .when().post("/api/documents/{id}/certify", doc.id())
                .then().statusCode(200)
                .extract().as(DocumentInfo.class);
        assertEquals(3, signed.version());

        List<DigitalSignatureInfo> sigs = given()
                .when().get("/api/documents/{id}/signatures", doc.id())
                .then().statusCode(200)
                .extract().as(new TypeRef<>() {});
        assertEquals(1, sigs.size());
        assertEquals("QA Signer", sigs.get(0).signerName());
        assertEquals("Release Approval", sigs.get(0).reason());
        assertTrue(sigs.get(0).integrityVerified());

        // 3. Version diff (v1 vs latest v3)
        DocumentDiffResponse diff = given()
                .queryParam("compareVersion", 1)
                .when().get("/api/documents/{id}/diff", doc.id())
                .then().statusCode(200)
                .extract().as(DocumentDiffResponse.class);
        assertEquals(1, diff.leftVersion());
        assertEquals(3, diff.rightVersion());
        assertEquals(1, diff.totalPages());
        assertTrue(diff.pages().get(0).changedPercent() > 0.1);
        assertTrue(diff.pages().get(0).diffPreviewDataUrl().startsWith("data:image/png;base64,"));

        // 4. Prometheus metrics endpoint
        String metrics = given()
                .when().get("/q/metrics")
                .then().statusCode(200)
                .extract().asString();
        assertTrue(metrics.contains("http_server_requests") || metrics.contains("jvm_"));
    }
}
