import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import './App.css'
import { AppShell } from '@/components/shell/AppShell'
import { CelebrationHost } from '@/components/motion/CelebrationHost'

// Code-splitting por rota: cada página vira um chunk separado, carregado sob
// demanda — importa principalmente pra página pública do cliente (aberta no 4G)
// não pagar o peso do painel do mecânico inteiro.
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })))
const UserRegisterPage = lazy(() => import('./pages/UserRegisterPage').then((m) => ({ default: m.UserRegisterPage })))
const TenantRegisterPage = lazy(() => import('./pages/TenantRegisterPage').then((m) => ({ default: m.TenantRegisterPage })))
const EmailSendPage = lazy(() => import('./pages/EmailSendPage').then((m) => ({ default: m.EmailSendPage })))
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })))
const CommissionsPage = lazy(() => import('./pages/CommissionsPage').then((m) => ({ default: m.CommissionsPage })))
const RemindersPage = lazy(() => import('./pages/RemindersPage').then((m) => ({ default: m.RemindersPage })))
const ReminderRulesPage = lazy(() => import('./pages/ReminderRulesPage').then((m) => ({ default: m.ReminderRulesPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const TeamPage = lazy(() => import('./pages/TeamPage').then((m) => ({ default: m.TeamPage })))
const PreOpenPage = lazy(() => import('./pages/PreOpenPage').then((m) => ({ default: m.PreOpenPage })))
const AcceptInvitePage = lazy(() => import('./pages/AcceptInvitePage').then((m) => ({ default: m.AcceptInvitePage })))
const ClientsPage = lazy(() => import('./pages/ClientsPage').then((m) => ({ default: m.ClientsPage })))
const CarsPage = lazy(() => import('./pages/CarsPage').then((m) => ({ default: m.CarsPage })))
const CarHistoryPage = lazy(() => import('./pages/CarHistoryPage').then((m) => ({ default: m.CarHistoryPage })))
const ScannerPage = lazy(() => import('./pages/ScannerPage').then((m) => ({ default: m.ScannerPage })))
const DashboardPage = lazy(() => import('./pages/dashBoardPage').then((m) => ({ default: m.DashboardPage })))
const GuidedOpenPage = lazy(() => import('./pages/GuidedOpenPage').then((m) => ({ default: m.GuidedOpenPage })))
const PublicServiceOrderPage = lazy(() => import('./pages/PublicServiceOrderPage').then((m) => ({ default: m.PublicServiceOrderPage })))
const OsSheetPage = lazy(() => import('./pages/OsSheetPage').then((m) => ({ default: m.OsSheetPage })))
const OsOfficePage = lazy(() => import('./pages/OsOfficePage').then((m) => ({ default: m.OsOfficePage })))
const OsWorkPage = lazy(() => import('./pages/OsWorkPage').then((m) => ({ default: m.OsWorkPage })))
const ChatListPage = lazy(() => import('./pages/ChatPage').then((m) => ({ default: m.ChatListPage })))
const ChatThreadPage = lazy(() => import('./pages/ChatPage').then((m) => ({ default: m.ChatThreadPage })))
const OsFinishPage = lazy(() => import('./pages/OsFinishPage').then((m) => ({ default: m.OsFinishPage })))

function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-lime-400/30 border-t-lime-400" />
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" richColors closeButton theme="dark" />
      <CelebrationHost />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route
            path="/"
            element={<Navigate to={localStorage.getItem('token') ? '/dashboard' : '/login'} replace />}
          />
          <Route path="/register" element={<UserRegisterPage />} />
          <Route path="/tenant-register" element={<TenantRegisterPage />} />
          <Route path="/email-send" element={<EmailSendPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
          <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
          <Route path="/convite" element={<AcceptInvitePage />} />
          <Route
            path="/dashboard"
            element={
              <AppShell>
                <DashboardPage />
              </AppShell>
            }
          />
          <Route
            path="/comissoes"
            element={
              <AppShell>
                <CommissionsPage />
              </AppShell>
            }
          />
          <Route
            path="/lembretes"
            element={
              <AppShell>
                <RemindersPage />
              </AppShell>
            }
          />
          <Route
            path="/lembretes/prazos"
            element={
              <AppShell>
                <ReminderRulesPage />
              </AppShell>
            }
          />
          <Route
            path="/configuracoes"
            element={
              <AppShell>
                <SettingsPage />
              </AppShell>
            }
          />
          <Route
            path="/equipe"
            element={
              <AppShell>
                <TeamPage />
              </AppShell>
            }
          />
          <Route
            path="/conversas"
            element={
              <AppShell>
                <ChatListPage />
              </AppShell>
            }
          />
          <Route
            path="/conversas/:id"
            element={
              <AppShell>
                <ChatThreadPage />
              </AppShell>
            }
          />
          <Route
            path="/clientes"
            element={
              <AppShell>
                <ClientsPage />
              </AppShell>
            }
          />
          <Route
            path="/veiculos"
            element={
              <AppShell>
                <CarsPage />
              </AppShell>
            }
          />
          <Route
            path="/veiculos/:id"
            element={
              <AppShell>
                <CarHistoryPage />
              </AppShell>
            }
          />
          <Route
            path="/scanner"
            element={
              <AppShell>
                <ScannerPage />
              </AppShell>
            }
          />
          <Route path="/os-client-create" element={<GuidedOpenPage />} />
          <Route
            path="/anotar-carro"
            element={
              <AppShell>
                <PreOpenPage />
              </AppShell>
            }
          />
          <Route path="/servico/:token" element={<PublicServiceOrderPage />} />

          <Route
            path="/os/:id"
            element={
              <AppShell>
                <OsWorkPage />
              </AppShell>
            }
          />
          <Route path="/os/:id/escritorio" element={<OsOfficePage />} />
          <Route path="/os/:id/ficha" element={<OsSheetPage />} />

          <Route path="/os/:id/finalizar" element={<OsFinishPage />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
