import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';

interface TriStateToggleProps {
    leftLabel: string;
    rightLabel: string;
    value: boolean | undefined; // undefined = neutral (nothing chosen yet), false = left, true = right
    onChange: (value: boolean) => void;
    testID?: string;
}

const TRACK_WIDTH = 56;
const TRACK_HEIGHT = 28;
const THUMB_SIZE = 22;
const PADDING = 3;

// Like LabeledSwitch, but with a third neutral resting position for "not chosen yet"
// (e.g. toss winner/decision, where neither side should look pre-selected).
export const TriStateToggle = ({ leftLabel, rightLabel, value, onChange, testID }: TriStateToggleProps) => {
    const thumbLeft = value === undefined
        ? (TRACK_WIDTH - THUMB_SIZE) / 2
        : value
            ? TRACK_WIDTH - THUMB_SIZE - PADDING
            : PADDING;

    return (
        <View className="flex-row items-center gap-2">
            <Text className={value === false ? 'text-white font-bold' : 'text-gray-400'}>{leftLabel}</Text>
            <View
                testID={testID}
                style={{ width: TRACK_WIDTH, height: TRACK_HEIGHT, borderRadius: TRACK_HEIGHT / 2 }}
                className="bg-gray-700 flex-row overflow-hidden"
            >
                <TouchableOpacity
                    testID={testID ? `${testID}Left` : undefined}
                    onPress={() => onChange(false)}
                    style={{ width: TRACK_WIDTH / 2, height: '100%' }}
                />
                <TouchableOpacity
                    testID={testID ? `${testID}Right` : undefined}
                    onPress={() => onChange(true)}
                    style={{ width: TRACK_WIDTH / 2, height: '100%' }}
                />
                <View
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        top: PADDING,
                        left: thumbLeft,
                        width: THUMB_SIZE,
                        height: THUMB_SIZE,
                        borderRadius: THUMB_SIZE / 2,
                        backgroundColor: value === undefined ? '#9ca3af' : '#2563EB',
                    }}
                />
            </View>
            <Text className={value === true ? 'text-white font-bold' : 'text-gray-400'}>{rightLabel}</Text>
        </View>
    );
};
