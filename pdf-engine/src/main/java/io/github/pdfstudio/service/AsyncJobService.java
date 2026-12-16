package io.github.pdfstudio.service;

import io.github.pdfstudio.cache.RedisCacheService;
import io.github.pdfstudio.model.PdfDtos.JobInfo;
import io.github.pdfstudio.persistence.AsyncJobEntity;
import io.github.pdfstudio.service.PdfOcrService.OcrResult;
import io.github.pdfstudio.storage.DocumentStorageService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import org.eclipse.microprofile.context.ManagedExecutor;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class AsyncJobService {

    @Inject
    ManagedExecutor executor;

    @Inject
    DocumentStorageService storage;

    @Inject
    PdfOcrService ocrService;

    @Inject
    PdfManipulationService manipulationService;

    @Inject
    RedisCacheService redis;

    public JobInfo submitOcrJob(String docId, String ownerId, String language, List<Integer> pages) {
        storage.getMeta(docId, ownerId);
        JobInfo created = createJob(docId, ownerId, "OCR", "Queued OCR job");

        executor.submit(() -> runJob(created.id(), () -> {
            Path src = storage.getCurrentPdfPath(docId);
            Path tmp = storage.createTempPdfPath("async-ocr");
            try {
                OcrResult res = ocrService.applyOcr(src, tmp, language, pages);
                storage.commitNewVersion(docId, tmp, "ocr");
                return "OCR finished: " + res.pagesProcessed() + " page(s), "
                        + res.wordsRecognized() + " words recognized";
            } finally {
                Files.deleteIfExists(tmp);
            }
        }));

        return created;
    }

    public JobInfo submitCompressJob(String docId, String ownerId) {
        storage.getMeta(docId, ownerId);
        JobInfo created = createJob(docId, ownerId, "COMPRESS", "Queued compression job");

        executor.submit(() -> runJob(created.id(), () -> {
            Path src = storage.getCurrentPdfPath(docId);
            long before = Files.size(src);
            Path tmp = storage.createTempPdfPath("async-compress");
            try {
                manipulationService.compress(src, tmp);
                long after = Files.size(tmp);
                storage.commitNewVersion(docId, tmp, "compress");
                return String.format("Compressed: %.1f KB -> %.1f KB", before / 1024.0, after / 1024.0);
            } finally {
                Files.deleteIfExists(tmp);
            }
        }));

        return created;
    }

    @Transactional
    public JobInfo getJob(String jobId) {
        AsyncJobEntity entity = AsyncJobEntity.findById(UUID.fromString(jobId).toString());
        if (entity == null) {
            throw new IllegalArgumentException("Job not found: " + jobId);
        }
        return toInfo(entity);
    }

    @Transactional
    public List<JobInfo> listRecent(String ownerId) {
        String owner = (ownerId == null || ownerId.isBlank()) ? "default" : ownerId.trim();
        return AsyncJobEntity.listRecentByOwner(owner)
                .stream()
                .map(AsyncJobService::toInfo)
                .toList();
    }

    private JobInfo createJob(String docId, String ownerId, String jobType, String msg) {
        String jobId = UUID.randomUUID().toString();
        String owner = (ownerId == null || ownerId.isBlank()) ? "default" : ownerId.trim();
        AsyncJobEntity job = QuarkusTransaction.requiringNew().call(() -> {
            AsyncJobEntity e = new AsyncJobEntity();
            e.id = jobId;
            e.documentId = docId;
            e.ownerId = owner;
            e.jobType = jobType;
            e.status = "PENDING";
            e.message = msg;
            e.createdAt = Instant.now();
            e.persist();
            return e;
        });
        redis.set("job:" + jobId, "PENDING", Duration.ofMinutes(15));
        return toInfo(job);
    }

    @FunctionalInterface
    private interface JobTask {
        String run() throws Exception;
    }

    private void runJob(String jobId, JobTask task) {
        QuarkusTransaction.requiringNew().run(() -> {
            AsyncJobEntity e = AsyncJobEntity.findById(jobId);
            if (e != null) {
                e.status = "RUNNING";
                e.message = "Processing...";
                e.persist();
            }
        });
        redis.set("job:" + jobId, "RUNNING", Duration.ofMinutes(15));

        try {
            String summary = task.run();
            QuarkusTransaction.requiringNew().run(() -> {
                AsyncJobEntity e = AsyncJobEntity.findById(jobId);
                if (e != null) {
                    e.status = "SUCCEEDED";
                    e.message = summary;
                    e.completedAt = Instant.now();
                    e.persist();
                }
            });
            redis.set("job:" + jobId, "SUCCEEDED", Duration.ofMinutes(15));
        } catch (Exception ex) {
            String err = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
            if (err.length() > 480) err = err.substring(0, 480);
            final String finalErr = err;
            QuarkusTransaction.requiringNew().run(() -> {
                AsyncJobEntity e = AsyncJobEntity.findById(jobId);
                if (e != null) {
                    e.status = "FAILED";
                    e.message = finalErr;
                    e.completedAt = Instant.now();
                    e.persist();
                }
            });
            redis.set("job:" + jobId, "FAILED", Duration.ofMinutes(15));
        }
    }

    private static JobInfo toInfo(AsyncJobEntity e) {
        return new JobInfo(
                e.id,
                e.documentId,
                e.jobType,
                e.status,
                e.message,
                e.createdAt != null ? e.createdAt.toString() : null,
                e.completedAt != null ? e.completedAt.toString() : null
        );
    }
}
