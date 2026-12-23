package io.github.pdfstudio.rest;

import io.github.pdfstudio.model.PdfDtos.AddTextRequest;
import io.github.pdfstudio.model.PdfDtos.AnnotateRequest;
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
import io.github.pdfstudio.model.PdfDtos.FillFormRequest;
import io.github.pdfstudio.model.PdfDtos.FormFieldDto;
import io.github.pdfstudio.model.PdfDtos.ImageObjectDto;
import io.github.pdfstudio.model.PdfDtos.ImageStampRequest;
import io.github.pdfstudio.model.PdfDtos.ImagesToPdfRequest;
import io.github.pdfstudio.model.PdfDtos.JobInfo;
import io.github.pdfstudio.model.PdfDtos.MergeRequest;
import io.github.pdfstudio.model.PdfDtos.OcrRequest;
import io.github.pdfstudio.model.PdfDtos.OcrResponse;
import io.github.pdfstudio.model.PdfDtos.OrganizeRequest;
import io.github.pdfstudio.model.PdfDtos.PipelineRequest;
import io.github.pdfstudio.model.PdfDtos.PipelineResponse;
import io.github.pdfstudio.model.PdfDtos.PipelineStepRequest;
import io.github.pdfstudio.model.PdfDtos.ProtectPdfRequest;
import io.github.pdfstudio.model.PdfDtos.RedactRequest;
import io.github.pdfstudio.model.PdfDtos.RedactResponse;
import io.github.pdfstudio.model.PdfDtos.ReplaceImageRequest;
import io.github.pdfstudio.model.PdfDtos.SearchRedactRequest;
import io.github.pdfstudio.model.PdfDtos.SearchRedactResponse;
import io.github.pdfstudio.model.PdfDtos.SplitRequest;
import io.github.pdfstudio.model.PdfDtos.TextRunDto;
import io.github.pdfstudio.model.PdfDtos.UnlockPdfRequest;
import io.github.pdfstudio.model.PdfDtos.WatermarkRequest;
import io.github.pdfstudio.service.AsyncJobService;
import io.github.pdfstudio.service.OfficeConversionService;
import io.github.pdfstudio.service.PdfDiffService;
import io.github.pdfstudio.service.PdfInspectionService;
import io.github.pdfstudio.service.PdfManipulationService;
import io.github.pdfstudio.service.PdfManipulationService.EditOutcome;
import io.github.pdfstudio.service.PdfManipulationService.RedactOutcome;
import io.github.pdfstudio.service.PdfManipulationService.SearchRedactOutcome;
import io.github.pdfstudio.service.PdfOcrService;
import io.github.pdfstudio.service.PdfOcrService.OcrResult;
import io.github.pdfstudio.service.PdfSigningService;
import io.github.pdfstudio.storage.DocumentStorageService;
import io.github.pdfstudio.storage.DocumentStorageService.StoredMeta;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.RestForm;
import org.jboss.resteasy.reactive.multipart.FileUpload;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

@Path("/api/documents")
@Produces(MediaType.APPLICATION_JSON)
public class DocumentResource {

    @Inject
    DocumentStorageService storage;

    @Inject
    PdfInspectionService inspection;

    @Inject
    PdfManipulationService manipulation;

    @Inject
    PdfOcrService ocrService;

    @Inject
    AsyncJobService asyncJobService;

    @Inject
    PdfSigningService signingService;

    @Inject
    OfficeConversionService officeConversionService;

    @Inject
    PdfDiffService diffService;

    @POST
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    public Response upload(
            @RestForm("file") FileUpload file,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        if (file == null || file.uploadedFile() == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity("{\"error\":\"Missing multipart field 'file'\"}").build();
        }
        try (InputStream in = Files.newInputStream(file.uploadedFile())) {
            StoredMeta meta = storage.createFromStream(file.fileName(), in, ownerId);
            java.nio.file.Path pdfPath = storage.getCurrentPdfPath(meta.id());
            DocumentInfo info = inspection.inspect(meta, pdfPath);
            return Response.status(Response.Status.CREATED).entity(info).build();
        } catch (IllegalArgumentException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(e.getMessage()).build();
        }
    }

    @GET
    public List<DocumentInfo> list(
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        List<DocumentInfo> docs = new ArrayList<>();
        for (StoredMeta meta : storage.listAll(ownerId)) {
            try {
                docs.add(inspection.inspect(meta, storage.getCurrentPdfPath(meta.id())));
            } catch (Exception ignored) {
            }
        }
        return docs;
    }

