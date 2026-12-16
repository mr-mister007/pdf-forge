package io.github.pdfstudio.persistence;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.List;

@Entity
@Table(name = "pdf_documents")
public class PdfDocumentEntity extends PanacheEntityBase {

    @Id
    @Column(length = 64)
    public String id;

    @Column(nullable = false)
    public String filename;

    @Column(name = "owner_id", nullable = false, length = 128)
    public String ownerId;

    @Column(name = "current_version", nullable = false)
    public int currentVersion;

    @Column(name = "page_count", nullable = false)
    public int pageCount;

    @Column(name = "size_bytes", nullable = false)
    public long sizeBytes;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public static List<PdfDocumentEntity> listByOwner(String ownerId) {
        return list("ownerId = ?1 order by updatedAt desc", ownerId);
    }

    public static PdfDocumentEntity findByIdAndOwner(String id, String ownerId) {
        return find("id = ?1 and ownerId = ?2", id, ownerId).firstResult();
    }
}
