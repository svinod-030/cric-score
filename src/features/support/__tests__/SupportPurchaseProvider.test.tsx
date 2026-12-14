import React from 'react';
import { AppState, Button, Platform } from 'react-native';
import type { AppStateStatus, NativeEventSubscription } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { useIAP } from 'expo-iap';
import { SupportPurchaseProvider, useSupportPurchases } from '../SupportPurchaseProvider';

const mockUseIAP = jest.fn();

jest.mock('expo-iap', () => ({
    ErrorCode: { UserCancelled: 'user-cancelled' },
    useIAP: (callbacks: unknown) => mockUseIAP(callbacks),
}));

type UseIAPOptions = NonNullable<Parameters<typeof useIAP>[0]>;
type PurchaseSuccessHandler = NonNullable<UseIAPOptions['onPurchaseSuccess']>;
type IapPurchase = Parameters<PurchaseSuccessHandler>[0];
type PurchaseErrorHandler = NonNullable<UseIAPOptions['onPurchaseError']>;
type IapPurchaseError = Parameters<PurchaseErrorHandler>[0];

const makePurchase = (purchaseState: 'pending' | 'purchased', token = 'token-1'): IapPurchase => ({
    productId: 'support_coffee',
    purchaseState,
    purchaseToken: token,
} as IapPurchase);

function PurchaseButton() {
    const { purchaseSupportProduct } = useSupportPurchases();
    return <Button title="Buy coffee" onPress={() => purchaseSupportProduct('support_coffee')} />;
}

describe('SupportPurchaseProvider', () => {
    const finishTransaction = jest.fn();
    const getAvailablePurchases = jest.fn();
    const requestPurchase = jest.fn();
    let purchaseListeners: UseIAPOptions | undefined;
    let appStateListener: ((state: AppStateStatus) => void) | undefined;

    beforeEach(() => {
        jest.restoreAllMocks();
        jest.clearAllMocks();
        Platform.OS = 'android';
        purchaseListeners = undefined;
        appStateListener = undefined;
        finishTransaction.mockResolvedValue(undefined);
        getAvailablePurchases.mockResolvedValue(undefined);
        requestPurchase.mockResolvedValue(undefined);
        mockUseIAP.mockImplementation((callbacks: UseIAPOptions) => {
            purchaseListeners = callbacks;
            return {
                connected: true,
                products: [],
                availablePurchases: [],
                fetchProducts: jest.fn().mockResolvedValue(undefined),
                requestPurchase,
                finishTransaction,
                getAvailablePurchases,
            };
        });
    });

    test('recovers available purchases at connection and when returning to the foreground', async () => {
        jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
            appStateListener = listener as (state: AppStateStatus) => void;
            return { remove: jest.fn() } as NativeEventSubscription;
        });

        render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        await waitFor(() => expect(getAvailablePurchases).toHaveBeenCalledTimes(1));
        act(() => appStateListener?.('active'));
        await waitFor(() => expect(getAvailablePurchases).toHaveBeenCalledTimes(2));
    });

    test('finishes leftover purchased support products as consumables', async () => {
        const purchase = makePurchase('purchased');
        mockUseIAP.mockImplementation((callbacks: UseIAPOptions) => {
            purchaseListeners = callbacks;
            return {
                connected: true,
                products: [],
                availablePurchases: [purchase],
                fetchProducts: jest.fn().mockResolvedValue(undefined),
                requestPurchase,
                finishTransaction,
                getAvailablePurchases,
            };
        });

        const { queryByText } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        await waitFor(() => {
            expect(finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: true });
        });
        expect(queryByText('Thank you!')).toBeNull();
    });

    test('thanks the user if recovery finishes a purchase before its success callback', async () => {
        const purchase = makePurchase('purchased');
        let availablePurchases: IapPurchase[] = [];
        mockUseIAP.mockImplementation((callbacks: UseIAPOptions) => {
            purchaseListeners = callbacks;
            return {
                connected: true,
                products: [],
                availablePurchases,
                fetchProducts: jest.fn().mockResolvedValue(undefined),
                requestPurchase,
                finishTransaction,
                getAvailablePurchases,
            };
        });

        const { getByText, getAllByText, rerender } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );
        fireEvent.press(getByText(/buy coffee/i));
        availablePurchases = [purchase];
        rerender(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        await waitFor(() => {
            expect(finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: true });
            expect(getByText('Thank you!')).toBeTruthy();
            expect(getByText('Your support means a lot.')).toBeTruthy();
        });
        await act(async () => {
            await purchaseListeners?.onPurchaseSuccess?.(purchase);
        });

        expect(getAllByText('Thank you!')).toHaveLength(1);
    });

    test('finishes a successful purchase and thanks the user once', async () => {
        const purchase = makePurchase('purchased');
        const { getByText } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        await act(async () => {
            await purchaseListeners?.onPurchaseSuccess?.(purchase);
        });

        expect(finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: true });
        expect(getByText('Thank you!')).toBeTruthy();
        expect(getByText('Your support means a lot.')).toBeTruthy();
    });

    test('dismisses the feedback popup when OK is pressed', async () => {
        const purchase = makePurchase('purchased');
        const { getByText, getByTestId, queryByText } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        await act(async () => {
            await purchaseListeners?.onPurchaseSuccess?.(purchase);
        });

        expect(getByText('Thank you!')).toBeTruthy();
        fireEvent.press(getByTestId('support-feedback-ok'));

        expect(queryByText('Thank you!')).toBeNull();
    });

    test('does not finish a pending purchase', async () => {
        const { getByText } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        await act(async () => {
            await purchaseListeners?.onPurchaseSuccess?.(makePurchase('pending'));
        });

        expect(finishTransaction).not.toHaveBeenCalled();
        expect(getByText('Payment pending')).toBeTruthy();
        expect(getByText('Google Play is still processing your payment.')).toBeTruthy();
    });

    test('does not show an error popup when the purchase is cancelled', async () => {
        requestPurchase.mockImplementationOnce(async () => {
            purchaseListeners?.onPurchaseError?.({ code: 'user-cancelled' } as unknown as IapPurchaseError);
            throw new Error('purchase-cancelled');
        });
        const { getByText, queryByText } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        fireEvent.press(getByText(/buy coffee/i));

        await waitFor(() => expect(requestPurchase).toHaveBeenCalledTimes(1));
        expect(queryByText('Error')).toBeNull();
    });

    test('shows one error popup when a purchase fails and the request rejects', async () => {
        requestPurchase.mockImplementationOnce(async () => {
            purchaseListeners?.onPurchaseError?.({ code: 'store-error' } as unknown as IapPurchaseError);
            throw new Error('store-error');
        });
        const { getByText } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        fireEvent.press(getByText(/buy coffee/i));

        await waitFor(() => expect(getByText('Error')).toBeTruthy());
        expect(getByText('The purchase could not be completed. Please try again.')).toBeTruthy();
    });

    test('shows one error popup when completing a successful purchase fails', async () => {
        finishTransaction.mockRejectedValueOnce(new Error('finish-failed'));
        const { getByText } = render(
            <SupportPurchaseProvider>
                <PurchaseButton />
            </SupportPurchaseProvider>
        );

        await act(async () => {
            await purchaseListeners?.onPurchaseSuccess?.(makePurchase('purchased'));
        });

        expect(getByText('Error')).toBeTruthy();
        expect(getByText('The purchase could not be completed. Please try again.')).toBeTruthy();
    });
});
