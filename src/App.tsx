import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./layout/AppLayout";
import { ReportLayout } from "./layout/ReportLayout";
import { DashboardPage } from "./pages/DashboardPage";
import { PosPage } from "./pages/PosPage";
import { CatalogPage } from "./pages/CatalogPage";
import { ClientsPage } from "./pages/ClientsPage";
import { OrdersPage } from "./pages/OrdersPage";
import { SalesPage } from "./pages/SalesPage";
import { SalesReportPage } from "./pages/SalesReportPage";
import { CommissionsPage } from "./pages/CommissionsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { DamagesPage } from "./pages/DamagesPage";
import { BranchOutboundPage } from "./pages/BranchOutboundPage";
import { WarrantyPage } from "./pages/WarrantyPage";
import { PublicCatalogPage } from "./pages/PublicCatalogPage";

export default function App() {
  return (
    <Routes>
      <Route
        path="/vitrina/:slug/sin-precios/material/:materialSlug"
        element={<PublicCatalogPage showPrices={false} />}
      />
      <Route
        path="/vitrina/:slug/material/:materialSlug"
        element={<PublicCatalogPage showPrices={true} />}
      />
      <Route
        path="/vitrina/:slug/sin-precios"
        element={<PublicCatalogPage showPrices={false} />}
      />
      <Route
        path="/vitrina/:slug"
        element={<PublicCatalogPage showPrices={true} />}
      />
      <Route path="/reportes" element={<ReportLayout />}>
        <Route index element={<SalesReportPage />} />
      </Route>
      <Route path="/" element={<AppLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="pos" element={<PosPage />} />
        <Route path="catalogo" element={<CatalogPage />} />
        <Route path="clientes" element={<ClientsPage />} />
        <Route path="pedidos" element={<OrdersPage />} />
        <Route path="ventas" element={<SalesPage />} />
        <Route path="comisiones" element={<CommissionsPage />} />
        <Route path="danos" element={<DamagesPage />} />
        <Route path="salidas" element={<BranchOutboundPage />} />
        <Route path="garantias" element={<WarrantyPage />} />
        <Route path="ajustes" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
