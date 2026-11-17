package com.smartathlete.backend.training;

import java.util.Optional;
import org.springframework.data.jpa.repository.*;

public interface TrainingSessionRepository extends JpaRepository<TrainingSession, Long> {
    @Query("select s from TrainingSession s where s.athleteId = :athleteId and s.state <> com.smartathlete.backend.training.SessionState.COMPLETED")
    Optional<TrainingSession> findUnfinished(long athleteId);
}
