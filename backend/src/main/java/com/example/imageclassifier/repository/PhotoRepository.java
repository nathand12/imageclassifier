package com.example.imageclassifier.repository;

import com.example.imageclassifier.model.Photo;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface PhotoRepository extends JpaRepository<Photo, Long> {

    Optional<Photo> findByIdAndUserId(Long id, Long userId);

    /**
     * Sets only thumb_path. Saving the whole entity instead would write back a stale status when a
     * thumbnail is made while the same photo is still being classified.
     */
    @Transactional
    @Modifying
    @Query("update Photo p set p.thumbPath = :thumbPath where p.id = :id")
    int updateThumbPath(@Param("id") Long id, @Param("thumbPath") String thumbPath);

    /**
     * The My photos list. show is "all", "review", "spotted" or "nobird" (see API.md 4.2);
     * species is a species id, or "" for no species filter. Newest upload first.
     */
    @Query("""
            select p from Photo p
            where p.userId = :userId
              and (:show = 'all'
                or (:show = 'review' and exists (select d.id from Detection d
                      where d.photoId = p.id
                        and d.reviewStatus = com.example.imageclassifier.model.ReviewStatus.UNREVIEWED))
                or (:show = 'spotted' and exists (select d.id from Detection d
                      where d.photoId = p.id
                        and d.reviewStatus in (com.example.imageclassifier.model.ReviewStatus.CONFIRMED,
                                               com.example.imageclassifier.model.ReviewStatus.CORRECTED)))
                or (:show = 'nobird' and p.status = com.example.imageclassifier.model.PhotoStatus.CLASSIFIED
                      and not exists (select d.id from Detection d
                      where d.photoId = p.id
                        and d.reviewStatus <> com.example.imageclassifier.model.ReviewStatus.REJECTED)))
              and (:species = '' or exists (select d.id from Detection d
                      where d.photoId = p.id and d.confirmedSpecies = :species))
            order by p.uploadedAt desc, p.id desc
            """)
    Page<Photo> search(@Param("userId") Long userId, @Param("show") String show,
                       @Param("species") String species, Pageable pageable);
}
