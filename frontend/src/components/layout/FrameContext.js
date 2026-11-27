import { createContext } from 'react';

/** Set by AppLayout around the page: a ProtectedRoute inside it is already drawn in the frame. */
export const FrameContext = createContext(false);
