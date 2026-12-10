import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

const LoginPage = lazy(() => import('@/features/auth/pages/Login/LoginPage'));
const ChatsPage = lazy(() => import('@/features/chats/pages/Chats/ChatsPage'));
const SettingsPage = lazy(() => import('@/features/settings/pages/Settings/SettingsPage'));
const ProfileSection = lazy(() => import('@/features/settings/pages/Settings/sections/ProfileSection'));
const GeneralSection = lazy(() => import('@/features/settings/pages/Settings/sections/GeneralSection'));
const AppearanceSection = lazy(() => import('@/features/settings/pages/Settings/sections/AppearanceSection'));
const AccountSection = lazy(() => import('@/features/settings/pages/Settings/sections/AccountSection'));
const ProfilePage = lazy(() => import('@/features/members/pages/Profile/ProfilePage'));
const NotFoundPage = lazy(() => import('@/features/misc/pages/NotFound'));
import { RequireAuth, RequireGuest } from '@/shared/utils/protectRoutes';

const RouteLoading: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    style={{
      minHeight: '100dvh',
      display: 'grid',
      placeItems: 'center',
      padding: '24px',
      background: 'var(--bg-color)',
      color: 'var(--text-muted)',
      fontFamily: 'inherit',
    }}
  >
    Loading Odyssey...
  </div>
);

const AppRouter: React.FC = () => (
  <BrowserRouter>
    <Suspense fallback={<RouteLoading />}>
      <Routes>
      <Route element={<RequireAuth />}>
        <Route path="/chats/:conversationId?" element={<ChatsPage />} />
        <Route path="/chat" element={<Navigate to="/chats" replace />} />
        <Route path="/settings/*" element={<SettingsPage />}>
          <Route path="profile" element={<ProfileSection />} />
          <Route path="general" element={<GeneralSection />} />
          <Route path="appearance" element={<AppearanceSection />} />
          <Route path="account" element={<AccountSection />} />
        </Route>
      </Route>

      {/* Public profile - accessible to unauthenticated users too */}
      <Route path="/members/:userId" element={<ProfilePage />} />

      <Route element={<RequireGuest />}>
        <Route path="/login" element={<LoginPage initialStep="login" />} />
        <Route path="/signup" element={<LoginPage initialStep="signup" />} />
        <Route path="/forgot-password" element={<LoginPage initialStep="forgot" />} />
        <Route path="/forgetpassword" element={<Navigate to="/forgot-password" replace />} />
        <Route path="/" element={<Navigate to="/login" replace />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  </BrowserRouter>
);

export default AppRouter;

