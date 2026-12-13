import { TestBed } from '@angular/core/testing';
import { Client, IFrame } from '@stomp/stompjs';
import { AuthService } from '../auth/auth';
import { TrainingWebSocket } from './training-websocket';

describe('TrainingWebSocket', () => {
  afterEach(() => vi.restoreAllMocks());

  it('authenticates each STOMP connection, restores subscriptions and stops retries on cleanup', async () => {
    const auth = { activeSession: vi.fn().mockReturnValue({ accessToken: 'first' }) };
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    const service = TestBed.inject(TrainingWebSocket);
    const activate = vi.spyOn(Client.prototype, 'activate').mockImplementation(() => {});
    const deactivate = vi.spyOn(Client.prototype, 'deactivate').mockResolvedValue(undefined);
    const unsubscribe = vi.fn();
    const subscribe = vi
      .spyOn(Client.prototype, 'subscribe')
      .mockReturnValue({ id: '1', unsubscribe });
    const sync = vi.fn();
    service.connect(2, vi.fn(), vi.fn(), sync, vi.fn());
    const client = activate.mock.instances[0] as unknown as Client;
    expect(client.reconnectDelay).toBe(5000);
    expect(client.brokerURL).toMatch(/\/ws$/);
    await client.beforeConnect(client);
    expect(client.connectHeaders['Authorization']).toBe('Bearer first');
    service.watch(21);
    client.onConnect({} as IFrame);
    client.onWebSocketClose(new CloseEvent('close'));
    expect(service.status()).toBe('Reconnecting');
    auth.activeSession.mockReturnValue({ accessToken: 'second' });
    await client.beforeConnect(client);
    expect(client.connectHeaders['Authorization']).toBe('Bearer second');
    client.onConnect({} as IFrame);
    expect(sync).toHaveBeenCalledTimes(2);
    expect(service.status()).toBe('Connected');
    const topics = [
      '/topic/athletes/2/sessions',
      '/topic/athletes/2/alerts',
      '/topic/sessions/21/measurements',
    ];
    expect(subscribe.mock.calls.map((call) => call[0])).toEqual([...topics, ...topics]);
    vi.spyOn(client, 'connected', 'get').mockReturnValue(true);
    service.watch();
    expect(unsubscribe).toHaveBeenCalledOnce();
    service.disconnect();
    client.onWebSocketClose(new CloseEvent('close'));
    expect(service.status()).toBe('Disconnected');
    expect(deactivate).toHaveBeenCalledOnce();
  });
});
