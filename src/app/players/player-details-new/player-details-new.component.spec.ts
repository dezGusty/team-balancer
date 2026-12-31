import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PlayerDetailsNewComponent } from './player-details-new.component';
import { PlayersService } from 'src/app/shared/players.service';
import { MatchService } from 'src/app/shared/match.service';
import { UserAuthService } from 'src/app/auth/user-auth.service';
import { NotificationService } from 'src/app/utils/notification/notification.service';
import { Player, RecentEntryType } from 'src/app/shared/player.model';

describe('PlayerDetailsNewComponent', () => {
  let component: PlayerDetailsNewComponent;
  let fixture: ComponentFixture<PlayerDetailsNewComponent>;

  let activePlayers: Player[] = [];
  let recentMatches: string[] = [];

  const mockPlayersService = {
    getPlayers: jasmine.createSpy('getPlayers').and.callFake(() => activePlayers),
    getPlayerById: jasmine.createSpy('getPlayerById').and.callFake((id: number) => activePlayers.find(p => p.id === id)),
    updatePlayerById: jasmine.createSpy('updatePlayerById'),
    addManualRatingEntry: jasmine.createSpy('addManualRatingEntry'),
    addPlayer: jasmine.createSpy('addPlayer').and.resolveTo(),
  };

  const mockMatchService = {
    getRecentMatchListCached: jasmine.createSpy('getRecentMatchListCached').and.callFake(() => recentMatches),
  };

  const mockAuthService = {
    isAuthenticatedAsOrganizer: jasmine.createSpy('isAuthenticatedAsOrganizer').and.returnValue(true),
  };

  const mockNotificationService = {
    show: jasmine.createSpy('show'),
  };

  function makePlayer(id: number, rating: number, matches: { date: string; diff: number; type?: RecentEntryType }[] = []): Player {
    const p = new Player(id, `Player ${id}`);
    p.rating = rating;
    p.mostRecentMatches = matches;
    return p;
  }

  beforeEach(async () => {
    activePlayers = [];
    recentMatches = [];
    mockNotificationService.show.calls.reset();
    mockPlayersService.addPlayer.calls.reset();
    mockPlayersService.updatePlayerById.calls.reset();
    mockPlayersService.addManualRatingEntry.calls.reset();

    await TestBed.configureTestingModule({
      imports: [PlayerDetailsNewComponent],
      providers: [
        { provide: PlayersService, useValue: mockPlayersService },
        { provide: MatchService, useValue: mockMatchService },
        { provide: UserAuthService, useValue: mockAuthService },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlayerDetailsNewComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('player', makePlayer(99, 6));
    fixture.detectChanges();
  });

  it('should compute average rating from active players in recent matches and ignore manual edits', () => {
    recentMatches = ['2026-11-10', '2026-11-17'];
    activePlayers = [
      makePlayer(1, 7.0, [{ date: '2026-11-17', diff: 0.1 }]),
      makePlayer(2, 5.5, [{ date: '2026-11-10', diff: -0.1 }]),
      // Manual edit only on a recent date — should not count as a recent match participant
      makePlayer(3, 9.0, [{ date: '2026-11-17', diff: 0.5, type: RecentEntryType.ManualEdit }]),
      // No recent matches at all — should not count
      makePlayer(4, 3.0, [{ date: '2025-01-01', diff: 0.2 }]),
    ];

    component.onApplyRecentAverageRatingClick();

    expect(component.player()?.rating).toBe(6.25);
    expect(mockNotificationService.show).toHaveBeenCalled();
  });

  it('should cap recent matches to at most 10', () => {
    recentMatches = [
      '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01',
      '2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01',
      '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01',
    ];
    activePlayers = [
      // Only played in the 12th oldest match (outside top 10)
      makePlayer(1, 9.0, [{ date: '2026-01-01', diff: 0.1 }]),
      // Played in the 10th most recent match (inside top 10)
      makePlayer(2, 6.0, [{ date: '2026-03-01', diff: 0.1 }]),
      // Played in the most recent match
      makePlayer(3, 7.0, [{ date: '2026-12-01', diff: 0.1 }]),
    ];

    const result = component.computeRecentActivePlayersAverageRating(10);
    expect(result).toEqual({ average: 6.5, playerCount: 2, matchCount: 10 });
  });

  it('should fall back to all active players when no recent matches exist', () => {
    recentMatches = [];
    activePlayers = [
      makePlayer(1, 6.0),
      makePlayer(2, 8.0),
    ];

    component.onApplyRecentAverageRatingClick();

    expect(component.player()?.rating).toBe(7);
  });

  it('should inform the user and block creation when creating a new player with a duplicate ID', async () => {
    activePlayers = [makePlayer(5, 7.0)];
    const newPlayer = makePlayer(5, 6.0);
    // Simulate text input binding turning numeric ID into a string
    (newPlayer as any).id = '5';

    fixture.componentRef.setInput('isNewPlayer', true);
    fixture.componentRef.setInput('player', newPlayer);
    fixture.detectChanges();

    const closeSpy = spyOn(component.onCloseBtnClicked, 'emit');

    expect(component.getDuplicateExistingPlayer()?.id).toBe(5);
    expect(component.getDuplicateIdWarningText()).toContain('ID 5');

    await component.onSaveBtnClick();

    expect(mockPlayersService.addPlayer).not.toHaveBeenCalled();
    expect(mockPlayersService.updatePlayerById).not.toHaveBeenCalled();
    expect(closeSpy).not.toHaveBeenCalled();
    expect(mockNotificationService.show).toHaveBeenCalledWith(
      jasmine.stringMatching(/Cannot create player: ID 5 is already in use/)
    );
  });

  it('should create a new player when ID is unique', async () => {
    activePlayers = [makePlayer(5, 7.0)];
    const newPlayer = makePlayer(6, 6.0);
    (newPlayer as any).id = '6';

    fixture.componentRef.setInput('isNewPlayer', true);
    fixture.componentRef.setInput('player', newPlayer);
    fixture.detectChanges();

    const closeSpy = spyOn(component.onCloseBtnClicked, 'emit');

    await component.onSaveBtnClick();

    expect(newPlayer.id).toBe(6);
    expect(mockPlayersService.addPlayer).toHaveBeenCalledWith(newPlayer);
    expect(closeSpy).toHaveBeenCalled();
  });

  it('should update an existing player when editing (not in new-player mode)', async () => {
    const existing = makePlayer(5, 7.0);
    activePlayers = [existing];
    const edited = makePlayer(5, 7.5);

    fixture.componentRef.setInput('isNewPlayer', false);
    fixture.componentRef.setInput('player', edited);
    fixture.detectChanges();

    const closeSpy = spyOn(component.onCloseBtnClicked, 'emit');

    await component.onSaveBtnClick();

    expect(mockPlayersService.updatePlayerById).toHaveBeenCalledWith(5, edited);
    expect(mockPlayersService.addPlayer).not.toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalled();
  });
});
