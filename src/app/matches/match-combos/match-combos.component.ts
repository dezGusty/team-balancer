import { Component, OnInit, Input, OnDestroy, ChangeDetectionStrategy, Optional, ChangeDetectorRef } from '@angular/core';
import { Player } from 'src/app/shared/player.model';
import { EMPTY, Observable, Subscription } from 'rxjs';
import { CustomGame } from 'src/app/shared/custom-game.model';
import { RatingSystemSettings } from 'src/app/shared/rating-system';
import { PairingsSummary, PlayerPairingsService } from 'src/app/shared/player-pairings.service';

import { MatchVersusComponent } from '../match-versus/match-versus.component';
import { MatchStorageComponent } from '../match-storage/match-storage.component';

@Component({
    imports: [
    MatchStorageComponent,
    MatchVersusComponent
],
    selector: 'app-match-combos',
    styleUrls: ['./match-combos.component.css'],
    changeDetection: ChangeDetectionStrategy.Eager,
    templateUrl: './match-combos.component.html'
})
export class MatchCombosComponent implements OnInit, OnDestroy {
  @Input() playerList: Player[] = [];
  @Input() makeTeamsEvent: Observable<void> = EMPTY;
  private eventsSubscription: Subscription = Subscription.EMPTY;

  showDetailedSelection = false;
  showDetailedSelectionIndex = -1;
  selectionData: CustomGame | undefined = undefined;

  listOfOptions = new Array<{ value: number, diff: number, mask: number }>();
  displayedMatchCombos = new Array<{
    value: number,
    diff: number,
    combination: string,
    mask: number,
    repeatScore?: number,
    freshnessLevel?: 'fresh' | 'mixed' | 'repeated',
    freshnessLabel?: string
  }>();

  pairingsMatchCount = 0;

  // one to one mapping for the same index with the displayedMatchCombos array
  displayedMatchDetails = new Array<{
    team1: Array<Player>,
    team2: Array<Player>
  }>();

  constructor(
    @Optional() private pairingsSvc?: PlayerPairingsService,
    @Optional() private cdr?: ChangeDetectorRef
  ) {

  }

  ngOnInit() {
    console.log('[combos] init');
    this.eventsSubscription = this.makeTeamsEvent.subscribe(
      () => this.prepareTeams());

    // also do it immediately?
    if (this.playerList.length > 0) {
      this.prepareTeams();
    }
  }

  ngOnDestroy() {
    this.eventsSubscription.unsubscribe();
  }

  onMatchSelected(data: {
    team1: Array<Player>,
    team2: Array<Player>
  }) {
    console.log('match selected', data);
  }

  prepareTeams(numberOfCombinationsLimit = 20) {
    // sort the players.
    this.playerList = this.playerList.sort((a, b) => {
      if (a.rating < b.rating) {
        return RatingSystemSettings.GetSignMultiplierForWinner();
      } else if (a.rating === b.rating) {
        return 0;
      }
      return RatingSystemSettings.GetSignMultiplierForLoser();
    });

    console.log('players', this.playerList);

    this.getAllCombinations(this.playerList);

    const displayedLength = this.listOfOptions.length > numberOfCombinationsLimit
      ? numberOfCombinationsLimit
      : this.listOfOptions.length;

    const totalPlayers = this.playerList.length;
    const topOptions = this.listOfOptions.slice(0, displayedLength);

    this.displayedMatchCombos = topOptions.map(option => ({
      value: option.value,
      diff: option.diff,
      combination: option.mask.toString(2).padStart(totalPlayers, '0'),
      mask: option.mask
    }));

    this.displayedMatchDetails = topOptions.map(option => {
      const team1: Array<Player> = [];
      const team2: Array<Player> = [];
      for (let index = 0; index < totalPlayers; index++) {
        if ((option.mask & (1 << (totalPlayers - 1 - index))) !== 0) {
          team1.push(this.playerList[index]);
        } else {
          team2.push(this.playerList[index]);
        }
      }
      return { team1, team2 };
    });

    this.loadRepeatScoresForDisplayedCombos();
  }

  public applyPairingsToDisplayedCombos(summary: PairingsSummary): void {
    this.pairingsMatchCount = summary.matchCount;
    if (summary.matchCount === 0 || this.displayedMatchCombos.length === 0) {
      return;
    }

    const totalPlayers = this.playerList.length;
    const withMatrix = PlayerPairingsService.buildWithMatrix(this.playerList, summary);
    const scores = this.displayedMatchCombos.map(option =>
      PlayerPairingsService.computeComboRepeatScore(option.mask, totalPlayers, withMatrix)
    );

    const minScore = Math.min(...scores);
    const maxScore = Math.max(...scores);
    const range = maxScore - minScore;

    this.displayedMatchCombos = this.displayedMatchCombos.map((option, idx) => {
      const repeatScore = scores[idx];
      let freshnessLevel: 'fresh' | 'mixed' | 'repeated' = 'fresh';
      let freshnessLabel = 'Fresh';

      if (range > 0) {
        const normalized = (repeatScore - minScore) / range;
        if (normalized > 0.66) {
          freshnessLevel = 'repeated';
          freshnessLabel = 'Repeated';
        } else if (normalized > 0.33) {
          freshnessLevel = 'mixed';
          freshnessLabel = 'Mixed';
        }
      } else if (repeatScore > 0) {
        freshnessLevel = 'mixed';
        freshnessLabel = 'Mixed';
      }

      return {
        ...option,
        repeatScore,
        freshnessLevel,
        freshnessLabel
      };
    });
  }

