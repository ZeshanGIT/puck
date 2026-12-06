/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as alerts from "../alerts.js";
import type * as answers from "../answers.js";
import type * as botMessages from "../botMessages.js";
import type * as bots from "../bots.js";
import type * as clients from "../clients.js";
import type * as delivery from "../delivery.js";
import type * as device from "../device.js";
import type * as files from "../files.js";
import type * as http from "../http.js";
import type * as lib_alertAccess from "../lib/alertAccess.js";
import type * as lib_alertFields from "../lib/alertFields.js";
import type * as lib_alertHistory from "../lib/alertHistory.js";
import type * as lib_attachments from "../lib/attachments.js";
import type * as lib_botActivity from "../lib/botActivity.js";
import type * as lib_botMessageRules from "../lib/botMessageRules.js";
import type * as lib_botSettings from "../lib/botSettings.js";
import type * as lib_builtInBot from "../lib/builtInBot.js";
import type * as lib_clientAuth from "../lib/clientAuth.js";
import type * as lib_clientRules from "../lib/clientRules.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_deliveryRetry from "../lib/deliveryRetry.js";
import type * as lib_deviceAuth from "../lib/deviceAuth.js";
import type * as lib_fcm from "../lib/fcm.js";
import type * as lib_liveRules from "../lib/liveRules.js";
import type * as lib_ownership from "../lib/ownership.js";
import type * as lib_pairingRules from "../lib/pairingRules.js";
import type * as lib_pushTargets from "../lib/pushTargets.js";
import type * as live from "../live.js";
import type * as migrations from "../migrations.js";
import type * as push from "../push.js";
import type * as timers from "../timers.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  alerts: typeof alerts;
  answers: typeof answers;
  botMessages: typeof botMessages;
  bots: typeof bots;
  clients: typeof clients;
  delivery: typeof delivery;
  device: typeof device;
  files: typeof files;
  http: typeof http;
  "lib/alertAccess": typeof lib_alertAccess;
  "lib/alertFields": typeof lib_alertFields;
  "lib/alertHistory": typeof lib_alertHistory;
  "lib/attachments": typeof lib_attachments;
  "lib/botActivity": typeof lib_botActivity;
  "lib/botMessageRules": typeof lib_botMessageRules;
  "lib/botSettings": typeof lib_botSettings;
  "lib/builtInBot": typeof lib_builtInBot;
  "lib/clientAuth": typeof lib_clientAuth;
  "lib/clientRules": typeof lib_clientRules;
  "lib/crypto": typeof lib_crypto;
  "lib/deliveryRetry": typeof lib_deliveryRetry;
  "lib/deviceAuth": typeof lib_deviceAuth;
  "lib/fcm": typeof lib_fcm;
  "lib/liveRules": typeof lib_liveRules;
  "lib/ownership": typeof lib_ownership;
  "lib/pairingRules": typeof lib_pairingRules;
  "lib/pushTargets": typeof lib_pushTargets;
  live: typeof live;
  migrations: typeof migrations;
  push: typeof push;
  timers: typeof timers;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
