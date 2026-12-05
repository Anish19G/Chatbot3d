/**
 * Live updates: subscribes to the API's Server-Sent Events stream and
 * refreshes the affected React Query caches, so the inbox, calls and tasks
 * update the moment a customer writes or a call ends.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { tokenStore } from "./api";

export function useLiveUpdates() {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const token = tokenStore.get();
    if (!token) return;
    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    const refresh = (keys: string[][]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener("message.created", (e) => {
      const { conversationId } = JSON.parse((e as MessageEvent).data);
      refresh([["conversations"], ["conversation", conversationId]]);
    });
    es.addEventListener("message.updated", (e) => {
      const { conversationId } = JSON.parse((e as MessageEvent).data);
      refresh([["conversation", conversationId]]);
    });
    es.addEventListener("conversation.updated", () => refresh([["conversations"], ["conversation"], ["overview"]]));
    es.addEventListener("call.updated", () => refresh([["calls"], ["overview"]]));
    es.addEventListener("action.created", () => refresh([["actions"], ["overview"]]));
    return () => es.close();
  }, [qc]);

  return connected;
}
