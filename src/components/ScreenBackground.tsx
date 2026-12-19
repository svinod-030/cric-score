import React from 'react';
import { View } from 'react-native';

interface ScreenBackgroundProps {
    topColor?: string;
    middleColor?: string;
    bottomColor?: string;
}

const STEPS = 120;

const hexToRgb = (hex: string): [number, number, number] => {
    const value = parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

const smoothstep = (t: number) => t * t * (3 - 2 * t);

const lerpColor = (from: [number, number, number], to: [number, number, number], t: number) => {
    const r = Math.round(from[0] + (to[0] - from[0]) * t);
    const g = Math.round(from[1] + (to[1] - from[1]) * t);
    const b = Math.round(from[2] + (to[2] - from[2]) * t);
    return `rgb(${r}, ${g}, ${b})`;
};

// A single continuous gradient spanning the whole screen: it starts at the header's
// own background color, blends into an accent tone at the vertical centre, then
// blends back down into the tab bar's own background color — so the screen meets
// the nav chrome above and below with no seam, and the color shows in the middle.
// No gradient library in the app, so this is a stack of tinted bands (see
// MatchBanner's FadeToPage for the sibling technique used to fade a photo into
// transparency).
export const ScreenBackground = ({
    topColor = '#111827', // matches AppNavigator's headerStyle.backgroundColor
    middleColor = '#1560BD', // Team India cricket jersey blue (no official hex is published; this is the commonly used approximation)
    bottomColor = '#1F2937', // matches AppNavigator's tabBarStyle.backgroundColor
}: ScreenBackgroundProps) => {
    const top = hexToRgb(topColor);
    const middle = hexToRgb(middleColor);
    const bottom = hexToRgb(bottomColor);

    return (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            {Array.from({ length: STEPS }, (_, i) => {
                const t = i / (STEPS - 1);
                const color = t < 0.5
                    ? lerpColor(top, middle, smoothstep(t / 0.5))
                    : lerpColor(middle, bottom, smoothstep((t - 0.5) / 0.5));
                return <View key={i} style={{ flex: 1, backgroundColor: color }} />;
            })}
        </View>
    );
};
