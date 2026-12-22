import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { AuctionPlayerService } from '../../core/services/auction-player.service';
import { AuctionEventService } from '../../core/services/auction-event.service';
import { IncrementRuleService } from '../../core/services/increment-rule.service';
import { TeamService } from '../../core/services/team.service';
import { TournamentService } from '../../core/services/tournament.service';
import { ImageCacheService } from '../../core/services/image-cache.service';
import { SponsorsService } from '../../core/services/sponsors.service';
import { CloudinaryImageService } from '../../core/services/cloudinary-image.service';
import { AuctionThemeId, AuctionThemeService } from '../../core/services/auction-theme.service';
import { NormalizePhotoUrlCachedPipe } from '../../core/pipes/normalize-photo-url-cached.pipe';
import {
  Tournament,
  Team,
  AuctionPlayer,
  IncrementRule,
  TeamPurse,
  Sponsor,
} from '../../models';
import { isAuctionDatePast as isPastAuctionDate } from '../../core/utils/auction-date';

@Component({
  selector: 'app-auction',
  standalone: true,
  imports: [CommonModule, NormalizePhotoUrlCachedPipe, FormsModule],
  templateUrl: './auction.html',
  styleUrls: ['./auction.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Auction implements OnInit, OnDestroy {
  tournament: Tournament | null = null;
  auctionTheme: AuctionThemeId = 'classic';
  playerArrival = false;
  teams: Team[] = [];
  players: AuctionPlayer[] = [];
  teamPurses: TeamPurse[] = [];
  sponsors: Sponsor[] = [];

  incrementRules: IncrementRule[] = [];

  currentIndex = 0;
  currentBid = 0;
  currentBiddingTeam: Team | null = null;

  // Bid history for undo functionality
  bidHistory: Array<{ bid: number; team: Team | null }> = [];

  // Search functionality
  searchTerm: string = '';
  showSearchPanel: boolean = false;
  filteredPlayers: AuctionPlayer[] = [];

  showSoldOverlay = false;
  showUnsoldOverlay = false;
  overlayInteractive = false;
  showConfigModal = false;
  hoveredTeamName: string | null = null;
  hoveredTeamLeft = 0;
  auctionComplete = false;
  noUnsoldAvailable = false;
  isValidatingBid = false;
  auctionStarted = false;
  auctionDatePassed = false;

  // Processing state for sold/unsold actions
  processingOverlay = false;
  processingMessage = '';

  // Loading state
  isLoading = true;
  private pendingRequests = 0;
  private minLoadingTime = 800; // Minimum 800ms for loading screen to be visible
  private loadingStartTime = 0;
  
  // Detailed loading states
  loadingTournament = false;
  loadingTeams = false;
  loadingPlayers = false;
  loadingMasterView = false;

  validationError: string | null = null;
  budgetNotification: string | null = null;

  playerImageFullyLoaded = false;
  showPlayerImageModal = false;
  modalImageUrl: string | null = null;
  modalImageTitle = '';

  confirmDialog: { message: string; action: () => void } | null = null;

  private playerImageLoadToken = 0;
  private playerArrivalTimer: ReturnType<typeof setTimeout> | null = null;
  private tournamentId!: number;
  private readonly teamPurseByTeamId = new Map<number, TeamPurse>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private auctionPlayerService: AuctionPlayerService,
    private auctionEventService: AuctionEventService,
    private incrementRuleService: IncrementRuleService,
    private teamService: TeamService,
    private tournamentService: TournamentService,
    private http: HttpClient,
    private imageCacheService: ImageCacheService,
    private cdr: ChangeDetectorRef,
    private sponsorsService: SponsorsService,
    private cloudinaryService: CloudinaryImageService,
    private auctionThemeService: AuctionThemeService,
  ) {}

  ngOnInit() {
    const id = Number(this.route.snapshot.paramMap.get('tournamentId'));
    if (id) {
      this.tournamentId = id;
      this.auctionTheme = this.auctionThemeService.getTheme(id);
      this.loadingStartTime = Date.now();
      
      // Load Tournament
      this.loadingTournament = true;
      this.tournamentService.getById(id).subscribe((t) => {
        this.tournament = t;
        this.auctionDatePassed = isPastAuctionDate(t?.date);
        this.loadingTournament = false;
        this.completeRequest();
        this.cdr.markForCheck();
      });
      this.startRequest();

      // Load Teams
      this.loadingTeams = true;
      this.teamService.getByTournament(id).subscribe((t) => {
        this.teams = t;
        this.loadingTeams = false;
        this.completeRequest();
        this.cdr.markForCheck();
      });
      this.startRequest();

      // Load Master View (Team Purses)
      this.loadingMasterView = true;
      this.loadTeamPurses();
      this.startRequest();

      // Load Increment Rules (part of master view)
      this.incrementRuleService.getByTournament(id).subscribe({
        next: (rules) => {
          this.incrementRules = rules.sort((a, b) => a.fromAmount - b.fromAmount);
          this.loadingMasterView = false;
          this.completeRequest();
          this.cdr.markForCheck();
        },
      });
      this.startRequest();

      // Load Players
      this.loadingPlayers = true;
      this.auctionPlayerService.getByTournament(id).subscribe({
        next: (data) => {
          this.players = data;
          this.loadingPlayers = false;
          // Preload all player images
          this.preloadAllPlayerImages();
          const firstAvailable = data.findIndex(p => p.auctionStatus === 'AVAILABLE');
          if (firstAvailable !== -1) {
            this.currentIndex = firstAvailable;
            this.initBid();
          } else if (data.length > 0) {
            this.auctionComplete = true;
          }
          this.completeRequest();
          this.cdr.markForCheck();
        },
      });
      this.startRequest();

      // Load Sponsors
      this.sponsorsService.getByTournament(id).subscribe({
        next: (sponsors) => {
          this.sponsors = sponsors;
          this.cdr.markForCheck();
        },
        error: (err) => {
          console.error('Failed to load sponsors:', err);
          this.sponsors = [];
          this.cdr.markForCheck();
        },
      });
    }
  }

  ngOnDestroy(): void {
    if (this.playerArrivalTimer) clearTimeout(this.playerArrivalTimer);
  }

  /**
   * Track request start
   */
  private startRequest(): void {
    this.pendingRequests++;
  }

  /**
   * Track request completion and update loading state
   */
  private completeRequest(): void {
    this.pendingRequests--;
    if (this.pendingRequests <= 0) {
      this.pendingRequests = 0;
      
      // Respect minimum loading time to ensure loading screen is visible
      const elapsedTime = Date.now() - this.loadingStartTime;
      const remainingTime = Math.max(0, this.minLoadingTime - elapsedTime);
      
      if (remainingTime > 0) {
        setTimeout(() => {
          this.isLoading = false;
          this.cdr.markForCheck();
        }, remainingTime);
      } else {
        this.isLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  /**
   * Preload all player images into cache during auction screen load
   * This ensures images are cached and ready before they're displayed
   */
  private preloadAllPlayerImages(): void {
    this.players.forEach((player) => {
      if (player.photoUrl) {
        // Normalize the URL first (fix /api/api/ issues)
        const normalizedUrl = this.normalizePhotoUrl(player.photoUrl);
        // Fetch and cache the image
        this.http.get(normalizedUrl, { responseType: 'blob' }).subscribe({
          next: (blob) => {
            this.imageCacheService.cacheImage(normalizedUrl, blob);
          },
          error: (err) => {
            console.warn(`Failed to preload image for ${player.firstName}:`, err);
          },
        });
      }
    });
  }

  /**
   * Normalize photo URL by fixing doubled /api/api paths
   */
  private normalizePhotoUrl(url: string): string {
    if (!url || typeof url !== 'string') {
      return url;
    }
    // Fix doubled /api/api to /api
    if (url.includes('/api/api/')) {
      return url.replace(/\/api\/api\//g, '/api/');
    }
    return url;
  }

  get currentPlayer(): AuctionPlayer | null {
    return this.players[this.currentIndex] ?? null;
  }

  get currentPlayerFullImageUrl(): string {
    return this.currentPlayer?.photoUrl ? this.normalizePhotoUrl(this.currentPlayer.photoUrl) : '';
  }

  get currentPlayerPreviewImageUrl(): string {
    const url = this.currentPlayerFullImageUrl;
    return url ? this.cloudinaryService.getLowQualityPreviewUrl(url, 500, 500, 60) : '';
  }

  onCurrentPlayerImageLoad() {
    // Ignore the low-quality preview event so the image does not re-blur after
    // the current player has already loaded the clear version.
    return;
  }

  onCurrentPlayerFullImageLoad() {
    this.playerImageFullyLoaded = true;
    this.cdr.markForCheck();
  }

  private preloadCurrentPlayerImage(): void {
    const url = this.currentPlayerFullImageUrl;
    if (!url) {
      this.playerImageFullyLoaded = true;
      this.cdr.markForCheck();
      return;
    }

    const token = ++this.playerImageLoadToken;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (token === this.playerImageLoadToken) {
        this.playerImageFullyLoaded = true;
        this.cdr.markForCheck();
      }
    };
    img.onerror = () => {
      if (token === this.playerImageLoadToken) {
        this.playerImageFullyLoaded = true;
        this.cdr.markForCheck();
      }
    };
    img.src = url;
  }

  openPlayerImageModal() {
    if (!this.currentPlayerFullImageUrl) {
      return;
    }

    this.modalImageUrl = this.currentPlayerFullImageUrl;
    this.modalImageTitle = `${this.currentPlayer?.firstName ?? ''} ${this.currentPlayer?.lastName ?? ''}`.trim();
    this.showPlayerImageModal = true;
  }

  closePlayerImageModal() {
    this.showPlayerImageModal = false;
    this.modalImageUrl = null;
    this.modalImageTitle = '';
  }

  get nextIncrement(): number {
    return this.getIncrementForAmount(this.currentBid);
  }

  private getIncrementForAmount(amount: number): number {
    const initialIncrement = this.tournament?.initialIncrementAmount ?? 5;

    // If there are increment rules, always use them in preference to default increment
    if (this.incrementRules.length > 0) {
      // Find the best-matching rule: highest fromAmount that is <= amount
      const matching = this.incrementRules.filter(
        r => amount >= r.fromAmount && (!r.toAmount || r.toAmount === 9223372036854775807 || amount < r.toAmount)
      );
      if (matching.length > 0) {
        // Pick the most specific rule (highest fromAmount)
        return matching[matching.length - 1].incrementBy;
      }
    }

    // No matching rule found or no rules exist — use initial increment
    return initialIncrement;
  }

  initBid() {
    this.currentBid = this.currentPlayer?.basePrice ?? 0;
    this.currentBiddingTeam = null;
    this.validationError = null;
    this.bidHistory = []; // Reset bid history for new player
    this.playerImageFullyLoaded = false;
    this.preloadCurrentPlayerImage();
    this.playPlayerEntrance();
    this.cdr.markForCheck();
  }

  private playPlayerEntrance(): void {
    this.playerArrival = false;
    if (this.playerArrivalTimer) clearTimeout(this.playerArrivalTimer);
    this.playerArrivalTimer = setTimeout(() => {
      this.playerArrival = true;
      this.cdr.markForCheck();
    }, 30);
  }

  placeBidForTeam(team: Team) {
    if (!this.currentPlayer || (!this.overlayInteractive && (this.showSoldOverlay || this.showUnsoldOverlay))) return;
    if (this.currentBiddingTeam?.id === team.id) {
      return;
    }

    const proposedBid = !this.currentBiddingTeam
      ? this.currentPlayer.basePrice
      : this.currentBid + this.getIncrementForAmount(this.currentBid);

    this.validateAndApplyBid(team, proposedBid);
  }

  raiseBid(amount: number) {
    if (!this.currentBiddingTeam || (!this.overlayInteractive && (this.showSoldOverlay || this.showUnsoldOverlay))) return;
    const proposedBid = this.currentBid + amount;
    this.validateAndApplyBid(this.currentBiddingTeam, proposedBid);
  }

  undoBid() {
    if (this.bidHistory.length === 0) return;
    
    const previousState = this.bidHistory.pop();
    if (!previousState) return;

    this.currentBid = previousState.bid;
    this.currentBiddingTeam = previousState.team;
    this.validationError = null;
    this.cdr.markForCheck();
  }

  canUndoBid(): boolean {
    return this.bidHistory.length > 0;
  }

  markSold() {
    if (!this.currentBiddingTeam || !this.currentPlayer || this.processingOverlay || this.showSoldOverlay || this.showUnsoldOverlay) return;
    
    const player = this.currentPlayer;
    const teamName = this.currentBiddingTeam.name;
    
    // Show processing overlay immediately
    this.processingMessage = `Marking player as SOLD to ${teamName}...`;
    this.processingOverlay = true;
    this.cdr.markForCheck();
    
    // Make API call in the background
    this.auctionPlayerService
      .sell(player.id, { teamId: this.currentBiddingTeam.id, soldPrice: this.currentBid })
      .subscribe({
        next: (updated) => {
          player.auctionStatus = updated.auctionStatus;
          player.soldToTeamId = updated.soldToTeamId;
          player.soldToTeamName = updated.soldToTeamName;
          player.soldPrice = updated.soldPrice;
          this.refreshTeamPurses('sold', () => {
            this.processingOverlay = false;
            this.showSoldOverlay = true;
            this.overlayInteractive = false;
            this.auctionEventService.notifyAuctionUpdate(this.tournamentId);
            this.cdr.markForCheck();
          });
        },
        error: (err: HttpErrorResponse) => {
          // Hide processing overlay on error
          this.processingOverlay = false;
          this.validationError = this.getHttpErrorMessage(err, 'Failed to sell player.');
          this.cdr.markForCheck();
        },
      });
  }

  markUnsold() {
    if (!this.currentPlayer || this.processingOverlay || this.showSoldOverlay || this.showUnsoldOverlay) return;
    
    const player = this.currentPlayer;
    
    // Show processing overlay immediately
    this.processingMessage = 'Marking player as Unsold...';
    this.processingOverlay = true;
    this.cdr.markForCheck();
    
    // Make API call in the background
    this.auctionPlayerService.markUnsold(player.id).subscribe({
      next: () => {
        player.auctionStatus = 'UNSOLD';
        this.refreshTeamPurses('unsold', () => {
          this.processingOverlay = false;
          this.showUnsoldOverlay = true;
          this.overlayInteractive = false;
          this.auctionEventService.notifyAuctionUpdate(this.tournamentId);
          this.cdr.markForCheck();
        });
      },
      error: (err: HttpErrorResponse) => {
        // Hide processing overlay on error
        this.processingOverlay = false;
        this.validationError = this.getHttpErrorMessage(err, 'Failed to mark player as unsold.');
        this.cdr.markForCheck();
      },
    });
  }

  onOverlayAnimationDone() {
    this.overlayInteractive = true;
  }

  nextPlayer() {
    this.showSoldOverlay = false;
    this.showUnsoldOverlay = false;
    this.overlayInteractive = false;
    this.advanceToNextPlayer();
  }

  advanceToNextPlayer() {
    // First look forward from current position
    let nextIndex = this.players.findIndex((p, i) => i > this.currentIndex && p.auctionStatus === 'AVAILABLE');
    // If none found ahead, wrap around to find any available player from the start
    if (nextIndex === -1) {
      nextIndex = this.players.findIndex(p => p.auctionStatus === 'AVAILABLE');
    }
    if (nextIndex !== -1) {
      this.currentIndex = nextIndex;
      this.initBid();
    } else {
      this.auctionComplete = true;
    }
  }

  /**
   * Returns true when a team cannot afford to place the next bid.
   * Uses the server-computed purse fields and reserves.
   */
  isTeamOutOfBudget(team: Team): boolean {
    if (!this.currentPlayer) return false;

    const purse = this.teamPurseByTeamId.get(team.id);
    if (!purse) return false;

    if (this.currentBiddingTeam?.id === team.id) {
      return false;
    }

    // Calculate the minimum bid required to place a new outbidding action
    // This is the current bid amount (not including the increment they'll need to raise)
    const minBidRequired = !this.currentBiddingTeam
      ? this.currentPlayer.basePrice
      : this.currentBid;

    // Calculate max allowed bid considering remaining purse and reserved fund
    const maxBidAllowed = purse.currentPurse - purse.reservedFund;
    const maxAllowedBid = Math.min(purse.maxBidPerPlayer, purse.availableForBidding, maxBidAllowed);

    // Team is out of budget only if they can't afford even the minimum required bid amount
    return minBidRequired > maxAllowedBid;
  }

  /**
   * Returns true if team can place the next bid considering increment rules and their max bid limit.
   */
  canTeamPlaceNextBid(team: Team): boolean {
    if (!this.currentPlayer) return false;

    const purse = this.teamPurseByTeamId.get(team.id);
    if (!purse) return false;

    // If team has no remaining slots, they cannot bid
    if (purse.remainingSlots <= 0) return false;

    // If this team is currently bidding, they can raise (unless they hit their max)
    if (this.currentBiddingTeam?.id === team.id) {
      const nextBid = this.currentBid + this.nextIncrement;
      // Check all budget constraints for raising
      if (nextBid > purse.maxBidPerPlayer) return false;
      if (nextBid > purse.availableForBidding) return false;
      const spendableAmount = purse.currentPurse - purse.reservedFund;
      if (nextBid > spendableAmount) return false;
      return true;
    }

    // For other teams, calculate what their next bid would be if they outbid current bidder
    const nextBid = !this.currentBiddingTeam
      ? this.currentPlayer.basePrice
      : this.currentBid + this.nextIncrement;

    // Check all budget constraints for placing a new bid
    if (nextBid > purse.maxBidPerPlayer) return false;
    if (nextBid > purse.availableForBidding) return false;
    const spendableAmount = purse.currentPurse - purse.reservedFund;
    if (nextBid > spendableAmount) return false;
    return true;
  }

  getPurseForTeam(teamId: number): TeamPurse | undefined {
    return this.teamPurseByTeamId.get(teamId);
  }

  getSquadTarget(): number {
    return this.tournament?.playersPerTeam ?? 11;
  }

  private loadTeamPurses(): void {
    this.teamService.getTeamPurses(this.tournamentId).subscribe({
      next: (purses) => {
        this.teamPurses = purses;
        this.teamPurseByTeamId.clear();
        purses.forEach((purse) => this.teamPurseByTeamId.set(purse.teamId, purse));
        this.completeRequest();
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.validationError = this.getHttpErrorMessage(
          err,
          'Failed to load team budgets for this auction.',
        );
        this.completeRequest();
        this.cdr.markForCheck();
      },
    });
  }

  private validateAndApplyBid(team: Team, bidAmount: number): void {
    this.isValidatingBid = true;
    this.validationError = null;

    // Use cached purse data for fast local validation (no API call)
    const purse = this.teamPurseByTeamId.get(team.id);
    if (!purse) {
      this.validationError = `Purse data not available for ${team.name}. Please refresh and try again.`;
      console.warn('[validateAndApplyBid] No purse data:', team.name);
      this.isValidatingBid = false;
      this.cdr.markForCheck();
      return;
    }

    const error = this.getBidValidationError(bidAmount, purse);
    if (error) {
      this.validationError = error;
      console.warn('[validateAndApplyBid] Validation error:', error);
      this.isValidatingBid = false;
      this.cdr.markForCheck();
      return;
    }

    console.log(`[validateAndApplyBid] Bid accepted: ${team.name} bidding ${bidAmount}L`);

    // Store current state in history before updating
    this.bidHistory.push({ bid: this.currentBid, team: this.currentBiddingTeam });

    this.currentBid = bidAmount;
    this.currentBiddingTeam = team;
    this.isValidatingBid = false;
    this.cdr.markForCheck();
  }

  private getBidValidationError(bidAmount: number, purse: TeamPurse): string | null {
    // Check 1: Bid must not exceed maxBidPerPlayer
    if (bidAmount > purse.maxBidPerPlayer) {
      return `Bid rejected: ₹${bidAmount}L exceeds max bid per player ₹${purse.maxBidPerPlayer}L.`;
    }

    // Check 2: Bid must not exceed availableForBidding (remaining team budget for players)
    if (bidAmount > purse.availableForBidding) {
      return `Bid rejected: ₹${bidAmount}L exceeds team's available bidding amount ₹${purse.availableForBidding}L.`;
    }

    // Check 3: Bid must not exceed currentPurse minus reservedFund
    const spendableAmount = purse.currentPurse - purse.reservedFund;
    if (bidAmount > spendableAmount) {
      return `Bid rejected: ₹${bidAmount}L exceeds spendable purse ₹${spendableAmount}L (remaining: ₹${purse.currentPurse}L, reserved: ₹${purse.reservedFund}L).`;
    }

    return null;
  }

  private refreshTeamPurses(
    action: 'sold' | 'unsold' | 'requeue',
    onComplete: () => void,
  ): void {
    const previous = new Map(this.teamPurseByTeamId);
    this.teamService.getTeamPurses(this.tournamentId).subscribe({
      next: (purses) => {
        this.teamPurses = purses;
        this.teamPurseByTeamId.clear();
        purses.forEach((purse) => this.teamPurseByTeamId.set(purse.teamId, purse));

        const changedTeam = this.currentBiddingTeam
          ? purses.find((purse) => purse.teamId === this.currentBiddingTeam?.id)
          : undefined;
        const previousPurse = changedTeam
          ? previous.get(changedTeam.teamId)
          : undefined;
        const from = previousPurse?.availableForBidding;
        const to = changedTeam?.availableForBidding;
        if (
          changedTeam &&
          from !== undefined &&
          to !== undefined &&
          from !== to
        ) {
          const direction = to > from ? 'increased' : 'decreased';
          this.budgetNotification = `${changedTeam.teamName} budget ${direction}: ₹${from}L → ₹${to}L after ${action}.`;
        } else if (changedTeam) {
          this.budgetNotification = `${changedTeam.teamName} purse refreshed after ${action}.`;
        }

        setTimeout(() => {
          this.budgetNotification = null;
          this.cdr.markForCheck();
        }, 4000);
        onComplete();
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.teamPurses = [];
        this.teamPurseByTeamId.clear();
        this.validationError = this.getHttpErrorMessage(
          err,
          'Failed to refresh team purse after auction update.',
        );
        onComplete();
        this.cdr.markForCheck();
      },
    });
  }

  private getHttpErrorMessage(error: HttpErrorResponse, fallback: string): string {
    if (error.status === 401) {
      return 'Unauthorized. Please sign in again to access purse data.';
    }
    if (error.status === 404) {
      return 'Purse data not found for this team or tournament.';
    }
    if (error.status >= 500) {
      return 'Server error while fetching purse data. Please retry.';
    }
    return fallback;
  }

  getAbbr(teamName: string): string {
    return teamName.split(' ').map(w => w[0]).join('').toUpperCase();
  }

  private readonly teamShortcutSequence = [
    '1', '2', '3', '4', '5', '6', '7', '8', '9', '0',
    'q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p',
    'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'z',
    'x', 'c', 'v', 'b', 'n', 'm'
  ];

  getTeamHotkeyValue(team: Team): string {
    const index = this.teams.findIndex((item) => item.id === team.id);
    if (index < 0) return '';
    return this.teamShortcutSequence[index] ?? '';
  }

  getTeamHotkeyLabel(team: Team): string {
    return this.getTeamHotkeyValue(team).toUpperCase();
  }

  handleTeamShortcut(key: string): void {
    const normalizedKey = key.toLowerCase();
    const teamIndex = this.teamShortcutSequence.indexOf(normalizedKey);
    if (teamIndex === -1) {
      return;
    }

    const activeElement = document.activeElement as HTMLElement | null;
    if (
      activeElement &&
      (
        activeElement.tagName === 'INPUT' ||
        activeElement.tagName === 'TEXTAREA' ||
        activeElement.tagName === 'SELECT' ||
        activeElement.isContentEditable
      )
    ) {
      return;
    }

    const teamButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.team-btn'));
    const targetButton = teamButtons[teamIndex];
    if (!targetButton || targetButton.disabled) {
      return;
    }

    targetButton.click();
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
      return;
    }

    const activeElement = document.activeElement as HTMLElement | null;
    const isTypingTarget =
      activeElement &&
      (
        activeElement.tagName === 'INPUT' ||
        activeElement.tagName === 'TEXTAREA' ||
        activeElement.tagName === 'SELECT' ||
        activeElement.isContentEditable
      );

    if (isTypingTarget) {
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      const soldButton = document.querySelector<HTMLButtonElement>('.ctrl-sold');
      if (!soldButton || soldButton.disabled) {
        return;
      }
      event.preventDefault();
      soldButton.click();
      return;
    }

    if (event.key === 'Enter' && event.shiftKey) {
      const unsoldButton = document.querySelector<HTMLButtonElement>('.ctrl-unsold');
      if (!unsoldButton || unsoldButton.disabled) {
        return;
      }
      event.preventDefault();
      unsoldButton.click();
      return;
    }

    if (event.key === 'Escape') {
      const exitButton = document.querySelector<HTMLButtonElement>('.ctrl-exit');
      if (!exitButton || exitButton.disabled) {
        return;
      }
      event.preventDefault();
      exitButton.click();
      return;
    }

    if (event.key === 'ArrowRight') {
      const nextButton = document.querySelector<HTMLButtonElement>('.ctrl-next');
      if (!nextButton || nextButton.disabled) {
        return;
      }
      event.preventDefault();
      nextButton.click();
      return;
    }

    const key = event.key.toLowerCase();
    if (!this.teamShortcutSequence.includes(key)) {
      return;
    }

    event.preventDefault();
    this.handleTeamShortcut(event.key);
  }

  onTeamHover(event: MouseEvent, name: string): void {
    const btn = event.currentTarget as HTMLElement;
    const footer = btn.closest('.auction-footer') as HTMLElement;
    const btnRect = btn.getBoundingClientRect();
    const footerRect = footer.getBoundingClientRect();
    this.hoveredTeamLeft = btnRect.left - footerRect.left + btnRect.width / 2;
    this.hoveredTeamName = name;
  }

  getPlayerAge(): string | number {
    return this.currentPlayer?.age ?? 'N/A';
  }

  getPlayerCategory(): string {
    return this.currentPlayer?.role ?? 'N/A';
  }

  getPlayerLocation(): string {
    return 'India';
  }

  getSoldCount(): number {
    return this.players.filter(p => p.auctionStatus !== 'AVAILABLE').length;
  }

  getProgressPercent(): number {
    return this.players.length ? (this.getSoldCount() / this.players.length) * 100 : 0;
  }

  getSoldTeamName(teamId: number | undefined): string {
    if (!teamId) return '';
    return this.teams.find(t => t.id === teamId)?.name ?? 'Unknown Team';
  }

  goBack() {
    this.confirmDialog = {
      message: 'Are you sure you want to exit the auction?',
      action: () => this.router.navigate(['/admin']),
    };
  }

  reQueueUnsoldPlayers() {
    this.confirmDialog = {
      message: 'Mark all UNSOLD players as available for auction again?',
      action: () => {
        // Show loading overlay immediately after confirmation
        this.processingMessage = 'Re-queuing unsold players...';
        this.processingOverlay = true;
        this.showConfigModal = false;
        this.cdr.markForCheck();

        this.auctionPlayerService.requeueUnsold(this.tournamentId).subscribe({
          next: () => {
            // Fetch fresh player data from DB to sync status updates
            this.auctionPlayerService.getByTournament(this.tournamentId).subscribe({
              next: (allPlayers) => {
                // Separate sold/auctioned players from newly available ones
                const nonAvailable = allPlayers.filter(p => p.auctionStatus !== 'AVAILABLE');
                const available = allPlayers.filter(p => p.auctionStatus === 'AVAILABLE');

                // Shuffle only the available players for random ordering
                this.shuffleArray(available);

                // Rebuild the players array: done players first, then shuffled available
                this.players = [...nonAvailable, ...available];

                this.refreshTeamPurses('requeue', () => {
                  this.processingOverlay = false;
                  this.noUnsoldAvailable = false;
                  this.auctionComplete = false;

                  // Point to the first AVAILABLE player (now randomly placed)
                  const firstAvailableIndex = this.players.findIndex(p => p.auctionStatus === 'AVAILABLE');

                  if (firstAvailableIndex === -1) {
                    this.noUnsoldAvailable = true;
                  } else {
                    this.currentIndex = firstAvailableIndex;
                    this.initBid();
                    this.showUnsoldOverlay = false;
                    this.overlayInteractive = false;
                  }

                  this.auctionEventService.notifyAuctionUpdate(this.tournamentId);
                  this.cdr.markForCheck();
                });
              },
              error: () => {
                this.processingOverlay = false;
                this.cdr.markForCheck();
                alert('Failed to reload player data after requeuing.');
              },
            });
          },
          error: () => {
            this.processingOverlay = false;
            this.cdr.markForCheck();
            alert('Failed to requeue unsold players.');
          },
        });
      },
    };
  }

  confirmAction() {
    this.confirmDialog?.action();
    this.confirmDialog = null;
  }

  cancelConfirm() {
    this.confirmDialog = null;
  }

  hasAnyPlayerBeenAuctioned(): boolean {
    return this.players.some(p => p.auctionStatus !== 'AVAILABLE');
  }

  getStartButtonText(): string {
    return this.hasAnyPlayerBeenAuctioned() ? 'Resume Auction' : 'Start Auction';
  }

  startAuction() {
    if (isPastAuctionDate(this.tournament?.date)) {
      this.auctionDatePassed = true;
      this.cdr.markForCheck();
      return;
    }

    // Shuffle on both fresh starts and resumes. Auction statuses stay attached
    // to their players, so only the remaining available-player order changes.
    this.shuffleArray(this.players);
    
    // Reset auction state and find first available player
    this.currentIndex = 0;
    const firstAvailableIndex = this.players.findIndex(p => p.auctionStatus === 'AVAILABLE');
    if (firstAvailableIndex !== -1) {
      this.currentIndex = firstAvailableIndex;
      this.initBid();
    }
    
    // Mark auction as started
    this.auctionStarted = true;
    this.cdr.markForCheck();
  }

  private shuffleArray<T>(array: T[]): void {
    // Fisher-Yates shuffle algorithm
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
  }

  getAuthority(): boolean {
    // Authority check for making modifications
    return !this.showSoldOverlay && !this.showUnsoldOverlay && !this.processingOverlay;
  }

  /**
   * Search players by name
   */
  searchPlayers(): void {
    if (!this.searchTerm.trim()) {
      this.filteredPlayers = [];
      return;
    }

    const term = this.searchTerm.toLowerCase();
    this.filteredPlayers = this.players.filter(
      (p) =>
        p.firstName.toLowerCase().includes(term) ||
        (p.lastName && p.lastName.toLowerCase().includes(term)) ||
        (`${p.firstName} ${p.lastName || ''}`).toLowerCase().includes(term)
    );
  }

  /**
   * Jump to a specific player in the auction
   */
  jumpToPlayer(player: AuctionPlayer): void {
    const index = this.players.indexOf(player);
    if (index !== -1) {
      this.currentIndex = index;
      this.initBid();
      this.closeSearchPanel();
      this.cdr.markForCheck();
    }
  }

  /**
   * Close the search panel
   */
  closeSearchPanel(): void {
    this.showSearchPanel = false;
    this.searchTerm = '';
    this.filteredPlayers = [];
    this.cdr.markForCheck();
  }

  /**
   * Get status label for a player
   */
  getPlayerStatus(player: AuctionPlayer): string {
    if (player.auctionStatus === 'AVAILABLE') {
      return 'Available';
    } else if (player.auctionStatus === 'SOLD') {
      return `Sold to ${player.soldToTeamName}`;
    } else {
      return 'Unsold';
    }
  }

  // Utility: Duplicate sponsors to fill the screen
  get sponsorsForCarousel(): Sponsor[] {
    if (!this.sponsors || this.sponsors.length === 0) return [];
    // Estimate how many times to repeat based on a minimum count (e.g., 12)
    const minCount = 12;
    const repeats = Math.ceil(minCount / this.sponsors.length);
    return Array(repeats).fill(this.sponsors).flat();
  }

}

