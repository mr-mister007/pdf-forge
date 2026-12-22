package io.github.pdfstudio.storage;

import io.github.pdfstudio.persistence.PdfDocumentEntity;
import io.github.pdfstudio.persistence.PdfVersionEntity;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import org.sejda.io.SeekableSources;
import org.sejda.sambox.input.PDFParser;
import org.sejda.sambox.pdmodel.PDDocument;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Properties;
import java.util.UUID;

@ApplicationScoped
public class DocumentStorageService {

    public record StoredMeta(String id, String filename, int version, String ownerId, int pageCount) {
        public StoredMeta(String id, String filename, int version) {
            this(id, filename, version, "default", 1);
        }

        public StoredMeta(String id, String filename, int version, String ownerId) {
            this(id, filename, version, ownerId, 1);
        }
    }

    @Inject
    BlobStorage blobStorage;

    @Transactional
    void onStart(@Observes StartupEvent ev) {
        try {
            migrateLegacyLocalDocuments();
        } catch (Exception ignored) {
        }
    }

    public StoredMeta createFromStream(String filename, InputStream in) throws IOException {
        return createFromStream(filename, in, "default");
    }

    @Transactional
    public StoredMeta createFromStream(String filename, InputStream in, String ownerId) throws IOException {
        String id = UUID.randomUUID().toString();
        Path tmp = createTempPdfPath("upload");
        try {
            Files.copy(in, tmp, StandardCopyOption.REPLACE_EXISTING);
            return persistNewDocument(id, sanitizeFilename(filename), normalizeOwner(ownerId), tmp);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    public StoredMeta createFromPath(String filename, Path sourcePdf) throws IOException {
        return createFromPath(filename, sourcePdf, "default");
    }

    @Transactional
    public StoredMeta createFromPath(String filename, Path sourcePdf, String ownerId) throws IOException {
        String id = UUID.randomUUID().toString();
        return persistNewDocument(id, sanitizeFilename(filename), normalizeOwner(ownerId), sourcePdf);
    }

    public StoredMeta commitNewVersion(String id, Path updatedPdf) throws IOException {
        return commitNewVersion(id, updatedPdf, "edit");
    }

    @Transactional
    public StoredMeta commitNewVersion(String id, Path updatedPdf, String action) throws IOException {
        PdfDocumentEntity doc = requireEntity(id);
        int nextVersion = doc.currentVersion + 1;
        String key = storageKey(id, nextVersion);

        blobStorage.put(key, updatedPdf);
        writeLocalCache(key, updatedPdf);

        long size = Files.size(updatedPdf);
        int detectedPages = countPages(updatedPdf);
        int pageCount = detectedPages > 0 ? detectedPages : Math.max(1, doc.pageCount);
        Instant now = Instant.now();

        PdfVersionEntity ver = new PdfVersionEntity();
        ver.documentId = id;
        ver.version = nextVersion;
        ver.storageKey = key;
        ver.action = action != null ? action : "edit";
        ver.sizeBytes = size;
        ver.createdAt = now;
        ver.persist();

        doc.currentVersion = nextVersion;
        doc.pageCount = pageCount;
        doc.sizeBytes = size;
        doc.updatedAt = now;
        doc.persist();

        return toMeta(doc);
    }

    @Transactional
    public StoredMeta undo(String id) throws IOException {
        PdfDocumentEntity doc = requireEntity(id);
        if (doc.currentVersion <= 1) {
            return toMeta(doc);
        }
        int obsoleteVersion = doc.currentVersion;
        PdfVersionEntity obsolete = PdfVersionEntity.findVersion(id, obsoleteVersion);
        if (obsolete != null) {
            blobStorage.delete(obsolete.storageKey);
            deleteLocalCache(obsolete.storageKey);
            obsolete.delete();
        }

        int prevVersion = obsoleteVersion - 1;
        PdfVersionEntity prev = PdfVersionEntity.findVersion(id, prevVersion);
        doc.currentVersion = prevVersion;
        if (prev != null) {
            doc.sizeBytes = prev.sizeBytes;
            Path prevPath = getPdfPathByKey(prev.storageKey);
            doc.pageCount = countPages(prevPath);
        }
        doc.updatedAt = Instant.now();
        doc.persist();

        return toMeta(doc);
    }

    @Transactional
    public StoredMeta getMeta(String id) {
        return toMeta(requireEntity(id));
    }

    @Transactional
    public StoredMeta getMeta(String id, String ownerId) {
        return toMeta(requireOwnedEntity(id, ownerId));
    }

    @Transactional
    public Path getCurrentPdfPath(String id) throws IOException {
        PdfDocumentEntity doc = requireEntity(id);
        return getPdfPathByKey(storageKey(doc.id, doc.currentVersion));
    }

    @Transactional
    public Path getCurrentPdfPath(String id, String ownerId) throws IOException {
        PdfDocumentEntity doc = requireOwnedEntity(id, ownerId);
        return getPdfPathByKey(storageKey(doc.id, doc.currentVersion));
    }

    @Transactional
    public StoredMeta undo(String id, String ownerId) throws IOException {
        requireOwnedEntity(id, ownerId);
        return undo(id);
    }

    @Transactional
    public void delete(String id, String ownerId) throws IOException {
        requireOwnedEntity(id, ownerId);
        delete(id);
    }

    public Path getPdfPath(String id, int version) throws IOException {
        return getPdfPathByKey(storageKey(validateUuid(id), version));
    }

    @Transactional
    public List<StoredMeta> listAll() {
        return listAll("default");
    }

    @Transactional
    public List<StoredMeta> listAll(String ownerId) {
        return PdfDocumentEntity.listByOwner(normalizeOwner(ownerId))
                .stream()
                .map(DocumentStorageService::toMeta)
                .toList();
    }

    @Transactional
    public void delete(String id) throws IOException {
        String validId = validateUuid(id);
        PdfDocumentEntity doc = PdfDocumentEntity.findById(validId);
        if (doc != null) {
            for (PdfVersionEntity ver : PdfVersionEntity.listForDocument(validId)) {
                blobStorage.delete(ver.storageKey);
                deleteLocalCache(ver.storageKey);
                ver.delete();
            }
            doc.delete();
        }
        Path legacyDir = blobStorage.getLocalRoot().resolve(validId);
        deleteDirectoryQuietly(legacyDir);
    }

    public Path createTempPdfPath(String prefix) throws IOException {
        return Files.createTempFile(blobStorage.getLocalRoot(), prefix + "-", ".pdf");
    }

    private StoredMeta persistNewDocument(String id, String filename, String ownerId, Path sourcePdf) throws IOException {
        String key = storageKey(id, 1);
        blobStorage.put(key, sourcePdf);
        writeLocalCache(key, sourcePdf);

        long size = Files.size(sourcePdf);
        int detectedPages = countPages(sourcePdf);
        int pageCount = detectedPages > 0 ? detectedPages : 1;
        Instant now = Instant.now();

        PdfDocumentEntity doc = new PdfDocumentEntity();
        doc.id = id;
        doc.filename = filename;
        doc.ownerId = ownerId;
        doc.currentVersion = 1;
        doc.pageCount = pageCount;
        doc.sizeBytes = size;
        doc.createdAt = now;
        doc.updatedAt = now;
        doc.persist();

        PdfVersionEntity ver = new PdfVersionEntity();
        ver.documentId = id;
        ver.version = 1;
        ver.storageKey = key;
        ver.action = "upload";
        ver.sizeBytes = size;
        ver.createdAt = now;
        ver.persist();

        return toMeta(doc);
    }

    private Path getPdfPathByKey(String key) throws IOException {
        Path cached = cachePath(key);
        if (Files.exists(cached)) {
            return cached;
        }
        Files.createDirectories(cached.getParent());
        blobStorage.copyToLocal(key, cached);
        return cached;
    }

    private void writeLocalCache(String key, Path src) throws IOException {
        if (!blobStorage.isSeaweedMode()) {
            return;
        }
        Path cached = cachePath(key);
        Files.createDirectories(cached.getParent());
        Files.copy(src, cached, StandardCopyOption.REPLACE_EXISTING);
    }

    private void deleteLocalCache(String key) {
        try {
            Files.deleteIfExists(cachePath(key));
        } catch (IOException ignored) {
        }
    }

    private Path cachePath(String key) {
        if (!blobStorage.isSeaweedMode()) {
            return blobStorage.getLocalRoot().resolve(key).normalize();
        }
        return blobStorage.getLocalRoot().resolve(".cache").resolve(key).normalize();
    }

    private void migrateLegacyLocalDocuments() throws IOException {
        Path root = blobStorage.getLocalRoot();
        if (!Files.exists(root)) return;
        try (var stream = Files.list(root)) {
            for (Path dir : stream.toList()) {
                Path metaFile = dir.resolve("meta.properties");
                if (!Files.isDirectory(dir) || !Files.exists(metaFile)) continue;

                String id = dir.getFileName().toString();
                try {
                    UUID.fromString(id);
                } catch (IllegalArgumentException e) {
                    continue;
                }
                if (PdfDocumentEntity.findById(id) != null) continue;

                Properties props = new Properties();
                try (InputStream in = Files.newInputStream(metaFile)) {
                    props.load(in);
                }
                String filename = props.getProperty("filename", "document.pdf");
                int version = Integer.parseInt(props.getProperty("version", "1"));
                Path currentPdf = dir.resolve("v" + version + ".pdf");
                if (!Files.exists(currentPdf)) continue;

                Instant now = Instant.now();
                PdfDocumentEntity doc = new PdfDocumentEntity();
                doc.id = id;
                doc.filename = filename;
                doc.ownerId = "default";
                doc.currentVersion = version;
                int migratedPages = countPages(currentPdf);
                doc.pageCount = migratedPages > 0 ? migratedPages : 1;
                doc.sizeBytes = Files.size(currentPdf);
                doc.createdAt = now;
                doc.updatedAt = now;
                doc.persist();

                for (int v = 1; v <= version; v++) {
                    Path vFile = dir.resolve("v" + v + ".pdf");
                    if (!Files.exists(vFile)) continue;
                    String key = storageKey(id, v);
                    blobStorage.put(key, vFile);
                    PdfVersionEntity ver = new PdfVersionEntity();
                    ver.documentId = id;
                    ver.version = v;
                    ver.storageKey = key;
                    ver.action = v == 1 ? "upload" : "edit";
                    ver.sizeBytes = Files.size(vFile);
                    ver.createdAt = now;
                    ver.persist();
                }
            }
        }
    }

    private static int countPages(Path pdf) {
        try (PDDocument parsed = PDFParser.parse(SeekableSources.seekableSourceFrom(pdf))) {
            return parsed.getNumberOfPages();
        } catch (Exception e) {
            return -1;
        }
    }

    private static PdfDocumentEntity requireEntity(String id) {
        PdfDocumentEntity doc = PdfDocumentEntity.findById(validateUuid(id));
        if (doc == null) {
            throw new IllegalArgumentException("Document not found: " + id);
        }
        return doc;
    }

    private static PdfDocumentEntity requireOwnedEntity(String id, String ownerId) {
        String validId = validateUuid(id);
        String normalized = normalizeOwner(ownerId);
        PdfDocumentEntity doc = PdfDocumentEntity.findByIdAndOwner(validId, normalized);
        if (doc == null) {
            throw new IllegalArgumentException("Document not found: " + id);
        }
        return doc;
    }

    private static StoredMeta toMeta(PdfDocumentEntity doc) {
        return new StoredMeta(doc.id, doc.filename, doc.currentVersion, doc.ownerId, doc.pageCount);
    }

    private static String storageKey(String id, int version) {
        return id + "/v" + version + ".pdf";
    }

    private static String validateUuid(String id) {
        return UUID.fromString(id).toString();
    }

    private static String normalizeOwner(String ownerId) {
        return (ownerId == null || ownerId.isBlank()) ? "default" : ownerId.trim();
    }

    private static void deleteDirectoryQuietly(Path dir) {
        if (!Files.exists(dir)) return;
        try (var walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                }
            });
        } catch (IOException ignored) {
        }
    }

    private static String sanitizeFilename(String filename) {
        if (filename == null || filename.isBlank()) {
            return "document.pdf";
        }
        String base = Path.of(filename).getFileName().toString().replaceAll("[^a-zA-Z0-9._-]", "_");
        return base.toLowerCase().endsWith(".pdf") ? base : base + ".pdf";
    }
}
