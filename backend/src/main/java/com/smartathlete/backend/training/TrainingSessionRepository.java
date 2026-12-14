package com.smartathlete.backend.training;

import java.util.List;
import java.util.Optional;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;

public interface TrainingSessionRepository extends JpaRepository<TrainingSession, Long> {
    @Query("""
            select s from TrainingSession s
            where s.athleteId = :athleteId and s.state = com.smartathlete.backend.training.SessionState.COMPLETED
              and s.startedAt >= :start and s.startedAt < :end
            order by s.startedAt desc, s.id desc
            """)
    org.springframework.data.domain.Slice<TrainingSession> history(long athleteId, java.time.Instant start,
            java.time.Instant end, org.springframework.data.domain.Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from TrainingSession s where s.id = :id")
    Optional<TrainingSession> lockById(long id);

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select s from TrainingSession s where s.state <> com.smartathlete.backend.training.SessionState.COMPLETED order by s.id")
    List<TrainingSession> lockUnfinishedForSnapshot();

    @Query("select s from TrainingSession s where s.athleteId = :athleteId and s.state <> com.smartathlete.backend.training.SessionState.COMPLETED")
    Optional<TrainingSession> findUnfinished(long athleteId);

    @Query("""
            select s.athleteId from TrainingSession s
            where s.athleteId in :ids and s.state in (ACTIVE, PAUSED)
            """)
    List<Long> findOngoingAthleteIds(List<Long> ids);
}
