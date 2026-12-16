package io.github.pdfstudio.rest;

import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.ExceptionMapper;
import jakarta.ws.rs.ext.Provider;

import java.util.Map;

@Provider
public class RestExceptionMapper implements ExceptionMapper<IllegalArgumentException> {
    @Override
    public Response toResponse(IllegalArgumentException exception) {
        String msg = exception.getMessage() != null ? exception.getMessage() : "Invalid request";
        Response.Status status = msg.startsWith("Document not found")
                ? Response.Status.NOT_FOUND
                : Response.Status.BAD_REQUEST;
        return Response.status(status)
                .type(MediaType.APPLICATION_JSON)
                .entity(Map.of("error", msg))
                .build();
    }
}
