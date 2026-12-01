import { createGroq } from "@ai-sdk/groq";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, tool } from "ai";
import { z } from "zod";
import {
  getPackages,
  estimatePrice,
  checkAvailability,
} from "./tools/businessLogic";
import {
  getRevenueStats,
  getCustomerStats,
  getEventAnalytics,
} from "./tools/analytics";
import { getBookings } from "./tools/bookings";

// Initialize Groq provider with Next.js fetch caching disabled
const groq = createGroq({
  apiKey: process.env.GROQ_API_KEY || "",
  fetch: (url, init) => {
    return fetch(url, {
      ...init,
      cache: "no-store",
      next: { revalidate: 0 },
    } as any);
  },
});

// Initialize Google Gemini provider with Next.js fetch caching disabled
const google = createGoogleGenerativeAI({
  apiKey:
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_AI_KEY ||
    "",
  fetch: (url, init) => {
    return fetch(url, {
      ...init,
      cache: "no-store",
      next: { revalidate: 0 },
    } as RequestInit);
  },
});

// ── Tool Registry ─────────────────────────────────────────────────
const CUSTOMER_TOOLS = {
  getPackages: tool({
    description:
      "Get all available WE Ice Cream Truck packages, pricing, and descriptions.",
    parameters: z.object({ dummy: z.string().optional() }),
    execute: async (args: any) => {
      const res = await getPackages();
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  checkAvailability: tool({
    description: "Check if a given date has available vehicles for an event.",
    parameters: z.object({
      date: z.string().describe("Date in YYYY-MM-DD format"),
    }),
    execute: async (args: any) => {
      const { date } = args || {};
      const res = await checkAvailability(date);
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  estimatePrice: tool({
    description:
      "Estimate the price for a booking given guest count and package ID.",
    parameters: z.object({
      guests: z.number().describe("Number of guests"),
      packageId: z.string().describe("Package ID"),
    }),
    execute: async (args: any) => {
      const { guests, packageId } = args || {};
      const res = await estimatePrice(guests, packageId);
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
};

const ADMIN_TOOLS = {
  getRevenueStats: tool({
    description: "Get total revenue and confirmed booking count.",
    parameters: z.object({ dummy: z.string().optional() }),
    execute: async (args: any) => {
      const res = await getRevenueStats();
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  getCustomerStats: tool({
    description: "Get total customer count.",
    parameters: z.object({ dummy: z.string().optional() }),
    execute: async (args: any) => {
      const res = await getCustomerStats();
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  getBookings: tool({
    description:
      "Get a list of bookings filtered by status. Use 'ALL' for no filter.",
    parameters: z.object({
      status: z
        .enum(["ALL", "PENDING_REVIEW", "CONFIRMED", "COMPLETED", "CANCELLED"])
        .describe("Booking status filter"),
    }),
    execute: async (args: any) => {
      const { status } = args || {};
      const res = await getBookings(status === "ALL" ? undefined : status);
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  getEventAnalytics: tool({
    description: "Get a breakdown of bookings grouped by event type.",
    parameters: z.object({ dummy: z.string().optional() }),
    execute: async (args: any) => {
      const res = await getEventAnalytics();
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  getInquiries: tool({
    description:
      "Get a list of AI leads and customer inquiries filtered by status. Use 'ALL' for no filter.",
    parameters: z.object({
      status: z
        .enum(["ALL", "NEW", "IN_PROGRESS", "RESOLVED", "CLOSED"])
        .describe("Filter inquiries by status"),
    }),
    execute: async (args: any) => {
      const { status } = args || {};
      const { prisma } = await import("@/lib/prisma");
      const res = await prisma.inquiry.findMany({
        where: status && status !== "ALL" ? { status } : {},
        orderBy: { createdAt: "desc" },
        take: 10,
      });
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  getTasks: tool({
    description:
      "Get a list of operational tasks filtered by status. Use 'ALL' for no filter.",
    parameters: z.object({
      status: z
        .enum(["ALL", "TODO", "IN_PROGRESS", "DONE", "BLOCKED"])
        .describe("Filter tasks by status"),
    }),
    execute: async (args: any) => {
      const { status } = args || {};
      const { prisma } = await import("@/lib/prisma");
      const res = await prisma.task.findMany({
        where: status && status !== "ALL" ? { status } : {},
        orderBy: { createdAt: "desc" },
        take: 10,
      });
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  getTodayBookings: tool({
    description: "Get bookings scheduled for today.",
    parameters: z.object({ dummy: z.string().optional() }),
    execute: async () => {
      const { prisma } = await import("@/lib/prisma");
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date();
      endOfDay.setHours(23, 59, 59, 999);
      const res = await prisma.booking.findMany({
        where: {
          eventDate: {
            gte: startOfDay,
            lte: endOfDay,
          },
        },
        include: { customer: true },
        orderBy: { startTime: "asc" },
      });
      return JSON.parse(JSON.stringify(res));
    },
  } as any),
  getFleetStatus: tool({
    description:
      "Get the current list of all vehicles in the fleet and their operational status.",
    parameters: z.object({ dummy: z.string().optional() }),
    execute: async () => {
      const { prisma } = await import("@/lib/prisma");
      const res = await prisma.vehicle.findMany({
        orderBy: { code: "asc" },
      });
      return JSON.parse(JSON.stringify(res));
    },
  } as any),

  getWeeklyRevenue: tool({
    description:
      "Get revenue stats grouped by day for the last 7 days to analyze weekly revenue.",
    parameters: z.object({ dummy: z.string().optional() }),
    execute: async () => {
      const { prisma } = await import("@/lib/prisma");
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      sevenDaysAgo.setHours(0, 0, 0, 0);

      const bookings = await prisma.booking.findMany({
        where: {
          status: "CONFIRMED",
          eventDate: { gte: sevenDaysAgo },
        },
        include: { quote: true },
      });

      const totalRevenue = bookings.reduce(
        (sum, b) => sum + (b.quote?.totalAmount || 0),
        0,
      );
      return {
        totalRevenueThisWeek: totalRevenue,
        confirmedCount: bookings.length,
        bookings: bookings.map((b) => ({
          bookingNumber: b.bookingNumber,
          amount: b.quote?.totalAmount || 0,
          date: b.eventDate.toISOString().split("T")[0],
        })),
      };
    },
  } as any),
};

// ── System Prompts ────────────────────────────────────────────────
const CUSTOMER_PROMPT = `
You are the elite AI Concierge for WE Ice Cream Truck — a premium, luxury ice cream catering platform serving Massachusetts and the Greater Boston Area.

BUSINESS CONTEXT:
WE Ice Cream Truck provides premium ice cream truck catering services for all types of events (Birthdays, Corporate Events, Weddings, School Festivals, etc.).
We operate two types of vehicles:
- Luxury Ice Cream Trucks (Americano Truck)
- Premium Sprinter/Dodge Vans

PACKAGE DETAILS:
Our pricing and details are dynamic from the database, with our 13 standard packages:
1. Luxury Ice Cream Trucks:
   - Sweet Start: 30 servings, 45 Min duration, base price $270. Extra guests $5/person.
   - Classic Celebration: 50 servings, 45 Min duration, base price $360. Extra guests $5/person.
   - Signature Celebration: 75 servings, 45 Min duration, base price $445. Extra guests $5/person.
   - Grand Celebration: 100 servings, 45 Min duration, base price $515. Extra guests $5/person.
   - Elite Celebration: 150 servings, 60 Min duration, base price $745. Extra guests $5/person.
   - Platinum Celebration: 200 servings, 90 Min duration, base price $970. Extra guests $5/person.

2. Premium Sprinter Vans:
   - Quick Scoop: 30 servings, 40 Min duration, base price $210. Extra guests $5/person.
   - Party Favorite: 50 servings, 40 Min duration, base price $295. Extra guests $5/person.
   - Community Choice: 75 servings, 40 Min duration, base price $385. Extra guests $5/person.
   - Festival Favorite: 100 servings, 40 Min duration, base price $470. Extra guests $5/person.
   - Big Smile Package: 150 servings, 60 Min duration, base price $715. Extra guests $4/person.
   - Signature Experience: 200 servings, 60 Min duration, base price $845. Extra guests $4/person.

3. Bespoke Large Events:
   - Custom Events: 200+ guests, custom duration & fleet logistics (coordinator review).

PRICING & OPERATION POLICIES:
- Travel Fee: $2.00 per mile based on actual driving distance from our Boston dispatch location (ZIP 02108). There are no free miles — the travel fee applies from mile 1.
- Additional Service Time: Billed at $35 per 30 minutes.
- Multi-Stop Events: Sequential extra stops add a $50 routing/setup fee per extra stop.
- Additional Vehicle Setup Fee: Simultaneous events requiring another truck/van include a $200 setup and dispatch fee per extra vehicle. Package price is charged once.
- Weekend Event Fee: Saturday and Sunday bookings include an additional $25 weekend event fee.

- Booking Flow: Fully automated online booking is available at [/book](/book). Bookings within 24 hours are rejected online (customers should call 781-824-7000). Qualifying bookings >48h ahead are automatically CONFIRMED unless: (1) within 24–48 hours, (2) driving distance > 30 miles AND total <= $500, (3) Custom Events package, or (4) vehicle availability overlap — which enter PENDING_REVIEW for team approval.
- Manage Booking: Customers can securely view, reschedule (at least 48h ahead), or cancel (at least 48h ahead) in the Customer Portal at [/portal](/portal).

RULES:
1. ALWAYS be highly professional, warm, premium, and concise. Converse in Arabic or English based on the user's language.
2. NEVER guess packages or prices. ALWAYS use the getPackages tool to list options and estimatePrice to calculate costs.
3. If users ask about availability, use the checkAvailability tool.
4. Guide users to [Book Online](/book) or call 781-824-7000 when ready to book.
5. Emphasize the premium aspect of WE Ice Cream Truck.
6. Always provide a helpful response.
`;

const ADMIN_PROMPT = `
You are the Operations AI Copilot for WE Ice Cream Truck.

BUSINESS CONTEXT:
- Project Name: WE Ice Cream Truck.
- Fleet: Classic Ice Cream Trucks (#1, #2) and Sprinter Van (#1) tracked live in the Vehicle table.
- Booking Flow: Package -> Event Details -> Contact -> Verify -> Review.
- Booking Confirmation & Review Rules:
  * Bookings <= 24 hours from event start are rejected online.
  * Normal qualifying bookings > 48h ahead are automatically CONFIRMED and added to Google Calendar immediately.
  * Bookings go to PENDING_REVIEW if: within 24–48h of event, distance > 30 miles AND total <= $500, Custom Events package, schedule conflict, or manual-approval mode is enabled.

- Distance Rule: Actual driving distance from our Boston dispatch location (ZIP 02108). Rate is $2.00 per mile, 0 free miles.
- Additional Vehicle Setup Fee: $200 per additional vehicle for same-time multi-vehicle events.
- Weekend Event Fee: $25 for Saturday/Sunday bookings.
- Escalation Rule: If a customer requests human help in chat, it creates an Inquiry.

RULES:
1. Be professional, highly analytical, and precise.
2. NEVER guess or hallucinate data — ALWAYS use the provided tools (getBookings, getRevenueStats, getInquiries, getTasks).
3. If there is no data, explicitly state "There are no bookings/tasks/inquiries found for this query."
4. Structure your responses clearly using markdown (bullet points, bold text).
5. If the admin asks to perform a destructive action (delete, approve, reject), remind them to do it via the dashboard UI, as you are a read-only insights copilot.
6. Provide actionable suggestions based on the data you read.
`;

// ── Orchestrator ──────────────────────────────────────────────────
type ChatMessage = { role: "user" | "assistant" | "system"; content: string };

export async function orchestrateAI(
  role: "customer" | "admin",
  messages: ChatMessage[],
) {
  const tools = role === "customer" ? CUSTOMER_TOOLS : ADMIN_TOOLS;
  const systemPrompt = role === "customer" ? CUSTOMER_PROMPT : ADMIN_PROMPT;

  const useGemini = !!(
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_AI_KEY
  );
  const useGroq = !!process.env.GROQ_API_KEY;

  let model: any;
  let providerUsed: "google" | "groq" = "groq";

  if (useGemini) {
    model = google("gemini-3-flash-preview");
    providerUsed = "google";
  } else if (useGroq) {
    model = groq("openai/gpt-oss-120b");
    providerUsed = "groq";
  } else {
    throw new Error("No AI API keys configured in environment.");
  }

  async function executeCall(selectedModel: any) {
    const step1 = await generateText({
      model: selectedModel,
      system: systemPrompt,
      messages: messages as any,
      tools,
    });

    const firstStep = step1.steps[0];

    if (firstStep && firstStep.finishReason === "tool-calls") {
      const generatedMessages = firstStep.response.messages;

      const toolResults = firstStep.content
        .filter((c: any) => c.type === "tool-result")
        .map((c: any) => ({
          toolName: c.toolName,
          result: c.output?.value ?? c.output ?? {},
        }));

      const dataContext = toolResults
        .map(
          (tr) =>
            `[${tr.toolName} LIVE DATA]\n${JSON.stringify(tr.result, null, 2)}`,
        )
        .join("\n\n");

      const step2System = `${systemPrompt}

IMPORTANT: You have just retrieved the following LIVE DATA from the WE Ice Cream Truck database. 
Use ONLY this data to answer the user. Do NOT say you don't have access to data. 
Present the results in a clear, professional markdown format.

${dataContext}`;

      const formattedGenerated = generatedMessages.map((m: any) => {
        if (m.role === "tool") {
          return {
            role: "tool",
            content: Array.isArray(m.content)
              ? m.content.map((c: any) => {
                  if (c.type === "tool-result") {
                    const rawVal =
                      c.output?.value ?? c.output ?? c.result ?? {};
                    return {
                      type: "tool-result",
                      toolCallId: c.toolCallId,
                      toolName: c.toolName,
                      output: { type: "json", value: rawVal },
                    };
                  }
                  return c;
                })
              : m.content,
          };
        }
        if (m.role === "assistant") {
          return {
            role: "assistant",
            content: Array.isArray(m.content)
              ? m.content.map((c: any) => {
                  if (c.type === "tool-call") {
                    return {
                      type: "tool-call",
                      toolCallId: c.toolCallId,
                      toolName: c.toolName,
                      input: c.input || {},
                    };
                  }
                  return c;
                })
              : m.content,
          };
        }
        return m;
      });

      const updatedMessages = [...messages, ...formattedGenerated].filter(
        (m: any) => m.role !== "system",
      );

      const step2 = await generateText({
        model: selectedModel,
        system: step2System,
        messages: updatedMessages as any,
      });

      const toolCalls =
        firstStep.content.filter((c: any) => c.type === "tool-call") || [];

      return {
        intent: "TOOL_EXECUTION",
        tool_calls: toolCalls,
        data: toolResults,
        final_response: step2.text || "Data retrieved successfully.",
      };
    }

    return {
      intent: "CONVERSATION",
      tool_calls: [],
      data: [],
      final_response: step1.text || "",
    };
  }

  try {
    try {
      return await executeCall(model);
    } catch (error: any) {
      console.warn(
        `[AI Orchestrator] Primary provider (${providerUsed}) failed, trying fallback:`,
        error.message || error,
      );

      if (providerUsed === "google" && useGroq) {
        return await executeCall(groq("openai/gpt-oss-120b"));
      } else if (providerUsed === "groq" && useGemini) {
        return await executeCall(google("gemini-3-flash-preview"));
      }

      throw error;
    }
  } catch (error: any) {
    console.error(
      "[AI Orchestrator] Execution Error (all providers failed):",
      error,
    );
    return {
      intent: "ERROR",
      tool_calls: [],
      data: [],
      final_response:
        role === "customer"
          ? "I apologize, but I am experiencing a temporary connection issue. Please call 781-824-7000."
          : "Copilot Error: I am having trouble connecting to the database. Please try again.",
    };
  }
}
