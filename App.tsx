import "./global.css";
import React, { useEffect, useState } from 'react';
import AppNavigator from './src/navigation/AppNavigator';
import './src/i18n';
import UpdateModal from './src/components/UpdateModal';
import { checkVersion, VersionCheckResult } from './src/utils/versionCheckService';
import { SupportPurchaseProvider } from './src/features/support/SupportPurchaseProvider';
import { LaunchAnimation } from './src/components/LaunchAnimation';
import { initAnalytics } from './src/utils/analytics';

export default function App() {
  const [updateInfo, setUpdateInfo] = useState<VersionCheckResult | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showIntro, setShowIntro] = useState(true);

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    const performVersionCheck = async () => {
      const result = await checkVersion();
      if (result.isUpdateAvailable) {
        setUpdateInfo(result);
        setShowUpdateModal(true);
      }
    };

    performVersionCheck();
  }, []);

  return (
    <SupportPurchaseProvider>
      <>
        <AppNavigator />
        <UpdateModal
          visible={showUpdateModal}
          onClose={() => setShowUpdateModal(false)}
          latestVersion={updateInfo?.latestVersion || ''}
          storeUrl={updateInfo?.storeUrl || ''}
        />
        {showIntro && <LaunchAnimation onFinish={() => setShowIntro(false)} />}
      </>
    </SupportPurchaseProvider>
  );
}
