import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { athleteProfile } from '../../testing/athlete-fixture';
import { AthleteApi, AthleteEmailTaken } from './athlete-api';

describe('Athlete REST contract', () => {
  let api: AthleteApi;
  let http: HttpTestingController;
  const changes = {
    email: 'athlete@example.test',
    fullName: 'Jamie Taylor',
    heartRateThresholdBpm: 173,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AthleteApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('passes page, size and enabled filter through to the server', async () => {
    const pending = api.list(1, 20, false);
    const result = {
      content: [athleteProfile],
      page: 1,
      size: 20,
      totalElements: 21,
      totalPages: 2,
      ongoingAthleteIds: [athleteProfile.id],
    };
    http
      .expectOne({ method: 'GET', url: '/api/athletes?page=1&size=20&enabled=false' })
      .flush(result);
    expect(await pending).toEqual(result);
  });

  it('sends distinct create and update DTOs and accepts a 204 on deactivation', async () => {
    const create = api.create(changes, 'fixture-password');
    const post = http.expectOne({ method: 'POST', url: '/api/athletes' });
    expect(post.request.body).toEqual({ ...changes, password: 'fixture-password' });
    post.flush(athleteProfile, { status: 201, statusText: 'Created' });
    expect(await create).toEqual(athleteProfile);

    const update = api.update(2, changes);
    const put = http.expectOne({ method: 'PUT', url: '/api/athletes/2' });
    expect(put.request.body).toEqual(changes);
    put.flush({ ...athleteProfile, ...changes });
    expect((await update).heartRateThresholdBpm).toBe(173);

    const deactivate = api.deactivate(2);
    http
      .expectOne({ method: 'DELETE', url: '/api/athletes/2' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await deactivate;
  });

  it('loads the caller profile and treats missing or inaccessible detail uniformly', async () => {
    const self = api.self();
    http.expectOne('/api/athletes/me').flush(athleteProfile);
    expect(await self).toEqual(athleteProfile);

    const detail = api.profile(5);
    http.expectOne('/api/athletes/5').flush(null, { status: 404, statusText: 'Not Found' });
    expect(await detail).toBeNull();
    expect(await api.profile(NaN)).toBeNull();
  });

  it('maps a duplicate email conflict and preserves a validation error', async () => {
    const create = api.create(changes, 'fixture-password');
    http.expectOne('/api/athletes').flush(null, { status: 409, statusText: 'Conflict' });
    await expect(create).rejects.toBeInstanceOf(AthleteEmailTaken);

    const update = api.update(2, changes);
    http.expectOne('/api/athletes/2').flush(null, { status: 400, statusText: 'Bad Request' });
    await expect(update).rejects.toMatchObject({ status: 400 });
  });
});
