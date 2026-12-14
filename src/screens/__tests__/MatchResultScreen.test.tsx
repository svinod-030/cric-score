import React from 'react';
import { render, fireEvent, act, within, waitFor } from '@testing-library/react-native';
import { Alert, Modal, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MatchResultScreen from '../MatchResultScreen';
import { useMatchStore } from '../../store/useMatchStore';
import { useSeriesStore } from '../../features/series/useSeriesStore';
import { MatchState } from '../../types/match';

jest.mock('react-native-view-shot', () => {
    const React = require('react');
    return { __esModule: true, default: React.forwardRef(({ children }: any, _ref: any) => children) };
});
jest.mock('../../components/Confetti', () => ({ Confetti: () => null }));
jest.mock('../../components/ScorecardSection', () => ({ ScorecardSection: () => null }));
jest.mock('../../components/OverSummarySection', () => ({ OverSummarySection: () => null }));

jest.spyOn(Alert, 'alert');

const completedMatch = (seriesId?: string): MatchState => ({
    ...useMatchStore.getState().state,
    teamA: 'LIONS',
    teamB: 'TIGERS',
    seriesId,
    isPlaying: false,
    matchResult: { winner: 'LIONS', reason: 'Won by 10 runs', resultType: 'runs', margin: 10 },
    completedAt: '2026-04-01T10:00:00.000Z',
});

describe('MatchResultScreen with series', () => {
    const navigation = { navigate: jest.fn(), popTo: jest.fn(), goBack: jest.fn(), reset: jest.fn(), replace: jest.fn() };

    beforeEach(() => {
        jest.clearAllMocks();
        Platform.OS = 'ios';
        (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
        (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
        act(() => {
            useMatchStore.getState().resetMatch();
            useMatchStore.setState({ history: [] });
            useSeriesStore.setState({ series: [], activeSeriesId: undefined });
        });
    });

    const setupSeries = (endedAt?: string) => {
        const match = completedMatch('S1');
        act(() => {
            useMatchStore.setState({ history: [match], state: match });
            useSeriesStore.setState({
                series: [{ id: 'S1', teamA: 'LIONS', teamB: 'TIGERS', createdAt: match.completedAt!, endedAt }],
                activeSeriesId: endedAt ? undefined : 'S1',
            });
        });
        return match;
    };

    test('shows the team banner with both teams, their logos and the scores', () => {
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));

        const { getByTestId, getAllByTestId, getAllByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);

        expect(getByTestId('match-banner')).toBeTruthy();
        expect(getAllByTestId('team-logo')).toHaveLength(2);
        expect(getAllByText('LIONS').length).toBeGreaterThan(0);
        expect(getAllByText('TIGERS').length).toBeGreaterThan(0);
    });

    test('the result text sits inside the banner so the ground picture covers it', () => {
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));

        const { getByTestId, queryByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);
        const banner = within(getByTestId('match-banner'));

        expect(banner.getByText('LIONS Wins!')).toBeTruthy();
        expect(banner.getByText('Won by 10 runs')).toBeTruthy();
        // The result speaks for itself: no separate "Match Result" caption
        expect(queryByText('Match Result')).toBeNull();
    });

    test('a series match shows the series score and has no Delete Match button', () => {
        setupSeries();

        const { getByText, queryByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);

        expect(getByText('1 - 0')).toBeTruthy();
        expect(getByText('View Series')).toBeTruthy();
        expect(queryByText('Delete Match')).toBeNull();
    });

    test('also hides Delete Match when a series match is opened from history', () => {
        const match = setupSeries();

        const { queryByText } = render(
            <MatchResultScreen navigation={navigation} route={{ params: { matchData: match } }} />
        );

        expect(queryByText('Delete Match')).toBeNull();
    });

    test('offers Next Match in Series while the series is active', () => {
        setupSeries();

        const { getByText, queryByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);

        expect(getByText('Next Match in Series')).toBeTruthy();
        expect(queryByText('Start New Match')).toBeNull();

        fireEvent.press(getByText('Next Match in Series'));
        expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'HomeTabs' }] });
    });

    test('offers Start New Match once the series has ended, and no End Series', () => {
        setupSeries('2026-04-02T10:00:00.000Z');

        const { getByText, queryByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);

        expect(getByText('Start New Match')).toBeTruthy();
        expect(queryByText('End Series')).toBeNull();
    });

    test('View Series opens the series summary', () => {
        setupSeries();

        const { getByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);

        fireEvent.press(getByText('View Series'));

        expect(navigation.navigate).toHaveBeenCalledWith('SeriesSummary', { seriesId: 'S1' });
    });

    test('an individual match still shows Delete Match and no series card', () => {
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));

        const { getByText, queryByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);

        expect(getByText('Delete Match')).toBeTruthy();
        expect(queryByText('View Series')).toBeNull();
        expect(getByText('Start New Match')).toBeTruthy();
    });

    test('prompts to support the developer after a new Android match completes', async () => {
        Platform.OS = 'android';
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));

        const { getByText } = render(<MatchResultScreen navigation={navigation} route={{ params: {} }} />);

        await waitFor(() => expect(getByText('Support now')).toBeTruthy());
        expect(getByText('Not now')).toBeTruthy();
        expect(getByText('Never')).toBeTruthy();
    });

    test('Not now snoozes the prompt for 7 days without saving a permanent choice', async () => {
        Platform.OS = 'android';
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));
        const { getByText, queryByText } = render(
            <MatchResultScreen navigation={navigation} route={{ params: {} }} />
        );

        await waitFor(() => expect(getByText('Not now')).toBeTruthy());
        const beforePress = Date.now();
        fireEvent.press(getByText('Not now'));

        await waitFor(() => {
            expect(AsyncStorage.setItem).toHaveBeenCalledWith(
                'supportDeveloperPromptSnoozedUntil',
                expect.any(String)
            );
        });
        const [, snoozedUntil] = (AsyncStorage.setItem as jest.Mock).mock.calls.find(
            ([key]) => key === 'supportDeveloperPromptSnoozedUntil'
        );
        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
        expect(Number(snoozedUntil)).toBeGreaterThanOrEqual(beforePress + sevenDaysMs - 1000);
        expect(Number(snoozedUntil)).toBeLessThanOrEqual(Date.now() + sevenDaysMs + 1000);

        expect(queryByText('Support now')).toBeNull();
        expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(
            'supportDeveloperPromptNever',
            expect.anything()
        );
    });

    test('dismissing via the Android back button also snoozes the prompt for 7 days', async () => {
        Platform.OS = 'android';
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));
        const { getByText, UNSAFE_getByType } = render(
            <MatchResultScreen navigation={navigation} route={{ params: {} }} />
        );

        await waitFor(() => expect(getByText('Support now')).toBeTruthy());
        await act(async () => {
            UNSAFE_getByType(Modal).props.onRequestClose();
        });

        await waitFor(() => {
            expect(AsyncStorage.setItem).toHaveBeenCalledWith(
                'supportDeveloperPromptSnoozedUntil',
                expect.any(String)
            );
        });
    });

    test('does not prompt again while snoozed after Not now', async () => {
        Platform.OS = 'android';
        (AsyncStorage.getItem as jest.Mock).mockImplementation((key: string) =>
            Promise.resolve(key === 'supportDeveloperPromptSnoozedUntil' ? String(Date.now() + 100000) : null)
        );
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));

        const { queryByText } = render(
            <MatchResultScreen navigation={navigation} route={{ params: {} }} />
        );

        await waitFor(() => {
            expect(AsyncStorage.getItem).toHaveBeenCalledWith('supportDeveloperPromptSnoozedUntil');
        });
        expect(queryByText('Support now')).toBeNull();
    });

    test('prompts again once the 7-day snooze has elapsed', async () => {
        Platform.OS = 'android';
        (AsyncStorage.getItem as jest.Mock).mockImplementation((key: string) =>
            Promise.resolve(key === 'supportDeveloperPromptSnoozedUntil' ? String(Date.now() - 1000) : null)
        );
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));

        const { getByText } = render(
            <MatchResultScreen navigation={navigation} route={{ params: {} }} />
        );

        await waitFor(() => expect(getByText('Support now')).toBeTruthy());
    });

    test('does not prompt again when the developer support preference is set to never', async () => {
        Platform.OS = 'android';
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));
        const { getByText, queryByText, unmount } = render(
            <MatchResultScreen navigation={navigation} route={{ params: {} }} />
        );

        await waitFor(() => expect(getByText('Never')).toBeTruthy());
        fireEvent.press(getByText('Never'));

        await waitFor(() => {
            expect(AsyncStorage.setItem).toHaveBeenCalledWith('supportDeveloperPromptNever', 'true');
            expect(queryByText('Support now')).toBeNull();
        });

        unmount();
        (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');
        const { queryByText: queryPromptAfterReload } = render(
            <MatchResultScreen navigation={navigation} route={{ params: {} }} />
        );

        await waitFor(() => {
            expect(AsyncStorage.getItem).toHaveBeenCalledWith('supportDeveloperPromptNever');
            expect(queryPromptAfterReload('Support now')).toBeNull();
        });
    });

    test('does not show the support prompt when viewing a completed match from history', () => {
        Platform.OS = 'android';
        const match = completedMatch();

        const { queryByText } = render(
            <MatchResultScreen navigation={navigation} route={{ params: { matchData: match } }} />
        );

        expect(queryByText('Support now')).toBeNull();
        expect(AsyncStorage.getItem).not.toHaveBeenCalled();
    });

    test('opens Settings when support is selected', async () => {
        Platform.OS = 'android';
        const match = completedMatch();
        act(() => useMatchStore.setState({ history: [match], state: match }));
        const { getByText } = render(
            <MatchResultScreen navigation={navigation} route={{ params: {} }} />
        );

        await waitFor(() => expect(getByText('Support now')).toBeTruthy());
        fireEvent.press(getByText('Support now'));

        expect(navigation.popTo).toHaveBeenCalledWith('HomeTabs', { screen: 'Settings', params: { openSupportModal: true } });
    });
});
