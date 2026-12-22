import '@angular/compiler';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../core/services/auth.service';
import { TournamentService } from '../core/services/tournament.service';
import { Tournament } from '../models';
import { Home } from './home';

describe('Home', () => {
  let fixture: ComponentFixture<Home>;
  let upcoming$: Subject<Tournament[]>;

  beforeEach(async () => {
    upcoming$ = new Subject<Tournament[]>();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );

    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            isTokenExpired: () => true,
          },
        },
        {
          provide: TournamentService,
          useValue: { getUpcoming: () => upcoming$ },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders auctions emitted by an initial asynchronous request', async () => {
    upcoming$.next([
      {
        id: 12,
        name: 'First-load Premier League',
        date: '2030-10-19',
        sport: 'Cricket',
        totalTeams: 8,
        totalPlayers: 64,
        status: 'UPCOMING',
        purseAmount: 100000,
        playersPerTeam: 8,
        basePrice: 1000,
        initialIncrementAmount: 500,
      },
    ]);
    upcoming$.complete();
    await fixture.whenStable();

    const card = fixture.nativeElement.querySelector('.auction-list-card');
    expect(card?.textContent).toContain('First-load Premier League');
    expect(card?.classList.contains('reveal')).toBe(false);
  });
});
