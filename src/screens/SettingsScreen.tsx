import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Linking, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { ErrorCode, useIAP } from 'expo-iap';
import { APP_CONFIG } from '../utils/constants';
import { useAuthStore } from '../store/useAuthStore';
import { backupToDrive } from '../utils/backupService';
import { useTranslation } from 'react-i18next';

type SettingItemProps = {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle?: string;
    onPress: () => void;
    color?: string;
    disabled?: boolean;
};

const SettingItem = ({ icon, title, subtitle, onPress, color = '#3B82F6', disabled = false }: SettingItemProps) => (
    <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        accessibilityState={{ disabled }}
        className={`flex-row items-center bg-gray-800 p-4 rounded-xl mb-3 border border-gray-700 ${disabled ? 'opacity-50' : 'active:bg-gray-700'}`}
    >
        <View className={`w-10 h-10 rounded-full items-center justify-center mr-4`} style={{ backgroundColor: `${color}20` }}>
            <Ionicons name={icon} size={20} color={color} />
        </View>
        <View className="flex-1">
            <Text className="text-white font-semibold text-lg">{title}</Text>
            {subtitle && <Text className="text-gray-400 text-xs">{subtitle}</Text>}
        </View>
        <Ionicons name="chevron-forward" size={20} color="#6B7280" />
    </TouchableOpacity>
);

const SUPPORT_OPTIONS = [
    { productId: 'support_coffee', titleKey: 'common.supportCoffee', icon: 'cafe' },
    { productId: 'support_breakfast', titleKey: 'common.supportBreakfast', icon: 'fast-food' },
    { productId: 'support_lunch', titleKey: 'common.supportLunch', icon: 'restaurant' },
] as const;

