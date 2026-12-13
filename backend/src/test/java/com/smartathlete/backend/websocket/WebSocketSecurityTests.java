package com.smartathlete.backend.websocket;

import com.smartathlete.backend.auth.*;
import com.smartathlete.backend.training.TrainingSessionRepository;
import java.time.*;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.*;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.jwt.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class WebSocketSecurityTests {
    @Test void expirationStopsNewSubscriptionsAndDeliveryWithoutRetainingBearerHeader() {
        var clock = mock(Clock.class);
        var decoder = mock(JwtDecoder.class);
        var users = mock(AppUserRepository.class);
        var account = mock(AppUser.class);
        when(account.getId()).thenReturn(2L);
        when(account.getRole()).thenReturn(Role.ATHLETE);
        when(account.isEnabled()).thenReturn(true);
        when(users.findById(2L)).thenReturn(java.util.Optional.of(account));
        var interceptor = new WebSocketAuthInterceptor(decoder, users, mock(TrainingSessionRepository.class),
                new AthleteAuthorization(users), clock);
        var channel = mock(MessageChannel.class);
        var expires = Instant.parse("2026-01-01T10:00:00Z");
        when(clock.instant()).thenReturn(expires.minusSeconds(1));
        when(decoder.decode("fixture")).thenReturn(Jwt.withTokenValue("fixture").header("alg", "HS256")
                .subject("2").expiresAt(expires).build());

        var connect = StompHeaderAccessor.create(StompCommand.CONNECT);
        connect.setSessionId("s");
        connect.setNativeHeader("Authorization", "Bearer fixture");
        connect.setLeaveMutable(true);
        interceptor.preSend(MessageBuilder.createMessage(new byte[0], connect.getMessageHeaders()), channel);
        assertThat(connect.getNativeHeader("Authorization")).isNull();
        var subscribe = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        subscribe.setSessionId("s");
        subscribe.setDestination("/topic/athletes/2/sessions");
        var request = MessageBuilder.createMessage(new byte[0], subscribe.getMessageHeaders());
        interceptor.preSend(request, channel);
        var delivery = SimpMessageHeaderAccessor.create(SimpMessageType.MESSAGE);
        delivery.setSessionId("s");
        delivery.setDestination(subscribe.getDestination());
        var message = MessageBuilder.createMessage(new byte[0], delivery.getMessageHeaders());
        assertThat(interceptor.canDeliver(message)).isTrue();

        when(clock.instant()).thenReturn(expires);
        assertThat(interceptor.canDeliver(message)).isFalse();
        assertThatThrownBy(() -> interceptor.preSend(request, channel)).isInstanceOf(AccessDeniedException.class);

        var expired = StompHeaderAccessor.create(StompCommand.CONNECT);
        expired.setSessionId("expired");
        expired.setNativeHeader("Authorization", "Bearer fixture");
        expired.setLeaveMutable(true);
        var frame = MessageBuilder.createMessage(new byte[0], expired.getMessageHeaders());
        assertThatThrownBy(() -> interceptor.preSend(frame, channel)).isInstanceOf(AccessDeniedException.class);
    }
}
