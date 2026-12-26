package com.example.imageclassifier.repository;

import com.example.imageclassifier.model.Photo;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface PhotoRepository extends JpaRepository<Photo, Long> {

    Optional<Photo> findByIdAndUserId(Long id, Long userId);

    /**
     * Sets only thumb_path. Saving the whole entity instead would write back a stale status when a
     * thumbnail is made while the same photo is still being classified. Answers 0 when another
     * request was faster: the path is not {@code old} (empty for none) any more.
     */
    @Transactional
    @Modifying
    @Query("update Photo p set p.thumbPath = :thumbPath where p.id = :id and coalesce(p.thumbPath, '') = :old")
    int updateThumbPath(@Param("id") Long id, @Param("old") String old, @Param("thumbPath") String thumbPath);

    /** The newest photo of this user with exactly this file content. */
    Optional<Photo> findFirstByUserIdAndContentSha256OrderByIdDesc(Long userId, String contentSha256);

    List<Photo> findByUserIdAndContentSha256InOrderByIdAsc(Long userId, Collection<String> hashes);

    @Transactional
    @Modifying(clearAutomatically = true)
    @Query("update Photo p set p.filePath = :filePath, p.linked = :linked where p.id = :id")
    int updateFile(@Param("id") Long id, @Param("filePath") String filePath, @Param("linked") boolean linked);

    interface StoredFile {
        Long getId();
        String getFilePath();
    }

    @Query("select p.id as id, p.filePath as filePath from Photo p where p.contentSha256 is null")
    List<StoredFile> findWithoutHash();

    @Transactional
    @Modifying
    @Query("update Photo p set p.contentSha256 = :hash where p.id = :id")
    int updateHash(@Param("id") Long id, @Param("hash") String hash);

    @Transactional
    @Modifying
    @Query("update Photo p set p.status = 'FAILED' where p.status = 'PENDING' and p.uploadedAt < :before")
    int failUnfinished(@Param("before") Instant before);
}
