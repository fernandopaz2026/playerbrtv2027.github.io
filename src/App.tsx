import { HashRouter, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LibraryProvider } from './store/library'
import { PlayerProvider } from './store/player'
import { Home } from './pages/Home'
import { LiveTV } from './pages/LiveTV'
import { Movies } from './pages/Movies'
import { MovieDetail } from './pages/MovieDetail'
import { SeriesPage } from './pages/SeriesPage'
import { SeriesDetail } from './pages/SeriesDetail'
import { Favorites } from './pages/Favorites'
import { ContinueWatching } from './pages/ContinueWatching'
import { EpgPage } from './pages/EpgPage'
import { SettingsPage } from './pages/SettingsPage'

export default function App() {
  return (
    <HashRouter>
      <LibraryProvider>
        <PlayerProvider>
          <ErrorBoundary>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<Home />} />
              <Route path="live" element={<LiveTV />} />
              <Route path="movies" element={<Movies />} />
              <Route path="movies/:id" element={<MovieDetail />} />
              <Route path="series" element={<SeriesPage />} />
              <Route path="series/:id" element={<SeriesDetail />} />
              <Route path="favorites" element={<Favorites />} />
              <Route path="continue" element={<ContinueWatching />} />
              <Route path="epg" element={<EpgPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Home />} />
            </Route>
          </Routes>
          </ErrorBoundary>
        </PlayerProvider>
      </LibraryProvider>
    </HashRouter>
  )
}
