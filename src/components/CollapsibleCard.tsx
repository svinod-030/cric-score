import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface CollapsibleCardProps {
    title: string;
    summary?: string;
    defaultExpanded?: boolean;
    onInfoPress?: () => void;
    children: React.ReactNode;
}

// A settings card that starts collapsed, for options that rarely change
// (e.g. match type, extras & rules) so the setup screen stays short.
export const CollapsibleCard = ({ title, summary, defaultExpanded = false, onInfoPress, children }: CollapsibleCardProps) => {
    const [expanded, setExpanded] = React.useState(defaultExpanded);

    return (
        <View className="mb-4 bg-gray-800 rounded-2xl border border-gray-700 overflow-hidden">
            <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setExpanded(!expanded)}
                className="p-5 flex-row justify-between items-center"
            >
                <View className="flex-row items-center gap-2 flex-1 pr-2">
                    <Text className="text-lg font-semibold text-white">{title}</Text>
                    {onInfoPress && (
                        <TouchableOpacity onPress={onInfoPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                            <Ionicons name="information-circle-outline" size={20} color="#9ca3af" />
                        </TouchableOpacity>
                    )}
                </View>
                <View className="flex-row items-center gap-2">
                    {!!summary && !expanded && <Text className="text-gray-400">{summary}</Text>}
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="#9ca3af" />
                </View>
            </TouchableOpacity>

            {expanded && <View className="px-5 pb-5">{children}</View>}
        </View>
    );
};
