package io.github.pdfstudio.persistence;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.List;

@Entity
@Table(name = "async_jobs")
public class AsyncJobEntity extends PanacheEntityBase {

    @Id
    @Column(length = 64)
    public String id;

    @Column(name = "document_id", nullable = false, length = 64)
    public String documentId;

    @Column(name = "owner_id", nullable = false, length = 128)
    public String ownerId;

    @Column(name = "job_type", nullable = false, length = 32)
    public String jobType;

    @Column(nullable = false, length = 32)
    public String status;

    @Column(length = 512)
    public String message;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "completed_at")
    public Instant completedAt;

    public static List<AsyncJobEntity> listRecentByOwner(String ownerId) {
        return find("ownerId = ?1 order by createdAt desc", ownerId).page(0, 20).list();
    }
}
