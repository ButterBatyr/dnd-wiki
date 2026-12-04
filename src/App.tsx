import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { configured } from './lib/supabase';
import Layout from './components/Layout';
import Login from './pages/Login';
import Home from './pages/Home';
import Browse from './pages/Browse';
import EntryPage from './pages/EntryPage';
import EntryEditor from './pages/EntryEditor';
import Inventory from './pages/Inventory';
import Chat from './pages/Chat';
import More from './pages/More';
import Players from './pages/Players';
import Profile from './pages/Profile';
import Stash from './pages/Stash';
import Goals from './pages/Goals';
import MapPage from './pages/MapPage';
import { JournalList, JournalView, JournalEditor } from './pages/Journal';
import { SeenProvider } from './lib/seen';
import Admin from './pages/Admin';

function Gate() {
  const { session, profile, loading, signOut } = useAuth();
  if (!configured) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl">Сайт не настроен</h1>
        <p className="mt-2 text-vellum">
          Не заданы VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY. Добавьте их в .env (локально) или в Secrets репозитория
          (для деплоя). Подробности — в README.
        </p>
      </div>
    );
  }
  if (loading) return <p className="p-8 text-center text-dust">Открываем свиток…</p>;
  if (!session) return <Login />;
  if (!profile) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl">Профиль не найден</h1>
        <p className="mt-2 text-vellum">
          Для вашего аккаунта нет профиля. Скорее всего, schema.sql была выполнена уже после регистрации. Удалите
          пользователя в Supabase → Authentication и зарегистрируйтесь заново.
        </p>
        <button className="btn btn-ghost mt-4" onClick={signOut}>Выйти</button>
      </div>
    );
  }
  return (
    <SeenProvider>
      <Layout>
        <Outlet />
      </Layout>
    </SeenProvider>
  );
}

function DmOnly() {
  const { isDm } = useAuth();
  return isDm ? <Outlet /> : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Gate />}>
        <Route index element={<Home />} />
        <Route path="browse" element={<Browse />} />
        <Route path="e/:id" element={<EntryPage />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="chat" element={<Chat />} />
        <Route path="more" element={<More />} />
        <Route path="players" element={<Players />} />
        <Route path="profile" element={<Profile />} />
        <Route path="p/:id" element={<Profile />} />
        <Route path="stash" element={<Stash />} />
        <Route path="goals" element={<Goals />} />
        <Route path="map" element={<MapPage />} />
        <Route path="journal" element={<JournalList />} />
        <Route path="journal/:id" element={<JournalView />} />
        <Route element={<DmOnly />}>
          <Route path="journal/new" element={<JournalEditor />} />
          <Route path="journal/:id/edit" element={<JournalEditor />} />
          <Route path="entry/new" element={<EntryEditor />} />
          <Route path="entry/:id/edit" element={<EntryEditor />} />
          <Route path="admin" element={<Admin />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
