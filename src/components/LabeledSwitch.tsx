import React from 'react';
import { View, Text, Switch } from 'react-native';

interface LabeledSwitchProps {
    leftLabel: string;
    rightLabel: string;
    value: boolean; // false = left option selected, true = right option selected
    onChange: (value: boolean) => void;
    testID?: string;
}

// A binary choice shown as two labels flanking a switch, e.g. Individual / Series.
export const LabeledSwitch = ({ leftLabel, rightLabel, value, onChange, testID }: LabeledSwitchProps) => (
    <View className="flex-row items-center gap-2">
        <Text className={value ? 'text-gray-400' : 'text-white font-bold'}>{leftLabel}</Text>
        <Switch
            testID={testID}
            value={value}
            onValueChange={onChange}
            trackColor={{ false: "#374151", true: "#2563EB" }}
            thumbColor="#fff"
        />
        <Text className={value ? 'text-white font-bold' : 'text-gray-400'}>{rightLabel}</Text>
    </View>
);
