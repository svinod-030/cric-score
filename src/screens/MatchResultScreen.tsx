import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Linking, Platform, Alert, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ViewShot from 'react-native-view-shot';
import Share from 'react-native-share';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMatchStore } from '../store/useMatchStore';
import { ScorecardSection } from '../components/ScorecardSection';
import { OverSummarySection } from '../components/OverSummarySection';
import { APP_CONFIG } from '../utils/constants';
import { useTranslation } from 'react-i18next';
import { Confetti } from '../components/Confetti';
import { calculateAwards } from '../utils/awardsUtils';
import { MatchThemeProvider } from '../features/teamTheme/MatchThemeContext';
import { MatchBanner } from '../features/teamTheme/components/MatchBanner';
import { PlayerAvatar } from '../features/teamTheme/components/PlayerAvatar';
import { getMatchScores } from '../features/series/seriesUtils';
import { useSeriesStore } from '../features/series/useSeriesStore';
import { computeTally } from '../features/series/seriesUtils';
import { SeriesResultCard } from '../features/series/components/SeriesResultCard';
import { logEvent } from '../utils/analytics';

// The result text sits on the picture, so give it a soft shadow instead of a dark band behind it
const RESULT_SHADOW = { textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 };
const SUPPORT_PROMPT_NEVER_KEY = 'supportDeveloperPromptNever';
const SUPPORT_PROMPT_SNOOZED_UNTIL_KEY = 'supportDeveloperPromptSnoozedUntil';
const SUPPORT_PROMPT_SNOOZE_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export default function MatchResultScreen({ navigation, route }: any) {
    const { t } = useTranslation();
    const { state, resetMatch, deleteMatch, history = [] } = useMatchStore();
    const endSeries = useSeriesStore((s) => s.endSeries);
    const viewShotRef = useRef<any>(null);
    const [isSharing, setIsSharing] = React.useState(false);
    const [shouldShowConfetti, setShouldShowConfetti] = React.useState(false);
    const [isSupportPromptVisible, setIsSupportPromptVisible] = React.useState(false);
    const supportPromptCheckedFor = useRef<string | undefined>(undefined);

    // Use passed match data (history) OR current active state
    const matchData = route.params?.matchData || state;
    const { matchResult, innings1, innings2, teamAPlayers, teamBPlayers } = matchData;
    const isHistoryView = !!route.params?.matchData;
    const hasCompletedMatch = !!matchResult && !!matchData.completedAt;

    // Matches of a series show the series score and can only be deleted together with the series.
    const series = useSeriesStore((s) => s.series.find(x => x.id === matchData.seriesId));
    const isSeriesActive = !!series && !series.endedAt;

    useEffect(() => {
        const completedAt = matchData.completedAt;
        if (
            Platform.OS !== 'android'
            || isHistoryView
            || !hasCompletedMatch
            || !completedAt
            || supportPromptCheckedFor.current === completedAt
        ) {
            return;
        }

        supportPromptCheckedFor.current = completedAt;
        let isActive = true;
        Promise.all([
            AsyncStorage.getItem(SUPPORT_PROMPT_NEVER_KEY),
            AsyncStorage.getItem(SUPPORT_PROMPT_SNOOZED_UNTIL_KEY),
        ])
            .then(([neverShowAgain, snoozedUntil]) => {
                const isSnoozed = !!snoozedUntil && Date.now() < Number(snoozedUntil);
                if (isActive && neverShowAgain !== 'true' && !isSnoozed) {
                    setIsSupportPromptVisible(true);
                }
            })
            .catch((error) => {
                console.error('Failed to load developer support prompt preference', error);
                if (isActive) {
                    setIsSupportPromptVisible(true);
                }
            });

        return () => {
            isActive = false;
        };
    }, [hasCompletedMatch, isHistoryView, matchData.completedAt]);

    React.useEffect(() => {
        if (matchResult && matchResult.winner !== 'Draw' && matchData.completedAt) {
            const completedTime = new Date(matchData.completedAt).getTime();
            const currentTime = new Date().getTime();
            // Show confetti only if match was completed within the last 1 minute
            if (currentTime - completedTime < 60000) {
                setShouldShowConfetti(true);
            }
        }
    }, [matchData.completedAt, matchResult]);

    const handleNewMatch = () => {
        resetMatch();
        // Reset navigation stack to Home
        navigation.reset({
            index: 0,
            routes: [{ name: 'HomeTabs' }],
        });
    };

    const handleSupportNow = () => {
        setIsSupportPromptVisible(false);
        navigation.popTo('HomeTabs', { screen: t('common.settings'), params: { openSupportModal: true } });
    };

    const handleNotNowSupportPrompt = async () => {
        try {
            await AsyncStorage.setItem(
                SUPPORT_PROMPT_SNOOZED_UNTIL_KEY,
                String(Date.now() + SUPPORT_PROMPT_SNOOZE_DURATION_MS)
            );
            setIsSupportPromptVisible(false);
        } catch (error) {
            console.error('Failed to save developer support prompt snooze', error);
            Alert.alert(t('common.error'), t('common.supportPreferenceSaveFailed'));
        }
    };

    const handleNeverShowSupportPrompt = async () => {
        try {
            await AsyncStorage.setItem(SUPPORT_PROMPT_NEVER_KEY, 'true');
            setIsSupportPromptVisible(false);
        } catch (error) {
            console.error('Failed to save developer support prompt preference', error);
            Alert.alert(t('common.error'), t('common.supportPreferenceSaveFailed'));
        }
    };

    const handleEndSeries = () => {
        if (!series) return;
        Alert.alert(t('common.endSeries'), t('common.endSeriesMsg'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('common.endSeries'), style: 'destructive', onPress: () => endSeries(series.id) },
        ]);
    };

    if (!matchResult) {
        return (
            <SafeAreaView className="flex-1 bg-gray-900 items-center justify-center" edges={['bottom', 'left', 'right']}>
                <Text className="text-white mb-4">{t('common.noResultYet')}</Text>
                <TouchableOpacity onPress={() => navigation.goBack()}>
                    <Text className="text-blue-500">{t('common.goBack')}</Text>
                </TouchableOpacity>
            </SafeAreaView>
        )
    }

    const handleRateApp = () => {
        if (Platform.OS === 'android') {
            Linking.openURL(APP_CONFIG.STORE_URL_ANDROID);
        } else {
            Linking.openURL(APP_CONFIG.STORE_URL_IOS);
        }
    };

    const handleDeleteMatch = () => {
        Alert.alert(
            t('common.deleteMatch'),
            t('common.deleteMatchMsg'),
            [
                { text: t('common.cancel'), style: "cancel" },
                {
                    text: t('common.delete'),
                    style: "destructive",
                    onPress: () => {
                        if (matchData.completedAt) {
                            deleteMatch(matchData.completedAt);
                        }
                        if (isHistoryView) {
                            navigation.goBack();
                        } else {
                            handleNewMatch();
                        }
                    }
                }
            ]
        );
    };

    const handleShare = async () => {
        try {
            setIsSharing(true);
            // Wait for UI to expand and render
            await new Promise(resolve => setTimeout(resolve, 500));

            const uri = await viewShotRef.current.capture();

            setIsSharing(false);

            const message = `🏆 ${t('common.shareScoreboard')}\n\n${t('common.shareResultPromo')}\n📲 ${t('common.downloadAppPrompt', { link: APP_CONFIG.STORE_URL_ANDROID })}`;

            const shareOptions = {
                title: t('common.shareScoreboard'),
                message: message,
                url: uri,
                type: 'image/png',
            };

            await Share.open(shareOptions);
            logEvent('share_match', { source: 'match_result' });
        } catch (error: any) {
            setIsSharing(false);
            if (error.message !== 'User did not share') {
                Alert.alert(t('common.error'), t('common.failedCaptureScoreboard'));
            }
        }
    };

    return (
        <MatchThemeProvider teamA={matchData.teamA} teamB={matchData.teamB}>
            <SafeAreaView className="flex-1 bg-gray-900" edges={['bottom', 'left', 'right']}>
                <ScrollView className="flex-1">
                    <ViewShot
                        ref={viewShotRef}
                        options={{ format: 'png', quality: 0.9 }}
                        style={{ backgroundColor: '#111827' }} // Matches gray-900
                    >
                        <View className="bg-gray-900">
                            {(() => {
                                const scores = getMatchScores(matchData);
                                return (
                                    <MatchBanner
                                        teamA={matchData.teamA}
                                        teamB={matchData.teamB}
                                        center={(
                                            <>
                                                <Text className="text-white text-2xl font-black">{scores.teamARuns}/{scores.teamAWickets}</Text>
                                                <Text className="text-gray-200 text-xs font-bold italic my-0.5">VS</Text>
                                                <Text className="text-white text-2xl font-black">{scores.teamBRuns}/{scores.teamBWickets}</Text>
                                            </>
                                        )}
                                    >
                                        <Text className="text-3xl font-black text-white text-center mb-1" style={RESULT_SHADOW}>
                                            {matchResult.winner === 'Draw' ? t('common.matchDrawn') : `${matchResult.winner} ${t('common.winsExclamation')}`}
                                        </Text>
                                        <Text className="text-lg text-yellow-400 font-medium lowercase" style={RESULT_SHADOW}>
                                            {matchResult.resultType === 'runs'
                                                ? t('common.wonByRuns', { count: matchResult.margin })
                                                : matchResult.resultType === 'wickets'
                                                    ? t('common.wonByWickets', { count: matchResult.margin })
                                                    : matchResult.resultType === 'tied'
                                                        ? t('common.scoresTied')
                                                        : matchResult.reason}
                                        </Text>
                                    </MatchBanner>
                                );
                            })()}
                            <View className="mb-4" />

                            <View className="px-4 mb-6">
                                <View className="bg-gray-800/50 rounded-2xl p-4 border border-gray-700">
                                    <Text className="text-white text-lg font-bold mb-4 flex-row items-center">
                                        <Ionicons name="trophy-outline" size={20} color="#EAB308" /> {t('common.matchAwards')}
                                    </Text>
                                    <View className="flex-row flex-wrap justify-between" style={{ gap: 12 }}>
                                        {calculateAwards(matchData).map((award, idx) => (
                                            <View key={idx} className="bg-gray-900/80 p-3 rounded-xl border border-gray-800 items-center justify-center mb-3" style={{ width: '47%' }}>
                                                <View className="mb-2">
                                                    <Ionicons
                                                        name={award.type === 'potm' ? "star" : award.type === 'bestBatsman' ? "medal" : award.type === 'bestBowler' ? "flash" : "hand-right"}
                                                        size={24}
                                                        color={award.type === 'potm' ? "#EAB308" : award.type === 'bestBatsman' ? "#FCA5A5" : award.type === 'bestBowler' ? "#93C5FD" : "#86EFAC"}
                                                    />
                                                </View>
                                                <Text className="text-gray-400 text-[10px] uppercase font-bold tracking-tighter mb-1 text-center">{t(`common.${award.type}`)}</Text>
                                                <View className="flex-row items-center justify-center">
                                                    <View className="mr-1.5"><PlayerAvatar playerId={award.playerId} seed={award.playerName} size={24} /></View>
                                                    <Text className="text-white font-bold text-center text-xs flex-shrink" numberOfLines={1}>{award.playerName}</Text>
                                                </View>
                                                <Text className="text-gray-500 text-[10px] mt-1 text-center">{award.stats}</Text>
                                            </View>
                                        ))}
                                    </View>
                                </View>
                            </View>

                            <View className="px-4">
                                <ScorecardSection
                                    title={`${t('common.stInnings')}: ${innings1.battingTeam}`}
                                    innings={innings1}
                                    battingTeamPlayers={innings1.battingTeam === matchData.teamA ? teamAPlayers : teamBPlayers}
                                    bowlingTeamPlayers={innings1.battingTeam === matchData.teamA ? teamBPlayers : teamAPlayers}
                                    isCollapsible={true}
                                    defaultExpanded={true}
                                    expanded={isSharing ? true : undefined}
                                />

                                <OverSummarySection
                                    title={t('common.overSummaryTitle', { innings: t('common.stInnings') })}
                                    innings={innings1}
                                    bowlingTeamPlayers={innings1.battingTeam === matchData.teamA ? teamBPlayers : teamAPlayers}
                                    defaultExpanded={false}
                                    expanded={isSharing ? true : undefined}
                                />

                                {(innings2.totalRuns > 0 || innings2.overs.length > 0 || innings2.currentOver.length > 0) && (
                                    <>
                                        <ScorecardSection
                                            title={`${t('common.ndInnings')}: ${innings2.battingTeam}`}
                                            innings={innings2}
                                            battingTeamPlayers={innings2.battingTeam === matchData.teamA ? teamAPlayers : teamBPlayers}
                                            bowlingTeamPlayers={innings2.battingTeam === matchData.teamA ? teamBPlayers : teamAPlayers}
                                            isCollapsible={true}
                                            defaultExpanded={false}
                                            expanded={isSharing ? true : undefined}
                                        />
                                        <OverSummarySection
                                            title={t('common.overSummaryTitle', { innings: t('common.ndInnings') })}
                                            innings={innings2}
                                            bowlingTeamPlayers={innings2.battingTeam === matchData.teamA ? teamBPlayers : teamAPlayers}
                                            defaultExpanded={false}
                                            expanded={isSharing ? true : undefined}
                                        />
                                    </>
                                )}
                            </View>
                            {/* Add branding or footer for the screenshot */}
                            <View className="p-4 items-center">
                                <Text className="text-gray-600 text-xs italic">{t('common.brandingFooter')}</Text>
                            </View>
                        </View>
                    </ViewShot>

                    <View className="p-6 pt-0">
                        {series && (
                            <SeriesResultCard
                                series={series}
                                tally={computeTally(history, series)}
                                onView={() => navigation.navigate('SeriesSummary', { seriesId: series.id })}
                                onEnd={isSeriesActive ? handleEndSeries : undefined}
                            />
                        )}
                        <TouchableOpacity
                            className={`bg-green-600 w-full p-4 rounded-xl flex-row items-center justify-center gap-2 shadow-lg shadow-green-900/50 mb-4 ${isSharing ? 'opacity-50' : ''}`}
                            onPress={handleShare}
                            disabled={isSharing}
                        >
                            <Ionicons name="share-social" size={20} color="white" />
                            <Text className="text-white text-lg font-bold">{t('common.shareScoreboard')}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            className="bg-blue-600 w-full p-4 rounded-xl items-center shadow-lg shadow-blue-900/50 mb-4"
                            onPress={handleRateApp}
                        >
                            <Text className="text-white text-lg font-bold">{t('common.rateApp')}</Text>
                        </TouchableOpacity>
                        {!isHistoryView && (
                            <TouchableOpacity
                                className="bg-blue-600 w-full p-4 rounded-xl items-center shadow-lg shadow-blue-900/50 mb-4"
                                onPress={handleNewMatch}
                            >
                                <Text className="text-white text-lg font-bold">
                                    {isSeriesActive && matchData.seriesId === series?.id ? t('common.nextMatchInSeries') : t('common.startNewMatch')}
                                </Text>
                            </TouchableOpacity>
                        )}
                        {!matchData.seriesId && (
                            <TouchableOpacity
                                className="bg-red-500/10 w-full p-4 rounded-xl items-center border border-red-500/30 mb-8"
                                onPress={handleDeleteMatch}
                            >
                                <View className="flex-row items-center gap-2">
                                    <Ionicons name="trash-outline" size={18} color="#EF4444" />
                                    <Text className="text-red-500 text-lg font-bold">{t('common.deleteMatch')}</Text>
                                </View>
                            </TouchableOpacity>
                        )}
                    </View>
                </ScrollView>
                <Confetti active={!isSharing && shouldShowConfetti} />
                <Modal
                    visible={isSupportPromptVisible}
                    transparent
                    animationType="fade"
                    onRequestClose={handleNotNowSupportPrompt}
                >
                    <View className="flex-1 bg-black/70 justify-center items-center p-6">
                        <View className="w-full max-w-md bg-gray-800 rounded-2xl p-6 border border-gray-700">
                            <View className="items-center mb-4">
                                <Ionicons name="heart" size={32} color="#34D399" />
                                <Text className="text-white text-xl font-bold text-center mt-3">
                                    {t('common.supportPromptTitle')}
                                </Text>
                                <Text className="text-gray-300 text-center mt-2">
                                    {t('common.supportPromptMessage')}
                                </Text>
                            </View>
                            <TouchableOpacity
                                accessibilityRole="button"
                                className="bg-green-600 p-4 rounded-xl items-center mb-3"
                                onPress={handleSupportNow}
                            >
                                <Text className="text-white font-bold">{t('common.supportNow')}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                accessibilityRole="button"
                                className="bg-gray-700 p-4 rounded-xl items-center mb-3"
                                onPress={handleNotNowSupportPrompt}
                            >
                                <Text className="text-white font-semibold">{t('common.notNow')}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                accessibilityRole="button"
                                className="p-3 items-center"
                                onPress={handleNeverShowSupportPrompt}
                            >
                                <Text className="text-gray-400 font-semibold">{t('common.never')}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Modal>
            </SafeAreaView>
        </MatchThemeProvider>
    );
}
