import { NextResponse, type NextRequest } from "next/server";
import { decodeJwtPayload, isJwtTokenValid } from "@/lib/token";

const AUTH_ROUTES = new Set(["/login", "/register"]);

const USER_CLEAN_PREFIXES = [
  "/resume",
  "/job-resume",
  "/ai-analysis",
  "/resume-editor",
  "/ats-analysis",
  "/interview-prep",
  "/mock-interview",
  "/reports",
  "/profile",
  "/support",
  "/billing",
];

const ADMIN_CLEAN_PREFIXES = [
  "/plans",
  "/membership",
  "/coupons",
  "/users",
  "/support-tickets",
  "/ai-models",
  "/notifications",
  "/activity-log",
  "/payments",
  "/roles-permissions",
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isProtectedPath(pathname: string): boolean {
  return (
    pathname === "/dashboard" ||
    pathname === "/admin-dashboard" ||
    matchesPrefix(pathname, "/user") ||
    matchesPrefix(pathname, "/admin") ||
    USER_CLEAN_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix)) ||
    ADMIN_CLEAN_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))
  );
}

function readTokenFromRequest(request: NextRequest): string | undefined {
  const rawToken = request.cookies.get("token")?.value;
  if (!rawToken) return undefined;
  try {
    return decodeURIComponent(rawToken);
  } catch {
    return rawToken;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/_next") || pathname.startsWith("/api")) {
    return NextResponse.next();
  }

  const token = readTokenFromRequest(request);
  const payload = decodeJwtPayload(token);
  const isValidSession = isJwtTokenValid(token);

  // Redirect already-authenticated users away from /login and /register (unless showing an auth error)
  if (AUTH_ROUTES.has(pathname)) {
    if (isValidSession && !request.nextUrl.searchParams.get("error")) {
      const dashboardUrl = request.nextUrl.clone();
      dashboardUrl.pathname = "/dashboard";
      dashboardUrl.search = "";
      return NextResponse.redirect(dashboardUrl);
    }

    const response = NextResponse.next();
    if (token && !isValidSession) {
      response.cookies.delete("token");
      response.cookies.delete("user_role");
    }
    return response;
  }

  // Redirect unauthenticated or expired-session visitors on protected routes to /login
  if (isProtectedPath(pathname) && !isValidSession) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    if (
      pathname !== "/dashboard" &&
      pathname !== "/user/dashboard" &&
      pathname !== "/admin/dashboard"
    ) {
      loginUrl.searchParams.set("redirect", `${pathname}${request.nextUrl.search}`);
    }
    const response = NextResponse.redirect(loginUrl);
    if (token) {
      response.cookies.delete("token");
      response.cookies.delete("user_role");
    }
    return response;
  }

  // Keep existing module-prefixed routes working
  if (
    pathname.startsWith("/user/") ||
    pathname === "/user" ||
    pathname.startsWith("/admin/") ||
    pathname === "/admin"
  ) {
    return NextResponse.next();
  }

  // Shared clean /dashboard route resolves to Admin or User module by role cookie or JWT payload
  if (pathname === "/dashboard") {
    const cookieRole = request.cookies.get("user_role")?.value;
    const role = cookieRole || (payload?.role === "admin" ? "admin" : "user");
    const targetPath = role === "admin" ? "/admin/dashboard" : "/user/dashboard";
    const url = request.nextUrl.clone();
    url.pathname = targetPath;
    const response = NextResponse.rewrite(url);
    response.headers.set("Vary", "Cookie");
    return response;
  }

  if (pathname === "/admin-dashboard") {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/dashboard";
    return NextResponse.rewrite(url);
  }

  if (USER_CLEAN_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    const url = request.nextUrl.clone();
    url.pathname = `/user${pathname}`;
    return NextResponse.rewrite(url);
  }

  if (ADMIN_CLEAN_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    const url = request.nextUrl.clone();
    url.pathname = `/admin${pathname}`;
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/login",
    "/register",
    "/dashboard",
    "/admin-dashboard",
    "/user",
    "/user/:path*",
    "/admin",
    "/admin/:path*",
    "/resume/:path*",
    "/job-resume/:path*",
    "/ai-analysis/:path*",
    "/resume-editor/:path*",
    "/ats-analysis/:path*",
    "/interview-prep/:path*",
    "/mock-interview/:path*",
    "/reports/:path*",
    "/profile/:path*",
    "/support/:path*",
    "/billing/:path*",
    "/plans/:path*",
    "/membership/:path*",
    "/coupons/:path*",
    "/users/:path*",
    "/support-tickets/:path*",
    "/ai-models/:path*",
    "/notifications/:path*",
    "/activity-log/:path*",
    "/payments/:path*",
    "/roles-permissions/:path*",
  ],
};
