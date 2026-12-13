import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { Client, StompSubscription } from '@stomp/stompjs';
import { HeartRateAlert, Measurement, TrainingSession } from '../api/training-session-api';
import { AuthService } from '../auth/auth';

@Injectable({ providedIn: 'root' })
export class TrainingWebSocket {
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private client?: Client;
  private readings?: StompSubscription;
  private sessionId?: number;
  readonly status = signal<'Connected' | 'Reconnecting' | 'Disconnected'>('Disconnected');

  connect(
    athleteId: number,
    onSession: (session: TrainingSession) => void,
    onMeasurement: (sample: Measurement) => void,
    synchronize: () => void,
    onAlert: (alert: HeartRateAlert) => void,
  ): void {
    this.disconnect();
    const url = new URL('/ws', this.document.baseURI);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const client = new Client({
      brokerURL: url.href,
      reconnectDelay: 5000,
      connectionTimeout: 10000,
      beforeConnect: () => {
        const session = this.auth.activeSession();
        if (!session || this.client !== client) {
          void client.deactivate();
          return;
        }
        client.connectHeaders = { Authorization: 'Bearer ' + session.accessToken };
      },
      onConnect: () => {
        if (client !== this.client) return;
        client.subscribe('/topic/athletes/' + athleteId + '/sessions', (frame) => {
          if (client !== this.client) return;
          const event = JSON.parse(frame.body);
          if (event.session?.athleteId === athleteId) onSession(event.session);
        });
        client.subscribe('/topic/athletes/' + athleteId + '/alerts', (frame) => {
          if (client !== this.client) return;
          const event = JSON.parse(frame.body);
          if (event.type === 'HEART_RATE_ALERT' && event.alert?.athleteId === athleteId) {
            onAlert(event.alert);
          }
        });
        this.subscribeMeasurements(client, onMeasurement);
        this.status.set('Connected');
        synchronize();
      },
      onWebSocketClose: () => {
        if (client !== this.client) return;
        this.readings = undefined;
        this.status.set('Reconnecting');
      },
      onStompError: () => {
        if (client !== this.client) return;
        // SAM-14 rejects credentials and forbidden subscriptions with the same ERROR.
        this.disconnect();
        synchronize();
      },
    });
    this.client = client;
    this.onMeasurement = onMeasurement;
    client.activate();
  }

  private onMeasurement?: (sample: Measurement) => void;

  watch(sessionId?: number): void {
    if (this.sessionId === sessionId) return;
    this.sessionId = sessionId;
    if (!this.client?.connected || !this.onMeasurement) return;
    this.readings?.unsubscribe();
    this.subscribeMeasurements(this.client, this.onMeasurement);
  }

  private subscribeMeasurements(client: Client, receive: (sample: Measurement) => void): void {
    const id = this.sessionId;
    this.readings = id
      ? client.subscribe('/topic/sessions/' + id + '/measurements', (frame) => {
          if (client !== this.client || id !== this.sessionId) return;
          const event = JSON.parse(frame.body);
          if (event.type === 'MEASUREMENT_RECORDED') receive(event);
        })
      : undefined;
  }

  disconnect(): void {
    const client = this.client;
    this.client = undefined;
    this.readings = undefined;
    this.sessionId = undefined;
    this.onMeasurement = undefined;
    this.status.set('Disconnected');
    if (client) void client.deactivate({ force: true });
  }
}
