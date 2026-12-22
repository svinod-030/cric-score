import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MatchConfig, MatchState, InningsState, ExtraType, WicketType, Player } from '../types/match';
import { calculateMatchResult, processBall } from '../utils/scoringUtils';
import { getDefaultPlayerName } from '../utils/playerNameUtils';
import { matchSyncService } from '../services/matchSyncService';
import { useAuthStore } from './useAuthStore';
import { logEvent } from '../utils/analytics';

const logMatchComplete = (config: MatchConfig, winner: string) => {
    logEvent('match_complete', {
        match_type: config.seriesId ? 'series' : 'individual',
        result_type: winner === 'Draw' ? 'draw' : 'win',
    });
};

interface MatchStore {
    config: MatchConfig;
    state: MatchState;
    history: MatchState[];
    ballHistory: MatchState[];
    setConfig: (config: Partial<MatchConfig>) => void;
    startMatch: () => void;
    setBowler: (playerId: string) => void;
    setStriker: (playerId: string) => void;
    setNonStriker: (playerId: string) => void;
    endInnings: () => void;
    recordBall: (runs: number, extraType: ExtraType, isWicket: boolean, wicketType?: WicketType, fielderId?: string, isByeForNoBall?: boolean, whoIsOut?: 'striker' | 'non-striker') => void;
    startSecondInnings: () => void;
    undoBall: () => void;
    swapBatsmen: () => void;
    retirePlayer: (playerId: string) => void;
    resetMatch: () => void;
    restoreMatches: (backupData: string) => void;
    renamePlayer: (playerId: string, newName: string) => void;
    loadTeamRoster: (teamKey: 'teamA' | 'teamB', teamName: string) => void;
    saveTeamRoster: (teamName: string, playerNames: string[]) => void;
    toggleLastManStanding: () => void;
    startLiveShare: () => Promise<string>;
    stopLiveShare: () => void;
    deleteMatch: (completedAt: string) => void;
    updateMatchSettings: (updates: Partial<Pick<MatchConfig, 'runsForWide' | 'runsForNoBall' | 'reballForWide' | 'reballForNoBall'>>) => void;
}

const INITIAL_CONFIG: MatchConfig = {
    teamA: "TEAM A",
    teamB: "TEAM B",
    overs: 5,
    playersPerTeam: 11,
    runsForWide: 1,
    runsForNoBall: 1,
    reballForWide: true,
    reballForNoBall: true,
    savedTeams: {},
};

const INITIAL_INNINGS: InningsState = {
    battingTeam: "",
    battingTeamKey: 'teamA',
    totalRuns: 0,
    totalWickets: 0,
    overs: [],
    currentOver: [],
    strikerId: "",
    nonStrikerId: "",
    currentBowlerId: null,
    battingStats: {},
    bowlingStats: {},
    fallOfWickets: []
};

