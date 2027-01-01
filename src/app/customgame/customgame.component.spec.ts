import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { CustomgameComponent } from './customgame.component';
import { PlayersService } from '../shared/players.service';
import { DraftService } from '../shared/draft.service';
import { NotificationService } from '../utils/notification/notification.service';
import { Player } from '../shared/player.model';
import { PlayerChangeInfo } from '../shared/player-change-info';
import { PlayerPairingsService } from '../shared/player-pairings.service';

describe('CustomgameComponent – Remove player sidenav', () => {
  let component: CustomgameComponent;
  let fixture: ComponentFixture<CustomgameComponent>;

  const makePlayer = (id: number, name: string, rating = 6): Player => {
    const p = new Player(id, name);
    p.rating = rating;
    return p;
  };

  let allPlayers: Player[] = [];
  let draftedPlayers: Player[] = [];

  beforeEach(async () => {
    allPlayers = [makePlayer(1, 'Alice'), makePlayer(2, 'Bob'), makePlayer(3, 'Charlie')];
    draftedPlayers = [allPlayers[0], allPlayers[1]];

    const mockPlayersSvc = {
      getPlayers: () => allPlayers,
      playerDataChangeEvent: new BehaviorSubject<PlayerChangeInfo | undefined>(undefined),
    };

    const mockDraftSvc = {
      getDraftedPlayers: () => draftedPlayers,
    };

    const mockNotificationSvc = {
      show: jasmine.createSpy('show'),
    };

    const mockPairingsSvc = {
      getRecentPairingsAsync: jasmine.createSpy('getRecentPairingsAsync').and.resolveTo({
        matchCount: 3,
        pairs: new Map([
          ['1_2', { withCount: 2, againstCount: 1 }],
        ]),
      }),
    };

    await TestBed.configureTestingModule({
      imports: [CustomgameComponent],
      providers: [
        { provide: PlayersService, useValue: mockPlayersSvc },
        { provide: DraftService, useValue: mockDraftSvc },
        { provide: NotificationService, useValue: mockNotificationSvc },
        { provide: PlayerPairingsService, useValue: mockPairingsSvc },
        { provide: ActivatedRoute, useValue: { queryParams: of({ draft: true }) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CustomgameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should display selected players in the Remove sidenav, including newly added ones, and move clicked player back to available pool', () => {
    // Add Charlie via the Add sidenav
    const charlie = component.matchData.availablePlayersPool.find(p => p.id === 3)!;
    component.onAvailablePlayerSelected(charlie);
    fixture.detectChanges();

    // Open Remove sidenav
    component.openRemovePlayerSideNav();
    fixture.detectChanges();

    const removeSideNav: HTMLElement = fixture.nativeElement.querySelector('#remove-players-sidenav');
    expect(removeSideNav.classList.contains('gus-sidenav-shown')).toBeTrue();

    const cards = removeSideNav.querySelectorAll('app-player-card');
    expect(cards.length).toBe(3);

    // Click Charlie's card to remove him
    charlie.affinity = 1;
    component.onRemovePlayerFromSideNav(charlie);
    fixture.detectChanges();

    expect(charlie.affinity).toBe(0);
    expect(component.matchData.draftPlayers.some(p => p.id === 3)).toBeFalse();
    expect(component.matchData.availablePlayersPool.some(p => p.id === 3)).toBeTrue();
  });

  it('should reset affinity to neutral when clicking the middle Neutral button', () => {
    const alice = component.matchData.draftPlayers[0];
    component.onPlayerLockTeam1(alice);
    expect(alice.affinity).toBe(1);

    component.onPlayerResetAffinity(alice);
    expect(alice.affinity).toBe(0);
  });

  it('should lazy-render the Pairings Matrix sidenav only when opened and display cell details on tap', async () => {
    // Closed by default: matrix table should not be in DOM
    expect(fixture.nativeElement.querySelector('.pairings-matrix-table')).toBeNull();

    await component.openPairingsSideNav();
    fixture.detectChanges();

    const table: HTMLElement | null = fixture.nativeElement.querySelector('.pairings-matrix-table');
    expect(table).not.toBeNull();
    expect(component.pairingsSummary().matchCount).toBe(3);

    const [alice, bob] = component.matchData.draftPlayers;
    component.onPairCellClicked(alice, bob);
    fixture.detectChanges();

    const banner: HTMLElement | null = fixture.nativeElement.querySelector('.pairings-detail-banner');
    expect(banner?.textContent).toContain('2 together');
    expect(banner?.textContent).toContain('1 against');
  });
});
