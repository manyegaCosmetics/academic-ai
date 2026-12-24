import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { NotificationProvider } from "./contexts/NotificationContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LandingPage } from "./components/LandingPage";
import { AuthModal, AuthModalMode } from "./components/AuthModal";
import { WorkspaceShell } from "./components/WorkspaceShell";

function AcademicApp() {
  const { user, authReady } = useAuth();
  const [view, setView] = useState<"landing" | "workspace">("landing");
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>("login");

  const openAuth = (mode: AuthModalMode) => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-3 text-[#0B132B]">
        <p
          className="text-xl font-bold tracking-tight"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Academic AI
        </p>
        <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (user && view === "workspace") {
    return <WorkspaceShell onBackToLanding={() => setView("landing")} />;
  }

  return (
    <>
      <LandingPage
        isAuthenticated={Boolean(user)}
        onOpenAuth={openAuth}
        onEnterWorkspace={() => setView("workspace")}
      />
      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => {
          setAuthModalOpen(false);
          setView("workspace");
        }}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NotificationProvider>
        <AuthProvider>
          <AcademicApp />
        </AuthProvider>
      </NotificationProvider>
    </ErrorBoundary>
  );
}
