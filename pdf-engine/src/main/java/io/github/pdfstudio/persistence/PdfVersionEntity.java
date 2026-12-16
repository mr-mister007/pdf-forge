package io.github.pdfstudio.persistence;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.List;

@Entity
@Table(name = "pdf_versions")
public class PdfVersionEntity extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "document_id", nullable = false, length = 64)
    public String documentId;

    @Column(nullable = false)
    public int version;

    @Column(name = "storage_key", nullable = false, length = 256)
    public String storageKey;

    @Column(nullable = false, length = 64)
    public String action;

    @Column(name = "size_bytes", nullable = false)
    public long sizeBytes;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    public static PdfVersionEntity findVersion(String documentId, int version) {
        return find("documentId = ?1 and version = ?2", documentId, version).firstResult();
    }

    public static List<PdfVersionEntity> listForDocument(String documentId) {
        return list("documentId = ?1 order by version asc", documentId);
    }
}
