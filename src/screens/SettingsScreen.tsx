import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Linking, Platform, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { APP_CONFIG } from '../utils/constants';
import { useAuthStore } from '../store/useAuthStore';
import { backupToDrive } from '../utils/backupService';
import { useTranslation } from 'react-i18next';
import { SUPPORT_OPTIONS } from '../features/support/supportProducts';
import { useSupportPurchases } from '../features/support/SupportPurchaseProvider';
import { ScreenBackground } from '../components/ScreenBackground';
import { logEvent } from '../utils/analytics';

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

export default function SettingsScreen({ route }: any) {
    const { t, i18n } = useTranslation();
    const navigation = useNavigation<any>();
    const { isAuthenticated } = useAuthStore();
    const [isBackingUp, setIsBackingUp] = useState(false);
    const [isLoadingSupportProducts, setIsLoadingSupportProducts] = useState(false);
    const [isSupportModalVisible, setIsSupportModalVisible] = useState(false);
    const { connected, products, fetchProducts, purchaseSupportProduct } = useSupportPurchases();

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

    useEffect(() => {
        if (route?.params?.openSupportModal) {
            setIsSupportModalVisible(true);
            navigation.setParams({ openSupportModal: undefined });
        }
    }, [route?.params?.openSupportModal, navigation]);

    const handleBackup = async () => {
        if (!isAuthenticated) {
            Alert.alert(t('common.signInRequired'), t('common.pleaseSignInGoogle'));
            return;
        }

        setIsBackingUp(true);
        const success = await backupToDrive();
        setIsBackingUp(false);

        logEvent('backup_action', { action: 'backup', result: success ? 'success' : 'failure' });
        if (success) {
            Alert.alert(t('common.backupSuccess'), t('common.backupSuccessMsg'));
        } else {
            Alert.alert(t('common.backupFailed'), t('common.backupFailedMsg'));
        }
    };

    const toggleLanguage = (lang: string) => {
        i18n.changeLanguage(lang);
        logEvent('language_changed', { language: lang });
    };

    const handlePress = (action: string) => {
        if (action === "Rate App") {
            logEvent('settings_action', { action: 'rate_app' });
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
            logEvent('settings_action', { action: 'contact_us' });
            Linking.openURL(`mailto:${APP_CONFIG.SUPPORT_EMAIL}?subject=CricScore Support ${APP_CONFIG.APP_VERSION}`);
            return;
        }
        if (action === "Instagram") {
            logEvent('settings_action', { action: 'instagram' });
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
            <ScreenBackground />
            <ScrollView className="p-4">
                <Text className="text-white text-3xl font-bold mb-6">{t('common.settings')}</Text>

                <View className="mb-6">
                    <Text className="text-gray-500 font-bold mb-3 uppercase text-xs tracking-wider">{t('common.general')}</Text>

                    {Platform.OS === 'android' && (
                        <SettingItem
                            icon="heart"
                            title={t('common.supportDeveloper')}
                            subtitle={t('common.supportDeveloperDescription')}
                            onPress={() => setIsSupportModalVisible(true)}
                            color="#10B981"
                        />
                    )}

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

            <Modal
                visible={isSupportModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setIsSupportModalVisible(false)}
            >
                <View className="flex-1 bg-black/70 justify-center items-center p-6">
                    <View className="w-full max-w-md bg-gray-800 rounded-2xl border border-gray-700 overflow-hidden">
                        <View className="p-6 pb-4 flex-row justify-between items-start">
                            <View className="flex-1 pr-4">
                                <Text className="text-white text-xl font-bold">{t('common.supportDeveloper')}</Text>
                                <Text className="text-gray-400 text-sm mt-1">{t('common.supportDeveloperDescription')}</Text>
                            </View>
                            <TouchableOpacity
                                accessibilityRole="button"
                                testID="close-support-modal"
                                onPress={() => setIsSupportModalVisible(false)}
                            >
                                <Ionicons name="close" size={24} color="#9CA3AF" />
                            </TouchableOpacity>
                        </View>
                        <View className="px-6 pb-6">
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
                                        onPress={() => purchaseSupportProduct(productId)}
                                        color="#10B981"
                                        disabled={!connected || !product}
                                    />
                                );
                            })}
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}
