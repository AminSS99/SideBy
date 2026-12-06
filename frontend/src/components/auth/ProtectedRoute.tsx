import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import Loader from "@/components/kokonutui/loader";
import { useT } from "@/i18n";

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { isLoading, session } = useAuth();
  const location = useLocation();
  const t = useT();

  if (isLoading) {
    return (
      <div className="dark flex min-h-screen items-center justify-center bg-[#050505] text-white">
        <Loader
          size="md"
          ringClassName="text-orange-400"
          title={t("auth.restoring.title")}
          subtitle={t("auth.restoring.subtitle")}
        />
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/auth/sign-in" replace state={{ from: location }} />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
