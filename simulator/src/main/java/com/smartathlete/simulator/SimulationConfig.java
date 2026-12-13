package com.smartathlete.simulator;

import java.io.IOException;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Properties;

final class SimulationConfig {
    private final Properties settings = new Properties();
    private final EnumMap<Intensity, Integer> heartRates = new EnumMap<>(Intensity.class);
    private final EnumMap<Intensity, Double> speeds = new EnumMap<>(Intensity.class);
    final long intervalMs;

    SimulationConfig(Properties overrides) throws IOException {
        try (var input = SimulationConfig.class.getResourceAsStream("/simulator.properties")) {
            if (input == null) throw new IOException("Missing simulator.properties");
            settings.load(input);
        }
        settings.putAll(overrides);
        intervalMs = Long.parseLong(settings.getProperty("simulation.interval-ms"));
        if (intervalMs <= 0) throw new IllegalArgumentException("Interval must be positive");

        for (Intensity intensity : Intensity.values()) {
            String prefix = intensity.name().toLowerCase(Locale.ROOT);
            heartRates.put(intensity, bpm(prefix + ".heart-rate"));
            double speed = Double.parseDouble(settings.getProperty(prefix + ".speed-kmh"));
            if (!Double.isFinite(speed) || speed < 0 || speed > 30 || (intensity == Intensity.RESTING && speed != 0)) {
                throw new IllegalArgumentException("Invalid speed for " + intensity);
            }
            speeds.put(intensity, speed);
        }
        for (String key : settings.stringPropertyNames()) {
            if (key.endsWith("high-heart-rate.target-bpm")) bpm(key);
            if (key.endsWith("high-heart-rate.delay-seconds") && Long.parseLong(settings.getProperty(key)) < 0) {
                throw new IllegalArgumentException("Negative delay for " + key);
            }
            if (key.endsWith(".seed")) Long.parseLong(settings.getProperty(key));
        }
    }

    private int bpm(String key) {
        int value = Integer.parseInt(settings.getProperty(key));
        if (value < 40 || value > 220) throw new IllegalArgumentException("Invalid BPM for " + key);
        return value;
    }

    int heartRate(Intensity intensity) {
        return heartRates.get(intensity);
    }

    double speed(Intensity intensity) {
        return speeds.get(intensity);
    }

    long seed(long id, long athlete) {
        return Long.parseLong(setting(id, athlete, "seed", Long.toString(id)));
    }

    long delaySeconds(long id, long athlete) {
        String key = "high-heart-rate.delay-seconds";
        return Long.parseLong(setting(id, athlete, key, settings.getProperty(key)));
    }

    int highTarget(long id, long athlete) {
        String key = "high-heart-rate.target-bpm";
        return Integer.parseInt(setting(id, athlete, key, settings.getProperty(key)));
    }

    SimulationScenario scenario(long id, long athlete) {
        return SimulationScenario.valueOf(setting(id, athlete, "scenario", "NORMAL"));
    }

    private String setting(long id, long athlete, String key, String fallback) {
        return settings.getProperty("session." + id + "." + key,
                settings.getProperty("athlete." + athlete + "." + key, fallback));
    }
}
