/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect } from 'react';
import { doc, setDoc, deleteDoc, onSnapshot, collection, query, where, getDoc } from 'firebase/firestore';
import { 
  onAuthStateChanged, signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, signOut, sendPasswordResetEmail, updateProfile, User 
} from 'firebase/auth';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import { 
  MatchState, MatchSettings, MatchStatus, TossDecision, 
  Innings, BatsmanStats, BowlerStats, WicketType, Commentary, BallRecord 
} from './types';
import { generateCommentaryText } from './utils/cricketHelpers';

interface CricketContextType {
  isAuthenticated: boolean;
  user: User | null;
  loadingAuth: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  matches: MatchState[];
  activeMatch: MatchState | null;
  historyStack: MatchState[];
  setMatches: React.Dispatch<React.SetStateAction<MatchState[]>>;
  setActiveMatch: React.Dispatch<React.SetStateAction<MatchState | null>>;
  startNewMatch: (settings: MatchSettings) => MatchState;
  scoreBall: (ball: {
    runs: number;
    extrasType?: 'wide' | 'no_ball' | 'bye' | 'leg_bye';
    extrasRuns: number;
    isWicket: boolean;
    wicketType?: WicketType;
    fielderName?: string;
    runOutPlayerId?: string; // striker or non-striker
  }) => void;
  undoLastBall: () => void;
  selectNextBatsman: (playerId: string) => void;
  selectNewBowler: (playerId: string) => void;
  completeInnings: () => void;
  completeMatch: (playerOfTheMatch: string) => void;
  deleteMatch: (id: string) => Promise<void>;
  masterPassword: string;
  changePassword: (newPassword: string) => void;
}

const CricketContext = createContext<CricketContextType | undefined>(undefined);

