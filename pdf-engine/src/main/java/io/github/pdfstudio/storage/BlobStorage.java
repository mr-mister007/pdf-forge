package io.github.pdfstudio.storage;

import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;

/**
 * Pluggable PDF blob storage supporting local filesystem and SeaweedFS Filer HTTP API.
 */
@ApplicationScoped
public class BlobStorage {

    @ConfigProperty(name = "pdfstudio.blob.mode", defaultValue = "local")
    String blobMode;

    @ConfigProperty(name = "pdfstudio.seaweed.filer-url", defaultValue = "http://localhost:8888")
    String seaweedFilerUrl;

    @ConfigProperty(name = "pdfstudio.storage.dir", defaultValue = "./data/documents")
    String storageDirConfig;

    private Path localRoot;
    private HttpClient httpClient;

    @PostConstruct
    void init() throws IOException {
        localRoot = Path.of(storageDirConfig).toAbsolutePath().normalize();
        Files.createDirectories(localRoot);
        httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public boolean isSeaweedMode() {
        return "seaweed".equalsIgnoreCase(blobMode);
    }

    public void put(String key, Path sourceFile) throws IOException {
        if (isSeaweedMode()) {
            byte[] bytes = Files.readAllBytes(sourceFile);
            putSeaweed(key, bytes);
        } else {
            Path dest = localPath(key);
            Files.createDirectories(dest.getParent());
            Files.copy(sourceFile, dest, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    public void copyToLocal(String key, Path destFile) throws IOException {
        if (isSeaweedMode()) {
            byte[] bytes = getSeaweed(key);
            Files.write(destFile, bytes);
        } else {
            Path src = localPath(key);
            if (!Files.exists(src)) {
                throw new IllegalArgumentException("Blob missing: " + key);
            }
            Files.copy(src, destFile, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    public byte[] readAllBytes(String key) throws IOException {
        if (isSeaweedMode()) {
            return getSeaweed(key);
        }
        Path src = localPath(key);
        if (!Files.exists(src)) {
            throw new IllegalArgumentException("Blob missing: " + key);
        }
        return Files.readAllBytes(src);
    }

    public void delete(String key) throws IOException {
        if (isSeaweedMode()) {
            try {
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(seaweedUri(key))
                        .timeout(Duration.ofSeconds(10))
                        .DELETE()
                        .build();
                httpClient.send(req, HttpResponse.BodyHandlers.discarding());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        } else {
            Files.deleteIfExists(localPath(key));
        }
    }

    public Path getLocalRoot() {
        return localRoot;
    }

    private Path localPath(String key) {
        Path p = localRoot.resolve(key).normalize();
        if (!p.startsWith(localRoot)) {
            throw new IllegalArgumentException("Invalid storage key: " + key);
        }
        return p;
    }

    private URI seaweedUri(String key) {
        String base = seaweedFilerUrl.endsWith("/")
                ? seaweedFilerUrl.substring(0, seaweedFilerUrl.length() - 1)
                : seaweedFilerUrl;
        String cleanKey = key.startsWith("/") ? key.substring(1) : key;
        return URI.create(base + "/pdfstudio/" + cleanKey);
    }

    private void putSeaweed(String key, byte[] bytes) throws IOException {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(seaweedUri(key))
                    .timeout(Duration.ofSeconds(30))
                    .header("Content-Type", "application/pdf")
                    .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes))
                    .build();
            HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw new IOException("SeaweedFS PUT failed (" + res.statusCode() + "): " + res.body());
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("SeaweedFS PUT interrupted", e);
        }
    }

    private byte[] getSeaweed(String key) throws IOException {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(seaweedUri(key))
                    .timeout(Duration.ofSeconds(30))
                    .GET()
                    .build();
            HttpResponse<byte[]> res = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (res.statusCode() == 404) {
                throw new IllegalArgumentException("Blob missing in SeaweedFS: " + key);
            }
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw new IOException("SeaweedFS GET failed (" + res.statusCode() + ")");
            }
            return res.body();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("SeaweedFS GET interrupted", e);
        }
    }
}
