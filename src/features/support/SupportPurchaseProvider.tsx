import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
} from 'react';
import { Alert, AppState, Platform } from 'react-native';
import { ErrorCode, useIAP } from 'expo-iap';
import { useTranslation } from 'react-i18next';
import { SUPPORT_OPTIONS } from './supportProducts';

type IAPState = ReturnType<typeof useIAP>;
type SupportPurchase = NonNullable<IAPState['availablePurchases']>[number];

type SupportPurchaseContextValue = {
    connected: IAPState['connected'];
    products: IAPState['products'];
    fetchProducts: IAPState['fetchProducts'];
    purchaseSupportProduct: (productId: string) => Promise<void>;
};

const SupportPurchaseContext = createContext<SupportPurchaseContextValue | undefined>(undefined);
const SUPPORT_PRODUCT_IDS: string[] = SUPPORT_OPTIONS.map(({ productId }) => productId);

export function SupportPurchaseProvider({ children }: { children: React.ReactNode }) {
    const { t } = useTranslation();
    const finishTransactionRef = useRef<IAPState['finishTransaction'] | undefined>(undefined);
    const finishingPurchaseTokens = useRef(new Set<string>());
    const finishedPurchaseTokens = useRef(new Set<string>());
    const requestedProductIds = useRef(new Set<string>());

    const finishSupportPurchase = useCallback(async (purchase: SupportPurchase, notifyUser: boolean) => {
        const purchaseToken = purchase.purchaseToken;
        if (!purchaseToken) {
            console.error('Unable to complete support purchase without a Google Play purchase token');
            if (notifyUser) {
                Alert.alert(t('common.error'), t('common.supportPurchaseFailed'));
            }
            return;
        }

        if (finishingPurchaseTokens.current.has(purchaseToken) || finishedPurchaseTokens.current.has(purchaseToken)) {
            return;
        }

        const finishTransaction = finishTransactionRef.current;
        if (!finishTransaction) {
            console.error('Google Play purchase listener is not ready to finish the transaction');
            return;
        }

        finishingPurchaseTokens.current.add(purchaseToken);
        try {
            await finishTransaction({ purchase, isConsumable: true });
            finishedPurchaseTokens.current.add(purchaseToken);
            requestedProductIds.current.delete(purchase.productId);
            if (notifyUser) {
                Alert.alert(t('common.supportThankYouTitle'), t('common.supportThankYou'));
            }
        } catch (error) {
            console.error('Failed to finish Google Play support purchase', error);
            if (notifyUser) {
                Alert.alert(t('common.error'), t('common.supportPurchaseFailed'));
            }
        } finally {
            finishingPurchaseTokens.current.delete(purchaseToken);
        }
    }, [t]);

    const {
        connected,
        products,
        fetchProducts,
        requestPurchase,
        finishTransaction,
        getAvailablePurchases,
        availablePurchases,
    } = useIAP({
        onPurchaseSuccess: async (purchase) => {
            if (purchase.purchaseState === 'pending') {
                Alert.alert(t('common.supportPurchasePendingTitle'), t('common.supportPurchasePending'));
                return;
            }

            if (purchase.purchaseState === 'purchased' && SUPPORT_PRODUCT_IDS.includes(purchase.productId)) {
                await finishSupportPurchase(
                    purchase,
                    requestedProductIds.current.has(purchase.productId)
                );
            }
        },
        onPurchaseError: (error) => {
            requestedProductIds.current.clear();
            if (error.code === ErrorCode.UserCancelled) {
                return;
            }

            console.error('Google Play support purchase failed', error);
            Alert.alert(t('common.error'), t('common.supportPurchaseFailed'));
        },
    });

    finishTransactionRef.current = finishTransaction;

    const recoverAvailablePurchases = useCallback(() => {
        getAvailablePurchases().catch((error) => {
            console.error('Failed to recover Google Play purchases', error);
        });
    }, [getAvailablePurchases]);

    useEffect(() => {
        if (!connected || Platform.OS !== 'android') {
            return;
        }

        recoverAvailablePurchases();
        const subscription = AppState.addEventListener('change', (nextState) => {
            if (nextState === 'active') {
                recoverAvailablePurchases();
            }
        });

        return () => subscription.remove();
    }, [connected, recoverAvailablePurchases]);

    useEffect(() => {
        if (Platform.OS !== 'android') {
            return;
        }

        availablePurchases
            .filter((purchase) =>
                purchase.purchaseState === 'purchased'
                && SUPPORT_PRODUCT_IDS.includes(purchase.productId)
            )
            .forEach((purchase) => {
                void finishSupportPurchase(
                    purchase,
                    requestedProductIds.current.has(purchase.productId)
                );
            });
    }, [availablePurchases, finishSupportPurchase]);

    const purchaseSupportProduct = useCallback(async (productId: string) => {
        requestedProductIds.current.add(productId);
        try {
            await requestPurchase({
                request: { google: { skus: [productId] } },
                type: 'in-app',
            });
        } catch (error) {
            requestedProductIds.current.delete(productId);
            console.error('Failed to start Google Play support purchase', error);
        }
    }, [requestPurchase]);

    const value = useMemo(() => ({
        connected,
        products,
        fetchProducts,
        purchaseSupportProduct,
    }), [connected, products, fetchProducts, purchaseSupportProduct]);

    return (
        <SupportPurchaseContext.Provider value={value}>
            {children}
        </SupportPurchaseContext.Provider>
    );
}

export function useSupportPurchases() {
    const context = useContext(SupportPurchaseContext);
    if (!context) {
        throw new Error('useSupportPurchases must be used within a SupportPurchaseProvider');
    }
    return context;
}
