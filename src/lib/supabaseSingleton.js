import { createClient } from "@supabase/supabase-js";
import { getAdapter } from "../data/store";

const supaUrl = import.meta.env.VITE_SUPABASE_URL || "https://sqbrczfojykfhfugbisr.supabase.co";
const supaKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_2sr3UUxFtn5ypkr8tCHWpA_Oxr6FMdl";

let fallbackClient = null;

/**
 * Returns the active shared Supabase client singleton so multiple GoTrueClient
 * instances never contend over the same auth storage key.
 */
export function getSupabaseClient() {
  const adapterClient = getAdapter()?.supabase;
  if (adapterClient) return adapterClient;
  if (!fallbackClient) {
    fallbackClient = createClient(supaUrl, supaKey);
  }
  return fallbackClient;
}
