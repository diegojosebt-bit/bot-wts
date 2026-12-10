import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

const SESSION_COOKIE_NAME = "bot_wts_session";
const ADMIN_ONLY_PATHS = ["/asistente", "/usuarios", "/negocio"];
const PUBLIC_PATHS = ["/login", "/registro", "/restablecer-clave"];

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Configuración de seguridad incompleta: define AUTH_SECRET o JWT_SECRET en producción."
      );
    }
    return new TextEncoder().encode("bot-wts-dev-fallback-secret-key-change-me");
  }
  return new TextEncoder().encode(secret);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/webhooks") ||
    pathname.startsWith("/api/cron") ||
    pathname.startsWith("/favicon")
  ) {
    return NextResponse.next();
  }

  const isPublicPage = PUBLIC_PATHS.includes(pathname);
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (isPublicPage) {
    if (request.nextUrl.searchParams.get("expired") === "1") {
      const response = NextResponse.next();
      response.cookies.delete(SESSION_COOKIE_NAME);
      return response;
    }

    if (token) {
      try {
        const { payload } = await jwtVerify(token, getSecretKey());
        const target = payload.role === "SUPER_ADMIN" && !payload.workspaceId ? "/superadmin" : "/";
        return NextResponse.redirect(new URL(target, request.url));
      } catch {
        // Invalid token, stay on public page
      }
    }
    return NextResponse.next();
  }

  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    const role = String(payload.role ?? "EMPLOYEE");

    if (pathname === "/superadmin" || pathname.startsWith("/superadmin/")) {
      if (role !== "SUPER_ADMIN") {
        return NextResponse.redirect(new URL("/", request.url));
      }
    }

    if (ADMIN_ONLY_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
      if (role !== "ADMIN" && role !== "SUPER_ADMIN") {
        return NextResponse.redirect(new URL("/", request.url));
      }
    }

    return NextResponse.next();
  } catch {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sesión expirada" }, { status: 401 });
    }
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};