export const useMatchStore = create<MatchStore>()(
    persist(
        (set, get) => ({
            config: INITIAL_CONFIG,
            state: {
                ...INITIAL_CONFIG,
                isPlaying: false,
                matchResult: null,
                currentInnings: 1,
                isInningsBreak: false,
                teamAPlayers: [],
                teamBPlayers: [],
                innings1: INITIAL_INNINGS,
                innings2: INITIAL_INNINGS,
            },
            history: [],
            ballHistory: [],
            setConfig: (updates) =>
                set((store) => ({ config: { ...store.config, ...updates } })),

            loadTeamRoster: (teamKey, teamName) => {
                const { config } = get();
                const key = teamKey === 'teamA' ? 'teamAPlayerNames' : 'teamBPlayerNames';

                if (config.savedTeams && config.savedTeams[teamName]) {
                    const savedNames = config.savedTeams[teamName];
                    set((store) => ({
                        config: {
                            ...store.config,
                            [key]: savedNames,
                            isCustomNamesEnabled: true
                        }
                    }));
                } else {
                    // Start generating default names if team is new/unsaved
                    const displayTeamName = teamName || (teamKey === 'teamA' ? config.teamA || "TEAM A" : config.teamB || "TEAM B");
                    const defaultNames = Array.from({ length: config.playersPerTeam }, (_, i) => getDefaultPlayerName(displayTeamName, i + 1));

                    set((store) => ({
                        config: {
                            ...store.config,
                            [key]: defaultNames,
                            // We don't force enable custom names here, but we update the values 
                            // so if it IS enabled, they show correctly.
                        }
                    }));
                }
            },

            saveTeamRoster: (teamName, playerNames) => {
                set((store) => ({
                    config: {
                        ...store.config,
                        savedTeams: {
                            ...(store.config.savedTeams || {}),
                            [teamName]: playerNames
                        }
                    }
                }));
            },

            startMatch: () => {
                const { config } = get();
                // Generate Rosters
                const teamAPlayers = Array.from({ length: config.playersPerTeam }, (_, i) => ({
                    id: `A${i + 1}`,
                    name: config.isCustomNamesEnabled && config.teamAPlayerNames?.[i]
                        ? config.teamAPlayerNames[i]
                        : getDefaultPlayerName(config.teamA, i + 1),
                }));
                const teamBPlayers = Array.from({ length: config.playersPerTeam }, (_, i) => ({
                    id: `B${i + 1}`,
                    name: config.isCustomNamesEnabled && config.teamBPlayerNames?.[i]
                        ? config.teamBPlayerNames[i]
                        : getDefaultPlayerName(config.teamB, i + 1),
                }));

                // Auto-save teams on start match
                const savedTeams = config.savedTeams || {};
                const nextSavedTeams = { ...savedTeams };
                let hasUpdates = false;

                if (config.isCustomNamesEnabled) {
                    // Only save if custom names are enabled, otherwise we are saving default names
                    if (config.teamAPlayerNames && config.teamA) {
                        nextSavedTeams[config.teamA] = config.teamAPlayerNames;
                        hasUpdates = true;
                    }
                    if (config.teamBPlayerNames && config.teamB) {
                        nextSavedTeams[config.teamB] = config.teamBPlayerNames;
                        hasUpdates = true;
                    }
                }

                if (hasUpdates) {
                    set(s => ({ config: { ...s.config, savedTeams: nextSavedTeams } }));
                }

                // Determine Batting First Team based on Toss
                let battingFirstKey: 'teamA' | 'teamB' = 'teamA';

                if (config.tossWinner && config.tossDecision) {
                    if (config.tossDecision === 'bat') {
                        battingFirstKey = config.tossWinner;
                    } else {
                        // If winner chose bowl, the OTHER team bats first
                        battingFirstKey = config.tossWinner === 'teamA' ? 'teamB' : 'teamA';
                    }
                }

                const battingFirstTeam = battingFirstKey === 'teamA' ? config.teamA : config.teamB;
                const battingSecondTeam = battingFirstKey === 'teamA' ? config.teamB : config.teamA;

                const firstInningsBattingPlayers = battingFirstKey === 'teamA' ? teamAPlayers : teamBPlayers;
                const firstInningsBowlingPlayers = battingFirstKey === 'teamA' ? teamBPlayers : teamAPlayers;

                set({
                    ballHistory: [],
                    state: {
                        ...config,
                        isPlaying: true,
                        matchResult: null,
                        currentInnings: 1,
                        teamAPlayers,
                        teamBPlayers,
                        innings1: {
                            ...INITIAL_INNINGS,
                            battingTeam: battingFirstTeam,
                            battingTeamKey: battingFirstKey,
                            strikerId: !config.isCustomNamesEnabled ? firstInningsBattingPlayers[0]?.id || "" : "",
                            nonStrikerId: !config.isCustomNamesEnabled ? firstInningsBattingPlayers[1]?.id || "" : "",
                            currentBowlerId: !config.isCustomNamesEnabled ? firstInningsBowlingPlayers[firstInningsBowlingPlayers.length - 1]?.id || null : null,
                        },
                        innings2: {
                            ...INITIAL_INNINGS,
                            battingTeam: battingSecondTeam,
                            battingTeamKey: battingFirstKey === 'teamA' ? 'teamB' : 'teamA'
                        },
                        isInningsBreak: false
                    }
                });
            },

            setBowler: (playerId: string) => {
                set((store) => {
                    const currentInningsKey = store.state.currentInnings === 1 ? 'innings1' : 'innings2';
                    return {
                        state: {
                            ...store.state,
                            [currentInningsKey]: {
                                ...store.state[currentInningsKey],
                                currentBowlerId: playerId
                            }
                        }
                    };
                });
            },

            setStriker: (playerId: string) => {
                set((store) => {
                    const currentInningsKey = store.state.currentInnings === 1 ? 'innings1' : 'innings2';
                    return {
                        state: {
                            ...store.state,
                            [currentInningsKey]: {
                                ...store.state[currentInningsKey],
                                strikerId: playerId,
                                battingStats: {
                                    ...store.state[currentInningsKey].battingStats,
                                    [playerId]: {
                                        ...(store.state[currentInningsKey].battingStats[playerId] || {
                                            playerId,
                                            runs: 0,
                                            ballsFaced: 0,
                                            fours: 0,
                                            sixes: 0,
                                            isOut: false,
                                            isRetired: false,
                                            battingOrder: Object.keys(store.state[currentInningsKey].battingStats).length + 1
                                        }),
                                        isRetired: false,
                                        dismissal: undefined
                                    }
                                }
                            }
                        }
                    };
                });
            },

            setNonStriker: (playerId: string) => {
                set((store) => {
                    const currentInningsKey = store.state.currentInnings === 1 ? 'innings1' : 'innings2';
                    return {
                        state: {
                            ...store.state,
                            [currentInningsKey]: {
                                ...store.state[currentInningsKey],
                                nonStrikerId: playerId,
                                battingStats: {
                                    ...store.state[currentInningsKey].battingStats,
                                    [playerId]: {
                                        ...(store.state[currentInningsKey].battingStats[playerId] || {
                                            playerId,
                                            runs: 0,
                                            ballsFaced: 0,
                                            fours: 0,
                                            sixes: 0,
                                            isOut: false,
                                            isRetired: false,
                                            battingOrder: Object.keys(store.state[currentInningsKey].battingStats).length + 1
                                        }),
                                        isRetired: false,
                                        dismissal: undefined
                                    }
                                }
                            }
                        }
                    };
                });
            },

            endInnings: () => {
                set((store) => {
                    const { state, config } = store;

                    if (state.currentInnings === 1) {
                        // End 1st innings
                        return {
                            state: {
                                ...state,
                                isInningsBreak: true
                            }
                        };
                    } else {
                        const matchResult = calculateMatchResult(state, config);
                        const completedMatch = { ...state, matchResult, isPlaying: false, completedAt: new Date().toISOString() };
                        if (matchResult) {
                            logMatchComplete(config, matchResult.winner);
                        }

                        return {
                            state: completedMatch,
                            history: [completedMatch, ...store.history],
                            ballHistory: []
                        };
                    }
                });
            },

            recordBall: (runs, extraType, isWicket, wicketType = 'none', fielderId, isByeForNoBall, whoIsOut) => {
                set((store) => {
                    const nextState = processBall(store.state, store.config, runs, extraType, isWicket, wicketType, fielderId, isByeForNoBall, whoIsOut);

                    // If match just finished, save to history
                    if (nextState.matchResult && !store.state.matchResult) {
                        const completedMatch = {
                            ...nextState,
                            completedAt: new Date().toISOString()
                        };
                        logMatchComplete(store.config, nextState.matchResult.winner);
                        return {
                            state: completedMatch,
                            history: [completedMatch, ...store.history],
                            ballHistory: [] // Clear internal history
                        };
                    }

                    return {
                        state: nextState,
                        ballHistory: [...store.ballHistory, store.state] // Push CURRENT state before update
                    };
                });
            },

            undoBall: () => {
                set((store) => {
                    if (store.ballHistory.length === 0) return store;
                    const prevStates = [...store.ballHistory];
                    const lastState = prevStates.pop();
                    return {
                        state: lastState!,
                        ballHistory: prevStates
                    };
                });
            },

            swapBatsmen: () => {
                set((store) => {
                    const currentInningsKey = store.state.currentInnings === 1 ? 'innings1' : 'innings2';
                    const innings = store.state[currentInningsKey];
                    return {
                        state: {
                            ...store.state,
                            [currentInningsKey]: {
                                ...innings,
                                strikerId: innings.nonStrikerId,
                                nonStrikerId: innings.strikerId
                            }
                        }
                    };
                });
            },

            retirePlayer: (playerId: string) => {
                set((store) => {
                    const currentInningsKey = store.state.currentInnings === 1 ? 'innings1' : 'innings2';
                    const innings = store.state[currentInningsKey];

                    // Mark player as retired hurt
                    const currentStats = {
                        ...(innings.battingStats[playerId] || {
                            playerId,
                            runs: 0,
                            ballsFaced: 0,
                            fours: 0,
                            sixes: 0,
                            isOut: false,
                            isRetired: false,
                            battingOrder: Object.keys(innings.battingStats).length + 1
                        })
                    };
                    currentStats.isRetired = true;
                    currentStats.isOut = false;
                    currentStats.dismissal = 'retired-hurt';

                    // Find next player
                    const roster = innings.battingTeam === store.state.teamA ? store.state.teamAPlayers : store.state.teamBPlayers;
                    const nextBatter = roster.find(p => {
                        const stats = innings.battingStats[p.id];
                        const isPlaying = p.id === innings.strikerId || p.id === innings.nonStrikerId;
                        return !isPlaying && (!stats || (!stats.isOut && !stats.isRetired));
                    });

                    const isStriker = innings.strikerId === playerId;

                    if (!nextBatter) {
                        // If no more batters, check if we should allow LMS or just end
                        // For now just clear the slot and let the UI handle LMS prompt
                        return {
                            state: {
                                ...store.state,
                                [currentInningsKey]: {
                                    ...innings,
                                    strikerId: isStriker ? "" : innings.strikerId,
                                    nonStrikerId: !isStriker ? "" : innings.nonStrikerId,
                                    battingStats: {
                                        ...innings.battingStats,
                                        [playerId]: currentStats
                                    }
                                }
                            }
                        };
                    }

                    return {
                        state: {
                            ...store.state,
                            [currentInningsKey]: {
                                ...innings,
                                strikerId: isStriker ? "" : innings.strikerId,
                                nonStrikerId: !isStriker ? "" : innings.nonStrikerId,
                                battingStats: {
                                    ...innings.battingStats,
                                    [playerId]: currentStats
                                }
                            }
                        }
                    };
                });
            },

            startSecondInnings: () => {
                set((store) => {
                    const config = store.config;
                    const battingSecondPlayers = store.state.innings2.battingTeamKey === 'teamA' ? store.state.teamAPlayers : store.state.teamBPlayers;
                    const bowlingSecondPlayers = store.state.innings2.battingTeamKey === 'teamA' ? store.state.teamBPlayers : store.state.teamAPlayers;

                    const isDefaultNames = !config.isCustomNamesEnabled;

                    return {
                        state: {
                            ...store.state,
                            currentInnings: 2 as 1 | 2,
                            isInningsBreak: false,
                            innings2: {
                                ...store.state.innings2,
                                strikerId: isDefaultNames ? battingSecondPlayers[0]?.id || "" : "",
                                nonStrikerId: isDefaultNames ? battingSecondPlayers[1]?.id || "" : "",
                                currentBowlerId: isDefaultNames ? bowlingSecondPlayers[bowlingSecondPlayers.length - 1]?.id || null : null,
                            }
                        }
                    };
                });
            },

            resetMatch: () => set((store) => ({
                state: {
                    ...INITIAL_CONFIG,
                    isPlaying: false,
                    matchResult: null,
                    currentInnings: 1,
                    isInningsBreak: false,
                    teamAPlayers: [],
                    teamBPlayers: [],
                    innings1: INITIAL_INNINGS,
                    innings2: INITIAL_INNINGS,
                    ...store.config
                }
            })),
            restoreMatches: (backupData: string) => {
                try {
                    const parsedData = JSON.parse(backupData);
                    if (parsedData.state) {
                        set({
                            config: parsedData.state.config || get().config,
                            state: parsedData.state.state || get().state,
                            history: parsedData.state.history || get().history,
                            ballHistory: parsedData.state.ballHistory || get().ballHistory,
                        });
                    }
                } catch (error) {
                    console.error('Failed to restore matches:', error);
                    throw error;
                }
            },

            renamePlayer: (playerId: string, newName: string) => {
                set((store) => {
                    const { teamAPlayers, teamBPlayers } = store.state;

                    // 1. Update Current Match State
                    const updateRoster = (roster: Player[]) =>
                        roster.map(p => p.id === playerId ? { ...p, name: newName } : p);

                    const nextState = {
                        ...store.state,
                        teamAPlayers: updateRoster(teamAPlayers),
                        teamBPlayers: updateRoster(teamBPlayers)
                    };

                    // 2. Persist to Global Config
                    const nextConfig = { ...store.config };
                    let teamNameKey = '';
                    let updatedNames: string[] = [];

                    // Parse ID (A1...A11 or B1...B11)
                    if (playerId.startsWith('A')) {
                        const index = parseInt(playerId.substring(1)) - 1;
                        if (!isNaN(index)) {
                            // Ensure array exists and has values
                            if (!nextConfig.teamAPlayerNames) {
                                nextConfig.teamAPlayerNames = Array.from({ length: nextConfig.playersPerTeam }, (_, i) => getDefaultPlayerName(nextConfig.teamA, i + 1));
                            }
                            // Fill any gaps if array is shorter than index
                            while (nextConfig.teamAPlayerNames.length <= index) {
                                nextConfig.teamAPlayerNames.push(getDefaultPlayerName(nextConfig.teamA, nextConfig.teamAPlayerNames.length + 1));
                            }
                            nextConfig.teamAPlayerNames[index] = newName;
                            nextConfig.isCustomNamesEnabled = true;

                            teamNameKey = nextConfig.teamA;
                            updatedNames = nextConfig.teamAPlayerNames;
                        }
                    } else if (playerId.startsWith('B')) {
                        const index = parseInt(playerId.substring(1)) - 1;
                        if (!isNaN(index)) {
                            if (!nextConfig.teamBPlayerNames) {
                                nextConfig.teamBPlayerNames = Array.from({ length: nextConfig.playersPerTeam }, (_, i) => getDefaultPlayerName(nextConfig.teamB, i + 1));
                            }
                            while (nextConfig.teamBPlayerNames.length <= index) {
                                nextConfig.teamBPlayerNames.push(getDefaultPlayerName(nextConfig.teamB, nextConfig.teamBPlayerNames.length + 1));
                            }
                            nextConfig.teamBPlayerNames[index] = newName;
                            nextConfig.isCustomNamesEnabled = true;

                            teamNameKey = nextConfig.teamB;
                            updatedNames = nextConfig.teamBPlayerNames;
                        }
                    }

                    // Update Saved Teams
                    if (teamNameKey && updatedNames.length > 0) {
                        if (!nextConfig.savedTeams) nextConfig.savedTeams = {};
                        nextConfig.savedTeams[teamNameKey] = updatedNames;
                    }

                    return {
                        config: nextConfig,
                        state: nextState
                    };
                });
            },
            toggleLastManStanding: () => {
                set((store) => {
                    const currentInningsKey = store.state.currentInnings === 1 ? 'innings1' : 'innings2';
                    const innings = store.state[currentInningsKey];
                    let nextStrikerId = innings.strikerId;
                    let nextNonStrikerId = innings.nonStrikerId;

                    // If we are starting LMS, ensure the remaining player is the striker
                    if (!innings.isLastManStanding) {
                        if (!nextStrikerId && nextNonStrikerId) {
                            nextStrikerId = nextNonStrikerId;
                            nextNonStrikerId = "";
                        }
                    }

                    return {
                        state: {
                            ...store.state,
                            [currentInningsKey]: {
                                ...innings,
                                isLastManStanding: !innings.isLastManStanding,
                                strikerId: nextStrikerId,
                                nonStrikerId: nextNonStrikerId
                            }
                        }
                    };
                });
            },
            startLiveShare: async () => {
                const { state } = get();
                if (state.liveMatchId) return state.liveMatchId;

                try {
                    const { user } = useAuthStore.getState();
                    const stateWithCreator = {
                        ...state,
                        creatorId: user?.id
                    };

                    const matchId = await matchSyncService.createLiveMatch(stateWithCreator);
                    set((store) => ({
                        state: {
                            ...store.state,
                            creatorId: user?.id,
                            liveMatchId: matchId
                        }
                    }));
                    return matchId;
                } catch (error) {
                    console.error("Failed to start live share", error);
                    throw error;
                }
            },
            stopLiveShare: () => {
                set((store) => ({
                    state: {
                        ...store.state,
                        liveMatchId: undefined
                    }
                }));
            },
            // Allows extras rules (run value for Wide/No Ball, whether an extra ball is
            // bowled) to be corrected mid-match if they weren't set up correctly at the
            // start. Updates BOTH the persistent config (which drives scoring going
            // forward via processBall) and the live match `state` (which drives what's
            // rendered on the scoreboard), so the two never drift apart mid-game.
            // Balls already recorded keep whatever values were in effect when they were bowled.
            updateMatchSettings: (updates) => {
                set((store) => ({
                    config: { ...store.config, ...updates },
                    state: { ...store.state, ...updates },
                }));
            },
            deleteMatch: (completedAt: string) => {
                const matchToDelete = get().history.find(m => m.completedAt === completedAt);
                if (matchToDelete?.liveMatchId) {
                    matchSyncService.deleteMatch(matchToDelete.liveMatchId).catch(err => {
                        console.error("Failed to delete from Firestore:", err);
                    });
                }
                set((store) => ({
                    history: store.history.filter(m => m.completedAt !== completedAt)
                }));
            },
        }),
        {
            name: 'match-storage',
            storage: createJSONStorage(() => {
                let timeout: NodeJS.Timeout | null = null;
                return {
                    getItem: (name) => AsyncStorage.getItem(name),
                    setItem: (name, value) => {
                        if (timeout) clearTimeout(timeout);
                        timeout = setTimeout(async () => {
                            try {
                                await AsyncStorage.setItem(name, value);
                            } catch (e) {
                                console.error('AsyncStorage Error:', e);
                            }
                        }, 500);
                    },
                    removeItem: (name) => AsyncStorage.removeItem(name),
                };
            }),
            partialize: (state) => {
                const { tossWinner, tossDecision, ...restConfig } = state.config;
                return {
                    config: restConfig as MatchConfig,
                    state: state.state,
                    history: state.history
                    // EXCLUDED: ballHistory is extremely large (O(N^2)) and causes Binder IPC ANRs
                };
            },
        }
    )
);

// Subscribe to state changes and sync to Firestore if sharing is active
let lastSyncedStateStr = '';
useMatchStore.subscribe((state, prevState) => {
    const liveMatchId = state.state.liveMatchId;
    if (liveMatchId && state.state !== prevState.state) {
        // Prevent infinite loops and unnecessary syncs by doing a simple equality check (excluding liveMatchId)
        const currentStateStr = JSON.stringify({ ...state.state, liveMatchId: undefined });
        if (currentStateStr !== lastSyncedStateStr) {
            lastSyncedStateStr = currentStateStr;
            // Background sync
            matchSyncService.updateLiveMatch(liveMatchId, state.state).catch(err => {
                console.error("Background sync failed:", err);
            });
        }
    }
});
