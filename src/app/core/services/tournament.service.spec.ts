import '@angular/compiler';
import { HttpClient } from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import { firstValueFrom, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TournamentService } from './tournament.service';
import { Tournament } from '../../models';

describe('TournamentService', () => {
  const tournament: Tournament = {
    id: 1,
    name: 'Test',
    date: '2030-10-19',
    sport: 'Cricket',
    totalTeams: 5,
    totalPlayers: 120,
    status: 'UPCOMING',
    purseAmount: 100000,
    playersPerTeam: 15,
    basePrice: 2000,
    initialIncrementAmount: 1000,
  };

  let http: { get: ReturnType<typeof vi.fn> };
  let service: TournamentService;
  let storage: Map<string, string>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T10:00:00Z'));
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
      clear: () => storage.clear(),
    });
    http = { get: vi.fn(() => of([tournament])) };
    const injector = Injector.create({
      providers: [{ provide: HttpClient, useValue: http }],
    });
    service = runInInjectionContext(injector, () => new TournamentService());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('fetches upcoming tournaments once during the cache period', async () => {
    const first = await firstValueFrom(service.getUpcoming());
    const second = await firstValueFrom(service.getUpcoming());

    expect(first).toEqual([tournament]);
    expect(second).toEqual([tournament]);
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith('http://localhost:8080/api/tournaments/upcoming');
  });

  it('refreshes upcoming tournaments after four hours', async () => {
    await firstValueFrom(service.getUpcoming());
    vi.advanceTimersByTime(4 * 60 * 60 * 1000 + 1);
    await firstValueFrom(service.getUpcoming());

    expect(http.get).toHaveBeenCalledTimes(2);
  });
});