  private loadRepeatScoresForDisplayedCombos(): void {
    if (!this.pairingsSvc || this.displayedMatchCombos.length === 0) {
      return;
    }

    this.pairingsSvc.getRecentPairingsAsync().then(summary => {
      this.applyPairingsToDisplayedCombos(summary);
      this.cdr?.markForCheck();
    });
  }

  /**
   * Obtains all player combinations.
   * @param players The list of players to use to make combinations for.
   * @param useAffinity Specify whether to take the player's affinity property into account or not.
   * This basically allows the players to be pre-assigned to one team or another.
   */
  getAllCombinations(players: Player[], useAffinity: boolean = true) {
    // Create 2 teams; use combinations.
    // Basically: choose 6 players from a list of 12.
    // C(n, k) = n! / (n-k)! * k!
    // C(12, 6) = 479001600 / 720 * 720 = 924
    // Try to get the players in combinations that get to a certain ideal sum (half of their overall sum)

    // start with 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1 => 000000111111
    // basically: first 6 in a team, last 6 in another.
    // increase number keeping amount of 1s. E.g. 000001011111

    // 000111
    // 001000
    // 001001
    // 001010
    // 001011

    this.listOfOptions = new Array<{ value: number, diff: number, mask: number }>();
    const totalNumberOfPlayers = players.length;
    const idealNumberOfPlayers = Math.floor(totalNumberOfPlayers / 2);
    if (idealNumberOfPlayers <= 0) {
      return;
    }

    // Store ratings indexed by bit position (bit 0 = last player, bit n-1 = first player)
    const ratingsByBit = new Float64Array(totalNumberOfPlayers);
    let totalSum = 0;
    for (let index = 0; index < totalNumberOfPlayers; index++) {
      const rating = players[index].rating;
      totalSum += rating;
      ratingsByBit[totalNumberOfPlayers - 1 - index] = rating;
    }
    const halfSum = totalSum / 2;

    // Fix MSB (players[0]) to 0 to halve the search space by symmetry.
    const maxValue = (1 << (totalNumberOfPlayers - 1)) - 1;

    // Precompute bitmasks for player affinities:
    // affinity === 0 / undefined => no team constraint
    // affinity === 1 => group 1
    // affinity === 2 => group 2
    // Index 0 corresponds to the MSB (1 << (totalNumberOfPlayers - 1)).
    let team1Mask = 0;
    let team2Mask = 0;
    if (useAffinity) {
      for (let index = 0; index < totalNumberOfPlayers; index++) {
        const bit = 1 << (totalNumberOfPlayers - 1 - index);
        if (players[index].affinity === 1) {
          team1Mask |= bit;
        } else if (players[index].affinity === 2) {
          team2Mask |= bit;
        }
      }
    }
    const affinityMask = team1Mask | team2Mask;

    // Enumerate only integers with exactly idealNumberOfPlayers set bits via Gosper's Hack.
    let mask = (1 << idealNumberOfPlayers) - 1;
    while (mask <= maxValue) {
      let matchesAffinity = true;
      if (useAffinity && affinityMask !== 0) {
        const masked = mask & affinityMask;
        matchesAffinity = masked === team1Mask || masked === team2Mask;
      }

      if (matchesAffinity) {
        let sum = 0;
        let bits = mask;
        while (bits !== 0) {
          const lsb = bits & -bits;
          sum += ratingsByBit[31 - Math.clz32(lsb)];
          bits ^= lsb;
        }

        const diff = Math.abs(sum - halfSum);
        this.listOfOptions.push({ value: sum, diff, mask });
      }

      const c = mask & -mask;
      const r = mask + c;
      mask = (((r ^ mask) >>> 2) >>> (31 - Math.clz32(c))) | r;
    }

    // sort the list according to the difference
    this.listOfOptions.sort((a, b) => a.diff - b.diff);
  }

  onGameOptionSelected($event: any, i: number) {
    const selectedOption: { value: number, diff: number, combination: string } = $event;
    this.showDetailedSelection = true;
    this.showDetailedSelectionIndex = i;

    // TODO: Augustin Preda, 2019-03-07: move to separate display, allow to store the selected match?
    // create next component.
    this.selectionData = new CustomGame(this.displayedMatchDetails[i].team1, this.displayedMatchDetails[i].team2);
  }
}
