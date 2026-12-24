import './pending-status.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './base.css';
import './appearance.css';
import './scrollFeedback';
import './dialog-standard.css';
import './dialog-controls.css';
import './media/page-media.css';
import { AppearanceProvider } from './Appearance';
import { WorkspaceProvider } from './WorkspaceProvider';
import App from './App';
import {installFocusFeedback} from './focusFeedback';

const cleanupFocus = installFocusFeedback(window);
if (import.meta.hot) import.meta.hot.dispose(cleanupFocus);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppearanceProvider>
      <WorkspaceProvider>
        <App />
      </WorkspaceProvider>
    </AppearanceProvider>
  </StrictMode>
);