export const CricketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [masterPassword, setMasterPassword] = useState<string>('cricket2026');
  const [user, setUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  const [matches, setMatches] = useState<MatchState[]>(() => {
    const saved = localStorage.getItem('cricket_matches');
    return saved ? JSON.parse(saved) : [];
  });

  const [activeMatch, setActiveMatch] = useState<MatchState | null>(() => {
    const saved = localStorage.getItem('cricket_active_match');
    return saved ? JSON.parse(saved) : null;
  });

  // Keep a separate history stack for undoing the active match's deliveries
  const [historyStack, setHistoryStack] = useState<MatchState[]>([]);

  // Synchronize historyStack with localStorage based on activeMatch.id
  useEffect(() => {
    if (activeMatch) {
      const saved = localStorage.getItem(`cricket_history_${activeMatch.id}`);
      setHistoryStack(saved ? JSON.parse(saved) : []);
    } else {
      setHistoryStack([]);
    }
  }, [activeMatch?.id]);

  // Persist historyStack to localStorage when it changes
  useEffect(() => {
    if (activeMatch) {
      localStorage.setItem(`cricket_history_${activeMatch.id}`, JSON.stringify(historyStack));
    }
  }, [historyStack, activeMatch?.id]);

  // Listen to Firebase Authentication state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthenticated(!!currentUser);
      setLoadingAuth(false);
    });
    return () => unsubscribe();
  }, []);

  // Listen to real-time changes of this user's matches in Firestore
  useEffect(() => {
    if (!user) {
      setMatches([]);
      return;
    }

    const q = query(collection(db, 'matches'), where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: MatchState[] = [];
      snapshot.forEach(doc => {
        list.push(doc.data() as MatchState);
      });
      // Sort matches descending by id
      list.sort((a, b) => b.id.localeCompare(a.id));
      setMatches(list);
      localStorage.setItem('cricket_matches', JSON.stringify(list));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'matches');
    });

    return () => unsubscribe();
  }, [user]);

  // Sync active match with localStorage
  useEffect(() => {
    if (activeMatch) {
      localStorage.setItem('cricket_active_match', JSON.stringify(activeMatch));
    } else {
      localStorage.removeItem('cricket_active_match');
    }
  }, [activeMatch]);

  const changePassword = async (newPassword: string) => {
    setMasterPassword(newPassword);
  };

  const login = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  };

  const signup = async (email: string, password: string, fullName: string) => {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    // Update the profile with full name
    await updateProfile(userCredential.user, {
      displayName: fullName
    });

    // Save profile details to Firestore users collection
    try {
      await setDoc(doc(db, 'users', userCredential.user.uid), {
        userId: userCredential.user.uid,
        fullName,
        email,
        createdAt: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userCredential.user.uid}`);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setActiveMatch(null);
    localStorage.removeItem('cricket_active_match');
  };

  const sendPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  // Helper to persist match updates to Firestore
  const saveMatchToFirestore = async (match: MatchState) => {
    if (!auth.currentUser) return;
    try {
      const matchWithUser = {
        ...match,
        userId: auth.currentUser.uid,
        updatedAt: new Date().toISOString()
      };
      await setDoc(doc(db, 'matches', match.id), matchWithUser);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `matches/${match.id}`);
    }
  };


  const startNewMatch = (settings: MatchSettings): MatchState => {
    const battingTeam = settings.tossDecision === TossDecision.BAT 
      ? (settings.tossWinner === 'team1' ? settings.team1Name : settings.team2Name)
      : (settings.tossWinner === 'team1' ? settings.team2Name : settings.team1Name);

    const bowlingTeam = battingTeam === settings.team1Name ? settings.team2Name : settings.team1Name;

    const battingPlayers = battingTeam === settings.team1Name ? settings.team1Players : settings.team2Players;
    const bowlingPlayers = bowlingTeam === settings.team1Name ? settings.team1Players : settings.team2Players;

    // Initialize batsmen list
    const batsmenStats: { [playerId: string]: BatsmanStats } = {};
    battingPlayers.forEach(p => {
      batsmenStats[p.id] = {
        playerId: p.id,
        name: p.name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false
      };
    });

    // Initialize bowlers list
    const bowlersStats: { [playerId: string]: BowlerStats } = {};
    bowlingPlayers.forEach(p => {
      bowlersStats[p.id] = {
        playerId: p.id,
        name: p.name,
        ballsBowled: 0,
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        currentOverRuns: 0
      };
    });

    const initialInnings: Innings = {
      battingTeam,
      bowlingTeam,
      runs: 0,
      wickets: 0,
      ballsBowled: 0,
      extras: { wide: 0, noBall: 0, bye: 0, legBye: 0, total: 0 },
      batsmen: batsmenStats,
      bowlers: bowlersStats,
      currentBatsman1Id: settings.openingBatsman1Id,
      currentBatsman2Id: settings.openingBatsman2Id,
      currentBowlerId: settings.openingBowlerId,
      overHistory: [],
      balls: [],
      commentaries: [
        {
          id: 'init',
          overNum: '0.0',
          event: 'info',
          description: `Match started! ${settings.tossWinner === 'team1' ? settings.team1Name : settings.team2Name} won the toss and elected to ${settings.tossDecision} first.`,
          timestamp: new Date().toLocaleTimeString()
        },
        {
          id: 'init-opening',
          overNum: '0.0',
          event: 'info',
          description: `Opening batsmen: ${batsmenStats[settings.openingBatsman1Id]?.name} (Striker) & ${batsmenStats[settings.openingBatsman2Id]?.name}. Opening bowler: ${bowlersStats[settings.openingBowlerId]?.name}. Let's play!`,
          timestamp: new Date().toLocaleTimeString()
        }
      ],
      fallOfWickets: []
    };

    const newMatch: MatchState = {
      id: 'match_' + Date.now(),
      settings,
      status: MatchStatus.LIVE,
      currentInningsIndex: 1,
      innings1: initialInnings
    };

    setActiveMatch(newMatch);
    setHistoryStack([]);
    saveMatchToFirestore(newMatch);
    return newMatch;
  };

  const scoreBall = (ball: {
    runs: number;
    extrasType?: 'wide' | 'no_ball' | 'bye' | 'leg_bye';
    extrasRuns: number;
    isWicket: boolean;
    wicketType?: WicketType;
    fielderName?: string;
    runOutPlayerId?: string;
  }) => {
    if (!activeMatch) return;

    // Push current state to undo history stack
    setHistoryStack(prev => [...prev, JSON.parse(JSON.stringify(activeMatch))]);

    // Clone match state deep
    const match: MatchState = JSON.parse(JSON.stringify(activeMatch));
    const currentInnings = match.currentInningsIndex === 1 ? match.innings1 : match.innings2!;

    const strikerId = currentInnings.currentBatsman1Id;
    const nonStrikerId = currentInnings.currentBatsman2Id;
    const bowlerId = currentInnings.currentBowlerId;

    const striker = currentInnings.batsmen[strikerId];
    const nonStriker = currentInnings.batsmen[nonStrikerId];
    const bowler = currentInnings.bowlers[bowlerId];

    let legalBall = true;
    let overEnded = false;
    let ballSymbol = `${ball.runs}`;

    // 1. Calculate Extras
    if (ball.extrasType) {
      if (ball.extrasType === 'wide') {
        legalBall = false;
        const runsAdded = 1 + ball.extrasRuns; // 1 for wide + optional extra runs
        currentInnings.runs += runsAdded;
        currentInnings.extras.wide += runsAdded;
        currentInnings.extras.total += runsAdded;
        
        if (bowler) {
          bowler.runs += runsAdded;
          bowler.currentOverRuns += runsAdded;
        }
        
        ballSymbol = ball.extrasRuns > 0 ? `Wd+${ball.extrasRuns}` : 'Wd';
      } else if (ball.extrasType === 'no_ball') {
        legalBall = false;
        // Batsman gets the runs if they hit off the bat, plus 1 for No Ball overstep
        const totalRuns = 1 + ball.runs + ball.extrasRuns;
        currentInnings.runs += totalRuns;
        currentInnings.extras.noBall += (1 + ball.extrasRuns);
        currentInnings.extras.total += (1 + ball.extrasRuns);

        // Batsman faced ball
        if (striker) {
          striker.runs += ball.runs;
          striker.balls += 1;
          if (ball.runs === 4) striker.fours += 1;
          if (ball.runs === 6) striker.sixes += 1;
        }

        if (bowler) {
          // Bowler gets charged with no-ball penalty and runs off the bat
          bowler.runs += (1 + ball.runs);
          bowler.currentOverRuns += (1 + ball.runs);
        }

        ballSymbol = `Nb${ball.runs > 0 ? `+${ball.runs}` : ''}`;
      } else if (ball.extrasType === 'bye') {
        // Legal delivery
        currentInnings.runs += ball.extrasRuns;
        currentInnings.extras.bye += ball.extrasRuns;
        currentInnings.extras.total += ball.extrasRuns;

        if (striker) {
          striker.balls += 1;
        }

        if (bowler) {
          bowler.ballsBowled += 1;
          // Byes do NOT charge bowler's runs conceded
        }

        ballSymbol = `B${ball.extrasRuns}`;
      } else if (ball.extrasType === 'leg_bye') {
        // Legal delivery
        currentInnings.runs += ball.extrasRuns;
        currentInnings.extras.legBye += ball.extrasRuns;
        currentInnings.extras.total += ball.extrasRuns;

        if (striker) {
          striker.balls += 1;
        }

        if (bowler) {
          bowler.ballsBowled += 1;
          // Leg byes do NOT charge bowler's runs conceded
        }

        ballSymbol = `Lb${ball.extrasRuns}`;
      }
    } else {
      // Normal run off the bat (legal delivery)
      currentInnings.runs += ball.runs;
      
      if (striker) {
        striker.runs += ball.runs;
        striker.balls += 1;
        if (ball.runs === 4) striker.fours += 1;
        if (ball.runs === 6) striker.sixes += 1;
      }

      if (bowler) {
        bowler.ballsBowled += 1;
        bowler.runs += ball.runs;
        bowler.currentOverRuns += ball.runs;
      }
    }

    // Update batsman strike rates
    if (striker) {
      striker.strikeRate = striker.balls > 0 ? Math.round((striker.runs / striker.balls) * 100 * 10) / 10 : 0;
    }

    // 2. Wicket Fall Handler
    let dismissedBatsmanName = '';
    if (ball.isWicket && ball.wicketType) {
      currentInnings.wickets += 1;
      
      let outBatsmanId = strikerId;
      let outBatsman = striker;

      if (ball.wicketType === WicketType.RUN_OUT && ball.runOutPlayerId) {
        outBatsmanId = ball.runOutPlayerId;
        outBatsman = currentInnings.batsmen[outBatsmanId];
      }

      if (outBatsman) {
        outBatsman.isOut = true;
        outBatsman.wicketType = ball.wicketType;
        dismissedBatsmanName = outBatsman.name;

        // Formulate dismissal string
        if (ball.wicketType === WicketType.BOWLED) {
          outBatsman.howOut = `b ${bowler?.name || 'Bowler'}`;
          outBatsman.dismissedBy = bowler?.name;
          if (bowler) bowler.wickets += 1;
          ballSymbol = 'W';
        } else if (ball.wicketType === WicketType.CAUGHT) {
          outBatsman.howOut = `c ${ball.fielderName || 'fielder'} b ${bowler?.name || 'Bowler'}`;
          outBatsman.dismissedBy = bowler?.name;
          outBatsman.fielderName = ball.fielderName;
          if (bowler) bowler.wickets += 1;
          ballSymbol = 'W';
        } else if (ball.wicketType === WicketType.LBW) {
          outBatsman.howOut = `lbw b ${bowler?.name || 'Bowler'}`;
          outBatsman.dismissedBy = bowler?.name;
          if (bowler) bowler.wickets += 1;
          ballSymbol = 'W';
        } else if (ball.wicketType === WicketType.STUMPED) {
          outBatsman.howOut = `st Keeper b ${bowler?.name || 'Bowler'}`;
          outBatsman.dismissedBy = bowler?.name;
          if (bowler) bowler.wickets += 1;
          ballSymbol = 'W';
        } else if (ball.wicketType === WicketType.HIT_WICKET) {
          outBatsman.howOut = `hit wicket b ${bowler?.name || 'Bowler'}`;
          outBatsman.dismissedBy = bowler?.name;
          if (bowler) bowler.wickets += 1;
          ballSymbol = 'W';
        } else if (ball.wicketType === WicketType.RUN_OUT) {
          outBatsman.howOut = `run out (${ball.fielderName || 'fielder'})`;
          ballSymbol = 'W'; // Run-out is not credited to the bowler in standard statistics
        } else if (ball.wicketType === WicketType.RETIRED_OUT) {
          outBatsman.howOut = 'retired out';
          ballSymbol = 'W';
        } else if (ball.wicketType === WicketType.TIMED_OUT) {
          outBatsman.howOut = 'timed out';
          ballSymbol = 'W';
        }
      }

      // Record Fall of Wicket
      const currentOversFloat = Math.floor(currentInnings.ballsBowled / 6) + '.' + (currentInnings.ballsBowled % 6 + (legalBall ? 1 : 0));
      currentInnings.fallOfWickets.push({
        wickets: currentInnings.wickets,
        runs: currentInnings.runs,
        over: currentOversFloat,
        batsmanName: dismissedBatsmanName
      });
    }

    // 3. Update bowling stats (Legal Balls & Economy)
    if (legalBall) {
      currentInnings.ballsBowled += 1;
      currentInnings.overHistory.push(ballSymbol);

      // Check if over completed
      if (currentInnings.ballsBowled % 6 === 0) {
        overEnded = true;
        // Check if bowler bowled a Maiden
        if (bowler && bowler.currentOverRuns === 0) {
          bowler.maidens += 1;
        }
        if (bowler) {
          bowler.currentOverRuns = 0; // Reset for bowler's next over
        }
      }
    } else {
      // Extras which don't count towards over limit
      currentInnings.overHistory.push(ballSymbol);
    }

    if (bowler) {
      bowler.economy = bowler.ballsBowled > 0 ? Math.round((bowler.runs / (bowler.ballsBowled / 6)) * 100) / 100 : 0;
    }

    // 4. Generate commentary
    const commentaryOvers = Math.floor(currentInnings.ballsBowled / 6) + '.' + (currentInnings.ballsBowled % 6);
    const commDesc = generateCommentaryText(
      bowler?.name || 'Bowler',
      striker?.name || 'Batsman',
      ball.runs,
      ball.extrasType,
      ball.extrasRuns,
      ball.isWicket,
      ball.wicketType,
      ball.fielderName
    );

    const newCommentary: Commentary = {
      id: 'comm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      overNum: commentaryOvers,
      event: ball.isWicket ? 'wicket' : (ball.runs === 4 || ball.runs === 6 ? 'boundary' : (ball.runs > 0 ? 'run' : 'dot')),
      description: commDesc,
      timestamp: new Date().toLocaleTimeString()
    };
    currentInnings.commentaries.unshift(newCommentary);

    // 5. Strike Rotation & Single Batter handling
    const battingPlayers = currentInnings.battingTeam === match.settings.team1Name 
      ? match.settings.team1Players 
      : match.settings.team2Players;
    const totalPlayers = battingPlayers.length;
    const isLastManStandingEnabled = !!match.settings.enableLastManStanding;

    const notOutBatsmen = Object.values(currentInnings.batsmen).filter(b => !b.isOut);
    const isSingleBatterMode = isLastManStandingEnabled && notOutBatsmen.length === 1;

    if (isSingleBatterMode) {
      // In Single Batter Mode, the remaining batsman faces all balls and there is no non-striker
      currentInnings.currentBatsman1Id = notOutBatsmen[0].playerId;
      currentInnings.currentBatsman2Id = '';
    } else {
      // Normal rotation
      const scoringRotationRuns = ball.extrasType === 'bye' || ball.extrasType === 'leg_bye' ? ball.extrasRuns : ball.runs;
      if (scoringRotationRuns % 2 === 1) {
        currentInnings.currentBatsman1Id = nonStrikerId;
        currentInnings.currentBatsman2Id = strikerId;
      }

      // At the end of the over, rotate strike (the fielding team changes ends, so striker is from other side)
      if (overEnded) {
        const prevStriker = currentInnings.currentBatsman1Id;
        const prevNonStriker = currentInnings.currentBatsman2Id;
        currentInnings.currentBatsman1Id = prevNonStriker;
        currentInnings.currentBatsman2Id = prevStriker;
      }
    }

    // Check if Innings ended: All out or overs completed
    const maxBalls = match.settings.overs * 6;
    let inningsEnded = false;

    // Check Second Innings chase complete
    if (match.currentInningsIndex === 2) {
      const target = match.innings1.runs + 1;
      if (currentInnings.runs >= target) {
        inningsEnded = true; // Chased successfully
      }
    }

    if (isLastManStandingEnabled) {
      if (currentInnings.wickets >= totalPlayers || currentInnings.ballsBowled >= maxBalls) {
        inningsEnded = true;
      }
    } else {
      if (currentInnings.wickets >= totalPlayers - 1 || currentInnings.ballsBowled >= maxBalls) {
        inningsEnded = true;
      }
    }

    // Save ball record for undo
    currentInnings.balls.push({
      ballIndex: currentInnings.balls.length,
      overNum: Math.floor(currentInnings.ballsBowled / 6),
      ballNumInOver: currentInnings.ballsBowled % 6 === 0 ? 6 : currentInnings.ballsBowled % 6,
      bowlerId,
      strikerId,
      nonStrikerId: isSingleBatterMode ? '' : nonStrikerId,
      runs: ball.runs,
      extrasType: ball.extrasType,
      extrasRuns: ball.extrasRuns,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      dismissedBatsmanId: ball.isWicket ? (ball.runOutPlayerId || strikerId) : undefined,
      fielderName: ball.fielderName,
      commentaryText: commDesc
    });

    // 6. State updates or routing
    if (inningsEnded) {
      if (match.currentInningsIndex === 1) {
        // Complete Innings 1, ask to transition to Innings 2
        // We'll mark a transition state inside live scoreboard
        currentInnings.currentBatsman1Id = '';
        currentInnings.currentBatsman2Id = '';
        currentInnings.currentBowlerId = '';
      } else {
        // Complete match!
        match.status = MatchStatus.COMPLETED;
        calculateMatchResult(match);
      }
    } else {
      // Check if we just transitioned to Single Batter Mode
      const remainingNotOut = Object.values(currentInnings.batsmen).filter(b => !b.isOut);
      const inSingleBatterMode = isLastManStandingEnabled && remainingNotOut.length === 1;

      if (inSingleBatterMode) {
        currentInnings.currentBatsman1Id = remainingNotOut[0].playerId;
        currentInnings.currentBatsman2Id = '';
      } else {
        // If a wicket fell, we clear currentBatsman1Id or runOut batsman Id so that scorer chooses next batsman
        if (ball.isWicket && ball.wicketType) {
          const outId = ball.wicketType === WicketType.RUN_OUT && ball.runOutPlayerId ? ball.runOutPlayerId : strikerId;
          if (outId === currentInnings.currentBatsman1Id) {
            currentInnings.currentBatsman1Id = ''; // striker out, select next batsman
          } else {
            currentInnings.currentBatsman2Id = ''; // non-striker out, select next batsman
          }
        }
      }

      // If over ended and no batsman is out, we force selecting a new bowler by clearing current bowler
      if (overEnded && !inningsEnded) {
        currentInnings.currentBowlerId = '';
        currentInnings.overHistory = []; // Reset over history dots for new over
      }
    }

    setActiveMatch(match);
    updateMatchesList(match);
  };

  const undoLastBall = () => {
    if (historyStack.length === 0) return;
    const previousState = historyStack[historyStack.length - 1];
    setActiveMatch(previousState);
    updateMatchesList(previousState);
    setHistoryStack(prev => prev.slice(0, prev.length - 1));
  };

  const selectNextBatsman = (playerId: string) => {
    if (!activeMatch) return;
    const match = JSON.parse(JSON.stringify(activeMatch));
    const currentInnings = match.currentInningsIndex === 1 ? match.innings1 : match.innings2!;

    if (!currentInnings.currentBatsman1Id) {
      currentInnings.currentBatsman1Id = playerId;
    } else if (!currentInnings.currentBatsman2Id) {
      currentInnings.currentBatsman2Id = playerId;
    }

    // Add commentary
    const batsmanName = currentInnings.batsmen[playerId]?.name || 'New Batsman';
    currentInnings.commentaries.unshift({
      id: 'comm_batsman_' + Date.now(),
      overNum: Math.floor(currentInnings.ballsBowled / 6) + '.' + (currentInnings.ballsBowled % 6),
      event: 'info',
      description: `${batsmanName} comes in to bat.`,
      timestamp: new Date().toLocaleTimeString()
    });

    setActiveMatch(match);
    updateMatchesList(match);
  };

  const selectNewBowler = (playerId: string) => {
    if (!activeMatch) return;
    const match = JSON.parse(JSON.stringify(activeMatch));
    const currentInnings = match.currentInningsIndex === 1 ? match.innings1 : match.innings2!;

    currentInnings.currentBowlerId = playerId;

    // Reset over history for the scoring UI when a new over starts
    currentInnings.overHistory = [];

    // Add commentary
    const bowlerName = currentInnings.bowlers[playerId]?.name || 'New Bowler';
    currentInnings.commentaries.unshift({
      id: 'comm_bowler_' + Date.now(),
      overNum: Math.floor(currentInnings.ballsBowled / 6) + '.' + (currentInnings.ballsBowled % 6),
      event: 'info',
      description: `${bowlerName} is the new bowler for this over.`,
      timestamp: new Date().toLocaleTimeString()
    });

    setActiveMatch(match);
    updateMatchesList(match);
  };

  const completeInnings = () => {
    if (!activeMatch) return;
    const match = JSON.parse(JSON.stringify(activeMatch));
    if (match.currentInningsIndex !== 1) return;

    // Transition to Innings 2
    match.currentInningsIndex = 2;
    const battingTeam = match.settings.team1Name === match.innings1.battingTeam 
      ? match.settings.team2Name 
      : match.settings.team1Name;
    const bowlingTeam = match.innings1.battingTeam;

    const battingPlayers = battingTeam === match.settings.team1Name ? match.settings.team1Players : match.settings.team2Players;
    const bowlingPlayers = bowlingTeam === match.settings.team1Name ? match.settings.team1Players : match.settings.team2Players;

    // Initialize batsmen list
    const batsmenStats: { [playerId: string]: BatsmanStats } = {};
    battingPlayers.forEach(p => {
      batsmenStats[p.id] = {
        playerId: p.id,
        name: p.name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false
      };
    });

    // Initialize bowlers list
    const bowlersStats: { [playerId: string]: BowlerStats } = {};
    bowlingPlayers.forEach(p => {
      bowlersStats[p.id] = {
        playerId: p.id,
        name: p.name,
        ballsBowled: 0,
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        currentOverRuns: 0
      };
    });

    // Select opening batsmans / bowlers from settings or let scorer choose
    // In our CreateMatch setup, we chose openings for Innings 1. 
    // For Innings 2, we can pre-select the first 2 players or ask the user to select them in the Scoreboard view.
    // Let's allow them to pick them in the UI of the scoreboard if empty, or pre-initialize them to first 2.
    // Pre-selecting first 2 of batting team and first bowler of bowling team is a good fallback:
    const defaultBatsman1 = battingPlayers[0]?.id || '';
    const defaultBatsman2 = battingPlayers[1]?.id || '';
    const defaultBowler = bowlingPlayers[0]?.id || '';

    match.innings2 = {
      battingTeam,
      bowlingTeam,
      runs: 0,
      wickets: 0,
      ballsBowled: 0,
      extras: { wide: 0, noBall: 0, bye: 0, legBye: 0, total: 0 },
      batsmen: batsmenStats,
      bowlers: bowlersStats,
      currentBatsman1Id: defaultBatsman1,
      currentBatsman2Id: defaultBatsman2,
      currentBowlerId: defaultBowler,
      overHistory: [],
      balls: [],
      commentaries: [
        {
          id: 'init-i2',
          overNum: '0.0',
          event: 'info',
          description: `Second Innings started! Target for ${battingTeam}: ${match.innings1.runs + 1} runs in ${match.settings.overs} overs.`,
          timestamp: new Date().toLocaleTimeString()
        }
      ],
      fallOfWickets: []
    };

    setActiveMatch(match);
    updateMatchesList(match);
    setHistoryStack([]);
  };

  const calculateMatchResult = (match: MatchState) => {
    const runs1 = match.innings1.runs;
    const runs2 = match.innings2 ? match.innings2.runs : 0;
    const team1 = match.innings1.battingTeam;
    const team2 = match.innings2 ? match.innings2.battingTeam : '';

    const target = runs1 + 1;

    if (runs2 >= target) {
      // Team 2 won
      const battingPlayers = match.innings2 
        ? (match.innings2.battingTeam === match.settings.team1Name ? match.settings.team1Players : match.settings.team2Players)
        : [];
      const totalPlayers = battingPlayers.length || 11;
      const wicketsLeft = totalPlayers - (match.innings2?.wickets || 0);
      match.winner = team2;
      match.marginOfVictory = `won by ${wicketsLeft} wicket(s)`;
    } else {
      // Team 1 won
      const runsDifference = runs1 - runs2;
      match.winner = team1;
      match.marginOfVictory = `won by ${runsDifference} run(s)`;
    }
  };

  const completeMatch = (playerOfTheMatch: string) => {
    if (!activeMatch) return;
    const match = JSON.parse(JSON.stringify(activeMatch));
    match.status = MatchStatus.COMPLETED;
    match.playerOfTheMatch = playerOfTheMatch;
    
    if (!match.winner) {
      calculateMatchResult(match);
    }

    setActiveMatch(match);
    updateMatchesList(match);
  };

  const deleteMatch = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'matches', id));
      if (activeMatch?.id === id) {
        setActiveMatch(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `matches/${id}`);
    }
  };

  const updateMatchesList = (updatedMatch: MatchState) => {
    saveMatchToFirestore(updatedMatch);
  };

  return (
    <CricketContext.Provider value={{
      isAuthenticated,
      user,
      loadingAuth,
      login,
      signup,
      logout,
      sendPasswordReset,
      matches,
      activeMatch,
      historyStack,
      setMatches,
      setActiveMatch,
      startNewMatch,
      scoreBall,
      undoLastBall,
      selectNextBatsman,
      selectNewBowler,
      completeInnings,
      completeMatch,
      deleteMatch,
      masterPassword,
      changePassword
    }}>
      {children}
    </CricketContext.Provider>
  );
};

export const useCricket = () => {
  const context = useContext(CricketContext);
  if (context === undefined) {
    throw new Error('useCricket must be used within a CricketProvider');
  }
  return context;
};
