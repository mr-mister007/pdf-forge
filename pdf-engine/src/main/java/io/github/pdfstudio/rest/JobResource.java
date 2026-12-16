package io.github.pdfstudio.rest;

import io.github.pdfstudio.model.PdfDtos.JobInfo;
import io.github.pdfstudio.service.AsyncJobService;
import jakarta.inject.Inject;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;

import java.util.List;

@Path("/api/jobs")
@Produces(MediaType.APPLICATION_JSON)
public class JobResource {

    @Inject
    AsyncJobService jobService;

    @GET
    public List<JobInfo> list(
            @HeaderParam("X-Workspace-User") @DefaultValue("default") String ownerId
    ) {
        return jobService.listRecent(ownerId);
    }

    @GET
    @Path("/{jobId}")
    public JobInfo get(@PathParam("jobId") String jobId) {
        return jobService.getJob(jobId);
    }
}
