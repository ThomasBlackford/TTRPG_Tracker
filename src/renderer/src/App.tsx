import { useEffect } from 'react'
import { useUIStore } from './store/uiStore'
import { startVaultSync } from './store/vaultStore'
import { NoteDrawer } from './components/notes/NoteDrawer'
import { ConfirmHost } from './components/layout/ConfirmHost'
import { useSettings } from './contexts/SettingsContext'
import { Sidebar } from './components/layout/Sidebar'
import { GlobalSearch } from './components/layout/GlobalSearch'
import { SettingsButton } from './components/layout/SettingsButton'
import { UpdateBanner } from './components/layout/UpdateBanner'
import { SecretMessagesWidget } from './components/party/SecretMessagesWidget'
import { NotesPage } from './pages/NotesPage'
import { PartyPage } from './pages/PartyPage'
import { MapPage } from './pages/MapPage'
import { EncounterPage } from './pages/EncounterPage'
import { TimelinePage } from './pages/TimelinePage'
import { LootPage } from './pages/LootPage'
import { HomebrewPage } from './pages/HomebrewPage'
import { LogPage } from './pages/LogPage'

export function App() {
  const { currentPage } = useUIStore()
  const { sidebar } = useSettings()
  useEffect(() => startVaultSync(), [])

  const main = (
    <main className="flex-1 flex overflow-hidden">
      {currentPage === 'notes'    && <NotesPage />}
      {currentPage === 'party'    && <PartyPage />}
      {currentPage === 'maps'     && <MapPage />}
      {currentPage === 'encounter' && <EncounterPage />}
      {currentPage === 'timeline'  && <TimelinePage />}
      {currentPage === 'loot'      && <LootPage />}
      {currentPage === 'homebrew'  && <HomebrewPage />}
      {currentPage === 'log'       && <LogPage />}
    </main>
  )

  return (
    <div className="flex h-screen overflow-hidden">
      <div className="app-topbar" />
      {sidebar === 'right' ? (
        <>
          {main}
          <Sidebar />
        </>
      ) : (
        <>
          <Sidebar />
          {main}
        </>
      )}
      <GlobalSearch />
      <NoteDrawer />
      <ConfirmHost />
      <SecretMessagesWidget />
      <SettingsButton />
      <UpdateBanner />
    </div>
  )
}
