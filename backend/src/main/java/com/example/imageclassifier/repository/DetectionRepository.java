package com.example.imageclassifier.repository;

import com.example.imageclassifier.model.Detection;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DetectionRepository extends JpaRepository<Detection, Long> {

    List<Detection> findByPhotoIdInOrderByIdAsc(Collection<Long> photoIds);

    /** A detection, but only if its photo belongs to the user. */
    @Query("""
            select d from Detection d, Photo p
            where d.id = :id and d.photoId = p.id and p.userId = :userId
            """)
    Optional<Detection> findOwned(@Param("id") Long id, @Param("userId") Long userId);
}
