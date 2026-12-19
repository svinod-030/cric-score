import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Image } from 'react-native';

interface LaunchAnimationProps {
    onFinish: () => void;
}

const APP_NAME = 'CricScore';
const ICON_SIZE = 110;

// A one-time intro shown over the app on launch: the app icon scales in, then the
// app name ripples in letter by letter — and the whole overlay fades to reveal the
// app underneath. Built with the Animated API only (no new dependency, no native code).
export const LaunchAnimation = ({ onFinish }: LaunchAnimationProps) => {
    const overlayOpacity = useRef(new Animated.Value(1)).current;
    const iconOpacity = useRef(new Animated.Value(0)).current;
    const iconScale = useRef(new Animated.Value(0.7)).current;
    const titleOpacity = useRef(new Animated.Value(0)).current;
    const letterOffsets = useRef(APP_NAME.split('').map(() => new Animated.Value(0))).current;

    useEffect(() => {
        Animated.sequence([
            Animated.parallel([
                Animated.timing(iconOpacity, { toValue: 1, duration: 350, easing: Easing.out(Easing.quad), useNativeDriver: true }),
                Animated.timing(iconScale, { toValue: 1, duration: 350, easing: Easing.out(Easing.back(1.5)), useNativeDriver: true }),
            ]),
            Animated.timing(titleOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
            Animated.stagger(
                45,
                letterOffsets.map((value) =>
                    Animated.sequence([
                        Animated.timing(value, { toValue: -16, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
                        Animated.timing(value, { toValue: 0, duration: 260, easing: Easing.bounce, useNativeDriver: true }),
                    ])
                )
            ),
            Animated.delay(350),
            Animated.timing(overlayOpacity, { toValue: 0, duration: 350, useNativeDriver: true }),
        ]).start(() => onFinish());
    }, []);

    return (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.container, { opacity: overlayOpacity }]}>
            <Animated.Image
                source={require('../../assets/icon.png')}
                style={[styles.icon, { opacity: iconOpacity, transform: [{ scale: iconScale }] }]}
            />

            <Animated.View style={[styles.titleRow, { opacity: titleOpacity }]}>
                {APP_NAME.split('').map((letter, i) => (
                    <Animated.Text
                        key={i}
                        style={[styles.title, { transform: [{ translateY: letterOffsets[i] }] }]}
                    >
                        {letter}
                    </Animated.Text>
                ))}
            </Animated.View>
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    container: {
        backgroundColor: '#111827',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999,
        elevation: 999,
    },
    icon: {
        width: ICON_SIZE,
        height: ICON_SIZE,
        borderRadius: ICON_SIZE * 0.22,
    },
    titleRow: {
        flexDirection: 'row',
        marginTop: 20,
    },
    title: {
        fontSize: 32,
        fontWeight: '900',
        color: '#FFFFFF',
        letterSpacing: 1,
    },
});
