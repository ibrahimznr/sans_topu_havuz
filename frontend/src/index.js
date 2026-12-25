import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import "@/theme.css";
import App from "@/App";
import SharedCouponPage from "@/components/coupon/SharedCouponPage";
import SharedIddaaPage from "@/components/iddaa/SharedIddaaPage";
import LegalPage from "@/components/site/LegalPage";
import ConfirmBar from "@/components/ConfirmBar";

// ?kupon=<bağlantı> ile açılırsa yalnızca salt okunur paylaşılan kupon sayfası gösterilir
const params = new URLSearchParams(window.location.search);
const sharedToken = params.get("kupon");
const sharedIddaaToken = params.get("iddaa"); // ?iddaa=<bağlantı>: paylaşılan iddaa kuponu

const legalKind = params.get("metin"); // ?metin=sozlesme: yayındaki yasal metin

// /admin: yönetim paneli ayrı paket olarak iner, site ziyaretçileri yüklemez
const AdminApp = lazy(() => import("@/admin/AdminApp"));
const isAdmin = /^\/admin\/?$/.test(window.location.pathname);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      {isAdmin ? <Suspense fallback={null}><AdminApp /></Suspense> : legalKind ? <LegalPage kind={legalKind} /> : sharedToken ? <SharedCouponPage token={sharedToken} /> : sharedIddaaToken ? <SharedIddaaPage token={sharedIddaaToken} /> : <App />}
      <ConfirmBar />
    </QueryClientProvider>
  </React.StrictMode>,
);
