import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map, catchError, finalize, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { Tournament, CreateTournamentRequest, UpdateTournamentRequest, RegistrationFieldConfig } from '../../models';

@Injectable({ providedIn: 'root' })
export class TournamentService {
  private static readonly UPCOMING_CACHE_KEY = 'bidplayers.upcoming-tournaments';
  private static readonly UPCOMING_CACHE_TTL_MS = 4 * 60 * 60 * 1000;

  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;
  private upcomingCache:
    | { expiresAt: number; tournaments: Tournament[] }
    | null = null;
  private upcomingRequest$: Observable<Tournament[]> | null = null;

  getAll(): Observable<Tournament[]> {
    return this.http
      .get<Tournament[]>(`${this.apiUrl}/tournaments`)
      .pipe(map((list) => list.map((t) => this.mapTournament(t))));
  }

  getUpcoming(): Observable<Tournament[]> {
    const cached = this.readUpcomingCache();
    if (cached) {
      return of(cached);
    }

    if (!this.upcomingRequest$) {
      this.upcomingRequest$ = this.http
        .get<Tournament[]>(`${this.apiUrl}/tournaments/upcoming`)
        .pipe(
          map((list) => list.map((t) => this.mapTournament(t))),
          tap((tournaments) => this.writeUpcomingCache(tournaments)),
          finalize(() => {
            this.upcomingRequest$ = null;
          }),
          shareReplay({ bufferSize: 1, refCount: false }),
        );
    }

    return this.upcomingRequest$;
  }

  getById(id: number | string): Observable<Tournament> {
    return this.http
      .get<Tournament>(`${this.apiUrl}/tournaments/${id}`)
      .pipe(map((t) => this.mapTournament(t)));
  }

  create(request: CreateTournamentRequest): Observable<Tournament> {
    // Use JSON for requests with only Cloudinary URLs, FormData for file uploads
    const body = this.shouldUseFormData(request) 
      ? this.buildFormData(request)
      : this.buildRequestObject(request);
    
    return this.http
      .post<Tournament>(`${this.apiUrl}/tournaments`, body)
      .pipe(map((t) => this.mapTournament(t)));
  }

