import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { AppState, Modal, Platform, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ErrorCode, useIAP } from 'expo-iap';
import { useTranslation } from 'react-i18next';
import { SUPPORT_OPTIONS } from './supportProducts';
import { logEvent } from '../../utils/analytics';

type SupportFeedbackVariant = 'success' | 'pending' | 'error';
type SupportFeedback = { variant: SupportFeedbackVariant; title: string; message: string };

const FEEDBACK_STYLES: Record<SupportFeedbackVariant, { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
    success: { icon: 'heart', color: '#10B981' },
    pending: { icon: 'time', color: '#F59E0B' },
    error: { icon: 'alert-circle', color: '#EF4444' },
};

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
    const [feedback, setFeedback] = useState<SupportFeedback | null>(null);

    const showFeedback = useCallback((variant: SupportFeedbackVariant, title: string, message: string) => {
        setFeedback({ variant, title, message });
    }, []);

    const finishSupportPurchase = useCallback(async (purchase: SupportPurchase, notifyUser: boolean) => {
        const purchaseToken = purchase.purchaseToken;
        if (!purchaseToken) {
            console.error('Unable to complete support purchase without a Google Play purchase token');
            if (notifyUser) {
                showFeedback('error', t('common.error'), t('common.supportPurchaseFailed'));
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
            logEvent('support_purchase', { product_id: purchase.productId });
            if (notifyUser) {
                showFeedback('success', t('common.supportThankYouTitle'), t('common.supportThankYou'));
            }
        } catch (error) {
            console.error('Failed to finish Google Play support purchase', error);
            logEvent('app_error', { feature: 'purchase', error_code: 'finish_transaction_failed' });
            if (notifyUser) {
                showFeedback('error', t('common.error'), t('common.supportPurchaseFailed'));
            }
        } finally {
            finishingPurchaseTokens.current.delete(purchaseToken);
        }
    }, [t, showFeedback]);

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
                showFeedback('pending', t('common.supportPurchasePendingTitle'), t('common.supportPurchasePending'));
                return;
            }

            if (purchase.purchaseState === 'purchased' && SUPPORT_PRODUCT_IDS.includes(purchase.productId)) {
                await finishSupportPurchase(purchase, true);
            }
        },
        onPurchaseError: (error) => {
            requestedProductIds.current.clear();
            if (error.code === ErrorCode.UserCancelled) {
                return;
            }

            console.error('Google Play support purchase failed', error);
            showFeedback('error', t('common.error'), t('common.supportPurchaseFailed'));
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
            <Modal
                visible={!!feedback}
                transparent
                animationType="fade"
                onRequestClose={() => setFeedback(null)}
            >
                <View className="flex-1 bg-black/70 justify-center items-center p-6">
                    <View className="w-full max-w-md bg-gray-800 rounded-2xl border border-gray-700 p-6 items-center">
                        {feedback && (
                            <>
                                <View
                                    className="w-14 h-14 rounded-full items-center justify-center mb-4"
                                    style={{ backgroundColor: `${FEEDBACK_STYLES[feedback.variant].color}20` }}
                                >
                                    <Ionicons
                                        name={FEEDBACK_STYLES[feedback.variant].icon}
                                        size={28}
                                        color={FEEDBACK_STYLES[feedback.variant].color}
                                    />
                                </View>
                                <Text className="text-white text-xl font-bold text-center">{feedback.title}</Text>
                                <Text className="text-gray-400 text-sm text-center mt-2 mb-6">{feedback.message}</Text>
                                <TouchableOpacity
                                    testID="support-feedback-ok"
                                    accessibilityRole="button"
                                    onPress={() => setFeedback(null)}
                                    className="w-full rounded-xl py-3 items-center"
                                    style={{ backgroundColor: FEEDBACK_STYLES[feedback.variant].color }}
                                >
                                    <Text className="text-white font-semibold text-base">{t('common.ok')}</Text>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                </View>
            </Modal>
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
