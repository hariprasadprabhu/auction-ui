import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

import { Auction } from './auction';
import { AuctionEventService } from '../../core/services/auction-event.service';
import { AuctionPlayerService } from '../../core/services/auction-player.service';
import { CloudinaryImageService } from '../../core/services/cloudinary-image.service';
import { ImageCacheService } from '../../core/services/image-cache.service';
import { IncrementRuleService } from '../../core/services/increment-rule.service';
import { SponsorsService } from '../../core/services/sponsors.service';
import { TeamService } from '../../core/services/team.service';
import { TournamentService } from '../../core/services/tournament.service';

function createTeam(id: number, name: string) {
  return {
    id,
    name,
    logoUrl: '',
    abbreviation: name.slice(0, 3).toUpperCase(),
  } as any;
}

describe('Auction', () => {
  let component: Auction;
  let fixture: ComponentFixture<Auction>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Auction],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ tournamentId: '1' }) },
          },
        },
        {
          provide: AuctionPlayerService,
          useValue: {
            getByTournament: () => of([]),
            sell: () => of({}),
            markUnsold: () => of({}),
            requeueUnsold: () => of({ requeued: 1, message: 'Requeued' }),
          },
        },
        {
          provide: AuctionEventService,
          useValue: { notifyAuctionUpdate: () => undefined },
        },
        {
          provide: IncrementRuleService,
          useValue: { getByTournament: () => of([]) },
        },
        {
          provide: TeamService,
          useValue: {
            getByTournament: () => of([]),
            getTeamPurses: () => of([]),
          },
        },
        {
          provide: TournamentService,
          useValue: { getById: () => of({ date: '2026-01-01', initialIncrementAmount: 5, playersPerTeam: 11 }) },
        },
        {
          provide: ImageCacheService,
          useValue: { cacheImage: () => undefined },
        },
        {
          provide: SponsorsService,
          useValue: { getByTournament: () => of([]) },
        },
        {
          provide: CloudinaryImageService,
          useValue: { getLowQualityPreviewUrl: () => '' },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Auction);
    component = fixture.componentInstance;
    component.teams = [
      createTeam(1, 'Team One'),
      createTeam(2, 'Team Two'),
      createTeam(3, 'Team Three'),
    ];
    component.players = [
      {
        id: 1,
        firstName: 'Player',
        lastName: 'One',
        basePrice: 20,
        auctionStatus: 'AVAILABLE',
      } as any,
    ];
    component.currentIndex = 0;
    component.auctionStarted = true;
    component.currentBid = 20;
    component.currentBiddingTeam = null;
    (component as any).tournamentId = 1;
  });

  it('should trigger the corresponding team when a numeric key is pressed', () => {
    vi.spyOn(component, 'placeBidForTeam');

    component.handleTeamShortcut('2');

    expect(component.placeBidForTeam).toHaveBeenCalledWith(component.teams[1]);
  });

  it('should map the 0 key to the 10th team and q to the 11th team', () => {
    component.teams = Array.from({ length: 11 }, (_, index) => createTeam(index + 1, `Team ${index + 1}`));

    expect(component.getTeamHotkeyValue(component.teams[9])).toBe('0');
    expect(component.getTeamHotkeyValue(component.teams[10])).toBe('q');
  });

  it('should sell on Enter and unsold on Shift+Enter', () => {
    component.currentBiddingTeam = component.teams[0];
    component.auctionStarted = true;
    component.showSoldOverlay = false;
    component.showUnsoldOverlay = false;

    vi.spyOn(component, 'markSold');
    vi.spyOn(component, 'markUnsold');

    component.onWindowKeydown({ key: 'Enter', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: vi.fn() } as any);
    component.onWindowKeydown({ key: 'Enter', shiftKey: true, ctrlKey: false, metaKey: false, altKey: false, preventDefault: vi.fn() } as any);

    expect(component.markSold).toHaveBeenCalledTimes(1);
    expect(component.markUnsold).toHaveBeenCalledTimes(1);
  });

  it('should refresh all team purses before completing a sale', () => {
    const teamService = TestBed.inject(TeamService);
    const auctionPlayerService = TestBed.inject(AuctionPlayerService);
    const updatedPurses = [
      createTeamPurse(1, 0, 0),
      createTeamPurse(2, 100, 1),
    ];
    vi.spyOn(auctionPlayerService, 'sell').mockReturnValue(of({
      ...component.currentPlayer!,
      auctionStatus: 'SOLD',
      soldToTeamId: component.teams[0].id,
      soldPrice: component.currentBid,
    }));
    const refreshSpy = vi.spyOn(teamService, 'getTeamPurses')
      .mockReturnValue(of(updatedPurses));
    component.currentBiddingTeam = component.teams[0];

    component.markSold();

    expect(refreshSpy).toHaveBeenCalledWith(1);
    expect(component.canTeamPlaceNextBid(component.teams[0])).toBe(false);
    expect(component.canTeamPlaceNextBid(component.teams[1])).toBe(true);
    expect(component.showSoldOverlay).toBe(true);
    expect(component.processingOverlay).toBe(false);
  });

  it('should refresh all team purses after marking a player unsold', () => {
    const teamService = TestBed.inject(TeamService);
    const updatedPurses = [
      createTeamPurse(1, 0, 0),
      createTeamPurse(2, 100, 1),
    ];
    const refreshSpy = vi.spyOn(teamService, 'getTeamPurses')
      .mockReturnValue(of(updatedPurses));
    component.currentBiddingTeam = null;

    component.markUnsold();

    expect(refreshSpy).toHaveBeenCalledWith(1);
    expect(component.canTeamPlaceNextBid(component.teams[0])).toBe(false);
    expect(component.canTeamPlaceNextBid(component.teams[1])).toBe(true);
    expect(component.showUnsoldOverlay).toBe(true);
    expect(component.processingOverlay).toBe(false);
  });

  it('should refresh all team purses after requeuing unsold players', () => {
    const teamService = TestBed.inject(TeamService);
    const auctionPlayerService = TestBed.inject(AuctionPlayerService);
    const updatedPurses = [
      createTeamPurse(1, 0, 0),
      createTeamPurse(2, 100, 1),
    ];
    vi.spyOn(auctionPlayerService, 'getByTournament').mockReturnValue(of([
      {
        ...component.players[0],
        auctionStatus: 'AVAILABLE',
      },
    ]));
    const refreshSpy = vi.spyOn(teamService, 'getTeamPurses')
      .mockReturnValue(of(updatedPurses));

    component.reQueueUnsoldPlayers();
    component.confirmAction();

    expect(refreshSpy).toHaveBeenCalledWith(1);
    expect(component.canTeamPlaceNextBid(component.teams[0])).toBe(false);
    expect(component.canTeamPlaceNextBid(component.teams[1])).toBe(true);
    expect(component.processingOverlay).toBe(false);
  });

  it('should shuffle player order when resuming an auction with unfinished players', () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    component.tournament = { date: tomorrow } as any;
    component.players = [
      { id: 1, firstName: 'Already', auctionStatus: 'SOLD', basePrice: 20 } as any,
      { id: 2, firstName: 'Waiting', auctionStatus: 'AVAILABLE', basePrice: 20 } as any,
      { id: 3, firstName: 'Also waiting', auctionStatus: 'AVAILABLE', basePrice: 20 } as any,
    ];
    const shuffleSpy = vi.spyOn(component as any, 'shuffleArray');

    component.startAuction();

    expect(shuffleSpy).toHaveBeenCalledWith(component.players);
    expect(component.auctionStarted).toBe(true);
  });
});

function createTeamPurse(teamId: number, availableForBidding: number, remainingSlots: number) {
  return {
    id: teamId,
    teamId,
    teamNumber: String(teamId),
    teamName: `Team ${teamId}`,
    tournamentId: 1,
    initialPurse: 100,
    currentPurse: 100,
    purseUsed: 100 - availableForBidding,
    maxBidPerPlayer: 100,
    reservedFund: 0,
    availableForBidding,
    playersBought: remainingSlots === 0 ? 11 : 10,
    remainingSlots,
  };
}
