export function Sidebar() {
  return null
}
export const sidebarSections = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: "⌂" }],
  },
  {
    label: "Resume AI",
    items: [
      { label: "Resume Builder", href: "/resume", icon: "✎" },
      { label: "AI Analysis", href: "/ai-analysis", icon: "◈" },
    ],
  },
  {
    label: "Interview",
    items: [
      { label: "Interview Prep", href: "/interview-prep", icon: "◷" },
      { label: "Mock Interview", href: "/mock-interview", icon: "◐" },
    ],
  },
  {
    label: "History",
    items: [{ label: "Reports", href: "/reports", icon: "◫" }],
  },
  {
    label: "Account",
    items: [
      { label: "Profile", href: "/profile", icon: "◎" },
      { label: "Support", href: "/support", icon: "?" },
    ],
  },
] as const;