export default function SettingsScreen() {
    const { t, i18n } = useTranslation();
    const navigation = useNavigation<any>();
    const { isAuthenticated } = useAuthStore();
    const [isBackingUp, setIsBackingUp] = useState(false);
    const [isLoadingSupportProducts, setIsLoadingSupportProducts] = useState(false);
    const {
        connected,
        products,
        fetchProducts,
        requestPurchase,
        finishTransaction,
    } = useIAP({
        onPurchaseSuccess: async (purchase) => {
            if (purchase.purchaseState === 'pending') {
                Alert.alert(t('common.supportPurchasePendingTitle'), t('common.supportPurchasePending'));
                return;
            }

            try {
                await finishTransaction({ purchase, isConsumable: true });
                Alert.alert(t('common.supportThankYouTitle'), t('common.supportThankYou'));
            } catch (error) {
                console.error('Failed to finish Google Play support purchase', error);
                Alert.alert(t('common.error'), t('common.supportPurchaseFailed'));
            }
        },
        onPurchaseError: (error) => {
            if (error.code === ErrorCode.UserCancelled) {
                return;
            }

            console.error('Google Play support purchase failed', error);
            Alert.alert(t('common.error'), t('common.supportPurchaseFailed'));
        },
    });

    useEffect(() => {
        if (Platform.OS !== 'android' || !connected) {
            return;
        }

        let isActive = true;
        setIsLoadingSupportProducts(true);
        fetchProducts({
            skus: SUPPORT_OPTIONS.map(({ productId }) => productId),
            type: 'in-app',
        })
            .catch((error) => {
                console.error('Failed to load Google Play support products', error);
            })
            .finally(() => {
                if (isActive) {
                    setIsLoadingSupportProducts(false);
                }
            });

        return () => {
            isActive = false;
        };
    }, [connected, fetchProducts]);

    const handleSupportPurchase = async (productId: string) => {
        try {
            await requestPurchase({
                request: {
                    google: { skus: [productId] },
                },
                type: 'in-app',
            });
        } catch (error) {
            console.error('Failed to start Google Play support purchase', error);
            Alert.alert(t('common.error'), t('common.supportPurchaseFailed'));
        }
    };

    const handleBackup = async () => {
        if (!isAuthenticated) {
            Alert.alert(t('common.signInRequired'), t('common.pleaseSignInGoogle'));
            return;
        }

        setIsBackingUp(true);
        const success = await backupToDrive();
        setIsBackingUp(false);

        if (success) {
            Alert.alert(t('common.backupSuccess'), t('common.backupSuccessMsg'));
        } else {
            Alert.alert(t('common.backupFailed'), t('common.backupFailedMsg'));
        }
    };

    const toggleLanguage = (lang: string) => {
        i18n.changeLanguage(lang);
    };

    const handlePress = (action: string) => {
        if (action === "Rate App") {
            if (Platform.OS === 'android') {
                Linking.openURL(APP_CONFIG.STORE_URL_ANDROID);
            } else {
                Linking.openURL(APP_CONFIG.STORE_URL_IOS);
            }
            return;
        }
        if (action === "Licenses") {
            navigation.navigate('Licenses');
            return;
        }
        if (action === "Contact Us") {
            Linking.openURL(`mailto:${APP_CONFIG.SUPPORT_EMAIL}?subject=CricScore Support ${APP_CONFIG.APP_VERSION}`);
            return;
        }
        if (action === "Instagram") {
            Linking.openURL(APP_CONFIG.INSTAGRAM_URL);
            return;
        }
        if (action === "Backup") {
            handleBackup();
            return;
        }

        Alert.alert(t('common.comingSoon'), t('common.featureUnderDevelopment', { feature: action }));
    };

    return (
        <SafeAreaView className="flex-1 bg-gray-900" edges={['left', 'right']}>
            <ScrollView className="p-4">
                <Text className="text-white text-3xl font-bold mb-6">{t('common.settings')}</Text>

                <View className="mb-6">
                    <Text className="text-gray-500 font-bold mb-3 uppercase text-xs tracking-wider">{t('common.general')}</Text>

                    <SettingItem
                        icon="star"
                        title={t('common.rateApp')}
                        subtitle={t('common.rateUsOnStore')}
                        onPress={() => handlePress("Rate App")}
                        color="#F59E0B"
                    />

                    <SettingItem
                        icon="cloud-upload"
                        title={t('common.backup')}
                        subtitle={isBackingUp ? "Backing up..." : t('common.saveDataSafely')}
                        onPress={() => handlePress("Backup")}
                        color="#10B981"
                    />
                </View>

                {Platform.OS === 'android' && (
                    <View className="mb-6">
                        <Text className="text-gray-500 font-bold mb-1 uppercase text-xs tracking-wider">
                            {t('common.supportDeveloper')}
                        </Text>
                        <Text className="text-gray-400 text-sm mb-3">
                            {t('common.supportDeveloperDescription')}
                        </Text>
                        {SUPPORT_OPTIONS.map(({ productId, titleKey, icon }) => {
                            const product = products.find((item) => item.id === productId);
                            const subtitle = isLoadingSupportProducts
                                ? t('common.supportLoading')
                                : product?.displayPrice ?? t('common.supportUnavailable');

                            return (
                                <SettingItem
                                    key={productId}
                                    icon={icon}
                                    title={t(titleKey)}
                                    subtitle={subtitle}
                                    onPress={() => handleSupportPurchase(productId)}
                                    color="#10B981"
                                    disabled={!connected || !product}
                                />
                            );
                        })}
                    </View>
                )}

                <View className="mb-6">
                    <Text className="text-gray-500 font-bold mb-3 uppercase text-xs tracking-wider">{t('common.about')}</Text>
                    <SettingItem
                        icon="document-text"
                        title={t('common.openSourceLicenses')}
                        onPress={() => handlePress("Licenses")}
                        color="#6366F1"
                    />
                    <SettingItem
                        icon="chatbubble-ellipses"
                        title={t('common.contactUs')}
                        subtitle={t('common.supportFeedback')}
                        onPress={() => handlePress("Contact Us")}
                        color="#3B82F6"
                    />
                    <SettingItem
                        icon="logo-instagram"
                        title={t('common.followUsOnInstagram')}
                        subtitle={APP_CONFIG.INSTAGRAM_HANDLE}
                        onPress={() => handlePress("Instagram")}
                        color="#E1306C"
                    />
                </View>

                <View className="items-center mt-4 mb-10">
                    <Text className="text-gray-500 font-bold text-lg">Cric Score</Text>
                    <Text className="text-gray-600 text-sm">{t('common.version')} {APP_CONFIG.APP_VERSION}</Text>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}
