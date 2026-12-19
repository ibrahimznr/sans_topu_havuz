import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import "@/theme.css";
import App from "@/App";
import SharedCouponPage from "@/components/coupon/SharedCouponPage";
import ConfirmBar from "@/components/ConfirmBar";

// ?kupon=<bağlantı> ile açılırsa yalnızca salt okunur paylaşılan kupon sayfası gösterilir
const sharedToken = new URLSearchParams(window.location.search).get("kupon");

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
      {sharedToken ? <SharedCouponPage token={sharedToken} /> : <App />}
      <ConfirmBar />
    </QueryClientProvider>
  </React.StrictMode>,
);
