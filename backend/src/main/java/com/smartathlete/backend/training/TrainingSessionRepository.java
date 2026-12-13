package com.smartathlete.backend.training;

import java.util.List;
import java.util.Optional;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;

public interface TrainingSessionRepository extends JpaRepository<TrainingSession, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from TrainingSession s where s.id = :id")
    Optional<TrainingSession> lockById(long id);

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select s from TrainingSession s where s.state <> com.smartathlete.backend.training.SessionState.COMPLETED order by s.id")
    List<TrainingSession> lockUnfinishedForSnapshot();

    @Query("select s from TrainingSession s where s.athleteId = :athleteId and s.state <> com.smartathlete.backend.training.SessionState.COMPLETED")
    Optional<TrainingSession> findUnfinished(long athleteId);
}
