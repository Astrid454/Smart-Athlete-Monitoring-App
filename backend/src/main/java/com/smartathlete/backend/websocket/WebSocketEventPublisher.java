package com.smartathlete.backend.websocket;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import static com.smartathlete.backend.websocket.WebSocketEvents.*;

@Component
class WebSocketEventPublisher {
    private static final Logger log = LoggerFactory.getLogger(WebSocketEventPublisher.class);
    private final SimpMessagingTemplate broker;

    WebSocketEventPublisher(SimpMessagingTemplate broker) {
        this.broker = broker;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void sessionChanged(TrainingSessionEvent event) {
        send("/topic/athletes/" + event.session().athleteId() + "/sessions", event);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void measurementRecorded(MeasurementEvent event) {
        send("/topic/sessions/" + event.sessionId() + "/measurements", event);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void heartRateAlert(AlertEvent event) {
        send("/topic/athletes/" + event.alert().athleteId() + "/alerts", event);
    }

    private void send(String destination, Object event) {
        try {
            broker.convertAndSend(destination, event);
        } catch (RuntimeException error) {
            log.warn("Could not publish to {} ({})", destination, error.getClass().getSimpleName());
        }
    }
}