  update(id: number, request: UpdateTournamentRequest): Observable<Tournament> {
    // Use JSON for requests with only Cloudinary URLs, FormData for file uploads
    const body = this.shouldUseFormData(request)
      ? this.buildFormData(request)
      : this.buildRequestObject(request);
    
    return this.http
      .put<Tournament>(`${this.apiUrl}/tournaments/${id}`, body)
      .pipe(map((t) => this.mapTournament(t)));
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/tournaments/${id}`);
  }

  togglePlayerRegistration(id: number, open: boolean): Observable<Tournament> {
    return this.http
      .patch<Tournament>(`${this.apiUrl}/tournaments/${id}/registration`, { playerRegistrationOpen: open })
      .pipe(map((t) => this.mapTournament(t)));
  }

  updateRegistrationFieldConfig(id: number, config: RegistrationFieldConfig): Observable<Tournament> {
    return this.http
      .patch<Tournament>(`${this.apiUrl}/tournaments/${id}/registration-config`, config)
      .pipe(map((t) => this.mapTournament(t)));
  }

  getRegistrationConfig(id: number | string): Observable<RegistrationFieldConfig | null> {
    return this.http
      .get<RegistrationFieldConfig>(`${this.apiUrl}/tournaments/${id}/registration-config`)
      .pipe(catchError(() => of(null)));
  }

  getLogoUrl(id: number): string {
    return `${this.apiUrl}/tournaments/${id}/logo`;
  }

  private buildFormData(
    request: CreateTournamentRequest | UpdateTournamentRequest,
  ): FormData {
    const fd = new FormData();
    if (request.name !== undefined) fd.append('name', request.name);
    if (request.date !== undefined) fd.append('date', request.date);
    if (request.sport !== undefined) fd.append('sport', request.sport);
    if (request.totalTeams !== undefined)
      fd.append('totalTeams', String(request.totalTeams));
    if (request.totalPlayers !== undefined)
      fd.append('totalPlayers', String(request.totalPlayers));
    if (request.purseAmount !== undefined)
      fd.append('purseAmount', String(request.purseAmount));
    if (request.playersPerTeam !== undefined)
      fd.append('playersPerTeam', String(request.playersPerTeam));
    if (request.basePrice !== undefined)
      fd.append('basePrice', String(request.basePrice));
    if (request.initialIncrementAmount !== undefined)
      fd.append('initialIncrement', String(request.initialIncrementAmount));
    if (request.status !== undefined) fd.append('status', request.status);
    if (request.paymentProofRequired !== undefined)
      fd.append('paymentProofRequired', String(request.paymentProofRequired));
    if (request.paymentCollectionNumber !== undefined)
      fd.append('paymentCollectionNumber', request.paymentCollectionNumber);
    if (request.acceptedPaymentMethods !== undefined)
      fd.append('acceptedPaymentMethods', request.acceptedPaymentMethods);
    if (request.paymentAmount !== undefined)
      fd.append('paymentAmount', String(request.paymentAmount));
    if ((request as any).playerRegistrationOpen !== undefined)
      fd.append('playerRegistrationOpen', String((request as any).playerRegistrationOpen));
    // Only append to FormData if it's a File object
    if (request.logo instanceof File) {
      fd.append('logo', request.logo);
    }
    return fd;
  }

  /**
   * Build a plain request object for JSON submission (used when no files)
   */
  private buildRequestObject(request: CreateTournamentRequest | UpdateTournamentRequest): any {
    const obj: any = {};
    if (request.name !== undefined) obj.name = request.name;
    if (request.date !== undefined) obj.date = request.date;
    if (request.sport !== undefined) obj.sport = request.sport;
    if (request.totalTeams !== undefined) obj.totalTeams = request.totalTeams;
    if (request.totalPlayers !== undefined) obj.totalPlayers = request.totalPlayers;
    if (request.purseAmount !== undefined) obj.purseAmount = request.purseAmount;
    if (request.playersPerTeam !== undefined) obj.playersPerTeam = request.playersPerTeam;
    if (request.basePrice !== undefined) obj.basePrice = request.basePrice;
    if (request.initialIncrementAmount !== undefined) obj.initialIncrement = request.initialIncrementAmount;
    if (request.status !== undefined) obj.status = request.status;
    if (request.paymentProofRequired !== undefined) obj.paymentProofRequired = request.paymentProofRequired;
    if (request.paymentCollectionNumber !== undefined) obj.paymentCollectionNumber = request.paymentCollectionNumber;
    if (request.acceptedPaymentMethods !== undefined) obj.acceptedPaymentMethods = request.acceptedPaymentMethods;
    if (request.paymentAmount !== undefined) obj.paymentAmount = request.paymentAmount;
    if ((request as any).playerRegistrationOpen !== undefined) obj.playerRegistrationOpen = (request as any).playerRegistrationOpen;
    // Attach Cloudinary URL directly to original field name
    if (request.logo && typeof request.logo === 'string') {
      obj.logo = request.logo;
    }
    return obj;
  }

  /**
   * Check if request contains File objects (should use FormData)
   * If all files are URLs (strings), use JSON instead
   */
  private shouldUseFormData(request: CreateTournamentRequest | UpdateTournamentRequest): boolean {
    return request.logo instanceof File;
  }

  /** Normalize URL - handles both relative paths and Cloudinary absolute URLs */
  private normalizeUrl(url: string | undefined): string | undefined {
    if (!url) return undefined;
    
    // If already absolute URL (like Cloudinary), return as-is
    if (url.startsWith('http')) {
      return url;
    }
    
    // If starts with /api, the backend already includes /api
    // But our apiUrl also has /api, so we need the base URL without /api
    if (url.startsWith('/api')) {
      const baseUrl = this.apiUrl.replace(/\/api\/?$/, '');
      return `${baseUrl}${url}`;
    }
    
    // For other relative paths, prepend full apiUrl
    return `${this.apiUrl}${url}`;
  }

  /** Resolve relative logoUrl to full URL */
  private mapTournament(t: any): Tournament {
    return {
      ...t,
      initialIncrementAmount: t.initialIncrementAmount !== undefined && t.initialIncrementAmount !== null
        ? t.initialIncrementAmount
        : (t.initialIncrement !== undefined && t.initialIncrement !== null ? t.initialIncrement : 0),
      logoUrl: this.normalizeUrl(t.logoUrl),
    };
  }

  private readUpcomingCache(): Tournament[] | null {
    const now = Date.now();
    if (this.upcomingCache && this.upcomingCache.expiresAt > now) {
      return this.upcomingCache.tournaments;
    }

    this.upcomingCache = null;
    if (typeof localStorage === 'undefined') {
      return null;
    }

    try {
      const stored = localStorage.getItem(TournamentService.UPCOMING_CACHE_KEY);
      if (!stored) {
        return null;
      }

      const cache = JSON.parse(stored) as {
        expiresAt?: number;
        tournaments?: Tournament[];
      };
      if (
        typeof cache.expiresAt !== 'number' ||
        cache.expiresAt <= now ||
        !Array.isArray(cache.tournaments)
      ) {
        localStorage.removeItem(TournamentService.UPCOMING_CACHE_KEY);
        return null;
      }

      this.upcomingCache = {
        expiresAt: cache.expiresAt,
        tournaments: cache.tournaments.map((t) => this.mapTournament(t)),
      };
      return this.upcomingCache.tournaments;
    } catch (error) {
      console.warn('Unable to read upcoming tournaments cache.', error);
      return null;
    }
  }

  private writeUpcomingCache(tournaments: Tournament[]): void {
    const cache = {
      expiresAt: Date.now() + TournamentService.UPCOMING_CACHE_TTL_MS,
      tournaments,
    };
    this.upcomingCache = cache;

    if (typeof localStorage === 'undefined') {
      return;
    }

    try {
      localStorage.setItem(TournamentService.UPCOMING_CACHE_KEY, JSON.stringify(cache));
    } catch (error) {
      console.warn('Unable to store upcoming tournaments cache.', error);
    }
  }
}
