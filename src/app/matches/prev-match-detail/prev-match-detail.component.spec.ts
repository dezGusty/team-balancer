import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { signal } from '@angular/core';
import { PrevMatchDetailComponent } from './prev-match-detail.component';
import { MatchService } from 'src/app/shared/match.service';
import { PlayersService } from 'src/app/shared/players.service';
import { UserAuthService } from 'src/app/auth/user-auth.service';
import { EmailNotificationService } from 'src/app/shared/email-notification.service';
import { NotificationService } from 'src/app/utils/notification/notification.service';
import { SettingsService } from 'src/app/shared/settings.service';
import { MatchStatus } from 'src/app/matchesnew/match-status';
import { Player } from 'src/app/shared/player.model';
import { CustomPrevGame } from 'src/app/shared/custom-prev-game.model';

describe('PrevMatchDetailComponent – Send e-mail', () => {
  let component: PrevMatchDetailComponent;
  let fixture: ComponentFixture<PrevMatchDetailComponent>;
  let routeParams$: BehaviorSubject<{ id: string }>;

  const makePlayer = (id: number, name: string, rating = 6): Player => {
    const p = new Player(id, name);
    p.rating = rating;
    return p;
  };

  const makeGame = (overrides: Partial<CustomPrevGame> = {}): CustomPrevGame => ({
    team1: [makePlayer(1, 'Alice'), makePlayer(2, 'Bob')],
    team2: [makePlayer(3, 'Charlie'), makePlayer(4, 'Dan')],
    savedResult: false,
    appliedResults: false,
    scoreTeam1: 0,
    scoreTeam2: 0,
    postResults: [],
    status: MatchStatus.Unknown,
    ...overrides,
  });

  const mockMatchService = {
    getMatchForDateAsync: jasmine.createSpy('getMatchForDateAsync').and.resolveTo(undefined),
    getStatusForMatch: jasmine.createSpy('getStatusForMatch').and.returnValue(undefined),
  };

  const mockPlayersService = {
    players$: of([]),
    getPlayersWithUpdatedRatingsForGame: jasmine.createSpy('getPlayersWithUpdatedRatingsForGame').and.returnValue([]),
  };

  const mockAuthService = {
    isAuthenticatedAsOrganizer: jasmine.createSpy('isAuthenticatedAsOrganizer').and.returnValue(true),
  };

  const mockEmailService = {
    getDistributionList: jasmine.createSpy('getDistributionList').and.returnValue(['a@example.com', 'b@example.com']),
  };

  const mockNotificationService = {
    show: jasmine.createSpy('show'),
  };

  const mockSettingsService = {
    randomizePlayerOrderSig: signal(false),
  };

  beforeEach(async () => {
    routeParams$ = new BehaviorSubject<{ id: string }>({ id: '2026-12-22' });
    mockMatchService.getMatchForDateAsync.and.resolveTo(makeGame());

    await TestBed.configureTestingModule({
      imports: [PrevMatchDetailComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { params: routeParams$.asObservable() } },
        { provide: MatchService, useValue: mockMatchService },
        { provide: PlayersService, useValue: mockPlayersService },
        { provide: UserAuthService, useValue: mockAuthService },
        { provide: EmailNotificationService, useValue: mockEmailService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: SettingsService, useValue: mockSettingsService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PrevMatchDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should allow sending email for today or future date when status is Unknown and results are not stored', () => {
    component.customGame = makeGame();
    component.matchSearchKey = '2026-12-22';
    component.matchStatus.set(MatchStatus.Unknown);
    component.matchResultsStored = false;
    component.matchResultsAppliedToRatings = false;

    // Same day
    expect(component.canSendTeamsEmail(new Date(2026, 11, 22))).toBeTrue();
    // Future date
    expect(component.canSendTeamsEmail(new Date(2026, 11, 20))).toBeTrue();
  });

  it('should disable sending email for past dates', () => {
    component.customGame = makeGame();
    component.matchSearchKey = '2026-12-22';
    component.matchStatus.set(MatchStatus.Unknown);
    component.matchResultsStored = false;
    component.matchResultsAppliedToRatings = false;

    expect(component.canSendTeamsEmail(new Date(2026, 11, 23))).toBeFalse();
  });

  it('should disable sending email when match status is not Unknown', () => {
    component.customGame = makeGame();
    component.matchSearchKey = '2026-12-22';
    component.matchResultsStored = false;
    component.matchResultsAppliedToRatings = false;

    component.matchStatus.set(MatchStatus.Valid);
    expect(component.canSendTeamsEmail(new Date(2026, 11, 22))).toBeFalse();

    component.matchStatus.set(MatchStatus.Balanced);
    expect(component.canSendTeamsEmail(new Date(2026, 11, 22))).toBeFalse();

    component.matchStatus.set(MatchStatus.Unbalanced);
    expect(component.canSendTeamsEmail(new Date(2026, 11, 22))).toBeFalse();

    component.matchStatus.set(MatchStatus.NotPlayed);
    expect(component.canSendTeamsEmail(new Date(2026, 11, 22))).toBeFalse();
  });

  it('should format subject, body, and mailto URL with admin recipients and Team 1 / Team 2 listing', () => {
    component.customGame = makeGame();
    component.matchSearchKey = '2026-12-22';

    const subject = component.getTeamsEmailSubject();
    expect(subject).toBe('[fotbal] ⚽ marți dec 22 - echipe');

    const body = component.getTeamsEmailBody();
    expect(body).toContain('== Team 1 ==\n 1. Alice\n 2. Bob\n');
    expect(body).toContain('== Team 2 ==\n 1. Charlie\n 2. Dan\n');

    const mailtoUrl = component.buildTeamsMailtoUrl();
    expect(mailtoUrl).toBe(
      `mailto:a@example.com,b@example.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    );
  });
});
