import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

const AuthContext = createContext<{ session: Session | null; ready: boolean }>({ session: null, ready: false });
export const useAccountAuth = () => useContext(AuthContext);
export function AccountAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) { setSession(data.session); setReady(true); }
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next); setReady(true);
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      // Remove private cached data on any identity transition before refetching.
      qc.removeQueries({ queryKey: ["account"] });
      qc.removeQueries({ queryKey: ["admin"] });
      void router.invalidate();
      if (event !== "SIGNED_OUT") void qc.invalidateQueries();
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, [qc, router]);
  return <AuthContext.Provider value={{ session, ready }}>{children}</AuthContext.Provider>;
}