    @GET
    @Path("/{id}")
    public DocumentInfo get(
            @PathParam("id") String id,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        StoredMeta meta = storage.getMeta(id, ownerId);
        return inspection.inspect(meta, storage.getCurrentPdfPath(id, ownerId));
    }

    @GET
    @Path("/{id}/file")
    @Produces("application/pdf")
    public Response download(
            @PathParam("id") String id,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String headerOwner,
            @QueryParam("workspace") @DefaultValue("default") String queryWorkspace
    ) throws IOException {
        String ownerId = effectiveOwner(headerOwner, queryWorkspace);
        StoredMeta meta = storage.getMeta(id, ownerId);
        java.nio.file.Path pdfPath = storage.getCurrentPdfPath(id, ownerId);
        return Response.ok(Files.readAllBytes(pdfPath), "application/pdf")
                .header("Content-Disposition", "inline; filename=\"" + meta.filename() + "\"")
                .header("Cache-Control", "no-store")
                .build();
    }

    @DELETE
    @Path("/{id}")
    public Response delete(
            @PathParam("id") String id,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        storage.delete(id, ownerId);
        return Response.noContent().build();
    }

    @POST
    @Path("/{id}/undo")
    public DocumentInfo undo(
            @PathParam("id") String id,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        StoredMeta updated = storage.undo(id, ownerId);
        return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
    }

    @GET
    @Path("/{id}/pages/{page}/text-runs")
    public List<TextRunDto> getTextRuns(@PathParam("id") String id, @PathParam("page") int page) throws IOException {
        return inspection.extractTextRuns(storage.getCurrentPdfPath(id), page);
    }

    @GET
    @Path("/{id}/forms")
    public List<FormFieldDto> getFormFields(@PathParam("id") String id) throws IOException {
        return inspection.extractFormFields(storage.getCurrentPdfPath(id));
    }

