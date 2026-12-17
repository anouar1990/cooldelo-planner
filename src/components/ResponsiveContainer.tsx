import React from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = {
    children: React.ReactNode;
    maxWidth?: number;
    padded?: boolean;
    horizontalInset?: boolean;
};

export function ResponsiveContainer({
    children,
    maxWidth = 1200,
    padded = true,
    horizontalInset = false,
}: Props) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();

    const isDesktop = width > 768;

    return (
        <View style={styles.wrapper}>
            <View
                style={[
                    styles.container,
                    { maxWidth },
                    padded && {
                        paddingHorizontal: isDesktop ? 48 : 12,
                        paddingTop: isDesktop ? insets.top + 24 : insets.top + 16,
                        paddingBottom: isDesktop ? insets.bottom + 24 : 16,
                    },
                    !padded && horizontalInset && {
                        paddingHorizontal: isDesktop ? 32 : 0,
                    },
                ]}
            >
                {children}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    wrapper: {
        flex: 1,
        width: '100%',
        alignItems: 'center',
    },
    container: {
        flex: 1,
        width: '100%',
    },
});
