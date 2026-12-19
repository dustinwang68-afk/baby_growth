import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import NavBar from "./components/NavBar";
import Loading from "./components/Loading";

import Login from "./pages/Login";
import Register from "./pages/Register";
import FamilySetup from "./pages/FamilySetup";
import Home from "./pages/Home";
import Logs from "./pages/Logs";
import Diary from "./pages/Diary";
import More from "./pages/More";
import Settings from "./pages/Settings";
import Backup from "./pages/Backup";
import Album from "./pages/Album";
import Growth from "./pages/Growth";
import Milestone from "./pages/Milestone";
import Recipe from "./pages/Recipe";

function FullScreenLoading() {
  return (
    <div className="centered-page">
      <Loading text="正在加载..." />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoading />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireFamily({ children }: { children: React.ReactNode }) {
  const { user, loading, hasFamily } = useAuth();
  // Check auth loading/user state before hasFamily: when there's no token,
  // bootstrap() never sets hasFamily (it stays at its initial `null`), so
  // checking `hasFamily === null` first stranded logged-out visitors on the
  // loading screen forever instead of redirecting them to /login.
  if (loading) return <FullScreenLoading />;
  if (!user) return <Navigate to="/login" replace />;
  if (hasFamily === null) return <FullScreenLoading />;
  if (!hasFamily) return <Navigate to="/family-setup" replace />;
  return <>{children}</>;
}

function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <NavBar />
    </>
  );
}

export default function App() {
  const { user, hasFamily } = useAuth();

  return (
    <div className="app-shell">
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/register" element={user ? <Navigate to="/" replace /> : <Register />} />
        <Route
          path="/family-setup"
          element={
            <RequireAuth>
              {hasFamily ? <Navigate to="/" replace /> : <FamilySetup />}
            </RequireAuth>
          }
        />
        <Route
          path="/"
          element={
            <RequireFamily>
              <MainLayout>
                <Home />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/logs"
          element={
            <RequireFamily>
              <MainLayout>
                <Logs />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/diary"
          element={
            <RequireFamily>
              <MainLayout>
                <Diary />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/more"
          element={
            <RequireFamily>
              <MainLayout>
                <More />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/settings"
          element={
            <RequireFamily>
              <MainLayout>
                <Settings />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/backup"
          element={
            <RequireFamily>
              <MainLayout>
                <Backup />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/album"
          element={
            <RequireFamily>
              <MainLayout>
                <Album />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/growth"
          element={
            <RequireFamily>
              <MainLayout>
                <Growth />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/milestone"
          element={
            <RequireFamily>
              <MainLayout>
                <Milestone />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route
          path="/recipe"
          element={
            <RequireFamily>
              <MainLayout>
                <Recipe />
              </MainLayout>
            </RequireFamily>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
