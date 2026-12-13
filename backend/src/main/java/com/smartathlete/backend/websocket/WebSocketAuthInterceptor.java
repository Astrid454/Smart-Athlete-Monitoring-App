package com.smartathlete.backend.websocket;

import com.smartathlete.backend.auth.*;
import com.smartathlete.backend.training.TrainingSessionRepository;
import java.time.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.*;
import org.springframework.messaging.simp.*;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.messaging.support.*;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

@Component
class WebSocketAuthInterceptor implements ChannelInterceptor {
    private static final Pattern ATHLETE = Pattern.compile("/topic/athletes/([1-9][0-9]*)/(?:sessions|alerts)");
    private static final Pattern SESSION = Pattern.compile("/topic/sessions/([1-9][0-9]*)/measurements");
    private record Login(AccountPrincipal account, Instant expiresAt) {}
    private final ConcurrentHashMap<String, Login> logins = new ConcurrentHashMap<>();
    private final JwtDecoder decoder;
    private final AppUserRepository users;
    private final TrainingSessionRepository sessions;
    private final AthleteAuthorization authorization;
    private final Clock clock;

    WebSocketAuthInterceptor(JwtDecoder decoder, AppUserRepository users, TrainingSessionRepository sessions,
                             AthleteAuthorization authorization, Clock clock) {
        this.decoder = decoder;
        this.users = users;
        this.sessions = sessions;
        this.authorization = authorization;
        this.clock = clock;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        var headers = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (headers == null) throw denied();
        if (headers.getMessageType() == SimpMessageType.HEARTBEAT) return message;
        try {
            var credentials = headers.getNativeHeader("Authorization");
            if (credentials != null) headers.removeNativeHeader("Authorization");
            switch (headers.getCommand()) {
                case CONNECT, STOMP -> connect(headers, credentials);
                case SUBSCRIBE -> authorize(headers.getSessionId(), headers.getDestination());
                case UNSUBSCRIBE, DISCONNECT -> { }
                default -> throw denied();
            }
        } catch (RuntimeException error) {
            // Never propagate credentials, decoder errors or resource details to the client.
            throw denied();
        }
        return message;
    }

    private void connect(StompHeaderAccessor headers, java.util.List<String> values) {
        if (values == null || values.size() != 1 || !values.getFirst().startsWith("Bearer ")) throw denied();
        var jwt = decoder.decode(values.getFirst().substring(7));
        if (!jwt.getExpiresAt().isAfter(clock.instant())) throw denied();
        var authentication = SecurityConfig.accountConverter(users).convert(jwt);
        var login = new Login((AccountPrincipal) authentication.getPrincipal(), jwt.getExpiresAt());
        if (logins.putIfAbsent(headers.getSessionId(), login) != null) throw denied();
        headers.setUser(authentication);
    }

    private void authorize(String id, String destination) {
        var login = logins.get(id);
        if (login == null || !clock.instant().isBefore(login.expiresAt())) throw denied();
        var caller = login.account();
        users.findById(caller.id()).filter(u -> u.isEnabled() && u.getRole() == caller.role())
                .orElseThrow(WebSocketAuthInterceptor::denied);
        var athlete = ATHLETE.matcher(destination);
        var session = SESSION.matcher(destination);
        long athleteId;
        if (athlete.matches()) {
            athleteId = Long.parseLong(athlete.group(1));
        } else if (session.matches()) {
            athleteId = sessions.findById(Long.parseLong(session.group(1)))
                    .orElseThrow(WebSocketAuthInterceptor::denied).getAthleteId();
        } else {
            throw denied();
        }
        authorization.requireAccess(caller, athleteId);
    }

    // Broker messages identify the recipient by WebSocket session ID, not by the publishing user.
    boolean canDeliver(Message<?> message) {
        var headers = message.getHeaders();
        if (SimpMessageHeaderAccessor.getMessageType(headers) != SimpMessageType.MESSAGE) return true;
        try {
            authorize(SimpMessageHeaderAccessor.getSessionId(headers), SimpMessageHeaderAccessor.getDestination(headers));
            return true;
        } catch (RuntimeException rejected) {
            return false;
        }
    }

    @EventListener
    public void disconnected(SessionDisconnectEvent event) {
        logins.remove(event.getSessionId());
    }

    private static AccessDeniedException denied() {
        return new AccessDeniedException("STOMP request rejected");
    }
}
