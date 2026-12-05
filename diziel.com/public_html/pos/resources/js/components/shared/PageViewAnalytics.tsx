import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackClientEventDeferred } from '@/lib/firebaseClient';

/** Sends SPA page_view to Firebase Analytics when configured. */
export default function PageViewAnalytics() {
    const { pathname } = useLocation();

    useEffect(() => {
        trackClientEventDeferred('page_view', { page_path: pathname });
    }, [pathname]);

    return null;
}
