import React from 'react';
import { View, Text, TextInput, TouchableOpacity, Switch, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMatchStore } from '../store/useMatchStore';
import { MatchConfig } from '../types/match';
import { LiveMatchCard } from '../components/LiveMatchCard';
import { CoinFlipModal } from '../components/CoinFlipModal';
import { ExtrasRulesEditor } from '../components/ExtrasRulesEditor';
import { CollapsibleCard } from '../components/CollapsibleCard';
import { TriStateToggle } from '../components/TriStateToggle';
import { ScreenBackground } from '../components/ScreenBackground';
import { useTranslation } from 'react-i18next';
import { useSeriesStore, getActiveSeries } from '../features/series/useSeriesStore';
import { computeTally } from '../features/series/seriesUtils';
import { MatchTypeToggle } from '../features/series/components/MatchTypeToggle';
import { SeriesBanner } from '../features/series/components/SeriesBanner';
import { logEvent, oversBucket } from '../utils/analytics';

export default function MatchSetupScreen({ navigation }: any) {
    const { t } = useTranslation();
    const { config, setConfig, startMatch, loadTeamRoster, resetMatch, history = [] } = useMatchStore();
    const [isCoinFlipVisible, setIsCoinFlipVisible] = React.useState(false);

    const activeSeries = useSeriesStore(getActiveSeries);
    const startSeries = useSeriesStore((s) => s.startSeries);
    const endSeries = useSeriesStore((s) => s.endSeries);
    // With an active series the screen defaults to Series; otherwise it is an individual match.
    const [isSeries, setIsSeries] = React.useState(!!activeSeries);
    const teamsLocked = isSeries && !!activeSeries;

    React.useEffect(() => {
        setIsSeries(!!activeSeries);
    }, [activeSeries?.id]);

    // While playing a series the two teams are fixed to the series teams.
    React.useEffect(() => {
        if (!teamsLocked || !activeSeries) return;
        if (config.teamA !== activeSeries.teamA) {
            setConfig({ teamA: activeSeries.teamA });
            loadTeamRoster('teamA', activeSeries.teamA);
        }
        if (config.teamB !== activeSeries.teamB) {
            setConfig({ teamB: activeSeries.teamB });
            loadTeamRoster('teamB', activeSeries.teamB);
        }
    }, [teamsLocked, activeSeries?.id, config.teamA, config.teamB]);

    const handleEndSeries = () => {
        if (!activeSeries) return;
        Alert.alert(t('common.endSeries'), t('common.endSeriesMsg'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('common.endSeries'), style: 'destructive', onPress: () => endSeries(activeSeries.id) },
        ]);
    };

    const canStartMatch = () => {
        return config.tossWinner && config.tossDecision && config.teamA && config.teamB;
    };

    const handleStartMatch = () => {
        if (!canStartMatch()) {
            Alert.alert(t('common.incompleteSetup'), t('common.pleaseSelectTossWinner'));
            return;
        }

        // Every start sets seriesId explicitly so a previous match's value never carries over.
        let seriesId: string | undefined;
        if (isSeries) {
            if (!activeSeries && config.teamA.trim().toUpperCase() === config.teamB.trim().toUpperCase()) {
                Alert.alert(t('common.incompleteSetup'), t('common.seriesNeedsDifferentTeams'));
                return;
            }
            seriesId = activeSeries ? activeSeries.id : startSeries(config.teamA, config.teamB);
        }
        setConfig({ seriesId });
        startMatch();
        logEvent('match_start', {
            match_type: isSeries ? 'series' : 'individual',
            overs_bucket: oversBucket(config.overs),
            players_per_team: config.playersPerTeam,
        });
        navigation.navigate('Scoreboard');
    };

    const updateConfig = (key: keyof MatchConfig, value: any) => {
        setConfig({ [key]: value });
    };

    // Typed team names are already uppercased on input; keep the generic default
    // names (and anywhere they're echoed, e.g. the toss options) in the same case.
    const defaultTeamAName = t('common.teamA').toUpperCase();
    const defaultTeamBName = t('common.teamB').toUpperCase();
    const teamAName = config.teamA || defaultTeamAName;
    const teamBName = config.teamB || defaultTeamBName;

    return (

        <SafeAreaView className="flex-1 bg-gray-900" edges={['left', 'right']}>
            <ScreenBackground />
            <KeyboardAwareScrollView
                enableOnAndroid={true}
                extraScrollHeight={100}
                contentContainerStyle={{ flexGrow: 1 }}
                style={{ flex: 1 }}
                className="p-6"
            >
                <LiveMatchCard
                    onClear={resetMatch}
                    containerStyle="mb-4"
                />

                <CoinFlipModal
                    isVisible={isCoinFlipVisible}
                    onClose={() => setIsCoinFlipVisible(false)}
                    onResult={(winner) => updateConfig('tossWinner', winner)}
                    teamAName={teamAName}
                    teamBName={teamBName}
                />

                {/* Teams Section */}
                <View className="mb-4">
                    <Text className="text-lg font-semibold text-gray-300 mb-2">{t('common.teams')}</Text>
                    <View className="flex-row gap-4">
                        <View className="flex-1">
                            <TextInput
                                className={`bg-gray-800 text-white p-4 rounded-xl border border-gray-700 ${teamsLocked ? 'opacity-60' : ''}`}
                                value={config.teamA}
                                editable={!teamsLocked}
                                onChangeText={(text: string) => {
                                    const teamName = text?.toUpperCase();
                                    updateConfig('teamA', teamName);
                                    loadTeamRoster('teamA', teamName);
                                }}
                                placeholder={defaultTeamAName}
                                placeholderTextColor="#666"
                            />
                            {!config.teamA && <Text className="text-red-500 mt-2">{t('common.pleaseProvideName')}</Text>}
                        </View>
                        <View className="flex-1">
                            <TextInput
                                className={`bg-gray-800 text-white p-4 rounded-xl border border-gray-700 ${teamsLocked ? 'opacity-60' : ''}`}
                                value={config.teamB}
                                editable={!teamsLocked}
                                onChangeText={(text: string) => {
                                    const teamName = text?.toUpperCase();
                                    updateConfig('teamB', teamName);
                                    loadTeamRoster('teamB', teamName);
                                }}
                                placeholder={defaultTeamBName}
                                placeholderTextColor="#666"
                            />
                            {!config.teamB && <Text className="text-red-500 mt-2">{t('common.pleaseProvideName')}</Text>}
                        </View>
                    </View>
                </View>

                <View className="mb-4 bg-gray-800 p-5 rounded-2xl border border-gray-700 flex-row flex-wrap justify-between items-center gap-2">
                    <View className="flex-row items-center gap-2">
                        <Text className="text-lg font-semibold text-white">{t('common.matchType')}</Text>
                        <TouchableOpacity
                            onPress={() => Alert.alert(t('common.matchType'), t('common.matchTypeDescription'))}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                            <Ionicons name="information-circle-outline" size={20} color="#9ca3af" />
                        </TouchableOpacity>
                    </View>
                    <MatchTypeToggle isSeries={isSeries} onChange={setIsSeries} />
                </View>

                {activeSeries && isSeries && (
                    <SeriesBanner
                        series={activeSeries}
                        tally={computeTally(history, activeSeries)}
                        onEnd={handleEndSeries}
                        onView={() => navigation.navigate('SeriesSummary', { seriesId: activeSeries.id })}
                    />
                )}

                {/* Match Settings */}
                <View className="mb-4 bg-gray-800 p-5 rounded-2xl border border-gray-700">
                    <Text className="text-lg font-semibold text-white mb-4">{t('common.matchSettings')}</Text>

                    <View className="flex-row justify-between items-center mb-4">
                        <Text className="text-gray-300">{t('common.oversPerInnings')}</Text>
                        <View className="flex-row items-center gap-3">
                            <TouchableOpacity
                                onPress={() => updateConfig('overs', Math.max(1, config.overs - 1))}
                                className="w-8 h-8 bg-gray-700 rounded-full items-center justify-center"
                            >
                                <Text className="text-white text-xl">-</Text>
                            </TouchableOpacity>
                            <Text className="text-white text-lg font-bold w-6 text-center">{config.overs}</Text>
                            <TouchableOpacity
                                onPress={() => updateConfig('overs', config.overs + 1)}
                                className="w-8 h-8 bg-blue-600 rounded-full items-center justify-center"
                            >
                                <Text className="text-white text-xl">+</Text>
                            </TouchableOpacity>
                        </View>
                    </View>

                    <View className="flex-row justify-between items-center">
                        <Text className="text-gray-300">{t('common.playersPerTeam')}</Text>
                        <View className="flex-row items-center gap-3">
                            <TouchableOpacity
                                onPress={() => updateConfig('playersPerTeam', Math.max(2, config.playersPerTeam - 1))}
                                className="w-8 h-8 bg-gray-700 rounded-full items-center justify-center"
                            >
                                <Text className="text-white text-xl">-</Text>
                            </TouchableOpacity>
                            <Text className="text-white text-lg font-bold w-6 text-center">{config.playersPerTeam}</Text>
                            <TouchableOpacity
                                onPress={() => updateConfig('playersPerTeam', config.playersPerTeam + 1)}
                                className="w-8 h-8 bg-blue-600 rounded-full items-center justify-center"
                            >
                                <Text className="text-white text-xl">+</Text>
                            </TouchableOpacity>
                        </View>
                    </View>

                    <View className="flex-row justify-between items-center mt-4 pt-4 border-t border-gray-700">
                        <View className="flex-row items-center gap-2">
                            <Text className="text-gray-300">{t('common.customPlayerNames')}</Text>
                            <TouchableOpacity onPress={() => Alert.alert(
                                t('common.customPlayerNames'),
                                t('common.customNamesDescription')
                            )}>
                                <Ionicons name="information-circle-outline" size={20} color="#9ca3af" />
                            </TouchableOpacity>
                        </View>
                        <Switch
                            value={config.isCustomNamesEnabled || false}
                            onValueChange={(v) => updateConfig('isCustomNamesEnabled', v)}
                            trackColor={{ false: "#374151", true: "#2563EB" }}
                            thumbColor="#fff"
                        />
                    </View>
                </View>

                {config.isCustomNamesEnabled && (
                    <View className="mb-4 bg-gray-800 p-5 rounded-2xl border border-gray-700">
                        <Text className="text-lg font-semibold text-white mb-4">{t('common.playerNames')}</Text>
                        <View className="flex-row gap-6">
                            <View className="flex-1">
                                <Text className="text-gray-400 text-sm mb-2 font-bold">{teamAName}</Text>
                                {Array.from({ length: config.playersPerTeam }).map((_, i) => (
                                    <TextInput
                                        key={`A${i}`}
                                        className="bg-gray-700 text-white p-2 rounded-lg border border-gray-600 mb-2 text-sm"
                                        placeholder={t('common.playerPlaceholder', { index: i + 1 })}
                                        placeholderTextColor="#666"
                                        value={config.teamAPlayerNames?.[i] || ''}
                                        onChangeText={(text) => {
                                            const names = [...(config.teamAPlayerNames || [])];
                                            names[i] = text;
                                            updateConfig('teamAPlayerNames', names);
                                        }}
                                    />
                                ))}
                            </View>
                            <View className="flex-1">
                                <Text className="text-gray-400 text-sm mb-2 font-bold">{teamBName}</Text>
                                {Array.from({ length: config.playersPerTeam }).map((_, i) => (
                                    <TextInput
                                        key={`B${i}`}
                                        className="bg-gray-700 text-white p-2 rounded-lg border border-gray-600 mb-2 text-sm"
                                        placeholder={t('common.playerPlaceholder', { index: i + 1 })}
                                        placeholderTextColor="#666"
                                        value={config.teamBPlayerNames?.[i] || ''}
                                        onChangeText={(text) => {
                                            const names = [...(config.teamBPlayerNames || [])];
                                            names[i] = text;
                                            updateConfig('teamBPlayerNames', names);
                                        }}
                                    />
                                ))}
                            </View>
                        </View>
                    </View>
                )}

                {/* Toss Section */}
                <View className="mb-4 bg-gray-800 p-5 rounded-2xl border border-gray-700">
                    <View className="flex-row justify-between items-center mb-4">
                        <Text className="text-lg font-semibold text-white">{t('common.toss')}</Text>
                        <TouchableOpacity
                            onPress={() => setIsCoinFlipVisible(true)}
                            className="flex-row items-center gap-1 bg-blue-600/10 px-3 py-1.5 rounded-lg border border-blue-500/20"
                        >
                            <Ionicons name="infinite-outline" size={16} color="#3B82F6" />
                            <Text className="text-blue-500 text-xs font-bold uppercase tracking-wider">{t('common.onlineToss')}</Text>
                        </TouchableOpacity>
                    </View>

                    <View className="mb-4 flex-row flex-wrap justify-between items-center gap-2">
                        <Text className="text-gray-300">{t('common.whoWonToss')}</Text>
                        <TriStateToggle
                            testID="tossWinnerSwitch"
                            leftLabel={teamAName}
                            rightLabel={teamBName}
                            value={config.tossWinner === undefined ? undefined : config.tossWinner === 'teamB'}
                            onChange={(v) => updateConfig('tossWinner', v ? 'teamB' : 'teamA')}
                        />
                    </View>

                    <View className="flex-row flex-wrap justify-between items-center gap-2">
                        <Text className="text-gray-300">
                            {config.tossWinner && `${config.tossWinner === 'teamB' ? teamBName : teamAName} `}
                            {t('common.electedTo')}
                        </Text>
                        <TriStateToggle
                            testID="tossDecisionSwitch"
                            leftLabel={t('common.bat').toUpperCase()}
                            rightLabel={t('common.bowl').toUpperCase()}
                            value={config.tossDecision === undefined ? undefined : config.tossDecision === 'bowl'}
                            onChange={(v) => updateConfig('tossDecision', v ? 'bowl' : 'bat')}
                        />
                    </View>
                </View>

                {/* Rules */}
                <CollapsibleCard title={t('common.extrasRules')}>
                    <ExtrasRulesEditor
                        values={{
                            runsForWide: config.runsForWide,
                            runsForNoBall: config.runsForNoBall,
                            reballForWide: config.reballForWide,
                            reballForNoBall: config.reballForNoBall,
                        }}
                        onChange={(patch) => {
                            (Object.keys(patch) as (keyof typeof patch)[]).forEach((key) => {
                                updateConfig(key, patch[key]);
                            });
                        }}
                    />
                </CollapsibleCard>
                <TouchableOpacity
                    className={`p-4 rounded-xl items-center mb-6 shadow-lg ${(!canStartMatch()) ? 'bg-gray-700 shadow-none' : 'bg-blue-600 shadow-blue-900/50'}`}
                    onPress={handleStartMatch}
                    disabled={!canStartMatch()}
                >
                    <Text className="text-white text-lg font-bold">{t('common.startMatch')}</Text>
                </TouchableOpacity>

            </KeyboardAwareScrollView>
        </SafeAreaView>
    );
}
