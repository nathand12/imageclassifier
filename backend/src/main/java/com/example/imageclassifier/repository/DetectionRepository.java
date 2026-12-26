package com.example.imageclassifier.repository;

import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.ReviewStatus;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface DetectionRepository extends JpaRepository<Detection, Long> {

    List<Detection> findByPhotoIdInOrderByIdAsc(Collection<Long> photoIds);

    boolean existsByPhotoIdAndReviewStatusNot(Long photoId, ReviewStatus status);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Detection d where d.photoId = :photoId")
    void deleteByPhotoId(@Param("photoId") Long photoId);

    @Transactional
    @Modifying(clearAutomatically = true)
    @Query("update Detection d set d.cropPath = :cropPath where d.id = :id")
    int updateCropPath(@Param("id") Long id, @Param("cropPath") String cropPath);

    /** The birds the model was unsure about and nobody looked at yet, newest photo first. */
    @Query("""
            select d from Detection d, Photo p
            where d.photoId = p.id and p.userId = :userId and d.needsReview = true
              and d.reviewStatus = com.example.imageclassifier.model.ReviewStatus.UNREVIEWED
            order by p.uploadedAt desc, p.id desc, d.id
            """)
    Page<Detection> findWaiting(@Param("userId") Long userId, Pageable page);

    /** A detection, but only if its photo belongs to the user. */
    @Query("""
            select d from Detection d, Photo p
            where d.id = :id and d.photoId = p.id and p.userId = :userId
            """)
    Optional<Detection> findOwned(@Param("id") Long id, @Param("userId") Long userId);
}
