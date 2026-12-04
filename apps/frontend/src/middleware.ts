import { NextResponse, type NextRequest } from "next/server";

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

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Keep existing module-prefixed routes and Next internals working untouched
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/user/") ||
    pathname === "/user" ||
    pathname.startsWith("/admin/") ||
    pathname === "/admin"
  ) {
    return NextResponse.next();
  }

  // Shared clean /dashboard route resolves to Admin or User module by role cookie
  if (pathname === "/dashboard") {
    const role = request.cookies.get("user_role")?.value;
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
    "/dashboard",
    "/admin-dashboard",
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
