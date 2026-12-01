import { NextRequest } from "next/server";
import { BUSINESS_CONFIG } from "@/lib/config";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import zipcodes from "zipcodes";
import {
  sendBookingConfirmedEmail,
  sendBookingPendingReviewEmail,
  sendCustomQuoteEmail,
  sendOwnerNewBookingEmail,
  sendOwnerRequiresApprovalEmail,
} from "@/lib/email";
import { routingProvider, BASE_LOCATION, isValidMACoordinate } from "@/lib/maps";
import { googleCalendarService } from "@/lib/google-calendar";
import { getSettings } from "@/lib/settings";
import { checkIpRateLimit, getClientIp } from "@/lib/otp-guard";
import {
  extractDateYMD,
  getEventStartUtc,
  isWeekendDate,
} from "@/lib/event-time";
import { checkAvailability } from "@/lib/availability";
import { z } from "zod";

const ChatBookingArgsSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().min(7).max(25),
  eventDate: z.string().trim().min(8).max(30),
  startTime: z.string().trim().min(1).max(20),
  eventType: z.string().trim().min(1).max(80),
  packageId: z.string().trim().min(1).max(100),
  address: z.string().trim().min(2).max(200),
  city: z.string().trim().min(1).max(100),
  zip: z.string().trim().regex(/^\d{5}$/, "Valid 5-digit ZIP code required"),
  guests: z.coerce.number().int().min(1).max(5000),
});

async function calculateDrivingDistanceMiles(zip: string): Promise<number> {
  const lookup = zipcodes.lookup(zip.trim());
  if (!lookup || !isValidMACoordinate(lookup.latitude, lookup.longitude)) {
    throw new Error("Invalid or out-of-range ZIP code");
  }
  const distanceMiles = await routingProvider.getDrivingDistanceMiles(
    BASE_LOCATION.lat,
    BASE_LOCATION.lng,
    lookup.latitude,
    lookup.longitude,
  );
  return Math.round(Math.min(distanceMiles, 200) * 10) / 10;
}

const DISTANCE_TOOL = {
  type: "function" as const,
  function: {
    name: "calculateDistance",
    description:
      "Calculate the actual road driving distance in miles from our Boston dispatch center (ZIP 02108) to the event ZIP code and compute the travel fee ($2.00/mile from mile 1, 0 free miles).",
    parameters: {
      type: "object",
      properties: {
        zip: {
          type: "string",
          description: "The 5-digit Massachusetts ZIP code of the event",
        },
      },
      required: ["zip"],
    },
  },
};

const BOOKING_TOOL = {
  type: "function" as const,
  function: {
    name: "createBookingRequest",
    description:
      "Prepare a booking summary for customer confirmation when ALL required details have been explicitly provided AND the customer is logged in.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Customer's full name" },
        email: { type: "string", description: "Customer's email address" },
        phone: { type: "string", description: "Customer's phone number" },
        eventDate: {
          type: "string",
          description: "Future event date in YYYY-MM-DD format",
        },
        startTime: {
          type: "string",
          description: "Event start time in 24-hour format, e.g. '14:00'",
        },
        eventType: { type: "string", description: "Type of event" },
        packageId: { type: "string", description: "Package slug from the list" },
        address: { type: "string", description: "Event street address" },
        city: { type: "string", description: "Event city" },
        zip: { type: "string", description: "5-digit event ZIP code" },
        guests: { type: "number", description: "Estimated number of guests" },
      },
      required: [
        "name",
        "email",
        "phone",
        "eventDate",
        "startTime",
        "eventType",
        "packageId",
        "address",
        "city",
        "zip",
        "guests",
      ],
    },
  },
};

function getConfiguredProviders(): { url: string; key: string; model: string }[] {
  const list: { url: string; key: string; model: string }[] = [];
  if (process.env.GROQ_API_KEY) {
    list.push({
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: "openai/gpt-oss-120b",
    });
  }
  if (process.env.OPENROUTER_API_KEY) {
    list.push({
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: process.env.OPENROUTER_API_KEY,
      model: "openai/gpt-4o-mini",
    });
  }
  const geminiKey =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_AI_KEY;
  if (geminiKey) {
    list.push({
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      key: geminiKey,
      model: "gemini-3-flash-preview",
    });
  }
  if (process.env.OPENAI_API_KEY) {
    list.push({
      url: "https://api.openai.com/v1/chat/completions",
      key: process.env.OPENAI_API_KEY,
      model: "gpt-4o-mini",
    });
  }
  return list;
}

