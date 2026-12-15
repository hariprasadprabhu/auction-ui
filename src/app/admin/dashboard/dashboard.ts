import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { Router } from '@angular/router';
import { TournamentService } from '../../core/services/tournament.service';
import { AuctionPlayerService } from '../../core/services/auction-player.service';
import { AuthService, UserProfile } from '../../core/services/auth.service';
import { CloudinaryImageService } from '../../core/services/cloudinary-image.service';
import { AUCTION_THEMES, AuctionThemeId, AuctionThemeService } from '../../core/services/auction-theme.service';
import { Tournament, TournamentStatus, RegistrationFieldConfig } from '../../models';
import { EmailVerification } from '../../../app/auth/email-verification/email-verification';
import { formatDateOnlyLocal, isAuctionDatePast as isPastAuctionDate, parseDateOnly } from '../../core/utils/auction-date';

@Component({
  selector: 'app-dashboard',
  imports: [CommonModule, FormsModule, EmailVerification],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.scss'],
})
export class Dashboard implements OnInit, OnDestroy {
  tournaments: Tournament[] = [];
  readonly auctionThemes = AUCTION_THEMES;
  readonly optionalServices = [
    {
      id: 'priority-support',
      icon: '⚡',
      name: 'Priority Auction Support',
      description: 'Get priority help from our team before and during auction day.',
      price: 'Paid · Custom quote',
    },
    {
      id: 'sponsor-branding',
      icon: '🎨',
      name: 'Custom Sponsor Branding',
      description: 'Add sponsor branding to your auction experience.',
      price: 'Paid · Custom quote',
    },
    {
      id: 'auction-host',
      icon: '🎙️',
      name: 'Dedicated Auction Host',
      description: 'Have an experienced host guide your auction from start to finish.',
      price: 'Paid · Custom quote',
    },
    {
      id: 'post-auction-report',
      icon: '📊',
      name: 'Post-Auction Report',
      description: 'Receive a clear summary of your auction results and team spending.',
      price: 'Paid · Custom quote',
    },
    {
      id: 'extra-teams',
      icon: '👥',
      name: 'Additional Teams',
      description: 'Expand beyond the two teams included in the free plan.',
      price: '₹70 per additional team',
    },
  ] as const;
  showServicesModal = false;
  selectedServiceIds = new Set<string>();
  themePickerTournamentId: number | null = null;
  helpPopupTournamentId: number | null = null;
  isLoading = false;
  errorMsg = '';
  currentUser: any;

  // ── Limit Error Modal ────────────────────────────────────────────────────
  showLimitErrorModal = false;
  limitErrorMessage = '';
  maxTeamsAllowed = 0; // Will be extracted from API response
  costPerTeam = 70;
  whatsappNumber = '+91 6360634388';
  contactEmail = 'auction.deck@gmail.com';

  // ── Reset Entire Auction Modal ───────────────────────────────────────────
  showResetAuctionModal = false;
  resetAuctionConfirmText = '';
  resetAuctionExpectedText = 'reset';
  isResettingAuction = false;
  resetAuctionMessage = '';
  resetAuctionTournamentId: number | null = null;

  // ── Delete Tournament Modal ──────────────────────────────────────────────
  showDeleteModal = false;
  deleteConfirmText = '';
  deleteExpectedText = 'delete';
  isDeletingTournament = false;
  deleteMessage = '';
  deleteTournamentId: number | null = null;
  deleteTournamentName = '';

  // ── Reset Success / Error Notification Modal ───────────────────────────
  showResetNotificationModal = false;
  resetNotificationTitle = '';
  resetNotificationMessage = '';
  resetNotificationIsSuccess = true;

  // ── Delete Success Modal ─────────────────────────────────────────────────
  showDeleteSuccessModal = false;
  deletedTournamentName = '';
  deleteSuccessMessage = '';

  // ── Registration Link Modal ──────────────────────────────────────────────
  showRegLinkModal = false;
  regLinkTournamentId: number | null = null;
  regLinkUrl = '';
  regLinkCopied = false;
  get regLinkWhatsApp(): string {
    return `https://wa.me/?text=${encodeURIComponent('Register here: ' + this.regLinkUrl)}`;
  }
  get regLinkEmail(): string {
    return `mailto:?subject=Player Registration&body=${encodeURIComponent('Register here: ' + this.regLinkUrl)}`;
  }
  get canNativeShare(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.share;
  }

  // ── Configure Player Registration Modal ──────────────────────────────────
  showRegConfigModal = false;
  regConfigTournamentId: number | null = null;
  regConfigTournamentName = '';
  isSavingRegConfig = false;
  isLoadingRegConfig = false;
  regConfigSaved = false;
  regConfigFields: RegistrationFieldConfig = this.defaultRegConfig();

  readonly regConfigFieldList: { key: keyof RegistrationFieldConfig; label: string; alwaysOn?: boolean }[] = [
    { key: 'requirePhoto', label: 'Profile Photo', alwaysOn: true },
    { key: 'requirePhoto', label: 'First Name', alwaysOn: true },
    { key: 'requireLastName', label: 'Last Name', alwaysOn: true },
    { key: 'requireDob', label: 'Date of Birth', alwaysOn: true },
    { key: 'requirePaymentProof', label: 'Payment Proof' },
    { key: 'requireMobileNumber', label: 'Mobile Number' },
    { key: 'requireHandedness', label: 'Handedness' },
    { key: 'requireTshirtSize', label: 'T-Shirt Size' },
    { key: 'requireTrouserSize', label: 'Trouser Size' },
    { key: 'requireJerseyNumber', label: 'Jersey Number' },
    { key: 'requireSleeveType', label: 'Sleeve Type' },
    { key: 'requirePlayerLocation', label: 'Player Location' },
    { key: 'requireLastSeasonPlayed', label: 'Last Season Played' },
    { key: 'requireLastSeasonTeam', label: 'Last Season Team' },
    { key: 'requireBowlingStyle', label: 'Bowling Style' },
  ];

