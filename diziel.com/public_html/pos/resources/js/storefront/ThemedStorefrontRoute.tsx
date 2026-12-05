import type { ComponentType } from 'react';
import { useStorefrontTheme, type ThemeComponents } from './ThemeContext';

interface Props {
    fallback: ComponentType;
    componentKey: keyof ThemeComponents;
}

export default function ThemedStorefrontRoute({ fallback: Fallback, componentKey }: Props) {
    const { components } = useStorefrontTheme();
    const ThemedComponent = components?.[componentKey];

    if (ThemedComponent) {
        return <ThemedComponent />;
    }

    return <Fallback />;
}