async function callChatCompletion(
  providers: { url: string; key: string; model: string }[],
  body: Record<string, unknown>,
): Promise<Response | null> {
  for (const p of providers) {
    try {
      const res = await fetch(p.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${p.key}`,
        },
        body: JSON.stringify({ ...body, model: p.model }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) return res;
      console.warn(`[Chat AI] Provider ${p.model} failed: HTTP ${res.status}`);
    } catch (e) {
      console.warn(`[Chat AI] Provider ${p.model} error:`, e);
    }
  }
  return null;
}

async function handleBookingTool(
  rawArgs: unknown,
  sessionEmail: string,
): Promise<{
  success: boolean;
  bookingNumber?: string;
  status?: string;
  error?: string;
}> {
  try {
    const parsed = ChatBookingArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          "Please check your event details and try again.",
      };
    }

    const args = parsed.data;
    const rawDate = new Date(args.eventDate);
    if (Number.isNaN(rawDate.getTime())) {
      return {
        success: false,
        error: "Please provide a valid future date (YYYY-MM-DD).",
      };
    }

    const ymd = extractDateYMD(args.eventDate);
    const eventDateObj = new Date(`${ymd}T12:00:00.000Z`);
    const eventStartUtc = getEventStartUtc(ymd, args.startTime);
    const hoursUntilEvent =
      (eventStartUtc.getTime() - Date.now()) / (1000 * 60 * 60);

    if (hoursUntilEvent <= 24) {
      return {
        success: false,
        error:
          "Bookings cannot be placed online within 24 hours of the event start time. Please call 781-824-7000.",
      };
    }

    const pkg = await prisma.package.findFirst({
      where: {
        OR: [{ id: args.packageId }, { slug: args.packageId }],
        deletedAt: null,
        isActive: true,
      },
    });
    if (!pkg) {
      return {
        success: false,
        error: "Selected package was not found. Please pick an active package.",
      };
    }

    const settings = await getSettings();
    const ratePerMile = parseFloat(settings.travelFeePerMile || "2.00") || 2.0;

    let distanceMiles = 0;
    try {
      distanceMiles = await calculateDrivingDistanceMiles(args.zip);
    } catch {
      return {
        success: false,
        error: "Please enter a valid 5-digit Massachusetts ZIP code.",
      };
    }

    const travelFee = Math.round(distanceMiles * ratePerMile * 100) / 100;
    const isCustom = pkg.serviceType === "CUSTOM";
    const basePrice = pkg.price;
    const pkgServings = pkg.servings;
    const extraGuestPrice = pkg.extraGuestPrice ?? 5;
    const extraGuests = Math.max(0, args.guests - pkgServings);
    const extraGuestsFee = extraGuests * extraGuestPrice;
    const weekendFee = isWeekendDate(ymd) ? 25 : 0;
    const totalAmount = isCustom
      ? 0
      : Math.round((basePrice + travelFee + extraGuestsFee + weekendFee) * 100) /
        100;

    const availability = await checkAvailability(
      ymd,
      args.startTime,
      pkg.durationMins || 45,
      pkg.serviceType,
    );

    if (availability.blocked) {
      return {
        success: false,
        error:
          "That time slot is currently blocked/unavailable. Please select another time or call 781-824-7000.",
      };
    }

    let bookingStatus = "CONFIRMED";
    let pendingReason = "";
    if (isCustom) {
      bookingStatus = "PENDING_REVIEW";
      pendingReason = "Custom event package requires coordinator quote.";
    } else if (settings.bookingAutoApprove === "false") {
      bookingStatus = "PENDING_REVIEW";
      pendingReason = "Manual team approval is enabled.";
    } else if (!availability.available) {
      bookingStatus = "PENDING_REVIEW";
      pendingReason =
        "Vehicle availability for that time slot requires dispatcher confirmation.";
    } else if (totalAmount <= 500 && distanceMiles > 30) {
      bookingStatus = "PENDING_REVIEW";
      pendingReason = `Distance (${distanceMiles.toFixed(1)} mi) exceeds 30 miles for orders under $500.`;
    } else if (hoursUntilEvent <= 48) {
      bookingStatus = "PENDING_REVIEW";
      pendingReason = "Short-notice booking (24–48h) requires quick confirmation.";
    }

    const [firstName, ...lastNames] = args.name.split(/\s+/);
    const lastName = lastNames.join(" ") || "Guest";
    const emailToUse = sessionEmail.trim().toLowerCase();

    let customer = await prisma.customer.findFirst({
      where: { email: emailToUse },
    });
    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          firstName,
          lastName,
          email: emailToUse,
          phone: args.phone,
          address: args.address,
          city: args.city,
          zip: args.zip,
        },
      });
    }

    const bookingNumber = `BK-${Math.floor(100000 + Math.random() * 900000)}`;

    const booking = await prisma.booking.create({
      data: {
        bookingNumber,
        customerId: customer.id,
        packageId: pkg.id,
        status: bookingStatus,
        eventDate: eventDateObj,
        startTime: args.startTime,
        durationMins: pkg.durationMins || 45,
        address: args.address,
        city: args.city,
        zip: args.zip,
        guests: args.guests,
        eventType: args.eventType,
        notes: "Booked via AI Chat Assistant",
        totalAmount,
        additionalStops: 0,
        additionalStopsFee: 0,
      },
    });

    await prisma.quote.create({
      data: {
        bookingId: booking.id,
        basePrice,
        distanceMiles,
        travelFee,
        overtimeFee: 0,
        totalAmount,
        snapshotJson: JSON.stringify({
          packageId: pkg.id,
          packageName: pkg.name,
          packagePrice: basePrice,
          distanceMiles,
          travelFee,
          includedGuests: pkgServings,
          includedServiceMins: pkg.durationMins,
          additionalGuests: extraGuests,
          extraGuestPrice,
          additionalGuestsFee: extraGuestsFee,
          weekendFee,
          estimatedTotal: totalAmount,
        }),
      },
    });

    const fullBooking = await prisma.booking.findUnique({
      where: { id: booking.id },
      include: {
        customer: true,
        package: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });

    if (isCustom) {
      await sendCustomQuoteEmail(
        emailToUse,
        firstName,
        bookingNumber,
        booking.id,
      ).catch(console.error);
    } else if (bookingStatus === "CONFIRMED") {
      await sendBookingConfirmedEmail(
        emailToUse,
        firstName,
        bookingNumber,
        { packageName: pkg.name, totalAmount },
        booking.id,
      ).catch(console.error);
    } else {
      await sendBookingPendingReviewEmail(
        emailToUse,
        firstName,
        bookingNumber,
        pendingReason,
        booking.id,
      ).catch(console.error);
    }

    if (bookingStatus === "CONFIRMED" && fullBooking) {
      try {
        await googleCalendarService.createBookingEvent(fullBooking as any);
      } catch (gcalErr) {
        console.error("[Google Calendar Sync Error in AI Chat]:", gcalErr);
      }
    }

    if (fullBooking) {
      if (bookingStatus === "PENDING_REVIEW") {
        await sendOwnerRequiresApprovalEmail(fullBooking).catch(console.error);
      } else {
        await sendOwnerNewBookingEmail(fullBooking).catch(console.error);
      }
    }

    return { success: true, bookingNumber, status: bookingStatus };
  } catch (error) {
    console.error("AI Booking Error:", error);
    return { success: false, error: "Failed to complete booking." };
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkIpRateLimit(`chat:${ip}`, 30, 15 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json(
        { text: "You're sending messages a bit too quickly. Please wait a moment." },
        { status: 429 },
      );
    }

    const body = await req.json();
    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const safeMessages = rawMessages
      .slice(-20)
      .filter(
        (m: unknown): m is { role: "user" | "assistant"; content: string } =>
          typeof m === "object" &&
          m !== null &&
          ((m as { role?: unknown }).role === "user" ||
            (m as { role?: unknown }).role === "assistant") &&
          typeof (m as { content?: unknown }).content === "string",
      )
      .map((m: { role: "user" | "assistant"; content: string }) => ({
        role: m.role,
        content: m.content.slice(0, 2000),
      }));

    if (safeMessages.length === 0) {
      return Response.json({ text: "Hi there! How can I help with your ice cream truck event?" });
    }

    const session = await getServerSession(authOptions);
    const settings = await getSettings();
    const ratePerMile = parseFloat(settings.travelFeePerMile || "2.00") || 2.0;

    let userState =
      "User Status: LOGGED OUT. The user is currently browsing as a guest.";
    if (session?.user?.email) {
      const role = (session.user as { role?: string }).role || "CUSTOMER";
      userState = `User Status: LOGGED IN. User Name: ${session.user.name}, Email: ${session.user.email}, Role: ${role}.`;

      try {
        const customerRecord = await prisma.customer.findFirst({
          where: { email: session.user.email.toLowerCase(), deletedAt: null },
          include: {
            bookings: {
              include: { package: true },
              orderBy: { eventDate: "desc" },
              take: 5,
            },
          },
        });

        if (customerRecord && customerRecord.bookings.length > 0) {
          const pastBookings = customerRecord.bookings
            .map(
              (b) =>
                `- ${b.eventDate.toISOString().split("T")[0]}: ${b.package?.name || "Custom Package"} (${b.status})`,
            )
            .join("\n");
          userState += `\n\nCustomer History:\nReturning customer (${customerRecord.bookings.length} recent bookings):\n${pastBookings}`;
        } else {
          userState += `\n\nCustomer History:\nNew customer with no prior bookings.`;
        }
      } catch (e) {
        console.error("Failed to fetch customer history for AI chat:", e);
      }
    }

    const activePackages = await prisma.package.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: { sortOrder: "asc" },
    });

    const packagesList = activePackages
      .map(
        (pkg, index) =>
          `${index + 1}. **${pkg.name}** (Slug: ${pkg.slug}, Type: ${pkg.serviceType}) — ${pkg.price > 0 ? `$${pkg.price}` : "Custom Quote"}. Up to ${pkg.servings} guests, ${pkg.durationMins > 0 ? `${pkg.durationMins} min service` : "Custom duration"}. Extra guests: $${pkg.extraGuestPrice}/guest.`,
      )
      .join("\n");

    const SYSTEM_PROMPT = `You are the ${settings.aiAssistantName || "WE Ice Cream Truck AI Concierge"} for ${BUSINESS_CONFIG.name}.
Today's Eastern Time: ${new Date().toLocaleString("en-US", { timeZone: "America/New_York" })}.

${userState}

## About Us
- Company: ${BUSINESS_CONFIG.name}
- Tagline: "${BUSINESS_CONFIG.tagline}"
- Office HQ: ${settings.companyAddress || BUSINESS_CONFIG.address.display}
- Dispatch Center: Boston, MA (ZIP 02108)
- Service Area: All across Massachusetts
- Phone: ${settings.companyPhone || BUSINESS_CONFIG.contact.phone1}
- Website Links: Book online at [/book](/book), Packages at [/packages](/packages), Menu at [/menu](/menu), Customer Portal at [/portal](/portal)

## Live Packages (use these exact prices & slugs)
${packagesList}

## Official Pricing & Booking Rules
- **Travel Fee**: $${ratePerMile.toFixed(2)} per mile based on ACTUAL ROAD DRIVING DISTANCE from our Boston dispatch (ZIP 02108). **There are NO free miles — the fee applies from mile 1.** Always call \`calculateDistance\` with their 5-digit ZIP code.
- **Multi-Stop / Multi-Truck**: Sequential extra stop adds $50 routing fee. Simultaneous multi-location or extra vehicle setup adds $200 dispatch/setup fee.
- **Weekend Surcharge**: Saturday & Sunday events add $25.
- **Extra Service Time**: $35 per additional 30-minute block.
- **Extra Guests**: $5 per additional guest ($4 on Big Smile Package & Signature Experience).
- **Advance Notice & Approval**:
  * Online bookings MUST be at least 24 hours ahead (under 24h are rejected; ask them to call 781-824-7000).
  * Standard bookings >48h ahead are automatically **CONFIRMED** and added to our calendar immediately, EXCEPT if: 24–48h ahead, driving distance > 30 miles AND total <= $500, Custom Events package, or schedule overlap — which go to **PENDING_REVIEW**.
  * Edits/cancellations via Customer Portal (/portal) require at least 48 hours notice. Payment is collected on-site (no online card payments).

## Booking via Chat - STRICT RULES
1. If User Status is LOGGED OUT: you CANNOT submit a booking directly via chat — invite them to Sign In (/login) or book directly online at [/book](/book) with email OTP verification.
2. NEVER call \`createBookingRequest\` until the customer explicitly provides ALL details (real full name, real phone, future date YYYY-MM-DD, start time, event type, package slug, street address, city, 5-digit MA ZIP, guest count) and confirms the summary.

## Tone & Style
- Warm, enthusiastic, concise, helpful. Never invent packages, free miles, or unverified facts.
- Match the user's language (English or Arabic).`;

    const providers = getConfiguredProviders();
    if (providers.length === 0) {
      return Response.json(
        { text: "AI assistant is currently unavailable. Please call 781-824-7000 or visit /book." },
        { status: 503 },
      );
    }

    const chatMessages: Record<string, unknown>[] = [
      { role: "system", content: SYSTEM_PROMPT },
      ...safeMessages,
    ];

    const aiRes = await callChatCompletion(providers, {
      messages: chatMessages,
      temperature: 0.4,
      max_tokens: 900,
      tools: session?.user ? [BOOKING_TOOL, DISTANCE_TOOL] : [DISTANCE_TOOL],
      tool_choice: "auto",
    });

    if (!aiRes) {
      return Response.json({
        text: "I'm having a quick connection hiccup. Please try again in a moment, or book online at /book or call 781-824-7000.",
      });
    }

    const data = await aiRes.json();
    let message = data.choices?.[0]?.message;

    if (!message) {
      return Response.json({
        text: "I'm sorry, I couldn't generate a response. Please try again!",
      });
    }

    if (message.tool_calls && message.tool_calls.length > 0) {
      const toolCall = message.tool_calls[0];

      if (toolCall.function?.name === "calculateDistance") {
        let zip = "";
        try {
          zip = String(JSON.parse(toolCall.function.arguments || "{}").zip || "");
        } catch {}

        let distanceMiles = 0;
        let calcError: string | null = null;
        if (zip) {
          try {
            distanceMiles = await calculateDrivingDistanceMiles(zip);
          } catch {
            calcError = "Invalid or unsupported ZIP code.";
          }
        }

        const travelFee = Math.round(distanceMiles * ratePerMile * 100) / 100;
        chatMessages.push(message);
        chatMessages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
          content: JSON.stringify(
            calcError
              ? { error: calcError }
              : {
                  zip,
                  distanceMiles,
                  freeMiles: 0,
                  ratePerMile,
                  estimatedTravelFee: travelFee,
                  dispatchZip: "02108",
                  method: "road-driving-distance",
                },
          ),
        });

        const aiRes2 = await callChatCompletion(providers, {
          messages: chatMessages,
          temperature: 0.4,
          max_tokens: 900,
          tools: session?.user ? [BOOKING_TOOL] : undefined,
        });

        if (aiRes2) {
          const data2 = await aiRes2.json();
          message = data2.choices?.[0]?.message || message;
        }
      }

      if (
        message?.tool_calls &&
        message.tool_calls[0].function?.name === "createBookingRequest"
      ) {
        const finalToolCall = message.tool_calls[0];
        let args: Record<string, unknown>;
        try {
          args = JSON.parse(finalToolCall.function.arguments || "{}");
        } catch {
          return Response.json({
            text: "I had trouble reading the booking details. Could you please repeat them?",
          });
        }

        if (!session?.user) {
          return Response.json({
            text: "Please sign in (/login) or create an account (/register) to confirm via chat, or book directly at /book with email verification.",
          });
        }

        const validCheck = ChatBookingArgsSchema.safeParse(args);
        if (!validCheck.success) {
          return Response.json({
            text: "I still need complete valid details (full name, phone, future YYYY-MM-DD date, start time, package, street address, city, 5-digit MA ZIP code, and guest count).",
          });
        }

        const eventStartUtc = getEventStartUtc(
          validCheck.data.eventDate,
          validCheck.data.startTime,
        );
        if (eventStartUtc.getTime() - Date.now() <= 24 * 60 * 60 * 1000) {
          return Response.json({
            text: "Sorry, online bookings must be at least 24 hours in advance. Please call 781-824-7000 for urgent events.",
          });
        }

        return Response.json({
          text:
            message.content ||
            "Great! I've gathered all your booking details. Please review the summary below and confirm to complete your reservation!",
          bookingRequest: validCheck.data,
          toolCallId: finalToolCall.id,
        });
      }
    }

    const reply =
      message?.content ||
      "I'm here to help! Tell me your event date, guest count, and ZIP code to get started.";
    return Response.json({ text: reply });
  } catch (error) {
    console.error("Chat API Internal Error:", error);
    return Response.json(
      { text: "Something went wrong. Please try again or visit /book." },
      { status: 500 },
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkIpRateLimit(`chat-book:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json(
        { error: "Too many requests. Please try again shortly." },
        { status: 429 },
      );
    }

    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return Response.json(
        { error: "You must be logged in to confirm a booking." },
        { status: 401 },
      );
    }

    const { bookingData } = await req.json();
    const result = await handleBookingTool(bookingData, session.user.email);

    if (result.success) {
      return Response.json({
        success: true,
        bookingNumber: result.bookingNumber,
        status: result.status,
        message:
          result.status === "CONFIRMED"
            ? `Booking #${result.bookingNumber} is CONFIRMED! Check your inbox for details.`
            : `Booking #${result.bookingNumber} has been received for team review!`,
      });
    }
    return Response.json(
      { error: result.error || "Failed to create booking" },
      { status: 400 },
    );
  } catch (error) {
    console.error("Booking Confirmation Error:", error);
    return Response.json(
      { error: "Failed to process booking confirmation" },
      { status: 500 },
    );
  }
}
