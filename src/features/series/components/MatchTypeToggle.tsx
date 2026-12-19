import React from 'react';
import { useTranslation } from 'react-i18next';
import { LabeledSwitch } from '../../../components/LabeledSwitch';

interface MatchTypeToggleProps {
    isSeries: boolean;
    onChange: (isSeries: boolean) => void;
}

// Inline toggle between a single match and a series of matches between the same two teams.
export const MatchTypeToggle = ({ isSeries, onChange }: MatchTypeToggleProps) => {
    const { t } = useTranslation();

    return (
        <LabeledSwitch
            testID="matchTypeSwitch"
            leftLabel={t('common.individualMatch')}
            rightLabel={t('common.series')}
            value={isSeries}
            onChange={onChange}
        />
    );
};
