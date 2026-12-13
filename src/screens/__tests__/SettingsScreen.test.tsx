import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert, Linking, Platform } from 'react-native';
import SettingsScreen from '../SettingsScreen';
import { useAuthStore } from '../../store/useAuthStore';
import { backupToDrive } from '../../utils/backupService';

const mockUseSupportPurchases = jest.fn();

// Mock dependencies
jest.mock('../../store/useAuthStore');
jest.mock('../../utils/backupService');
jest.mock('../../features/support/SupportPurchaseProvider', () => ({
    useSupportPurchases: () => mockUseSupportPurchases(),
}));
jest.mock('@react-navigation/native', () => ({
    useNavigation: () => ({
        navigate: jest.fn(),
        setParams: jest.fn(),
    }),
}));

// Mock Alert
jest.spyOn(Alert, 'alert');

// Mock Linking
jest.spyOn(Linking, 'openURL').mockImplementation(() => Promise.resolve(true));

describe('SettingsScreen', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.useFakeTimers();

        // Default auth state
        (useAuthStore as unknown as jest.Mock).mockReturnValue({
            isAuthenticated: false,
        });
        mockUseSupportPurchases.mockReturnValue({
            connected: true,
            products: [],
            fetchProducts: jest.fn().mockResolvedValue(undefined),
            purchaseSupportProduct: jest.fn().mockResolvedValue(undefined),
        });
    });

    afterEach(() => {
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
    });

    test('renders without crashing', () => {
        const { getByText } = render(<SettingsScreen />);

        expect(getByText('Settings')).toBeTruthy();
    });

    test('displays all setting sections', () => {
        const { getByText } = render(<SettingsScreen />);

        expect(getByText(/general/i)).toBeTruthy();
        expect(getByText(/about/i)).toBeTruthy();
    });

    test('displays all setting items', () => {
        const { getByText } = render(<SettingsScreen />);

        expect(getByText('Rate App')).toBeTruthy();
        expect(getByText('Backup')).toBeTruthy();
        expect(getByText('Open Source Licenses')).toBeTruthy();
        expect(getByText('Contact Us')).toBeTruthy();
    });

    describe('Support developer functionality', () => {
        test('shows a single Support the Developer option on Android that opens a popup with the three choices', () => {
            Platform.OS = 'android';
            const { getByText, queryByText } = render(<SettingsScreen />);

            expect(getByText('Support the Developer')).toBeTruthy();
            expect(queryByText('Buy me a coffee')).toBeNull();

            fireEvent.press(getByText('Support the Developer'));

            expect(getByText('Buy me a coffee')).toBeTruthy();
            expect(getByText('Buy me breakfast')).toBeTruthy();
            expect(getByText('Buy me lunch')).toBeTruthy();
        });

        test('closes the popup when the close button is pressed', () => {
            Platform.OS = 'android';
            const { getByText, queryByText, getByTestId } = render(<SettingsScreen />);

            fireEvent.press(getByText('Support the Developer'));
            expect(getByText('Buy me a coffee')).toBeTruthy();

            fireEvent.press(getByTestId('close-support-modal'));

            expect(queryByText('Buy me a coffee')).toBeNull();
        });

        test('loads products and starts the selected consumable purchase', async () => {
            Platform.OS = 'android';
            const fetchProducts = jest.fn().mockResolvedValue(undefined);
            const requestPurchase = jest.fn().mockResolvedValue(undefined);
            mockUseSupportPurchases.mockReturnValue({
                connected: true,
                products: [{ id: 'support_coffee', displayPrice: '₹99' }],
                fetchProducts,
                purchaseSupportProduct: requestPurchase,
            });

            const { getByText } = render(<SettingsScreen />);

            await waitFor(() => {
                expect(fetchProducts).toHaveBeenCalledWith({
                    skus: ['support_coffee', 'support_breakfast', 'support_lunch'],
                    type: 'in-app',
                });
            });
            fireEvent.press(getByText('Support the Developer'));
            fireEvent.press(getByText('Buy me a coffee'));

            await waitFor(() => {
                expect(requestPurchase).toHaveBeenCalledWith('support_coffee');
            });
        });

        test('auto-opens the popup when navigated here with openSupportModal', () => {
            Platform.OS = 'android';
            const { getByText } = render(
                <SettingsScreen route={{ params: { openSupportModal: true } }} />
            );

            expect(getByText('Buy me a coffee')).toBeTruthy();
        });

        test('does not show Google Play support options on iOS', () => {
            Platform.OS = 'ios';
            const { queryByText } = render(<SettingsScreen />);

            expect(queryByText('Support the Developer')).toBeNull();
        });
    });

    test('displays app version', () => {
        const { getByText } = render(<SettingsScreen />);

        expect(getByText('Cric Score')).toBeTruthy();
        expect(getByText(/Version/)).toBeTruthy();
    });

    describe('Rate App functionality', () => {
        test('opens Android store URL on Android', () => {
            Platform.OS = 'android';
            const { getByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Rate App'));

            expect(Linking.openURL).toHaveBeenCalledWith(
                expect.stringContaining('https://play.google.com/store/apps/details?id=com.vinodsigadana.cricscore')
            );
        });

        test('opens iOS store URL on iOS', () => {
            Platform.OS = 'ios';
            const { getByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Rate App'));

            expect(Linking.openURL).toHaveBeenCalledWith(
                expect.stringContaining('itms-apps://')
            );
        });
    });

    describe('Backup functionality', () => {
        test('shows alert when not authenticated', () => {
            (useAuthStore as unknown as jest.Mock).mockReturnValue({
                isAuthenticated: false,
            });

            const { getByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Backup'));

            expect(Alert.alert).toHaveBeenCalledWith(
                'Sign In Required',
                expect.stringContaining('Please sign in with Google')
            );
        });

        test('performs backup when authenticated and successful', async () => {
            (useAuthStore as unknown as jest.Mock).mockReturnValue({
                isAuthenticated: true,
            });
            (backupToDrive as jest.Mock).mockResolvedValue(true);

            const { getByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Backup'));

            await waitFor(() => {
                expect(backupToDrive).toHaveBeenCalled();
            });

            await waitFor(() => {
                expect(Alert.alert).toHaveBeenCalledWith(
                    'Backup Success',
                    expect.stringContaining('successfully backed up')
                );
            });
        });

        test('shows error alert when backup fails', async () => {
            (useAuthStore as unknown as jest.Mock).mockReturnValue({
                isAuthenticated: true,
            });
            (backupToDrive as jest.Mock).mockResolvedValue(false);

            const { getByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Backup'));

            await waitFor(() => {
                expect(backupToDrive).toHaveBeenCalled();
            });

            await waitFor(() => {
                expect(Alert.alert).toHaveBeenCalledWith(
                    'Backup Failed',
                    expect.stringContaining('error backing up')
                );
            });
        });

        test('shows backing up state during backup', async () => {
            (useAuthStore as unknown as jest.Mock).mockReturnValue({
                isAuthenticated: true,
            });
            (backupToDrive as jest.Mock).mockImplementation(() =>
                new Promise(resolve => setTimeout(() => resolve(true), 100))
            );

            const { getByText, queryByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Backup'));

            // Should show "Backing up..." during the process
            await waitFor(() => {
                expect(queryByText('Backing up...')).toBeTruthy();
            });
        });
    });

    describe('Contact Us functionality', () => {
        test('opens email client with support email', () => {
            const { getByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Contact Us'));

            expect(Linking.openURL).toHaveBeenCalledWith(
                expect.stringContaining('mailto:')
            );
            expect(Linking.openURL).toHaveBeenCalledWith(
                expect.stringContaining('CricScore Support')
            );
        });
    });

    describe('Licenses navigation', () => {
        test('opens the Instagram page', () => {
            const { getByText } = render(<SettingsScreen />);

            expect(getByText('@vin.siga.labs')).toBeTruthy();
            fireEvent.press(getByText('Follow us on Instagram'));

            expect(Linking.openURL).toHaveBeenCalledWith('https://www.instagram.com/vin.siga.labs');
        });

        test('navigates to Licenses screen', () => {
            const mockNavigate = jest.fn();
            jest.spyOn(require('@react-navigation/native'), 'useNavigation').mockReturnValue({
                navigate: mockNavigate,
            });

            const { getByText } = render(<SettingsScreen />);

            fireEvent.press(getByText('Open Source Licenses'));

            expect(mockNavigate).toHaveBeenCalledWith('Licenses');
        });
    });
});
