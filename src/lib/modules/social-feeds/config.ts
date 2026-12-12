import { z } from "zod";
import { defineModule } from "../types";

export const socialFeedsConfigSchema = z.object({
  pinterest: z.boolean().default(true),
  meta: z.boolean().default(true),
  tiktok: z.boolean().default(true),
});

export type SocialFeedsConfig = z.infer<typeof socialFeedsConfigSchema>;

export const socialFeedsModule = defineModule({
  id: "social-feeds",
  name: "Social and catalog feeds",
  category: "feeds",
  description: "Pinterest, Meta, and TikTok catalog feeds for this store. Turn the module on, then turn each channel on or off.",
  defaultEnabled: false,
  configSchema: socialFeedsConfigSchema,
  secretFields: [],
  hooks: {
    routes: [
      { method: "GET", path: "/feeds/pinterest.xml", description: "Pinterest catalog RSS." },
      { method: "GET", path: "/feeds/meta.csv", description: "Meta Commerce Manager CSV." },
      { method: "GET", path: "/feeds/tiktok.csv", description: "TikTok catalog CSV." },
    ],
  },
});

export type SocialChannel = "pinterest" | "meta" | "tiktok";

export function socialFeedDecision(moduleEnabled: boolean, channelEnabled: boolean): "ok" | "module_off" | "channel_off" {
  if (!moduleEnabled) return "module_off";
  if (!channelEnabled) return "channel_off";
  return "ok";
}
