import { ChangeDetectorRef, Component, AfterViewInit, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { NgIf } from '@angular/common';
import { Tournament } from '../models';
import { TournamentService } from '../core/services/tournament.service';

@Component({
  selector: 'app-home',
  imports: [NgIf],
  templateUrl: './home.html',
  styleUrls: ['./home.scss'],
})
export class Home implements AfterViewInit, OnInit {
  mobileMenuOpen = false;
  isLoggedIn = false;
  auctions: Tournament[] = [];
  auctionsLoading = true;
  auctionsError = '';

  constructor(
    private router: Router,
    private authService: AuthService,
    private tournamentService: TournamentService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit() {
    this.isLoggedIn = this.authService.isAuthenticated() && !this.authService.isTokenExpired();
    this.loadAuctions();
  }

  formatAuctionDate(date: string): string {
    const parsedDate = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsedDate.getTime())) {
      return date;
    }

    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(parsedDate);
  }

  formatAuctionStatus(status: Tournament['status']): string {
    return status === 'ONGOING' ? 'Live' : status === 'UPCOMING' ? 'Upcoming' : 'Completed';
  }

  ngAfterViewInit() {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
          }
        });
      },
      { threshold: 0.15 }
    );

    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
  }

  goToLogin() {
    this.router.navigate(['/login']);
  }

  goToSignup() {
    this.router.navigate(['/signup']);
  }

  goToDashboard() {
    this.router.navigate(['/admin']);
  }

  scrollTo(id: string) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    this.mobileMenuOpen = false;
  }

  toggleMenu() {
    this.mobileMenuOpen = !this.mobileMenuOpen;
  }

  private loadAuctions(): void {
    this.tournamentService.getUpcoming().subscribe({
      next: (auctions) => {
        this.auctions = auctions.filter((auction) => auction.status !== 'COMPLETED');
        this.auctionsLoading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error('Unable to load upcoming tournaments.', error);
        this.auctionsLoading = false;
        this.auctionsError = 'Auctions are temporarily unavailable.';
        this.cdr.markForCheck();
      },
    });
  }
}