    @POST
    @Path("/{id}/forms/fill")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo fillForm(@PathParam("id") String id, FillFormRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("form");
        try {
            manipulation.fillForm(src, request.values(), request.flatten(), tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/add-text")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo addText(@PathParam("id") String id, AddTextRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("addtext");
        try {
            manipulation.addText(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/edit-text")
    @Consumes(MediaType.APPLICATION_JSON)
    public EditTextResponse editText(@PathParam("id") String id, EditTextRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("edittext");
        try {
            EditOutcome outcome = manipulation.editText(src, request.edits(), tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            DocumentInfo info = inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
            return new EditTextResponse(info, outcome.streamEdits(), outcome.overlayFallbacks(), outcome.warnings());
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/split")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response split(
            @PathParam("id") String id,
            SplitRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        StoredMeta srcMeta = storage.getMeta(id, ownerId);
        java.nio.file.Path src = storage.getCurrentPdfPath(id, ownerId);
        java.nio.file.Path tmp = storage.createTempPdfPath("split");
        try {
            manipulation.split(src, request.ranges(), request.pages(), tmp);
            String outName = srcMeta.filename().replaceFirst("(?i)\\.pdf$", "") + "-split.pdf";
            StoredMeta created = storage.createFromPath(outName, tmp, ownerId);
            DocumentInfo info = inspection.inspect(created, storage.getCurrentPdfPath(created.id()));
            return Response.status(Response.Status.CREATED).entity(info).build();
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/merge")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response merge(
            MergeRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        if (request == null || request.documentIds() == null || request.documentIds().size() < 2) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity("{\"error\":\"Provide at least 2 documentIds to merge\"}").build();
        }
        List<java.nio.file.Path> sources = new ArrayList<>();
        for (String docId : request.documentIds()) {
            sources.add(storage.getCurrentPdfPath(docId, ownerId));
        }
        java.nio.file.Path tmp = storage.createTempPdfPath("merge");
        try {
            manipulation.merge(sources, tmp);
            String name = (request.filename() == null || request.filename().isBlank()) ? "merged.pdf" : request.filename();
            StoredMeta created = storage.createFromPath(name, tmp, ownerId);
            DocumentInfo info = inspection.inspect(created, storage.getCurrentPdfPath(created.id()));
            return Response.status(Response.Status.CREATED).entity(info).build();
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/compress")
    public DocumentInfo compress(@PathParam("id") String id) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("compress");
        try {
            manipulation.compress(src, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/ocr")
    @Consumes(MediaType.APPLICATION_JSON)
    public OcrResponse ocr(@PathParam("id") String id, OcrRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("ocr");
        try {
            String lang = request != null ? request.language() : "eng";
            List<Integer> pages = request != null ? request.pages() : null;
            OcrResult result = ocrService.applyOcr(src, tmp, lang, pages);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            DocumentInfo info = inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
            return new OcrResponse(info, result.pagesProcessed(), result.wordsRecognized());
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/add-image")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo addImage(@PathParam("id") String id, ImageStampRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("img");
        try {
            manipulation.addImage(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/annotate")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo annotate(@PathParam("id") String id, AnnotateRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("annot");
        try {
            manipulation.annotate(src, request.annotations(), tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/redact")
    @Consumes(MediaType.APPLICATION_JSON)
    public RedactResponse redact(@PathParam("id") String id, RedactRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("redact");
        try {
            RedactOutcome outcome = manipulation.redact(
                    src,
                    request != null ? request.areas() : List.of(),
                    request != null && request.stripMetadata(),
                    tmp
            );
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            DocumentInfo info = inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
            return new RedactResponse(info, outcome.redactedGlyphs(), outcome.metadataStripped());
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/organize")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo organize(@PathParam("id") String id, OrganizeRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("org");
        try {
            manipulation.organize(src, request != null ? request.pages() : List.of(), tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/watermark")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo watermark(@PathParam("id") String id, WatermarkRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("wm");
        try {
            manipulation.watermark(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/bates")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo bates(@PathParam("id") String id, BatesRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("bates");
        try {
            manipulation.batesNumber(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/crop")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo crop(@PathParam("id") String id, CropRequest request) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("crop");
        try {
            manipulation.crop(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp);
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @GET
    @Path("/{id}/export-images")
    @Produces("application/zip")
    public Response exportImages(
            @PathParam("id") String id,
            @QueryParam("format") @DefaultValue("png") String format,
            @QueryParam("dpi") @DefaultValue("150") float dpi,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String headerOwner,
            @QueryParam("workspace") @DefaultValue("default") String queryWorkspace
    ) throws IOException {
        String ownerId = effectiveOwner(headerOwner, queryWorkspace);
        StoredMeta meta = storage.getMeta(id, ownerId);
        java.nio.file.Path src = storage.getCurrentPdfPath(id, ownerId);
        byte[] zipBytes = manipulation.exportImagesZip(src, format, dpi);
        String zipName = meta.filename().replaceFirst("(?i)\\.pdf$", "") + "-pages.zip";
        return Response.ok(zipBytes, "application/zip")
                .header("Content-Disposition", "attachment; filename=\"" + zipName + "\"")
                .build();
    }

    @POST
    @Path("/from-images")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response fromImages(
            ImagesToPdfRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        if (request == null || request.images() == null || request.images().isEmpty()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity("{\"error\":\"Provide at least 1 image\"}").build();
        }
        java.nio.file.Path tmp = storage.createTempPdfPath("fromimg");
        try {
            manipulation.imagesToPdf(request.images(), tmp);
            String name = (request.filename() == null || request.filename().isBlank())
                    ? "images-combined.pdf"
                    : request.filename();
            StoredMeta created = storage.createFromPath(name, tmp, ownerId);
            DocumentInfo info = inspection.inspect(created, storage.getCurrentPdfPath(created.id()));
            return Response.status(Response.Status.CREATED).entity(info).build();
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/search-redact")
    @Consumes(MediaType.APPLICATION_JSON)
    public SearchRedactResponse searchRedact(@PathParam("id") String id, SearchRedactRequest request)
            throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id);
        java.nio.file.Path tmp = storage.createTempPdfPath("sredact");
        try {
            SearchRedactOutcome outcome = manipulation.searchAndRedact(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp, "search-redact");
            DocumentInfo info = inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
            return new SearchRedactResponse(
                    info,
                    outcome.matchesFound(),
                    outcome.pagesAffected(),
                    outcome.redactedGlyphs(),
                    outcome.metadataStripped()
            );
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/convert-to-pdf")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response convertToPdf(
            ConvertToPdfRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        if (request == null || request.content() == null || request.content().isBlank()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity("{\"error\":\"Content cannot be empty\"}").build();
        }
        java.nio.file.Path tmp = storage.createTempPdfPath("conv");
        try {
            manipulation.convertToPdf(request, tmp);
            String name = (request.filename() == null || request.filename().isBlank())
                    ? "converted.pdf"
                    : request.filename();
            StoredMeta created = storage.createFromPath(name, tmp, ownerId);
            DocumentInfo info = inspection.inspect(created, storage.getCurrentPdfPath(created.id()));
            return Response.status(Response.Status.CREATED).entity(info).build();
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/jobs/ocr")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response enqueueOcr(
            @PathParam("id") String id,
            OcrRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) {
        String lang = request != null ? request.language() : "eng";
        List<Integer> pages = request != null ? request.pages() : null;
        JobInfo job = asyncJobService.submitOcrJob(id, ownerId, lang, pages);
        return Response.accepted(job).build();
    }

    @POST
    @Path("/{id}/jobs/compress")
    public Response enqueueCompress(
            @PathParam("id") String id,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) {
        JobInfo job = asyncJobService.submitCompressJob(id, ownerId);
        return Response.accepted(job).build();
    }

    @POST
    @Path("/{id}/protect")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo protect(
            @PathParam("id") String id,
            ProtectPdfRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id, ownerId);
        java.nio.file.Path tmp = storage.createTempPdfPath("protect");
        try {
            manipulation.protectPdf(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp, "protect");
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/unlock")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo unlock(
            @PathParam("id") String id,
            UnlockPdfRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id, ownerId);
        java.nio.file.Path tmp = storage.createTempPdfPath("unlock");
        try {
            manipulation.unlockPdf(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp, "unlock");
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @GET
    @Path("/{id}/images")
    public List<ImageObjectDto> listImages(
            @PathParam("id") String id,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        return inspection.extractImages(storage.getCurrentPdfPath(id, ownerId));
    }

    @POST
    @Path("/{id}/replace-image")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo replaceImage(
            @PathParam("id") String id,
            ReplaceImageRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id, ownerId);
        java.nio.file.Path tmp = storage.createTempPdfPath("repimg");
        try {
            manipulation.replaceImage(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp, "replace-image");
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @GET
    @Path("/{id}/extract-text")
    public ExtractedTextResponse extractText(
            @PathParam("id") String id,
            @QueryParam("format") @DefaultValue("text") String format,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String headerOwner,
            @QueryParam("workspace") @DefaultValue("default") String queryWorkspace
    ) throws IOException {
        String ownerId = effectiveOwner(headerOwner, queryWorkspace);
        String content = inspection.extractText(storage.getCurrentPdfPath(id, ownerId), format);
        return new ExtractedTextResponse(format, content);
    }

    @POST
    @Path("/from-office")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    public Response fromOffice(
            @RestForm("file") FileUpload file,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        if (file == null || file.uploadedFile() == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity("{\"error\":\"Missing multipart field 'file'\"}").build();
        }
        String original = file.fileName() != null ? file.fileName() : "office-doc.docx";
        String outName = original.replaceFirst("\\.[^.]+$", "") + ".pdf";
        java.nio.file.Path tmp = storage.createTempPdfPath("office");
        try {
            byte[] raw = Files.readAllBytes(file.uploadedFile());
            officeConversionService.convertToPdf(original, raw, tmp);
            StoredMeta created = storage.createFromPath(outName, tmp, ownerId);
            DocumentInfo info = inspection.inspect(created, storage.getCurrentPdfPath(created.id()));
            return Response.status(Response.Status.CREATED).entity(info).build();
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @POST
    @Path("/{id}/certify")
    @Consumes(MediaType.APPLICATION_JSON)
    public DocumentInfo certify(
            @PathParam("id") String id,
            CertifyPdfRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        java.nio.file.Path src = storage.getCurrentPdfPath(id, ownerId);
        java.nio.file.Path tmp = storage.createTempPdfPath("cert");
        try {
            signingService.signPdf(src, request, tmp);
            StoredMeta updated = storage.commitNewVersion(id, tmp, "certify");
            return inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @GET
    @Path("/{id}/signatures")
    public List<DigitalSignatureInfo> signatures(
            @PathParam("id") String id,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        return signingService.verifySignatures(storage.getCurrentPdfPath(id, ownerId));
    }

    @GET
    @Path("/{id}/diff")
    public DocumentDiffResponse diff(
            @PathParam("id") String id,
            @QueryParam("compareVersion") @DefaultValue("1") int compareVersion,
            @QueryParam("otherId") String otherId,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        StoredMeta currentMeta = storage.getMeta(id, ownerId);
        java.nio.file.Path rightPdf = storage.getCurrentPdfPath(id, ownerId);
        if (otherId != null && !otherId.isBlank()) {
            StoredMeta leftMeta = storage.getMeta(otherId, ownerId);
            java.nio.file.Path leftPdf = storage.getCurrentPdfPath(otherId, ownerId);
            return diffService.compare(leftPdf, leftMeta.version(), rightPdf, currentMeta.version());
        }
        int targetVer = Math.max(1, Math.min(compareVersion, currentMeta.version()));
        java.nio.file.Path leftPdf = storage.getPdfPath(id, targetVer);
        return diffService.compare(leftPdf, targetVer, rightPdf, currentMeta.version());
    }

    @POST
    @Path("/{id}/pipeline")
    @Consumes(MediaType.APPLICATION_JSON)
    public PipelineResponse runPipeline(
            @PathParam("id") String id,
            PipelineRequest request,
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) throws IOException {
        if (request == null || request.steps() == null || request.steps().isEmpty()) {
            throw new IllegalArgumentException("Pipeline requires at least one step");
        }
        java.nio.file.Path src = storage.getCurrentPdfPath(id, ownerId);
        java.nio.file.Path current = storage.createTempPdfPath("pipe-cur");
        java.nio.file.Path next = storage.createTempPdfPath("pipe-next");
        Files.copy(src, current, java.nio.file.StandardCopyOption.REPLACE_EXISTING);

        List<String> executed = new ArrayList<>();
        try {
            for (PipelineStepRequest step : request.steps()) {
                if (step == null || step.type() == null) continue;
                String kind = step.type().trim().toLowerCase();
                switch (kind) {
                    case "search-redact" -> {
                        if (step.query() == null || step.query().isBlank()) break;
                        try {
                            SearchRedactOutcome sr = manipulation.searchAndRedact(
                                    current,
                                    new SearchRedactRequest(step.query(), Boolean.TRUE.equals(step.regex()), false, true),
                                    next
                            );
                            Files.copy(next, current, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                            executed.add("Search & Redact (" + sr.matchesFound() + " matches)");
                        } catch (IllegalArgumentException noMatches) {
                            executed.add("Search & Redact (0 matches)");
                        }
                    }
                    case "watermark" -> {
                        String wm = (step.text() != null && !step.text().isBlank()) ? step.text() : "CONFIDENTIAL";
                        manipulation.watermark(current, new WatermarkRequest(wm, 0.22f, 44f, 45f, "#64748b", null), next);
                        Files.copy(next, current, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        executed.add("Watermark (" + wm + ")");
                    }
                    case "bates" -> {
                        String prefix = step.prefix() != null ? step.prefix() : "DOC-";
                        manipulation.batesNumber(current, new BatesRequest(prefix, 1, 4, "bottom-right", 10f, "#334155", null), next);
                        Files.copy(next, current, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        executed.add("Bates (" + (prefix.isEmpty() ? "Page X of Y" : prefix) + ")");
                    }
                    case "ocr" -> {
                        String lang = (step.language() != null && !step.language().isBlank()) ? step.language() : "eng";
                        OcrResult res = ocrService.applyOcr(current, next, lang, null);
                        Files.copy(next, current, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        executed.add("OCR (" + res.wordsRecognized() + " words)");
                    }
                    case "compress" -> {
                        manipulation.compress(current, next);
                        Files.copy(next, current, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        executed.add("Compress");
                    }
                    case "protect" -> {
                        if (step.userPassword() == null || step.userPassword().isEmpty()) {
                            throw new IllegalArgumentException("Protect step requires userPassword");
                        }
                        manipulation.protectPdf(current, new ProtectPdfRequest(step.userPassword(), step.userPassword(), true, false, false), next);
                        Files.copy(next, current, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        executed.add("Protect (AES-256)");
                    }
                    default -> throw new IllegalArgumentException("Unsupported pipeline step: " + step.type());
                }
            }
            if (executed.isEmpty()) {
                throw new IllegalArgumentException("No valid pipeline steps were executed");
            }
            StoredMeta updated = storage.commitNewVersion(id, current, "pipeline");
            DocumentInfo info = inspection.inspect(updated, storage.getPdfPath(id, updated.version()));
            return new PipelineResponse(info, executed);
        } finally {
            Files.deleteIfExists(current);
            Files.deleteIfExists(next);
        }
    }

    private static String effectiveOwner(String headerOwner, String queryWorkspace) {
        if (headerOwner != null && !headerOwner.isBlank() && !"default".equals(headerOwner)) {
            return headerOwner.trim();
        }
        if (queryWorkspace != null && !queryWorkspace.isBlank()) {
            return queryWorkspace.trim();
        }
        return "default";
    }
}
