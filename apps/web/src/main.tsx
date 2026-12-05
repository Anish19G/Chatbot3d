import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./index.css";
import { tokenStore } from "./lib/api";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/Login";
import { OverviewPage } from "./pages/Overview";
import { InboxPage } from "./pages/Inbox";
import { CallsPage } from "./pages/Calls";
import { TasksPage } from "./pages/Tasks";
import { KnowledgePage } from "./pages/Knowledge";
import { AgentPage } from "./pages/Agent";
import { ChannelsPage } from "./pages/Channels";
import { PlaygroundPage } from "./pages/Playground";
import { GetStartedPage } from "./pages/GetStarted";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true, retry: 1 } },
});

/** Redirects to /login when there is no token. */
function RequireAuth() {
  return tokenStore.get() ? <Layout /> : <Navigate to="/login" replace />;
}

const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    path: "/",
    element: <RequireAuth />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: "start", element: <GetStartedPage /> },
      { path: "inbox", element: <InboxPage /> },
      { path: "inbox/:id", element: <InboxPage /> },
      { path: "calls", element: <CallsPage /> },
      { path: "tasks", element: <TasksPage /> },
      { path: "knowledge", element: <KnowledgePage /> },
      { path: "agent", element: <AgentPage /> },
      { path: "channels", element: <ChannelsPage /> },
      { path: "playground", element: <PlaygroundPage /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
