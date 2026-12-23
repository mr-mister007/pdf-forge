package io.github.pdfstudio.service;

import io.github.pdfstudio.model.PdfDtos.ConvertToPdfRequest;
import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.UUID;

/**
 * Converts Office documents (DOCX, XLSX, PPTX, ODT, RTF, CSV, HTML) to PDF via Gotenberg (LibreOffice),
 * with native fallback for HTML, Markdown, and plain text when Gotenberg is offline.
 */
@ApplicationScoped
public class OfficeConversionService {

    @ConfigProperty(name = "pdfstudio.gotenberg.url", defaultValue = "http://localhost:3001")
    String gotenbergUrl;

    @Inject
    PdfManipulationService manipulation;

    private HttpClient httpClient;

    @PostConstruct
    void init() {
        httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public void convertToPdf(String originalFilename, byte[] fileBytes, Path destPdf) throws IOException {
        if (fileBytes == null || fileBytes.length == 0) {
            throw new IllegalArgumentException("Uploaded Office file is empty");
        }
        String name = (originalFilename == null || originalFilename.isBlank()) ? "document.docx" : originalFilename;
        String lower = name.toLowerCase();

        // Try Gotenberg LibreOffice conversion first for all supported office formats
        try {
            byte[] pdfBytes = callGotenbergLibreOffice(name, fileBytes);
            Files.write(destPdf, pdfBytes);
            return;
        } catch (IOException e) {
            // Native SAMBox fallback for text/markdown/html if Gotenberg sidecar isn't running
            if (lower.endsWith(".html") || lower.endsWith(".htm")) {
                manipulation.convertToPdf(new ConvertToPdfRequest(name, new String(fileBytes, StandardCharsets.UTF_8), "html"), destPdf);
                return;
            }
            if (lower.endsWith(".md") || lower.endsWith(".markdown")) {
                manipulation.convertToPdf(new ConvertToPdfRequest(name, new String(fileBytes, StandardCharsets.UTF_8), "markdown"), destPdf);
                return;
            }
            if (lower.endsWith(".txt") || lower.endsWith(".csv")) {
                manipulation.convertToPdf(new ConvertToPdfRequest(name, new String(fileBytes, StandardCharsets.UTF_8), "text"), destPdf);
                return;
            }
            throw new IllegalArgumentException("Office converter (Gotenberg) unavailable at " + gotenbergUrl + ": " + e.getMessage());
        }
    }

    private byte[] callGotenbergLibreOffice(String filename, byte[] fileBytes) throws IOException {
        String boundary = "----PdfForgeBoundary" + UUID.randomUUID().toString().replace("-", "");
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        String safeName = Path.of(filename).getFileName().toString().replace("\"", "_");

        body.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(("Content-Disposition: form-data; name=\"files\"; filename=\"" + safeName + "\"\r\n").getBytes(StandardCharsets.UTF_8));
        body.write("Content-Type: application/octet-stream\r\n\r\n".getBytes(StandardCharsets.UTF_8));
        body.write(fileBytes);
        body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

        String base = gotenbergUrl.endsWith("/") ? gotenbergUrl.substring(0, gotenbergUrl.length() - 1) : gotenbergUrl;
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(base + "/forms/libreoffice/convert"))
                .timeout(Duration.ofSeconds(60))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
                .build();

        try {
            HttpResponse<byte[]> res = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw new IOException("Gotenberg returned HTTP " + res.statusCode());
            }
            return res.body();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Gotenberg request interrupted", e);
        }
    }
}
