import { timingSafeEqual } from "node:crypto";
import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import { ENV } from "./env";
import superjson from "superjson";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

// Middleware que permite Supabase ou ctx.user
const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;
    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  })
);

// Server-to-server authentication for narrowly scoped SOFIA system operations.
const requireSystemIdentity = t.middleware(async ({ ctx, next }) => {
  const expectedSecret = ENV.sofiaSystemApiKey;
  const authorization = ctx.req.headers.authorization;
  const suppliedSecret = typeof authorization === "string" && /^Bearer\\s+/i.test(authorization)
    ? authorization.replace(/^Bearer\\s+/i, "")
    : "";

  if (!expectedSecret || expectedSecret.length < 32 || !suppliedSecret) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Autenticação sistêmica inválida." });
  }

  const expected = Buffer.from(expectedSecret, "utf8");
  const supplied = Buffer.from(suppliedSecret, "utf8");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Autenticação sistêmica inválida." });
  }

  return next({ ctx: { ...ctx, systemAuthenticated: true as const } });
});

export const systemProcedure = t.procedure.use(requireSystemIdentity);
