package com.smartathlete.backend.athletes;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("sam.athletes.threshold")
public record ThresholdSettings(@DefaultValue("40") int min, @DefaultValue("220") int max) {
    public ThresholdSettings {
        if (min < 1 || max > Short.MAX_VALUE || min > max) {
            throw new IllegalArgumentException("Athlete threshold range must satisfy 1 <= min <= max <= 32767");
        }
    }
}