  // ── Email Verification ─────────────────────────────────────────────────
  showEmailVerificationModal = false;

  // ── Profile Menu ─────────────────────────────────────────────────────────
  showProfileMenu = false;
  showProfileModal = false;
  profileData: UserProfile | null = null;
  isLoadingProfile = false;

  // ── Reset Password Modal ─────────────────────────────────────────────────
  showResetPasswordModal = false;
  /** 'unverified' | 'form' | 'otp' | 'loading' | 'success' */
  resetPasswordStep: 'unverified' | 'form' | 'otp' | 'loading' | 'success' = 'form';
  resetPasswordForm = { newPassword: '', confirmPassword: '' };
  resetPasswordOtp = '';
  isResettingPassword = false;
  resetPasswordError = '';
  resetPasswordResendCountdown = 0;
  private resetPasswordResendInterval: ReturnType<typeof setInterval> | null = null;

  get canResendResetOtp(): boolean { return this.resetPasswordResendCountdown === 0; }
  get resetPasswordResendTimerLabel(): string {
    const m = Math.floor(this.resetPasswordResendCountdown / 60);
    const s = this.resetPasswordResendCountdown % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // ── Confirm Modal ────────────────────────────────────────────────────────
  showConfirmModal = false;
  confirmTitle = '';
  confirmMessage = '';
  confirmCallback: (() => void) | null = null;

  // ── Auction Impact Warning Modal ─────────────────────────────────────────
  showAuctionImpactWarning = false;
  private pendingSaveForm: NgForm | null = null;
  private originalBasePrice = 0;
  private originalPurseAmount = 0;
  private originalInitialIncrement = 0;
  private originalPlayersPerTeam = 0;

  private router = inject(Router);
  private tournamentService = inject(TournamentService);
  private auctionPlayerService = inject(AuctionPlayerService);
  private authService = inject(AuthService);
  private cloudinaryService = inject(CloudinaryImageService);
  private auctionThemeService = inject(AuctionThemeService);
  private cdr = inject(ChangeDetectorRef);

  /** Default Cloudinary URLs */
  readonly DEFAULT_TEAM_LOGO = 'https://res.cloudinary.com/drytm0fl7/image/upload/v1794414051/player_d6dvw0.jpg';

  private readonly VERIFY_PROMPTED_KEY = 'email_verify_prompted';

  ngOnInit() {
    this.currentUser = this.authService.getCurrentUser();
    if (!this.currentUser?.emailVerified && !sessionStorage.getItem(this.VERIFY_PROMPTED_KEY)) {
      sessionStorage.setItem(this.VERIFY_PROMPTED_KEY, '1');
      this.showEmailVerificationModal = true;
    }
    this.loadTournaments();
  }

  ngOnDestroy(): void {
    this.clearResetPasswordResendTimer();
  }

  onEmailVerificationClosed(): void {
    this.showEmailVerificationModal = false;
  }

  onEmailVerified(): void {
    this.showEmailVerificationModal = false;
    // Token and emailVerified flag are already persisted by verifyEmailOtp.
    // Hard-reload so the entire app re-initialises with the new token.
    window.location.reload();
  }

  onEmailChanged(newEmail: string): void {
    const user = this.authService.getCurrentUser();
    if (user) {
      user.email = newEmail;
      localStorage.setItem('auth_user', JSON.stringify(user));
      this.currentUser = { ...user };
    }
    this.cdr.markForCheck();
  }

  private loadTournaments() {
    this.isLoading = true;
    this.tournamentService.getAll().subscribe({
      next: (data) => {
        this.tournaments = data;
        this.isLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.errorMsg = 'Failed to load tournaments.';
        this.isLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  // ── Create Tournament modal ──────────────────────────────────────────────
  showCreateModal = false;
  createLogoPreview: string | null = null;
  isCreatingTournament = false;
  isUploadingLogo = false;

  newTournament: {
    name: string;
    date: string;
    sport: string;
    totalTeams: number;
    totalPlayers: number;
    purseAmount: number;
    playersPerTeam: number;
    basePrice: number;
    initialIncrementAmount: number;
    status: TournamentStatus;
    logoUrl: string;
    paymentProofRequired: boolean;
    paymentCollectionNumber: string;
    acceptedPaymentMethods: string;
    paymentAmount: number | null;
  } = this.blankForm();

  private blankForm() {
    return {
      name: '',
      date: '',
      sport: '',
      totalTeams: 5,
      totalPlayers: 120,
      purseAmount: 100000,
      playersPerTeam: 15,
      basePrice: 2000,
      initialIncrementAmount: 1000,
      status: 'UPCOMING' as TournamentStatus,
      logoUrl: this.DEFAULT_TEAM_LOGO,
      paymentProofRequired: false,
      paymentCollectionNumber: '',
      acceptedPaymentMethods: '',
      paymentAmount: null as number | null,
    };
  }

  getTodayString(): string {
    return formatDateOnlyLocal(new Date());
  }

  statusFromDate(date: string): TournamentStatus {
    if (!date) return 'UPCOMING';
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = parseDateOnly(date);
    if (!d) return 'UPCOMING';
    d.setHours(0, 0, 0, 0);
    if (d.getTime() === today.getTime()) return 'ONGOING';
    if (d > today) return 'UPCOMING';
    return 'COMPLETED';
  }

  isPurseValid(purse: number, ppt: number, base: number): boolean {
    return purse >= ppt * base;
  }

  minPurse(ppt: number, base: number): number {
    return ppt * base;
  }

  openCreateModal() {
    this.newTournament = this.blankForm();
    this.createLogoPreview = this.DEFAULT_TEAM_LOGO;
    this.showCreateModal = true;
  }

  closeCreateModal() {
    this.showCreateModal = false;
  }

  closeLimitErrorModal() {
    this.showLimitErrorModal = false;
  }

  contactViaPhone() {
    window.location.href = `tel:${this.whatsappNumber}`;
  }

  contactViaWhatsapp() {
    const message = `Hi, I'm interested in adding more teams to my tournament. Current free limit is ${this.maxTeamsAllowed} teams. I'd like to know more about upgrading.`;
    const encodedMessage = encodeURIComponent(message);
    window.open(`https://wa.me/${this.whatsappNumber.replace(/\D/g, '')}?text=${encodedMessage}`, '_blank');
  }

  contactViaEmail() {
    const subject = encodeURIComponent('Inquiry: Adding More Teams to Tournament');
    const body = encodeURIComponent(`Hi,\n\nI would like to add more teams to my tournament. Currently, the free plan allows ${this.maxTeamsAllowed} teams. Can you provide information about the paid plan?\n\nThank you`);
    window.location.href = `mailto:${this.contactEmail}?subject=${subject}&body=${body}`;
  }

  onLogoSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.isUploadingLogo = true;
    this.cdr.markForCheck();
    
    this.cloudinaryService.uploadImage(file).subscribe({
      next: (response) => {
        this.newTournament.logoUrl = response.secure_url;
        this.createLogoPreview = this.cloudinaryService.getTransformedUrl(response.secure_url);
        this.isUploadingLogo = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('Logo upload failed:', err);
        alert('Failed to upload logo. Please try again.');
        this.isUploadingLogo = false;
        this.cdr.markForCheck();
      },
    });
  }

  createTournament(form: NgForm) {
    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }
    if (!this.isPurseValid(this.newTournament.purseAmount, this.newTournament.playersPerTeam, this.newTournament.basePrice)) {
      form.control.markAllAsTouched();
      return;
    }
    this.isCreatingTournament = true;
    this.cdr.markForCheck();
    
    this.tournamentService
      .create({
        name: this.newTournament.name,
        date: this.newTournament.date,
        sport: this.newTournament.sport,
        totalTeams: this.newTournament.totalTeams,
        totalPlayers: this.newTournament.totalPlayers,
        purseAmount: this.newTournament.purseAmount,
        playersPerTeam: this.newTournament.playersPerTeam,
        basePrice: this.newTournament.basePrice,
        initialIncrementAmount: this.newTournament.initialIncrementAmount || 1000,
        status: this.statusFromDate(this.newTournament.date),
        logo: this.newTournament.logoUrl || this.DEFAULT_TEAM_LOGO,
        paymentProofRequired: this.newTournament.paymentProofRequired,
        paymentCollectionNumber: this.newTournament.paymentProofRequired ? this.newTournament.paymentCollectionNumber : undefined,
        acceptedPaymentMethods: this.newTournament.paymentProofRequired ? this.newTournament.acceptedPaymentMethods : undefined,
        paymentAmount: this.newTournament.paymentProofRequired && this.newTournament.paymentAmount != null ? this.newTournament.paymentAmount : undefined,
      })
      .subscribe({
        next: (t) => {
          this.isCreatingTournament = false;
          this.tournaments = [t, ...this.tournaments];
          this.closeCreateModal();
          this.cdr.markForCheck();
        },
        error: (err: any) => {
          this.isCreatingTournament = false;
          console.log('API Error Response:', err);
          const errorBody = err.error || err;
          console.log('Error Body:', errorBody);
          // Check for maximum allowed teams error
          if (errorBody?.error === 'BAD_REQUEST' && 
              errorBody?.message?.includes('Reached maximum allowed teams')) {
            // Extract the maximum allowed teams from error message
            const match = errorBody.message.match(/Reached maximum allowed teams: (\d+)/);
            if (match && match[1]) {
              this.maxTeamsAllowed = parseInt(match[1], 10);
            }
            this.showLimitErrorModal = true;
            this.limitErrorMessage = errorBody.message || '';
            this.cdr.markForCheck();
          } else {
            alert('Failed to create tournament. Please try again.');
          }
        },
      });
  }

  togglingRegistrationIds = new Set<number>();

  togglePlayerRegistration(tournament: Tournament) {
    const newValue = !tournament.playerRegistrationOpen;
    this.togglingRegistrationIds.add(tournament.id);
    this.cdr.markForCheck();
    this.tournamentService.togglePlayerRegistration(tournament.id, newValue).subscribe({
      next: (updated) => {
        tournament.playerRegistrationOpen = updated.playerRegistrationOpen;
        this.togglingRegistrationIds.delete(tournament.id);
        this.resetNotificationIsSuccess = true;
        this.resetNotificationTitle = updated.playerRegistrationOpen ? '✓ Registration Opened' : '✓ Registration Closed';
        this.resetNotificationMessage = updated.playerRegistrationOpen
          ? `Player registration for "${tournament.name}" is now open.`
          : `Player registration for "${tournament.name}" is now closed.`;
        this.showResetNotificationModal = true;
        this.cdr.markForCheck();
      },
      error: () => {
        this.togglingRegistrationIds.delete(tournament.id);
        this.resetNotificationIsSuccess = false;
        this.resetNotificationTitle = '✗ Update Failed';
        this.resetNotificationMessage = 'Could not update player registration status. Please try again.';
        this.showResetNotificationModal = true;
        this.cdr.markForCheck();
      },
    });
  }

  deleteTournament(id: number) {
    const tournament = this.tournaments.find((t) => t.id === id);
    this.deleteTournamentId = id;
    this.deleteTournamentName = tournament?.name || 'Tournament';
    this.deleteConfirmText = '';
    this.showDeleteModal = true;
    this.cdr.markForCheck();
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.deleteConfirmText = '';
    this.deleteTournamentId = null;
    this.deleteTournamentName = '';
    this.isDeletingTournament = false;
    this.deleteMessage = '';
    this.cdr.markForCheck();
  }

  proceedDeleteTournament() {
    if (this.deleteConfirmText !== this.deleteExpectedText) {
      alert(`Please type "${this.deleteExpectedText}" to confirm`);
      return;
    }

    if (!this.deleteTournamentId) return;

    this.isDeletingTournament = true;
    this.deleteMessage = 'Deleting tournament...';
    this.cdr.markForCheck();

    this.tournamentService.delete(this.deleteTournamentId).subscribe({
      next: () => {
        this.isDeletingTournament = false;
        this.deleteMessage = '';
        this.tournaments = this.tournaments.filter((t) => t.id !== this.deleteTournamentId);
        this.deletedTournamentName = this.deleteTournamentName;
        this.deleteSuccessMessage = `${this.deleteTournamentName} has been deleted successfully.`;
        this.closeDeleteModal();
        this.showDeleteSuccessModal = true;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isDeletingTournament = false;
        this.deleteMessage = '';
        alert('Failed to delete tournament. Please try again.');
        this.cdr.markForCheck();
      }
    });
  }

  closeDeleteSuccessModal() {
    this.showDeleteSuccessModal = false;
    this.deletedTournamentName = '';
    this.deleteSuccessMessage = '';
    this.cdr.markForCheck();
  }

  // ── Edit Tournament modal ─────────────────────────────────────────────────
  showEditModal = false;
  editLogoPreview: string | null = null;
  editingTournamentId: number | null = null;
  isUpdatingTournament = false;
  isUploadingEditLogo = false;

  editTournament: {
    name: string;
    date: string;
    sport: string;
    totalTeams: number;
    totalPlayers: number;
    purseAmount: number;
    playersPerTeam: number;
    basePrice: number;
    initialIncrementAmount: number;
    status: TournamentStatus;
    logoUrl: string;
    paymentProofRequired: boolean;
    paymentCollectionNumber: string;
    acceptedPaymentMethods: string;
    paymentAmount: number | null;
  } = this.blankForm();

  openEditModal(tournament: Tournament) {
    this.editingTournamentId = tournament.id;
    this.editTournament = {
      name: tournament.name,
      date: tournament.date,
      sport: tournament.sport,
      totalTeams: tournament.totalTeams,
      totalPlayers: tournament.totalPlayers,
      purseAmount: tournament.purseAmount,
      playersPerTeam: tournament.playersPerTeam,
      basePrice: tournament.basePrice,
      initialIncrementAmount: tournament.initialIncrementAmount,
      status: tournament.status,
      logoUrl: tournament.logoUrl || this.DEFAULT_TEAM_LOGO,
      paymentProofRequired: tournament.paymentProofRequired || false,
      paymentCollectionNumber: tournament.paymentCollectionNumber || '',
      acceptedPaymentMethods: tournament.acceptedPaymentMethods || '',
      paymentAmount: tournament.paymentAmount ?? null,
    };
    // Snapshot sensitive fields to detect impactful changes
    this.originalBasePrice = tournament.basePrice;
    this.originalPurseAmount = tournament.purseAmount;
    this.originalInitialIncrement = tournament.initialIncrementAmount;
    this.originalPlayersPerTeam = tournament.playersPerTeam;
    this.editLogoPreview = tournament.logoUrl || this.DEFAULT_TEAM_LOGO;
    this.showEditModal = true;
  }

  closeEditModal() {
    this.showEditModal = false;
    this.editingTournamentId = null;
  }

  onEditLogoSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.isUploadingEditLogo = true;
    this.cdr.markForCheck();
    
    // Show preview immediately
    const reader = new FileReader();
    reader.onload = (e: any) => {
      this.editLogoPreview = e.target.result;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
    
    this.cloudinaryService.uploadImage(file).subscribe({
      next: (response) => {
        this.editTournament.logoUrl = response.secure_url;
        this.editLogoPreview = this.cloudinaryService.getTransformedUrl(response.secure_url);
        this.isUploadingEditLogo = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('Logo upload failed:', err);
        alert('Failed to upload logo. Please try again.');
        this.isUploadingEditLogo = false;
        this.cdr.markForCheck();
      },
    });
  }

  saveTournament(form: NgForm) {
    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }
    if (!this.isPurseValid(this.editTournament.purseAmount, this.editTournament.playersPerTeam, this.editTournament.basePrice)) {
      form.control.markAllAsTouched();
      return;
    }
    if (this.editingTournamentId === null) return;

    const sensitiveChanged =
      this.editTournament.basePrice !== this.originalBasePrice ||
      this.editTournament.purseAmount !== this.originalPurseAmount ||
      this.editTournament.initialIncrementAmount !== this.originalInitialIncrement ||
      this.editTournament.playersPerTeam !== this.originalPlayersPerTeam;

    if (sensitiveChanged) {
      this.pendingSaveForm = form;
      this.showAuctionImpactWarning = true;
      this.cdr.markForCheck();
      return;
    }

    this._doSaveTournament();
  }

  confirmAuctionImpactWarning() {
    this.showAuctionImpactWarning = false;
    this._doSaveTournament();
  }

  cancelAuctionImpactWarning() {
    this.showAuctionImpactWarning = false;
    this.pendingSaveForm = null;
    this.cdr.markForCheck();
  }

  private _doSaveTournament() {
    if (this.editingTournamentId === null) return;
    this.isUpdatingTournament = true;
    this.cdr.markForCheck();

    this.tournamentService
      .update(this.editingTournamentId, {
        name: this.editTournament.name,
        date: this.editTournament.date,
        sport: this.editTournament.sport,
        totalTeams: this.editTournament.totalTeams,
        totalPlayers: this.editTournament.totalPlayers,
        purseAmount: this.editTournament.purseAmount,
        playersPerTeam: this.editTournament.playersPerTeam,
        basePrice: this.editTournament.basePrice,
        initialIncrementAmount: this.editTournament.initialIncrementAmount,
        status: this.statusFromDate(this.editTournament.date),
        logo: this.editTournament.logoUrl || this.DEFAULT_TEAM_LOGO,
        paymentProofRequired: this.editTournament.paymentProofRequired,
        paymentCollectionNumber: this.editTournament.paymentProofRequired ? this.editTournament.paymentCollectionNumber : undefined,
        acceptedPaymentMethods: this.editTournament.paymentProofRequired ? this.editTournament.acceptedPaymentMethods : undefined,
        paymentAmount: this.editTournament.paymentProofRequired && this.editTournament.paymentAmount != null ? this.editTournament.paymentAmount : undefined,
      })
      .subscribe({
        next: (updated) => {
          this.isUpdatingTournament = false;
          this.pendingSaveForm = null;
          this.tournaments = this.tournaments.map((t) =>
            t.id === updated.id ? updated : t,
          );
          this.closeEditModal();
          this.resetNotificationTitle = '✓ Tournament Saved';
          this.resetNotificationMessage = 'Tournament details have been saved successfully.';
          this.resetNotificationIsSuccess = true;
          this.showResetNotificationModal = true;
          this.cdr.markForCheck();
        },
        error: (err: any) => {
          this.isUpdatingTournament = false;
          this.pendingSaveForm = null;
          console.log('API Error Response:', err);
          const errorBody = err.error || err;
          console.log('Error Body:', errorBody);

          // Check for maximum allowed teams error
          if (errorBody?.error === 'BAD_REQUEST' &&
              errorBody?.message?.includes('Reached maximum allowed teams')) {
            const match = errorBody.message.match(/Reached maximum allowed teams: (\d+)/);
            if (match && match[1]) {
              this.maxTeamsAllowed = parseInt(match[1], 10);
            }
            this.showLimitErrorModal = true;
            this.limitErrorMessage = errorBody.message || '';
            this.cdr.markForCheck();
          } else if (errorBody?.message?.includes('Auction date has already been modified once')) {
            this.closeEditModal();
            this.resetNotificationTitle = '✗ Date Change Not Allowed';
            this.resetNotificationMessage = 'You already edited the tournament date once, so you can no longer edit the auction date for this tournament.';
            this.resetNotificationIsSuccess = false;
            this.showResetNotificationModal = true;
            this.cdr.markForCheck();
          } else {
            this.closeEditModal();
            this.resetNotificationTitle = '✗ Update Failed';
            this.resetNotificationMessage = 'Failed to update tournament. Please try again.';
            this.resetNotificationIsSuccess = false;
            this.showResetNotificationModal = true;
            this.cdr.markForCheck();
          }
        },
      });
  }

  // ── Navigation ────────────────────────────────────────────────────────────
  viewTeams(tournamentId: number) {
    this.router.navigate(['/admin/teams-list', tournamentId]);
  }

  viewPlayers(tournamentId: number) {
    this.router.navigate(['/admin/teams', tournamentId]);
  }

  openRegLinkModal(tournamentId: number) {
    this.regLinkTournamentId = tournamentId;
    this.regLinkUrl = `${window.location.origin}/register/${tournamentId}`;
    this.regLinkCopied = false;
    this.showRegLinkModal = true;
  }

  closeRegLinkModal() {
    this.showRegLinkModal = false;
    this.regLinkTournamentId = null;
    this.regLinkCopied = false;
  }

  openRegPage() {
    window.open(`/register/${this.regLinkTournamentId}`, '_blank');
  }

  copyRegLink() {
    navigator.clipboard.writeText(this.regLinkUrl).then(() => {
      this.regLinkCopied = true;
      this.cdr.detectChanges();
    });
  }

  nativeShare() {
    navigator.share({ title: 'Player Registration', url: this.regLinkUrl }).catch(() => {});
  }

  // ── Configure Player Registration ─────────────────────────────────────────
  private defaultRegConfig(): RegistrationFieldConfig {
    return {
      requirePhoto: true,
      requireLastName: false,
      requireDob: false,
      requirePaymentProof: false,
      requireMobileNumber: false,
      requireHandedness: false,
      requireTshirtSize: false,
      requireTrouserSize: false,
      requireJerseyNumber: false,
      requireSleeveType: false,
      requirePlayerLocation: false,
      requireLastSeasonPlayed: false,
      requireLastSeasonTeam: false,
      requireBowlingStyle: false,
      paymentCollectionNumber: '',
      acceptedPaymentMethods: '',
      paymentAmount: undefined,
    };
  }

  openRegConfigModal(tournament: Tournament) {
    this.regConfigTournamentId = tournament.id;
    this.regConfigTournamentName = tournament.name;
    this.regConfigFields = this.defaultRegConfig();
    this.isSavingRegConfig = false;
    this.regConfigSaved = false;
    this.isLoadingRegConfig = true;
    this.showRegConfigModal = true;
    this.cdr.markForCheck();

    this.tournamentService.getRegistrationConfig(tournament.id).subscribe({
      next: (config) => {
        this.regConfigFields = config ?? this.defaultRegConfig();
        this.isLoadingRegConfig = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoadingRegConfig = false;
        this.cdr.markForCheck();
      },
    });
  }

  closeRegConfigModal() {
    this.showRegConfigModal = false;
    this.regConfigTournamentId = null;
    this.isSavingRegConfig = false;
    this.cdr.markForCheck();
  }

  saveRegConfig() {
    if (!this.regConfigTournamentId) return;
    this.isSavingRegConfig = true;
    this.cdr.markForCheck();

    this.tournamentService.updateRegistrationFieldConfig(this.regConfigTournamentId, this.regConfigFields).subscribe({
      next: (updated) => {
        const idx = this.tournaments.findIndex((t) => t.id === updated.id);
        if (idx !== -1) this.tournaments[idx] = updated;
        this.isSavingRegConfig = false;
        this.regConfigSaved = true;
        this.cdr.markForCheck();
        setTimeout(() => {
          this.closeRegConfigModal();
        }, 1500);
      },
      error: (err) => {
        this.isSavingRegConfig = false;
        alert(err?.error?.message || 'Failed to save configuration. Please try again.');
        this.cdr.markForCheck();
      },
    });
  }

  isAuctionDatePast(date: string | null | undefined): boolean {
    return isPastAuctionDate(date);
  }

  startAuction(tournamentId: number) {
    const tournament = this.tournaments.find((item) => item.id === tournamentId);
    if (tournament && this.isAuctionDatePast(tournament.date)) {
      return;
    }

    this.router.navigate(['/admin/auction', tournamentId]);
  }

  openAuctionThemePicker(tournamentId: number): void {
    this.themePickerTournamentId = this.themePickerTournamentId === tournamentId ? null : tournamentId;
  }

  closeAuctionThemePicker(): void {
    this.themePickerTournamentId = null;
  }

  getAuctionTheme(tournamentId: number): AuctionThemeId {
    return this.auctionThemeService.getTheme(tournamentId);
  }

  getAuctionThemeName(tournamentId: number): string {
    return this.auctionThemeService.getThemeOption(this.getAuctionTheme(tournamentId)).name;
  }

  openServicesModal(): void {
    this.selectedServiceIds = new Set<string>();
    this.showServicesModal = true;
  }

  closeServicesModal(): void {
    this.showServicesModal = false;
  }

  toggleOptionalService(serviceId: string): void {
    const updated = new Set(this.selectedServiceIds);
    if (updated.has(serviceId)) updated.delete(serviceId);
    else updated.add(serviceId);
    this.selectedServiceIds = updated;
  }

  get selectedServices(): string[] {
    return this.optionalServices
      .filter((service) => this.selectedServiceIds.has(service.id))
      .map((service) => service.name);
  }

  get serviceRequestMessage(): string {
    const selected = this.selectedServices;
    const organizer = this.currentUser?.name ? `I'm ${this.currentUser.name}. ` : '';
    return `${organizer}I'd like to learn more about these Bid Players services: ${selected.join(', ')}.`;
  }

  requestServicesOnWhatsApp(): void {
    if (this.selectedServices.length === 0) return;
    const number = this.whatsappNumber.replace(/\D/g, '');
    const url = `https://wa.me/${number}?text=${encodeURIComponent(this.serviceRequestMessage)}`;
    window.open(url, '_blank', 'noopener');
  }

  get serviceRequestEmailLink(): string {
    const subject = 'Bid Players service enquiry';
    return `mailto:${this.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(this.serviceRequestMessage)}`;
  }

  toggleTournamentHelp(tournamentId: number, event: Event): void {
    event.stopPropagation();
    this.helpPopupTournamentId = this.helpPopupTournamentId === tournamentId ? null : tournamentId;
  }

  closeTournamentHelp(event?: Event): void {
    event?.stopPropagation();
    this.helpPopupTournamentId = null;
  }

  selectAuctionTheme(tournamentId: number, themeId: AuctionThemeId): void {
    this.auctionThemeService.setTheme(tournamentId, themeId);
    this.cdr.markForCheck();
  }

  viewConditionalIncrements(tournamentId: number) {
    this.router.navigate(['/admin/increments', tournamentId]);
  }

  viewOwnerView(tournamentId: number) {
    window.open(`/admin/owner-view/${tournamentId}`, '_blank');
  }

  viewResults(tournamentId: number) {
    this.router.navigate(['/admin/results', tournamentId]);
  }

  // ── Reset Entire Auction ────────────────────────────────────────────────
  openResetAuctionModal(tournamentId: number) {
    this.resetAuctionTournamentId = tournamentId;
    this.resetAuctionConfirmText = '';
    this.showResetAuctionModal = true;
    this.cdr.markForCheck();
  }

  closeResetAuctionModal() {
    this.showResetAuctionModal = false;
    this.resetAuctionConfirmText = '';
    this.resetAuctionTournamentId = null;
    this.isResettingAuction = false;
    this.resetAuctionMessage = '';
    this.cdr.markForCheck();
  }

  resetEntireAuction() {
    if (this.resetAuctionConfirmText !== this.resetAuctionExpectedText) {
      alert(`Please type "${this.resetAuctionExpectedText}" to confirm`);
      return;
    }

    if (!this.resetAuctionTournamentId) return;

    this.isResettingAuction = true;
    this.resetAuctionMessage = 'Resetting entire auction...';
    this.cdr.markForCheck();

    this.auctionPlayerService.resetEntireAuction(this.resetAuctionTournamentId).subscribe({
      next: (response) => {
        this.isResettingAuction = false;
        this.resetAuctionMessage = '';
        this.closeResetAuctionModal();
        this.resetNotificationTitle = '✓ Auction Reset Successfully';
        this.resetNotificationMessage = response?.message || 'All auction data has been reset.';
        this.resetNotificationIsSuccess = true;
        this.showResetNotificationModal = true;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isResettingAuction = false;
        this.resetAuctionMessage = '';
        this.resetNotificationTitle = '✗ Reset Failed';
        this.resetNotificationMessage = err?.error?.message || 'Failed to reset auction. Please try again.';
        this.resetNotificationIsSuccess = false;
        this.showResetNotificationModal = true;
        this.cdr.markForCheck();
      },
    });
  }

  // ── Custom Modal Methods ──────────────────────────────────────────────────

  closeResetNotificationModal() {
    this.showResetNotificationModal = false;
    this.cdr.markForCheck();
  }

  openConfirmModal(title: string, message: string, onConfirm: () => void) {
    this.confirmTitle = title;
    this.confirmMessage = message;
    this.confirmCallback = onConfirm;
    this.showConfirmModal = true;
  }

  closeConfirmModal() {
    this.showConfirmModal = false;
    this.confirmCallback = null;
  }

  confirmAction() {
    if (this.confirmCallback) {
      this.confirmCallback();
    }
    this.closeConfirmModal();
  }

  logout() {
    sessionStorage.removeItem(this.VERIFY_PROMPTED_KEY);
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  toggleProfileMenu() {
    this.showProfileMenu = !this.showProfileMenu;
  }

  closeProfileMenu() {
    this.showProfileMenu = false;
  }

  openProfileModal() {
    this.showProfileMenu = false;
    this.showProfileModal = true;
    this.isLoadingProfile = true;
    this.cdr.markForCheck();
    this.authService.getProfile().subscribe({
      next: (profile) => {
        this.profileData = profile;
        this.isLoadingProfile = false;
        this.cdr.markForCheck();
      },
      error: () => {
        // Fallback to stored user data
        const stored = this.authService.getCurrentUser();
        if (stored) {
          this.profileData = { id: stored.id, name: stored.name, email: stored.email, role: stored.role };
        }
        this.isLoadingProfile = false;
        this.cdr.markForCheck();
      }
    });
  }

  closeProfileModal() {
    this.showProfileModal = false;
    this.profileData = null;
  }

  openResetPasswordModal() {
    this.showProfileMenu = false;
    this.resetPasswordForm = { newPassword: '', confirmPassword: '' };
    this.resetPasswordOtp = '';
    this.resetPasswordError = '';
    this.isResettingPassword = false;
    this.clearResetPasswordResendTimer();
    this.resetPasswordResendCountdown = 0;
    const user = this.authService.getCurrentUser();
    this.resetPasswordStep = user?.emailVerified ? 'form' : 'unverified';
    this.showResetPasswordModal = true;
    this.cdr.markForCheck();
  }

  closeResetPasswordModal() {
    this.showResetPasswordModal = false;
    this.clearResetPasswordResendTimer();
    this.resetPasswordResendCountdown = 0;
  }

  private startResetPasswordResendTimer(): void {
    this.clearResetPasswordResendTimer();
    this.resetPasswordResendCountdown = 120;
    this.resetPasswordResendInterval = setInterval(() => {
      this.resetPasswordResendCountdown--;
      this.cdr.markForCheck();
      if (this.resetPasswordResendCountdown <= 0) {
        this.clearResetPasswordResendTimer();
      }
    }, 1000);
  }

  private clearResetPasswordResendTimer(): void {
    if (this.resetPasswordResendInterval !== null) {
      clearInterval(this.resetPasswordResendInterval);
      this.resetPasswordResendInterval = null;
    }
  }

  sendResetPasswordOtp(): void {
    const { newPassword, confirmPassword } = this.resetPasswordForm;
    if (!newPassword || !confirmPassword) {
      this.resetPasswordError = 'Please fill in both password fields.';
      return;
    }
    if (newPassword !== confirmPassword) {
      this.resetPasswordError = 'Passwords do not match.';
      return;
    }
    if (newPassword.length < 8) {
      this.resetPasswordError = 'Password must be at least 8 characters.';
      return;
    }
    this.resetPasswordError = '';
    this.isResettingPassword = true;
    this.cdr.markForCheck();
    const user = this.authService.getCurrentUser();
    if (!user?.email) {
      this.isResettingPassword = false;
      this.resetPasswordError = 'Session expired. Please log in again.';
      return;
    }
    this.authService.sendPasswordResetOtp(user.email).subscribe({
      next: () => {
        this.isResettingPassword = false;
        this.resetPasswordStep = 'otp';
        this.startResetPasswordResendTimer();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isResettingPassword = false;
        this.resetPasswordError = err?.error?.message || 'Failed to send OTP. Please try again.';
        this.cdr.markForCheck();
      }
    });
  }

  resendResetPasswordOtp(): void {
    if (!this.canResendResetOtp) return;
    this.resetPasswordError = '';
    this.isResettingPassword = true;
    this.cdr.markForCheck();
    const resendUser = this.authService.getCurrentUser();
    if (!resendUser?.email) {
      this.isResettingPassword = false;
      this.resetPasswordError = 'Session expired. Please log in again.';
      return;
    }
    this.authService.sendPasswordResetOtp(resendUser.email).subscribe({
      next: () => {
        this.isResettingPassword = false;
        this.startResetPasswordResendTimer();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isResettingPassword = false;
        this.resetPasswordError = err?.error?.message || 'Failed to resend OTP. Please try again.';
        this.cdr.markForCheck();
      }
    });
  }

  submitResetPassword(): void {
    if (this.resetPasswordOtp.replace(/\s/g, '').length !== 6) {
      this.resetPasswordError = 'Please enter the 6-digit OTP.';
      return;
    }
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.resetPasswordError = 'Session expired. Please log in again.';
      return;
    }
    this.resetPasswordError = '';
    this.resetPasswordStep = 'loading';
    this.isResettingPassword = true;
    this.cdr.markForCheck();
    this.authService.resetPassword(user.id, user.email, this.resetPasswordForm.newPassword, this.resetPasswordOtp.trim()).subscribe({
      next: () => {
        this.isResettingPassword = false;
        this.resetPasswordStep = 'success';
        this.clearResetPasswordResendTimer();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isResettingPassword = false;
        this.resetPasswordStep = 'otp';
        this.resetPasswordError = err?.error?.message || 'Failed to reset password. Please check your OTP and try again.';
        this.cdr.markForCheck();
      }
    });
  }

  openVerifyEmailFromReset(): void {
    this.closeResetPasswordModal();
    this.showEmailVerificationModal = true;
  }

  getInitials(): string {
    const name = this.currentUser?.name || '';
    return name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2) || 'U';
  }

  // ── Sponsor Management Modal ─────────────────────────────────────────────
  showSponsorsModal = false;
  showSponsorsGridModal = false;
  currentTournamentId: number | null = null;
  currentTournamentName = '';
  sponsors: Array<{ id: number; name: string; imageUrl: string; subTitle: string }> = [];
  editingSponsorId: number | null = null;
  sponsorForm = {
    name: '',
    imageUrl: '',
    subTitle: '',
  };
  isSavingSponsor = false;
  sponsorImagePreview: string | null = null;
  nextSponsorId = 0;

  private getExampleSponsors() {
    return [
      {
        id: 1,
        name: 'TechCorp',
        imageUrl: 'https://via.placeholder.com/150x80?text=TechCorp',
        subTitle: 'Technology Solutions',
      },
      {
        id: 2,
        name: 'InnovateLabs',
        imageUrl: 'https://via.placeholder.com/150x80?text=Innovate',
        subTitle: 'Innovation Hub',
      },
      {
        id: 3,
        name: 'Digital Solutions',
        imageUrl: 'https://via.placeholder.com/150x80?text=DigitalSol',
        subTitle: 'Digital Excellence',
      },
      {
        id: 4,
        name: 'FutureTech',
        imageUrl: 'https://via.placeholder.com/150x80?text=FutureTech',
        subTitle: 'The Future is Here',
      },
    ];
  }

  openSponsorsGridModal(tournamentId: number, tournamentName: string, tournamentDate: string) {
    // Navigate to the dedicated sponsors component
    this.router.navigate(['/admin/sponsors', tournamentId], { queryParams: { name: tournamentName, date: tournamentDate } });
  }

  closeSponsorsGridModal() {
    this.showSponsorsGridModal = false;
    this.currentTournamentId = null;
    this.currentTournamentName = '';
    this.cdr.markForCheck();
  }

  openSponsorsManageModal(tournamentId: number, tournamentName: string) {
    this.currentTournamentId = tournamentId;
    this.currentTournamentName = tournamentName;
    this.sponsors = this.getExampleSponsors();
    this.nextSponsorId = Math.max(...this.sponsors.map((s) => s.id), 0) + 1;
    this.showSponsorsModal = true;
    this.editingSponsorId = null;
    this.resetSponsorForm();
    this.cdr.markForCheck();
  }

  closeSponsorsModal() {
    this.showSponsorsModal = false;
    this.currentTournamentId = null;
    this.currentTournamentName = '';
    this.editingSponsorId = null;
    this.resetSponsorForm();
    this.cdr.markForCheck();
  }

  resetSponsorForm() {
    this.sponsorForm = {
      name: '',
      imageUrl: '',
      subTitle: '',
    };
    this.sponsorImagePreview = null;
  }

  editSponsor(sponsorId: number) {
    const sponsor = this.sponsors.find((s) => s.id === sponsorId);
    if (!sponsor) return;
    this.editingSponsorId = sponsorId;
    this.sponsorForm = {
      name: sponsor.name,
      imageUrl: sponsor.imageUrl,
      subTitle: sponsor.subTitle,
    };
    this.sponsorImagePreview = sponsor.imageUrl;
    this.cdr.markForCheck();
  }

  deleteSponsor(sponsorId: number) {
    this.sponsors = this.sponsors.filter((s) => s.id !== sponsorId);
    this.cdr.markForCheck();
  }

  saveSponsor() {
    if (!this.sponsorForm.name.trim() || !this.sponsorForm.imageUrl.trim() || !this.sponsorForm.subTitle.trim()) {
      alert('Please fill in all fields');
      return;
    }

    this.isSavingSponsor = true;
    this.cdr.markForCheck();

    // Simulate API call with timeout
    setTimeout(() => {
      if (this.editingSponsorId !== null) {
        // Edit existing sponsor
        const sponsor = this.sponsors.find((s) => s.id === this.editingSponsorId);
        if (sponsor) {
          sponsor.name = this.sponsorForm.name;
          sponsor.imageUrl = this.sponsorForm.imageUrl;
          sponsor.subTitle = this.sponsorForm.subTitle;
        }
        this.editingSponsorId = null;
      } else {
        // Add new sponsor
        this.sponsors.push({
          id: this.nextSponsorId,
          name: this.sponsorForm.name,
          imageUrl: this.sponsorForm.imageUrl,
          subTitle: this.sponsorForm.subTitle,
        });
        this.nextSponsorId++;
      }

      this.isSavingSponsor = false;
      this.resetSponsorForm();
      this.cdr.markForCheck();
    }, 500);
  }

  onSponsorImageSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      this.sponsorImagePreview = e.target?.result as string;
      this.sponsorForm.imageUrl = this.sponsorImagePreview;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
  }
}


