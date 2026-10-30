// Default theme layout — this file is intentionally a no-op.
// The 'default' theme is rendered directly by StorefrontLayout without going
// through the dynamic loader. It must NOT re-export StorefrontLayout because
// that creates a circular import that crashes the app when the fallback fires.
export default null as unknown as React.ComponentType;

import type React from 'react';
