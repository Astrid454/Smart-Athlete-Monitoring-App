package com.smartathlete.simulator;

import java.io.IOException;
import java.time.Clock;
import java.util.Locale;
import java.util.Properties;
import java.util.Scanner;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

public final class SimulatorApplication {
    private static final String USAGE = """
            start <sessionId> <athleteId> <intensity> <scenario>
            pause <id> | resume <id> | stop <id> | intensity <id> <intensity> | list | exit""";

    public static void main(String[] args) throws IOException, InterruptedException {
        if (args.length == 1 && args[0].equals("--connected")) {
            var overrides = new Properties();
            for (String name : System.getProperties().stringPropertyNames()) {
                if (name.startsWith("athlete.") || name.startsWith("session.") || name.equals("simulation.interval-ms")) {
                    overrides.setProperty(name, System.getProperty(name));
                }
            }
            var config = new SimulationConfig(overrides);
            String url = System.getenv().getOrDefault("SIMULATOR_BASE_URL", "http://localhost:8080");
            try (var client = new SimulatorHttpClient(url, System.getenv("SIMULATOR_API_KEY"));
                 var sync = new SessionSynchronizer(config, client::transmit)) {
                while (!Thread.currentThread().isInterrupted()) {
                    sync.poll(client);
                    Thread.sleep(config.intervalMs);
                    // A queued POST may have reported 401/403 during the normal polling interval.
                    long extraDelay = client.pollDelayMs(config.intervalMs) - config.intervalMs;
                    if (extraDelay > 0) Thread.sleep(extraDelay);
                }
            }
            return;
        }
        var config = new SimulationConfig(new Properties());
        var manager = new SimulationManager(config, Clock.systemUTC(), SimulatorApplication::printReading);
        System.out.println("IoT simulator | interval " + config.intervalMs + " ms");
        System.out.println(USAGE);

        try (var scheduler = Executors.newSingleThreadScheduledExecutor();
             var console = new Scanner(System.in)) {
            scheduler.scheduleAtFixedRate(manager::tick, config.intervalMs, config.intervalMs, TimeUnit.MILLISECONDS);
            while (console.hasNextLine()) {
                String line = console.nextLine().trim();
                if (line.equalsIgnoreCase("exit")) break;
                if (line.isEmpty()) continue;
                try {
                    execute(manager, line.toUpperCase(Locale.ROOT).split("\\s+"));
                } catch (IllegalArgumentException | IllegalStateException error) {
                    System.out.println("Error: " + error.getMessage());
                }
            }
        }
    }

    private static void execute(SimulationManager manager, String[] parts) {
        String command = parts[0];
        int length = switch (command) {
            case "START" -> 5;
            case "INTENSITY" -> 3;
            case "PAUSE", "RESUME", "STOP" -> 2;
            case "LIST" -> 1;
            default -> throw new IllegalArgumentException(USAGE);
        };
        if (parts.length != length) throw new IllegalArgumentException(USAGE);
        if (command.equals("LIST")) {
            manager.list();
            return;
        }
        long id = Long.parseLong(parts[1]);
        switch (command) {
            case "START" -> manager.start(id, Long.parseLong(parts[2]),
                    Intensity.valueOf(parts[3]), SimulationScenario.valueOf(parts[4]));
            case "PAUSE" -> manager.pause(id);
            case "RESUME" -> manager.resume(id);
            case "STOP" -> manager.stop(id);
            case "INTENSITY" -> manager.intensity(id, Intensity.valueOf(parts[2]));
        }
        System.out.println("OK " + command + " S" + id);
    }

    static void printReading(SensorReading reading) {
        System.out.printf(Locale.ROOT, "%s | S%d | %d BPM | %.2f km/h | %.6f km%n",
                reading.recordedAt(), reading.sessionId(), reading.heartRateBpm(),
                reading.speedMps() * 3.6, reading.distanceM() / 1000);
    }
}
