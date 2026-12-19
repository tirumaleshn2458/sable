import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AuthProvider } from './contexts/AuthProvider'
import { SessionProvider } from './contexts/SessionProvider'
import { AppShell } from './layouts/AppShell'
import { RequireAdult, RequireIntervention, RequireMode, RequireOnboarding, RequireSession } from './routes/guards'
import { AccessScreen } from './screens/AccessScreen'
import { AgeGateScreen } from './screens/AgeGateScreen'
import { CountryScreen } from './screens/CountryScreen'
import { SupportScreen } from './screens/SupportScreen'
import { HomeScreen } from './screens/HomeScreen'
import { SituationInputScreen } from './screens/SituationInputScreen'
import { InterventionScreen } from './screens/InterventionScreen'
import { HistoryDetailScreen, VaultScreen } from './screens/VaultScreen'
import { ProgressScreen } from './screens/ProgressScreen'
import { NotFoundScreen } from './screens/NotFoundScreen'

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <SessionProvider>
            <Routes>
            <Route path="/access" element={<AccessScreen />} />
            <Route path="/session/support" element={<SupportScreen />} />
            <Route element={<RequireSession />}>
              <Route path="/onboarding/age" element={<AgeGateScreen />} />
              <Route element={<RequireAdult />}>
                <Route path="/onboarding/country" element={<CountryScreen />} />
              </Route>
              <Route element={<RequireOnboarding />}>
                <Route element={<RequireMode />}>
                  <Route path="/session/input" element={<SituationInputScreen />} />
                  <Route element={<RequireIntervention />}>
                    <Route path="/session/intervention" element={<InterventionScreen />} />
                  </Route>
                </Route>
                <Route element={<AppShell />}>
                  <Route index element={<HomeScreen />} />
                  <Route path="/progress" element={<ProgressScreen />} />
                  <Route path="/vault" element={<VaultScreen />} />
                  <Route path="/history/:sessionId" element={<HistoryDetailScreen />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<NotFoundScreen />} />
            </Routes>
          </SessionProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
