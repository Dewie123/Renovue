import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { useProject } from './model/store';
import { useUI } from './ui/uiStore';
import { getViewport } from './ui/Viewport3D';
import * as commands from './model/commands';
import { Viewport } from './render/viewport';
import { startSession } from './ui/fileio';
import './ui/app.css';

// Test / automation hook (used by scripts/snap.mjs and end-to-end tests).
(window as unknown as Record<string, unknown>).__renoview = { useProject, useUI, getViewport, commands, viewports: Viewport.live };

if (!new URLSearchParams(location.search).has('fresh')) void startSession();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
