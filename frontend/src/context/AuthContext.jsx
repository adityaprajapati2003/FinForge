import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { clearToken, getToken, saveToken } from "../api/client.js";

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(getToken());
  useEffect(() => {
    function handleAuthExpired() {
      clearToken();
      sessionStorage.removeItem("finforge.session.role");
      setToken(null);
    }
    window.addEventListener("finforge:auth-expired", handleAuthExpired);
    return () => window.removeEventListener("finforge:auth-expired", handleAuthExpired);
  }, []);
  const auth = useMemo(() => ({
    token,
    signIn(value, role) {
      saveToken(value);
      if (role) sessionStorage.setItem("finforge.session.role", role);
      setToken(value);
    },
    signOut() {
      clearToken();
      sessionStorage.removeItem("finforge.session.role");
      setToken(null);
    },
  }), [token]);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function RequireAuth({ children, role }) {
  const auth = useAuth();
  const location = window.location.pathname;
  if (!auth.token) return <Navigate to="/login" replace state={{ from: location }} />;
  if (role && sessionStorage.getItem("finforge.session.role") !== role) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}
