/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { CricketProvider, useCricket } from './CricketContext';
import Login from './components/Login';
import Home from './components/Home';
import CreateMatch from './components/CreateMatch';
import Scoreboard from './components/Scoreboard';
import MatchSummary from './components/MatchSummary';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loadingAuth } = useCricket();
  
  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-100">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-xs font-mono uppercase tracking-widest text-slate-400">Initializing secure session...</p>
      </div>
    );
  }
  
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <CricketProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Auth routes */}
          <Route path="/login" element={<Login />} />

          {/* Secure Live Scorer routes */}
          <Route 
            path="/" 
            element={
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/create" 
            element={
              <ProtectedRoute>
                <CreateMatch />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/live/:matchId" 
            element={
              <ProtectedRoute>
                <Scoreboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/summary/:matchId" 
            element={
              <ProtectedRoute>
                <MatchSummary />
              </ProtectedRoute>
            } 
          />

          {/* Fallback to Home */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </CricketProvider>
  );
}

