import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { trainingSession } from '../../testing/training-fixture';
import { API_BASE_URL } from './api-config';
import { TrainingSessionApi } from './training-session-api';

describe('TrainingSessionApi', () => {
  let api: TrainingSessionApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
      ],
    });
    api = TestBed.inject(TrainingSessionApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('starts a session and uses the returned server snapshot', async () => {
    const result = api.start(2, 'WALKING');
    const request = http.expectOne({ method: 'POST', url: '/api/athletes/2/sessions' });
    expect(request.request.body).toEqual({ intensity: 'WALKING' });
    request.flush(trainingSession, { status: 201, statusText: 'Created' });
    await expect(result).resolves.toEqual(trainingSession);
  });

  it('reads the current session, treating only its 404 as no current session', async () => {
    const path = '/api/athletes/2/sessions/current';
    const current = api.current(2);
    http.expectOne({ method: 'GET', url: path }).flush(trainingSession);
    await expect(current).resolves.toEqual(trainingSession);
    const absent = api.current(2);
    http.expectOne(path).flush(null, { status: 404, statusText: 'Not Found' });
    await expect(absent).resolves.toBeNull();
    const forbidden = api.current(2);
    http.expectOne(path).flush(null, { status: 403, statusText: 'Forbidden' });
    await expect(forbidden).rejects.toMatchObject({ status: 403 });
  });

  it.each(['pause', 'resume', 'complete'] as const)('sends %s with no body', async (command) => {
    const result = api.transition(21, command);
    const request = http.expectOne({ method: 'POST', url: '/api/training-sessions/21/' + command });
    expect(request.request.body).toBeNull();
    request.flush(trainingSession);
    await expect(result).resolves.toEqual(trainingSession);
  });

  it('updates intensity and reads a known session by id', async () => {
    const updated = { ...trainingSession, intensity: 'RUNNING' };
    const change = api.setIntensity(21, 'RUNNING');
    const request = http.expectOne({ method: 'PUT', url: '/api/training-sessions/21/intensity' });
    expect(request.request.body).toEqual({ intensity: 'RUNNING' });
    request.flush(updated);
    await expect(change).resolves.toEqual(updated);
    const read = api.get(21);
    http.expectOne({ method: 'GET', url: '/api/training-sessions/21' }).flush(updated);
    await expect(read).resolves.toEqual(updated);
  });
});
