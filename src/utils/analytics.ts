import { getAnalytics, logEvent as firebaseLogEvent, setAnalyticsCollectionEnabled } from '@react-native-firebase/analytics';

// Debug (dev) builds don't send analytics by default, since that data isn't real usage.
// Set EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG=true (e.g. in .env) to opt in while testing.
const DEBUG_OVERRIDE_ENABLED = process.env.EXPO_PUBLIC_ENABLE_ANALYTICS_DEBUG === 'true';

export const isAnalyticsEnabled = (): boolean => !__DEV__ || DEBUG_OVERRIDE_ENABLED;

// Every call below is wrapped so an analytics failure can never break the feature it measures.
export const initAnalytics = async (): Promise<void> => {
    try {
        await setAnalyticsCollectionEnabled(getAnalytics(), isAnalyticsEnabled());
    } catch (error) {
        console.warn('[analytics] failed to set collection state', error);
    }
};

export const logScreenView = async (screenName: string, screenClass: string = screenName): Promise<void> => {
    try {
        await firebaseLogEvent(getAnalytics(), 'screen_view', { screen_name: screenName, screen_class: screenClass });
    } catch (error) {
        console.warn('[analytics] failed to log screen view', screenName, error);
    }
};

export const oversBucket = (overs: number): 'short' | 'medium' | 'long' => {
    if (overs < 6) return 'short';
    if (overs <= 20) return 'medium';
    return 'long';
};

type AnalyticsParams = Record<string, string | number | boolean>;

export const logEvent = async (name: string, params?: AnalyticsParams): Promise<void> => {
    try {
        await firebaseLogEvent(getAnalytics(), name, params);
    } catch (error) {
        console.warn('[analytics] failed to log event', name, error);
    }
};
