package com.smartathlete.backend.training;

import java.time.Clock;
import org.springframework.context.annotation.*;

@Configuration
public class TrainingConfig {
    @Bean
    Clock trainingClock() { return Clock.systemUTC(); }
}
