const originalDev = (global as any).__DEV__;
const originalDebugOverride = process.env.EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG;

// Re-requires the wrapper (and its mocked native module) fresh, so module-scope
// constants like the debug override pick up the __DEV__/env values set for this test.
const loadAnalytics = () => {
    jest.resetModules();
    const analyticsMock = require('@react-native-firebase/analytics');
    const wrapper = require('../analytics');
    return { analyticsMock, wrapper };
};

describe('oversBucket', () => {
    const { oversBucket } = require('../analytics');

    it('buckets under 6 overs as short', () => {
        expect(oversBucket(5)).toBe('short');
    });

    it('buckets 6 to 20 overs as medium', () => {
        expect(oversBucket(6)).toBe('medium');
        expect(oversBucket(20)).toBe('medium');
    });

    it('buckets over 20 overs as long', () => {
        expect(oversBucket(21)).toBe('long');
    });
});

describe('analytics wrapper', () => {
    afterEach(() => {
        (global as any).__DEV__ = originalDev;
        process.env.EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG = originalDebugOverride;
    });

    describe('isAnalyticsEnabled (debug switch)', () => {
        it('is disabled in a dev build with no debug override', () => {
            (global as any).__DEV__ = true;
            delete process.env.EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG;
            const { wrapper } = loadAnalytics();

            expect(wrapper.isAnalyticsEnabled()).toBe(false);
        });

        it('is enabled in a dev build once the debug override is set', () => {
            (global as any).__DEV__ = true;
            process.env.EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG = 'true';
            const { wrapper } = loadAnalytics();

            expect(wrapper.isAnalyticsEnabled()).toBe(true);
        });

        it('is enabled outside of a dev build regardless of the override', () => {
            (global as any).__DEV__ = false;
            delete process.env.EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG;
            const { wrapper } = loadAnalytics();

            expect(wrapper.isAnalyticsEnabled()).toBe(true);
        });
    });

    describe('initAnalytics', () => {
        it('applies the debug switch to native analytics collection', async () => {
            (global as any).__DEV__ = true;
            process.env.EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG = 'true';
            const { analyticsMock, wrapper } = loadAnalytics();

            await wrapper.initAnalytics();

            expect(analyticsMock.setAnalyticsCollectionEnabled).toHaveBeenCalledWith(expect.anything(), true);
        });

        it('does not throw when the native call rejects', async () => {
            const { analyticsMock, wrapper } = loadAnalytics();
            analyticsMock.setAnalyticsCollectionEnabled.mockRejectedValueOnce(new Error('native failure'));

            await expect(wrapper.initAnalytics()).resolves.toBeUndefined();
        });
    });

    describe('logEvent (failure swallowing)', () => {
        it('forwards the event name and params to the native module', async () => {
            const { analyticsMock, wrapper } = loadAnalytics();

            await wrapper.logEvent('match_start', { match_type: 'individual' });

            expect(analyticsMock.logEvent).toHaveBeenCalledWith(
                expect.anything(),
                'match_start',
                { match_type: 'individual' }
            );
        });

        it('does not throw when the native call rejects', async () => {
            const { analyticsMock, wrapper } = loadAnalytics();
            analyticsMock.logEvent.mockRejectedValueOnce(new Error('native failure'));

            await expect(wrapper.logEvent('match_start')).resolves.toBeUndefined();
        });

        it('does not throw when the native call throws synchronously', async () => {
            const { analyticsMock, wrapper } = loadAnalytics();
            analyticsMock.logEvent.mockImplementationOnce(() => {
                throw new Error('native failure');
            });

            await expect(wrapper.logEvent('match_start')).resolves.toBeUndefined();
        });
    });

    describe('logScreenView (failure swallowing)', () => {
        it('forwards the screen name as a screen_view event', async () => {
            const { analyticsMock, wrapper } = loadAnalytics();

            await wrapper.logScreenView('MatchSetup');

            expect(analyticsMock.logEvent).toHaveBeenCalledWith(
                expect.anything(),
                'screen_view',
                { screen_name: 'MatchSetup', screen_class: 'MatchSetup' }
            );
        });

        it('does not throw when the native call rejects', async () => {
            const { analyticsMock, wrapper } = loadAnalytics();
            analyticsMock.logEvent.mockRejectedValueOnce(new Error('native failure'));

            await expect(wrapper.logScreenView('MatchSetup')).resolves.toBeUndefined();
        });
    });
});
